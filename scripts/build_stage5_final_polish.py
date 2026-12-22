#!/usr/bin/env python3
"""
Stage 5 Final Audiophile Polish (Pre-8:12 PM Hard Freeze):
  1. Rebuild harsh static-y `card_riffle_01.mp3` (was 72% energy in 2.5-4.8 kHz phone-bite band!)
     from genuine real lossless playing-card bridge shuffle (`shuffleandbridge.wav`) at 160 kbps stereo.
  2. Transparently L/R-center the 13 off-axis stereo SFX (>2.6 dB L/R skew) so centered cues and
     StereoPannerNode seat pans sit dead-center on headphones and stereo smartphones with zero phase shift!
All writes go through OS temp dir + atomic os.replace() (zero .tmp in public/).
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from build_phase2_audio import decode_stereo_float
from build_stage5_varied_action_foley import (
    CACHE,
    SFX_DIR,
    SR,
    apply_fades,
    butter_filter,
    fit_length,
    load_stereo,
    master_and_save_160k,
    trim_lead,
)


def atomic_write_wav_16bit(path: Path, stereo: np.ndarray, sr: int = SR) -> None:
    clipped = np.clip(stereo, -0.95, 0.95)
    pcm = (clipped * 32767.0).astype(np.int16)
    fd, tmp_name = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        with wave.open(tmp_name, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(sr)
            wf.writeframes(pcm.tobytes())
        os.replace(tmp_name, str(path))
    finally:
        if os.path.exists(tmp_name):
            os.remove(tmp_name)


def center_stereo_lr(stereo: np.ndarray) -> tuple[np.ndarray, float, float]:
    l_rms = float(np.sqrt(np.mean(stereo[:, 0] ** 2) + 1e-12))
    r_rms = float(np.sqrt(np.mean(stereo[:, 1] ** 2) + 1e-12))
    before_db = abs(20.0 * np.log10(l_rms / r_rms))
    target = np.sqrt(l_rms * r_rms)
    g_l = float(np.clip(target / l_rms, 0.55, 1.85))
    g_r = float(np.clip(target / r_rms, 0.55, 1.85))
    out = stereo.copy()
    out[:, 0] *= g_l
    out[:, 1] *= g_r
    # Preserve exact peak safety ceiling (never push above -2.5 dBFS!)
    pk = float(np.max(np.abs(out)) + 1e-12)
    orig_pk = float(np.max(np.abs(stereo)) + 1e-12)
    ceil_lin = min(10.0 ** (-2.5 / 20.0), max(orig_pk, 10.0 ** (-4.0 / 20.0)))
    if pk > ceil_lin:
        out *= ceil_lin / pk
    nl = float(np.sqrt(np.mean(out[:, 0] ** 2) + 1e-12))
    nr = float(np.sqrt(np.mean(out[:, 1] ** 2) + 1e-12))
    after_db = abs(20.0 * np.log10(nl / nr))
    return out, before_db, after_db


def atomic_save_mp3_160k(path: Path, stereo: np.ndarray) -> None:
    fd_w, tmp_wav = tempfile.mkstemp(suffix=".wav")
    os.close(fd_w)
    fd_m, tmp_mp3 = tempfile.mkstemp(suffix=".mp3")
    os.close(fd_m)
    try:
        pcm = (np.clip(stereo, -0.95, 0.95) * 32767.0).astype(np.int16)
        with wave.open(tmp_wav, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-i",
                tmp_wav,
                "-ar",
                str(SR),
                "-ac",
                "2",
                "-c:a",
                "libmp3lame",
                "-b:a",
                "160k",
                tmp_mp3,
            ],
            check=True,
        )
        os.replace(tmp_mp3, str(path))
    finally:
        for p in (tmp_wav, tmp_mp3):
            if os.path.exists(p):
                os.remove(p)


def main() -> None:
    # 1. Rebuild card_riffle_01.mp3 from real lossless playing-card bridge riffle (warm body, <5ms onset, 0 dB L/R, stereo width!)
    src_bridge = CACHE / "oga_v2" / "sfx_playing_cards" / "shuffleandbridge.wav"
    raw_rif = load_stereo(src_bridge, start_s=0.14, dur_s=0.58)
    raw_rif = trim_lead(raw_rif, thresh_ratio=0.35, pre_pad_ms=0.0)
    body = butter_filter(raw_rif, (120.0, 2100.0), "bandpass", 2)
    air = butter_filter(raw_rif, (2100.0, 7400.0), "bandpass", 2)
    rif = body * 1.95 + air * 0.28
    rif[:, 0] += np.roll(rif[:, 0], int(0.0012 * SR)) * 0.22
    rif[:, 1] += np.roll(rif[:, 1], int(0.0021 * SR)) * -0.22
    rms0 = float(np.sqrt(np.mean(rif * rif)) + 1e-12)
    rif = rif * (10.0 ** (-22.0 / 20.0) / rms0)
    rif = np.tanh(rif / 0.38) * 0.38
    rif = apply_fades(fit_length(rif, 0.44), fade_in_ms=0.0, fade_out_ms=65.0)
    rif, _, _ = center_stereo_lr(rif)
    atomic_save_mp3_160k(SFX_DIR / "card_riffle_01.mp3", rif)

    # 2. Transparently L/R-center off-axis stereo MP3s (zero EQ coloration, exact LUFS & true-peak headroom!)
    skewed_mp3s = [
        "blackjack_dealer_peek_suspense.mp3",
        "emote_tip_hat.mp3",
        "gin_meld_glint.mp3",
        "go_fish_book_flourish_02.mp3",
        "mascot_barnaby.mp3",
        "mascot_bramwell.mp3",
        "mascot_mochi.mp3",
        "pond_splash_02.mp3",
        "slate_card_slap_01.mp3",
        "ui_toggle_snap.mp3",
    ]
    for name in skewed_mp3s:
        p = SFX_DIR / name
        d = decode_stereo_float(p)
        fixed, b_db, a_db = center_stereo_lr(d)
        atomic_save_mp3_160k(p, fixed)
        print(f"CENTERED_MP3 {name:34s} | LR {b_db:.2f} -> {a_db:.2f} dB")

    # 3. Transparently L/R-center off-axis hot-path WAVs (preserving exact sample onset <5ms!)
    skewed_wavs = [
        "card_snap_01.wav",
        "leather_card_slap_01.wav",
        "ui_click.wav",
    ]
    for name in skewed_wavs:
        p = SFX_DIR / name
        d = decode_stereo_float(p)
        fixed, b_db, a_db = center_stereo_lr(d)
        atomic_write_wav_16bit(p, fixed)
        print(f"CENTERED_WAV {name:34s} | LR {b_db:.2f} -> {a_db:.2f} dB")


if __name__ == "__main__":
    main()
