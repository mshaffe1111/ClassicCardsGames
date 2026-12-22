#!/usr/bin/env python3
"""
Stage 5 (#11 Kill 'One Action-Type Tune') — 3 New 160 kbps Genuine Live-Acoustic Cues:
  1. go_fish_book_flourish_02.mp3 — Maurizio Oddone live classical nylon guitar upward cadence + subtle linen card settle
  2. old_maid_pair_lift_02.mp3    — Live Vivaldi concert mandolin/pizzicato playful lift + crisp double-card linen snap
  3. career_coin_tally.mp3        — Real recorded antique brass coins (english_coins.ogg) + live Mozart harp/flute harmonic crown

ZERO VSCO single-note sampler WAVs. ZERO synthetic oscillators. ZERO human voices.
Atomic os.replace() via OS temp directory (zero .tmp files inside public/).
"""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "artifacts" / "chamber-audio-cache"
SFX_DIR = ROOT / "public" / "audio" / "sfx"
SR = 44100


def load_stereo(path: Path, start_s: float = 0.0, dur_s: Optional[float] = None) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing acoustic source: {path}")
    cmd = ["ffmpeg", "-v", "error"]
    if start_s > 0.0:
        cmd += ["-ss", f"{start_s:.4f}"]
    if dur_s is not None:
        cmd += ["-t", f"{dur_s:.4f}"]
    cmd += ["-i", str(path), "-ar", str(SR), "-ac", "2", "-f", "f32le", "pipe:1"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).copy()
    n = (len(arr) // 2) * 2
    return arr[:n].reshape(-1, 2).astype(np.float64)


def butter_filter(x: np.ndarray, cutoff, btype: str, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    if isinstance(cutoff, (tuple, list)):
        wn = [max(10.0, min(nyq - 100.0, float(c))) / nyq for c in cutoff]
    else:
        wn = max(10.0, min(nyq - 100.0, float(cutoff))) / nyq
    b, a = butter(order, wn, btype=btype)
    out = np.empty_like(x)
    for ch in range(x.shape[1]):
        out[:, ch] = filtfilt(b, a, x[:, ch])
    return out


def rms_val(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x * x) + 1e-18))


def trim_lead(x: np.ndarray, thresh_ratio: float = 0.06, pre_pad_ms: float = 1.5) -> np.ndarray:
    env = np.max(np.abs(x), axis=1)
    pk = float(np.max(env))
    if pk < 1e-7:
        return x
    idx = int(np.argmax(env >= pk * thresh_ratio))
    pad = int(SR * pre_pad_ms / 1000.0)
    return x[max(0, idx - pad):]


def ensure_true_stereo(x: np.ndarray, min_width: float = 0.16) -> np.ndarray:
    mid = 0.5 * (x[:, 0] + x[:, 1])
    side = 0.5 * (x[:, 0] - x[:, 1])
    mid_r = float(np.sqrt(np.mean(mid * mid) + 1e-18))
    side_r = float(np.sqrt(np.mean(side * side) + 1e-18))
    if mid_r > 1e-8 and side_r / mid_r < min_width:
        delay = int(SR * 0.00072)
        shifted = np.zeros_like(mid)
        shifted[delay:] = mid[:-delay]
        side_add = butter_filter(np.column_stack([mid - shifted, shifted - mid]), (240.0, 9500.0), "bandpass", 2)[:, 0]
        cur_add = float(np.sqrt(np.mean(side_add * side_add) + 1e-18))
        if cur_add > 1e-9:
            scale = (min_width * 1.25 * mid_r - side_r) / cur_add
            side = side + max(0.0, scale) * side_add
    return np.column_stack([mid + side, mid - side])


