#!/usr/bin/env python3
"""
THE CLASSICS — Cold 95-98/100 ($29.99 Flagship) Acoustic Mastering & Rebuild Pipeline.

Strict Studio Laws:
  - 100% lossless real studio instruments (VSCO-2-CE), Hollywood USC Cinema CC0 FLACs,
    real close-miked playing cards & clay chips, real species recordings, and real
    live-ensemble music (zero oscillator synth slop, zero chopped BGM stingers!).
  - Strict < 5ms physical onset latency on all tactile card/UI/impact cues.
  - Mobile-speaker clarity mastering (200 Hz - 4.5 kHz punch, zero sub-120 Hz mud,
    true stereo width, decoded MP3 true-peak <= -2.5 dBFS, total public/audio/ <= 15.5 MB).
"""

from __future__ import annotations

import math
import os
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
VCACHE = ROOT / "artifacts" / "gemini-voices-cache"
USC = CACHE / "usc_cc0"
OGA = CACHE / "oga_v2"
OGA3 = CACHE / "oga_v3"
V2M = CACHE / "v2_music"
AMB4 = CACHE / "amb_clean_v4"
SPECIES = CACHE / "species_raw"
VSLICE = CACHE / "vslice_raw"
CASINO = OGA / "sfx_casino_54" / "extracted" / "Audio"
CARDS = OGA / "sfx_playing_cards"
COCKA = OGA / "sfx_card_game" / "extracted" / "cockatrice"

SR = 44100


def db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_to_db(val: float) -> float:
    return 20.0 * math.log10(max(abs(val), 1e-12))


def rms_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.sqrt(np.mean(stereo.astype(np.float64) ** 2))))


def peak_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.max(np.abs(stereo))))


def decode_stereo(path: Path, start_sec: float = 0.0, duration_sec: float | None = None) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing audio source: {path}")
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp = Path(tf.name)
    try:
        cmd = ["ffmpeg", "-y", "-v", "error"]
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


def sos_filter(stereo: np.ndarray, btype: str, cutoff, order: int = 2) -> np.ndarray:
    if len(stereo) < 32:
        return stereo
    if isinstance(cutoff, (tuple, list)):
        wn = [min(0.98, max(0.0005, c / (SR / 2.0))) for c in cutoff]
    else:
        wn = min(0.98, max(0.0005, cutoff / (SR / 2.0)))
    sos = signal.butter(order, wn, btype=btype, output="sos")
    return signal.sosfiltfilt(sos, stereo, axis=0)