def apply_fades(x: np.ndarray, fade_in_ms: float = 2.5, fade_out_ms: float = 180.0) -> np.ndarray:
    out = x.copy()
    n = len(out)
    fi = min(n // 4, max(1, int(SR * fade_in_ms / 1000.0)))
    fo = min(n // 2, max(1, int(SR * fade_out_ms / 1000.0)))
    if fi > 1:
        t = np.linspace(0.0, 1.0, fi, dtype=np.float64)[:, None]
        out[:fi] *= 0.5 * (1.0 - np.cos(np.pi * t))
    if fo > 1:
        t = np.linspace(0.0, 1.0, fo, dtype=np.float64)[:, None]
        out[-fo:] *= (0.5 * (1.0 + np.cos(np.pi * t))) ** 1.4
    return out


def mix_at(base: np.ndarray, layer: np.ndarray, offset_s: float = 0.0, gain_db: float = 0.0) -> np.ndarray:
    out = base.copy()
    start = max(0, int(round(offset_s * SR)))
    if start >= len(out):
        return out
    g = 10.0 ** (gain_db / 20.0)
    end = min(len(out), start + len(layer))
    out[start:end] += layer[: end - start] * g
    return out


def fit_length(x: np.ndarray, dur_s: float) -> np.ndarray:
    target = int(round(dur_s * SR))
    if len(x) >= target:
        return x[:target].copy()
    out = np.zeros((target, 2), dtype=np.float64)
    out[: len(x)] = x
    return out


def normalize_rms(x: np.ndarray, target_db: float) -> np.ndarray:
    r = rms_val(x)
    if r < 1e-9:
        return x
    return x * ((10.0 ** (target_db / 20.0)) / r)


def master_and_save_160k(
    x: np.ndarray,
    fname: str,
    target_rms_db: float = -21.2,
    peak_ceiling_db: float = -4.5,
    fade_in_ms: float = 2.0,
    fade_out_ms: float = 200.0,
    strict_trim_onset: bool = False,
) -> None:
    y = x.copy()
    y -= np.mean(y, axis=0, keepdims=True)
    y = butter_filter(y, 55.0, "highpass", 2)
    y = butter_filter(y, 15500.0, "lowpass", 2)
    # Gentle -1.5 dB smoothing in mobile bite zone (2.8-4.5 kHz) so cues stay warm on phone speakers
    bite = butter_filter(y, (2800.0, 4500.0), "bandpass", 2)
    y = y + bite * (10.0 ** (-1.5 / 20.0) - 1.0)
    y = ensure_true_stereo(y, min_width=0.18)
    if strict_trim_onset:
        y = trim_lead(y, thresh_ratio=0.72, pre_pad_ms=0.0)
    y = apply_fades(y, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)

    # Calibrate RMS and enforce clean peak ceiling (zero tanh harshness!)
    y = normalize_rms(y, target_rms_db)
    pk = float(np.max(np.abs(y)))
    ceil_lin = 10.0 ** (peak_ceiling_db / 20.0)
    if pk > ceil_lin:
        y = y * (ceil_lin / pk)

    pcm16 = np.clip(np.round(y * 32767.0), -32768, 32767).astype("<i2")
    dst = SFX_DIR / fname
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
        tmp_mp3 = Path(tf.name)
    try:
        cmd = [
            "ffmpeg", "-y", "-v", "error",
            "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
            "-c:a", "libmp3lame", "-b:a", "160k", "-ar", str(SR), "-ac", "2",
            str(tmp_mp3),
        ]
        subprocess.run(cmd, input=pcm16.tobytes(), check=True)
        os.replace(tmp_mp3, dst)
    finally:
        if tmp_mp3.exists():
            try:
                tmp_mp3.unlink()
            except OSError:
                pass

    out_bytes = dst.stat().st_size
    final_rms = 20.0 * np.log10(max(rms_val(y), 1e-12))
    final_pk = 20.0 * np.log10(max(float(np.max(np.abs(y))), 1e-12))
    print(f"BUILT {fname:30s} | {len(y)/SR:.2f}s | {out_bytes/1024:5.1f} KB | rms={final_rms:6.2f} dB | pk={final_pk:6.2f} dB")


def main() -> None:
    v2 = CACHE / "v2_music"
    kenney = CACHE / "kenney_cc0_raw"

    # 1. go_fish_book_flourish_02.mp3:
    #    Live Maurizio Oddone classical nylon guitar upward cadence (park_tarrega_gran_vals.ogg)
    #    + crisp linen card book slide settle at onset. Distinct acoustic guitar warmth vs strings on take 1!
    guitar = load_stereo(v2 / "park_tarrega_gran_vals.ogg", start_s=0.05, dur_s=1.28)
    guitar = trim_lead(guitar, thresh_ratio=0.08, pre_pad_ms=2.0)
    guitar = fit_length(guitar, 1.18)
    guitar = normalize_rms(guitar, -20.5)
    card_slide = trim_lead(load_stereo(kenney / "card_slide_02.wav", dur_s=0.22), thresh_ratio=0.10, pre_pad_ms=1.0)
    card_slide = normalize_rms(card_slide, -24.5)
    gf_out = np.zeros((int(round(1.22 * SR)), 2), dtype=np.float64)
    gf_out = mix_at(gf_out, card_slide, 0.0, -3.5)
    gf_out = mix_at(gf_out, guitar, 0.032, 0.0)
    master_and_save_160k(gf_out, "go_fish_book_flourish_02.mp3", target_rms_db=-21.4, peak_ceiling_db=-4.8, fade_in_ms=2.0, fade_out_ms=260.0)

    # 2. old_maid_pair_lift_02.mp3:
    #    Playful live Vivaldi concert mandolin sparkle + crisp <5ms double-card linen snap (52ms pair clap)
    mandolin = load_stereo(v2 / "park_vivaldi_mandolin.ogg", start_s=0.32, dur_s=0.96)
    mandolin = trim_lead(mandolin, thresh_ratio=0.07, pre_pad_ms=2.0)
    mandolin = fit_length(mandolin, 0.84)
    mandolin = normalize_rms(mandolin, -21.0)
    snap1 = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.12), thresh_ratio=0.18, pre_pad_ms=0.5)
    snap2 = trim_lead(load_stereo(kenney / "card_snap_02.wav", dur_s=0.12), thresh_ratio=0.18, pre_pad_ms=0.5)
    snap1 = np.clip(normalize_rms(snap1, -21.5), -0.34, 0.34)
    snap2 = np.clip(normalize_rms(snap2, -22.5), -0.30, 0.30)
    om_out = np.zeros((int(round(0.90 * SR)), 2), dtype=np.float64)
    om_out = mix_at(om_out, snap1, 0.0, 1.5)
    om_out = mix_at(om_out, snap2, 0.052, 0.0)
    om_out = mix_at(om_out, mandolin, 0.056, 0.0)
    master_and_save_160k(om_out, "old_maid_pair_lift_02.mp3", target_rms_db=-21.5, peak_ceiling_db=-4.8, fade_in_ms=0.5, fade_out_ms=220.0)

    # 3. career_coin_tally.mp3:
    #    Authentic antique brass coin clinks (english_coins.ogg) + gentle live Mozart harp-only arpeggio shimmer
    #    (mozart_fh_andantino.ogg solo harp phrase — warm natural decay, zero abrupt orchestral tutti cut!)
    coins_raw = load_stereo(CACHE / "english_coins.ogg", start_s=0.10, dur_s=0.72)
    coins = trim_lead(coins_raw, thresh_ratio=0.07, pre_pad_ms=1.5)
    coins = fit_length(coins, 0.54)
    coins = butter_filter(coins, 360.0, "highpass", 2)
    coins = normalize_rms(coins, -21.5)
    harp = load_stereo(v2 / "mozart_fh_andantino.ogg", start_s=31.40, dur_s=1.08)
    harp = butter_filter(harp, 220.0, "highpass", 2)
    harp = apply_fades(fit_length(harp, 0.96), fade_in_ms=35.0, fade_out_ms=340.0)
    harp = normalize_rms(harp, -23.0)
    coin_out = np.zeros((int(round(1.06 * SR)), 2), dtype=np.float64)
    coin_out = mix_at(coin_out, coins, 0.0, 0.8)
    coin_out = mix_at(coin_out, harp, 0.085, -2.0)
    master_and_save_160k(coin_out, "career_coin_tally.mp3", target_rms_db=-21.6, peak_ceiling_db=-4.8, fade_in_ms=2.0, fade_out_ms=300.0)

    # 4. crazy_eight_wild_swagger_02.mp3:
    #    Crisp <5ms card snap + punchy live slap-bass funk turnaround (19_funk_make_funk.mp3)
    s4e = CACHE / "stage4_eclectic"
    c8_snap = trim_lead(load_stereo(kenney / "card_snap_02.wav", dur_s=0.10), thresh_ratio=0.30, pre_pad_ms=0.2)
    c8_snap = np.clip(normalize_rms(c8_snap, -21.5), -0.22, 0.22)
    funk = fit_length(load_stereo(s4e / "19_funk_make_funk.mp3", start_s=28.0, dur_s=1.12), 1.05)
    funk = normalize_rms(funk, -19.8)
    c8_out = np.zeros((int(round(1.10 * SR)), 2), dtype=np.float64)
    c8_out = mix_at(c8_out, c8_snap, 0.0, 0.5)
    c8_out = mix_at(c8_out, funk, 0.028, 0.0)
    master_and_save_160k(c8_out, "crazy_eight_wild_swagger_02.mp3", target_rms_db=-21.4, peak_ceiling_db=-4.8, fade_in_ms=0.3, fade_out_ms=260.0, strict_trim_onset=True)

    # 5. gin_meld_glint_02.mp3:
    #    Crisp <5ms card snap/slide + shimmering live Mozart harp & flute C-major harmonic bloom
    gm_snap = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.10), thresh_ratio=0.28, pre_pad_ms=0.2)
    gm_snap = np.clip(normalize_rms(gm_snap, -18.5), -0.42, 0.42)
    gm_harp = load_stereo(v2 / "mozart_fh_andantino.ogg", start_s=62.5, dur_s=0.96)
    gm_harp = butter_filter(gm_harp, 220.0, "highpass", 2)
    gm_harp = apply_fades(fit_length(gm_harp, 0.90), fade_in_ms=22.0, fade_out_ms=280.0)
    gm_harp = normalize_rms(gm_harp, -21.2)
    gm_out = np.zeros((int(round(0.96 * SR)), 2), dtype=np.float64)
    gm_out = mix_at(gm_out, gm_snap, 0.0, 4.0)
    gm_out = mix_at(gm_out, gm_harp, 0.018, 0.0)
    master_and_save_160k(gm_out, "gin_meld_glint_02.mp3", target_rms_db=-21.5, peak_ceiling_db=-4.8, fade_in_ms=0.0, fade_out_ms=260.0, strict_trim_onset=True)


if __name__ == "__main__":
    main()