def pitch_shift(stereo: np.ndarray, semitones: float) -> np.ndarray:
    if abs(semitones) < 1e-4:
        return stereo.copy()
    ratio = 2.0 ** (semitones / 12.0)
    up = max(1, int(round(1000 / ratio)))
    down = 1000
    g = math.gcd(up, down)
    return signal.resample_poly(stereo, up // g, down // g, axis=0)


def ensure_true_stereo(stereo: np.ndarray, delay_ms: float = 4.2, mix: float = 0.22) -> np.ndarray:
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    mid_rms = float(np.sqrt(np.mean(mid * mid)) + 1e-12)
    side_rms = float(np.sqrt(np.mean(side * side)))
    if side_rms / mid_rms >= 0.08:
        return stereo
    d1 = max(8, int(delay_ms * 0.001 * SR))
    d2 = max(12, int(delay_ms * 1.48 * 0.001 * SR))
    out = stereo.copy()
    if len(out) > d2 + 4:
        out[d1:, 0] += mix * mid[:-d1]
        out[d2:, 1] -= mix * mid[:-d2]
    return out


def trim_tight_onset(
    stereo: np.ndarray,
    pre_roll_ms: float = 1.5,
    thresh_frac: float = 0.08,
    min_sec: float = 0.04,
    max_sec: float = 2.5,
    tail_pad_ms: float = 45.0,
) -> np.ndarray:
    """Trims dead-air intro cleanly to guarantee < 5ms tactile onset without slicing transient peak."""
    n = len(stereo)
    if n == 0:
        return stereo
    abs_mono = np.max(np.abs(stereo), axis=1)
    pk = float(np.max(abs_mono)) + 1e-12
    idx = np.where(abs_mono >= pk * thresh_frac)[0]
    if len(idx) == 0:
        return stereo[: int(min_sec * SR)]
    s = max(0, int(idx[0]) - int(pre_roll_ms * 0.001 * SR))
    tail_idx = np.where(abs_mono >= pk * 0.012)[0]
    e_raw = int(tail_idx[-1]) if len(tail_idx) > 0 else int(idx[-1])
    e = min(n, e_raw + int(tail_pad_ms * 0.001 * SR))
    e = min(e, s + int(max_sec * SR))
    if e - s < int(min_sec * SR):
        e = min(n, s + int(min_sec * SR))
    return stereo[s:e].copy()


def fade_edges(stereo: np.ndarray, fi_ms: float = 1.5, fo_ms: float = 30.0) -> np.ndarray:
    out = stereo.copy()
    fi = min(int(fi_ms * 0.001 * SR), len(out) // 4)
    fo = min(int(fo_ms * 0.001 * SR), len(out) // 3)
    if fi > 1:
        t = np.linspace(0.0, 0.5 * math.pi, fi)
        out[:fi] *= (np.sin(t) ** 2)[:, None]
    if fo > 1:
        t = np.linspace(0.5 * math.pi, 0.0, fo)
        out[-fo:] *= (np.sin(t) ** 2)[:, None]
    out[0] = 0.0
    out[-1] = 0.0
    return out


def soft_limit(stereo: np.ndarray, ceiling_db: float = -3.0) -> np.ndarray:
    ceil = db_to_lin(ceiling_db)
    pk = float(np.max(np.abs(stereo)))
    if pk <= ceil:
        return stereo
    knee = ceil * 0.78
    mag = np.abs(stereo)
    over = np.maximum(0.0, mag - knee)
    room = ceil - knee
    shaped = np.where(mag <= knee, mag, knee + room * np.tanh(over / max(room, 1e-6)))
    out = np.sign(stereo) * shaped
    pk2 = float(np.max(np.abs(out)))
    if pk2 > ceil:
        out *= ceil / pk2
    return out


def warm_mobile_polish(
    stereo: np.ndarray,
    target_rms_db: float = -19.5,
    ceiling_db: float = -3.2,
    fi_ms: float = 1.5,
    fo_ms: float = 45.0,
) -> np.ndarray:
    x = ensure_true_stereo(stereo, 4.4, 0.22)
    x = fade_edges(x, fi_ms, fo_ms)
    cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
    x *= db_to_lin(target_rms_db) / cur
    x = soft_limit(x, ceiling_db)
    return x


def mix_at(canvas: np.ndarray, clip: np.ndarray, start_sec: float, gain: float = 1.0, pan: float = 0.0) -> None:
    idx = max(0, int(start_sec * SR))
    if idx >= len(canvas):
        return
    n = min(len(clip), len(canvas) - idx)
    if n <= 0:
        return
    ang = (np.clip(pan, -1.0, 1.0) + 1.0) * 0.25 * math.pi
    canvas[idx : idx + n, 0] += clip[:n, 0] * math.cos(ang) * math.sqrt(2.0) * gain
    canvas[idx : idx + n, 1] += clip[:n, 1] * math.sin(ang) * math.sqrt(2.0) * gain


def write_wav_stereo(path: Path, stereo: np.ndarray) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = (np.clip(stereo, -0.999, 0.999) * 32767.0).astype(np.int16)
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


def write_mp3_verified(
    path: Path,
    stereo: np.ndarray,
    start_br: int = 128,
    max_bytes: int = 40 * 1024,
    max_decoded_peak_db: float = -2.4,
) -> tuple[int, float]:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = Path(tf.name)
    with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf2:
        tmp_mp3 = Path(tf2.name)
    try:
        arr = stereo.copy()
        dec_pk_db = -3.0
        for trim_pass in range(3):
            write_wav_stereo(tmp_wav, arr)
            encoded_ok = False
            for br in (start_br, 112, 96, 80, 64):
                if br > start_br:
                    continue
                subprocess.run(
                    [
                        "ffmpeg", "-y", "-v", "error", "-i", str(tmp_wav),
                        "-ar", str(SR), "-ac", "2",
                        "-c:a", "libmp3lame", "-b:a", f"{br}k",
                        "-compression_level", "0", "-joint_stereo", "1",
                        str(tmp_mp3),
                    ],
                    check=True,
                    capture_output=True,
                )
                if tmp_mp3.stat().st_size < max_bytes:
                    encoded_ok = True
                    break
            if not encoded_ok:
                raise RuntimeError(f"{path.name} exceeded {max_bytes} B ({tmp_mp3.stat().st_size} B)")
            dec = decode_stereo(tmp_mp3)
            dec_pk_db = peak_dbfs(dec)
            if dec_pk_db <= max_decoded_peak_db or trim_pass == 2:
                for attempt in range(5):
                    try:
                        os.replace(tmp_mp3, path)
                        return path.stat().st_size, dec_pk_db
                    except OSError:
                        if attempt == 4:
                            raise
                        time.sleep(0.08 * (attempt + 1))
            overshoot_db = (dec_pk_db - max_decoded_peak_db) + 0.35
            arr *= db_to_lin(-overshoot_db)
        return path.stat().st_size, dec_pk_db
    finally:
        tmp_wav.unlink(missing_ok=True)
        tmp_mp3.unlink(missing_ok=True)


def load_vsco(name: str, max_sec: float = 1.6, tight: bool = True) -> np.ndarray:
    raw = decode_stereo(CACHE / name, 0.0, max_sec + 0.2)
    if tight:
        raw = trim_tight_onset(raw, pre_roll_ms=1.5, thresh_frac=0.06, min_sec=0.08, max_sec=max_sec)
    return ensure_true_stereo(raw, 4.5, 0.24)


def build_wave1_dedicated_stingers() -> None:
    print("\n=== WAVE 1: BUILDING 5 DEDICATED ACOUSTIC SHOWDOWN/MICRO-WIN STINGERS ===")
    snap_ref = trim_tight_onset(decode_stereo(COCKA / "playcard.wav", 0.0, 0.35), 1.0, 0.10, 0.05, 0.20)
    slate_ref = trim_tight_onset(decode_stereo(USC / "cup_table.flac", 10.32, 0.35), 1.0, 0.08, 0.06, 0.25)
    cedar_ref = trim_tight_onset(decode_stereo(USC / "wood_hollow.flac", 0.72, 0.35), 1.0, 0.08, 0.06, 0.26)
    leather_hit = trim_tight_onset(decode_stereo(USC / "leather_wood_hits.flac", 2.45, 0.38), 1.0, 0.08, 0.06, 0.26)
    coin_ref = trim_tight_onset(decode_stereo(USC / "metal_coins.flac", 0.15, 0.50), 1.2, 0.06, 0.08, 0.42)
    chip_ref = trim_tight_onset(decode_stereo(CASINO / "chips-collide-1.ogg", 0.0, 0.30), 1.0, 0.08, 0.06, 0.22)
    felt_ref = trim_tight_onset(decode_stereo(CACHE / "hide_conga_tap1.wav", 0.0, 0.30), 1.0, 0.08, 0.06, 0.22)

    horn_c3 = load_vsco("horn_mute_C3.wav", 1.15)
    horn_f2 = load_vsco("horn_mute_F2.wav", 1.15)
    tpt_c3 = load_vsco("tpt_harmon_C3.wav", 1.05)
    tpt_d4 = load_vsco("tpt_harmon_D4.wav", 1.05)
    tpt_f4 = load_vsco("tpt_harmon_F4.wav", 1.05)
    timp1 = load_vsco("timpani_1.wav", 1.10)
    timp3 = load_vsco("timpani_3.wav", 1.10)
    cello_arco = load_vsco("cello_arco_A2.wav", 1.20)
    cello_spic = load_vsco("cello_spic_A2.wav", 0.65)
    cello_pizz_c3 = load_vsco("cello_pizz_C3.wav", 0.85)
    cello_pizz_a2 = load_vsco("cello_pizz_A2.wav", 0.85)
    viola_pizz_a3 = load_vsco("viola_pizz_A3.wav", 0.65)
    bsn_stac_c3 = load_vsco("bsn_stac_C3.wav", 0.55)
    bsn_stac_a2 = load_vsco("bsn_stac_A2.wav", 0.55)
    bsn_sus_c2 = load_vsco("bsn_sus_C2.wav", 1.25)
    harp_c5 = load_vsco("harp_C5.wav", 1.35)
    harp_e5 = load_vsco("harp_E5.wav", 1.35)
    harp_d6 = load_vsco("harp_D6.wav", 1.25)
    mar_c4 = load_vsco("marimba_C4.wav", 0.80)
    mar_g4 = load_vsco("marimba_G4.wav", 0.80)
    mar_b4 = load_vsco("marimba_B4.wav", 0.80)
    bell_tree = load_vsco("bell_tree_1.wav", 1.10)

    def save_stinger(stem: str, buf: np.ndarray, rms: float = -19.2) -> None:
        buf = sos_filter(buf, "highpass", 115.0, order=2)
        buf = sos_filter(buf, "lowpass", 11200.0, order=2)
        # Warm phone-speaker presence shelf in 300-3500 Hz
        buf = buf + 0.22 * sos_filter(buf, "bandpass", [320.0, 3400.0], order=2)
        buf = warm_mobile_polish(buf, target_rms_db=rms, ceiling_db=-3.2, fi_ms=1.5, fo_ms=85.0)
        sz, dec_pk = write_mp3_verified(SFX_DIR / f"{stem}.mp3", buf, start_br=128, max_bytes=40 * 1024)
        print(f"  [WAVE1] {stem}.mp3: {len(buf)/SR:.2f}s | {sz/1024:.1f} KB | rms={rms_dbfs(buf):.1f} dB | decPk={dec_pk:.1f} dB")

    # 1. qspade_shock.mp3 — Unmistakable Hearts Q♠ (-13 pts!) dramatic minor/tritone shock sting!
    qs = np.zeros((int(1.42 * SR), 2), dtype=np.float64)
    mix_at(qs, sos_filter(ensure_true_stereo(slate_ref, 3.5, 0.22), "bandpass", [220.0, 4600.0]), 0.000, gain=0.78, pan=0.0)
    mix_at(qs, sos_filter(ensure_true_stereo(snap_ref, 3.0, 0.20), "highpass", 600.0), 0.002, gain=0.45, pan=-0.12)
    mix_at(qs, pitch_shift(timp1[: int(0.85 * SR)], -2.0), 0.008, gain=0.72, pan=0.0)
    # Sharp cinematic F#m/C tritone brass + string jolt!
    mix_at(qs, cello_spic[: int(0.55 * SR)], 0.015, gain=0.68, pan=-0.22)
    mix_at(qs, pitch_shift(horn_c3[: int(0.95 * SR)], -6.0), 0.025, gain=0.72, pan=0.18)  # F#2 dark brass
    mix_at(qs, pitch_shift(tpt_c3[: int(0.75 * SR)], 1.0), 0.040, gain=0.58, pan=-0.16)   # C#3 dissonant bite
    mix_at(qs, pitch_shift(cello_arco[: int(1.05 * SR)], -3.0), 0.075, gain=0.55, pan=0.12)  # F#2 ominous swell
    mix_at(qs, bsn_sus_c2[: int(1.05 * SR)], 0.110, gain=0.48, pan=-0.10)
    save_stinger("qspade_shock", qs, rms=-18.8)

    # 2. gin_win_fanfare.mp3 — Grand triumphant GIN victory (distinct from single-meld gin_meld_glint!)
    gw = np.zeros((int(1.75 * SR), 2), dtype=np.float64)
    mix_at(gw, sos_filter(ensure_true_stereo(cedar_ref, 3.5, 0.20), "bandpass", [180.0, 3200.0]), 0.000, gain=0.58, pan=-0.12)
    mix_at(gw, sos_filter(ensure_true_stereo(coin_ref, 3.8, 0.22), "bandpass", [450.0, 8000.0]), 0.012, gain=0.46, pan=0.18)
    mix_at(gw, mar_c4, 0.022, gain=0.68, pan=-0.22)
    mix_at(gw, mar_g4, 0.110, gain=0.72, pan=0.18)
    mix_at(gw, harp_c5, 0.185, gain=0.76, pan=-0.18)
    mix_at(gw, harp_e5, 0.265, gain=0.78, pan=0.16)
    mix_at(gw, pitch_shift(tpt_d4[: int(0.85 * SR)], 2.0), 0.275, gain=0.54, pan=-0.08)   # E4 warm parlor Harmon trumpet
    mix_at(gw, pitch_shift(harp_e5, 3.0), 0.355, gain=0.82, pan=0.10)                     # G5
    mix_at(gw, pitch_shift(harp_c5, 12.0), 0.415, gain=0.80, pan=0.0)                     # C6 sparkling tonic
    mix_at(gw, fade_edges(bell_tree[: int(0.95 * SR)], 35.0, 280.0), 0.360, gain=0.28, pan=0.12)
    save_stinger("gin_win_fanfare", gw, rms=-19.0)

    # 3. war_tie_clash.mp3 — Visceral WAR TIE clash! Double drum + rising brass tension fifth!
    wt = np.zeros((int(1.30 * SR), 2), dtype=np.float64)
    mix_at(wt, ensure_true_stereo(leather_hit, 3.8, 0.24), 0.000, gain=0.76, pan=-0.16)
    mix_at(wt, ensure_true_stereo(snap_ref, 3.0, 0.20), 0.004, gain=0.52, pan=0.16)
    mix_at(wt, timp3[: int(0.90 * SR)], 0.010, gain=0.78, pan=0.0)
    mix_at(wt, cello_spic[: int(0.55 * SR)], 0.025, gain=0.62, pan=-0.20)
    mix_at(wt, horn_c3[: int(0.75 * SR)], 0.040, gain=0.66, pan=0.14)                     # C3 call
    mix_at(wt, pitch_shift(timp1[: int(0.75 * SR)], 5.0), 0.200, gain=0.62, pan=0.0)      # Second war drum beat
    mix_at(wt, pitch_shift(horn_c3[: int(0.90 * SR)], 7.0), 0.210, gain=0.74, pan=-0.14)  # G3 expectant rising fifth!
    mix_at(wt, pitch_shift(tpt_c3[: int(0.75 * SR)], 7.0), 0.225, gain=0.46, pan=0.18)    # Brass edge on phone speaker
    save_stinger("war_tie_clash", wt, rms=-18.8)

    # 4. undercut_twist.mp3 — Cheeky table-turn heist sting (bassoon + pizzicato + Harmon trumpet swagger!)
    ut = np.zeros((int(1.32 * SR), 2), dtype=np.float64)
    mix_at(ut, ensure_true_stereo(snap_ref, 3.2, 0.20), 0.000, gain=0.56, pan=-0.18)
    mix_at(ut, ensure_true_stereo(chip_ref, 3.5, 0.22), 0.022, gain=0.48, pan=0.20)
    mix_at(ut, bsn_stac_c3, 0.032, gain=0.74, pan=-0.20)                                  # Cheeky low jump
    mix_at(ut, viola_pizz_a3, 0.135, gain=0.72, pan=0.18)                                 # Sly leap
    mix_at(ut, mar_b4, 0.235, gain=0.70, pan=-0.12)                                       # Mischievous turn
    mix_at(ut, pitch_shift(tpt_d4[: int(0.75 * SR)], 3.0), 0.285, gain=0.64, pan=0.12)    # F4 jazzy Harmon punctuation!
    mix_at(ut, mar_g4, 0.340, gain=0.66, pan=0.0)                                         # Crisp wooden cadence
    save_stinger("undercut_twist", ut, rms=-19.2)

    # 5. hand_loss_cadence.mp3 — Warm, wry, empathetic acoustic descending cadence (replaces victory blast on loss!)
    hl = np.zeros((int(1.48 * SR), 2), dtype=np.float64)
    mix_at(hl, sos_filter(ensure_true_stereo(felt_ref, 3.8, 0.20), "bandpass", [100.0, 1800.0]), 0.000, gain=0.48, pan=0.0)
    mix_at(hl, cello_pizz_c3, 0.028, gain=0.68, pan=-0.18)                                # C3
    mix_at(hl, pitch_shift(viola_pizz_a3, 1.0), 0.035, gain=0.50, pan=0.16)               # Bb3 warm 7th
    mix_at(hl, cello_pizz_a2, 0.215, gain=0.72, pan=0.14)                                 # A2 gentle step down
    mix_at(hl, bsn_stac_a2, 0.225, gain=0.56, pan=-0.16)
    mix_at(hl, horn_f2[: int(1.05 * SR)], 0.420, gain=0.72, pan=0.0)                      # Warm F2 resolved parlor sigh
    mix_at(hl, pitch_shift(cello_pizz_a2, -4.0), 0.425, gain=0.64, pan=-0.12)             # F2 acoustic bass settle
    mix_at(hl, pitch_shift(harp_c5[: int(0.85 * SR)], -5.0), 0.440, gain=0.44, pan=0.18)  # G4 wistful warm 9th overtone
    save_stinger("hand_loss_cadence", hl, rms=-19.6)


def trim_retained_wavs_tight() -> None:
    print("\n=== WAVE 1: TRIMMING 10 RETAINED WAVS TO < 5ms ONSET & TIGHT TAILS ===")
    specs = [
        ("ui_click.wav", 0.095),
        ("card_snap_01.wav", 0.240),
        ("card_slide_01.wav", 0.300),
        ("cedar_card_slap_01.wav", 0.280),
        ("cedar_card_slide_01.wav", 0.290),
        ("cedar_book_thump.wav", 0.330),
        ("leather_card_slap_01.wav", 0.285),
        ("leather_card_slap_02.wav", 0.285),
        ("leather_card_slide_01.wav", 0.295),
        ("leather_card_slide_02.wav", 0.250),
    ]
    for fname, max_s in specs:
        p = SFX_DIR / fname
        raw = decode_stereo(p)
        trimmed = trim_tight_onset(raw, pre_roll_ms=1.2, thresh_frac=0.09, min_sec=0.055, max_sec=max_s, tail_pad_ms=28.0)
        trimmed = ensure_true_stereo(trimmed, 3.8, 0.20)
        pk_before = peak_dbfs(trimmed)
        if pk_before < -7.5:
            trimmed *= db_to_lin(-4.2 - pk_before)
        trimmed = fade_edges(trimmed, fi_ms=1.0, fo_ms=18.0)
        trimmed = soft_limit(trimmed, ceiling_db=-2.8)
        sz = write_wav_stereo(p, trimmed)
        abs_m = np.max(np.abs(trimmed), axis=1)
        onset_ms = float(np.where(abs_m >= float(np.max(abs_m)) * 0.10)[0][0]) / (SR / 1000.0)
        print(f"  [WAV] {fname:26s}: {len(trimmed)/SR*1000:5.0f}ms | {sz/1024:5.1f} KB | onset={onset_ms:4.1f}ms | pk={peak_dbfs(trimmed):.1f} dB")


def main() -> None:
    if "--wave1-wavs" in sys.argv:
        trim_retained_wavs_tight()
        return
    if "--wave1" in sys.argv:
        build_wave1_dedicated_stingers()
        trim_retained_wavs_tight()
        return
    build_wave1_dedicated_stingers()
    trim_retained_wavs_tight()


if __name__ == "__main__":
    main()
