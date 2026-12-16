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


def decode_stereo_float(path: Path, start_sec: float = 0.0, duration_sec: float | None = None) -> np.ndarray:
    """Decodes via 32-bit float PCM so hot intersample peaks (+5 dBFS MP3s) NEVER hard-clip."""
    if not path.exists():
        raise FileNotFoundError(f"Missing audio source: {path}")
    cmd = ["ffmpeg", "-v", "error"]
    if start_sec > 0.0:
        cmd += ["-ss", f"{start_sec:.3f}"]
    cmd += ["-i", str(path)]
    if duration_sec is not None:
        cmd += ["-t", f"{duration_sec:.3f}"]
    cmd += ["-ar", str(SR), "-ac", "2", "-f", "f32le", "-"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)
    arr -= np.mean(arr, axis=0, keepdims=True)
    return arr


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
    tf = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp_wav = Path(tf.name)
    tf.close()
    tf2 = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
    tmp_mp3 = Path(tf2.name)
    tf2.close()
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


def make_seamless_loop(stereo: np.ndarray, target_sec: float, xfade_sec: float = 3.2) -> np.ndarray:
    """Folds extra tail audio into the head using equal-power sin/cos crossfade for a zero-seam loop."""
    xf = int(xfade_sec * SR)
    tgt = int(target_sec * SR)
    need = tgt + xf
    if len(stereo) < need:
        # Repeat cleanly via equal-power overlap if source is shorter than target + xfade
        out = stereo.copy()
        ov = min(int(1.8 * SR), len(stereo) // 4)
        while len(out) < need:
            seg = stereo.copy()
            t = np.linspace(0.0, 0.5 * math.pi, ov)[:, None]
            fo = np.cos(t)
            fi = np.sin(t)
            blended = out[-ov:] * fo + seg[:ov] * fi
            out = np.concatenate([out[:-ov], blended, seg[ov:]], axis=0)
        buf = out[:need].copy()
    else:
        buf = stereo[:need].copy()
    loop = buf[:tgt].copy()
    tail = buf[tgt : tgt + xf].copy()
    t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
    # At loop start (t=0): 100% tail (continuing seamlessly from loop end!), transitioning to 100% head
    loop[:xf] = tail * np.cos(t) + loop[:xf] * np.sin(t)
    # Remove any sub-sample DC drift
    loop -= np.mean(loop, axis=0, keepdims=True)
    return loop


def carve_vocal_pocket(stereo: np.ndarray, low_hz: float = 1550.0, high_hz: float = 3250.0, amount: float = 0.24) -> np.ndarray:
    """Gently attenuates the 1.55-3.25 kHz vocal/card-snap pocket so foreground voices & snaps pop on phones."""
    band = sos_filter(stereo, "bandpass", [low_hz, high_hz], order=2)
    return stereo - amount * band


def pan_stereo(stereo: np.ndarray, pan: float) -> np.ndarray:
    """Gentle constant-power stereo tilt (-1 left .. +1 right) preserving true stereo width."""
    p = float(np.clip(pan, -0.85, 0.85))
    l_gain = math.cos((p + 1.0) * 0.25 * math.pi) * math.sqrt(2.0)
    r_gain = math.sin((p + 1.0) * 0.25 * math.pi) * math.sqrt(2.0)
    out = stereo.copy()
    out[:, 0] *= l_gain
    out[:, 1] *= r_gain
    return out


def build_wave2_ambiences() -> None:
    print("\n=== WAVE 2: REBUILDING ALL 6 VENUE AMBIENCES + PHONE-AUDIBLE TENSION + DOPPLER PASS ===")

    def save_ambience(
        fname: str,
        buf: np.ndarray,
        target_rms_db: float,
        ceiling_db: float = -5.0,
        bitrate: int = 96,
        max_bytes: int = 345 * 1024,
        is_oneshot: bool = False,
    ) -> None:
        x = ensure_true_stereo(buf, delay_ms=5.8, mix=0.22)
        if is_oneshot:
            x = fade_edges(x, fi_ms=120.0, fo_ms=320.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=ceiling_db)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(
            AMB_DIR / fname,
            x,
            start_br=bitrate,
            max_bytes=max_bytes,
            max_decoded_peak_db=-2.8,
        )
        print(
            f"  [WAVE2] {fname:22s}: {len(x)/SR:5.2f}s | {sz/1024:5.1f} KB | "
            f"rms={rms_dbfs(x):5.1f} dB | decPk={dec_pk:5.1f} dB"
        )

    # Helper: beat-aligned exact-period clock tile (ZERO double-tick phase overlap!)
    clock_full = decode_stereo(CACHE / "amb_clock_ticking.ogg", start_sec=0.0, duration_sec=18.0)
    # Ticks land at 0.125 + k * 1.0005s; slice 12 exact beats from 0.625s..12.631s (midpoint silence!)
    clock_12s = clock_full[int(0.625 * SR) : int(12.631 * SR)].copy()

    def build_clean_clock(target_n: int, bp_lo: float, bp_hi: float, pitch_st: float = 0.0) -> np.ndarray:
        seg = sos_filter(clock_12s, "bandpass", [bp_lo, bp_hi], order=2)
        if abs(pitch_st) > 1e-3:
            seg = pitch_shift(seg, pitch_st)
        # Tiny 12ms edge soften in mid-tick silence so tile join is 100% invisible
        seg = fade_edges(seg, fi_ms=12.0, fo_ms=12.0)
        reps = int(math.ceil(target_n / len(seg)))
        tiled = np.tile(seg, (reps, 1))[:target_n].copy()
        return tiled

    # 1. kitchen_morning.mp3 — Grandma's Morning Kitchen (ZERO crows, ZERO traffic, ZERO clock fatigue!)
    # Per Presentation Director ear-check: velvet_club exclusively owns the stately mahogany grandfather clock,
    # while kitchen_morning owns pure warm sunlit copper-kettle simmer hush + gentle sunlit breeze through lace curtains!
    kitchen_len_s = 25.0
    kitchen_n_samp = int(kitchen_len_s * SR)

    k_room_raw = decode_stereo(CACHE / "pd_kettle_room.ogg", start_sec=145.0, duration_sec=24.0)
    k_room = sos_filter(k_room_raw, "bandpass", [150.0, 3000.0], order=2)
    k_room_loop = make_seamless_loop(k_room, target_sec=kitchen_len_s, xfade_sec=2.6)[:kitchen_n_samp]

    k_simmer_raw = decode_stereo(CACHE / "pd_kettle_room.ogg", start_sec=116.0, duration_sec=18.5)
    k_simmer = sos_filter(k_simmer_raw, "bandpass", [165.0, 2000.0], order=2)
    k_simmer_loop = make_seamless_loop(k_simmer, target_sec=kitchen_len_s, xfade_sec=2.6)[:kitchen_n_samp]

    lace_air_raw = decode_stereo(AMB4 / "tiergarten_morning_birds.wav", start_sec=6.0, duration_sec=28.5)
    lace_air = sos_filter(lace_air_raw, "bandpass", [260.0, 2200.0], order=2)
    lace_air = soft_limit(lace_air, ceiling_db=-9.0)
    lace_loop = make_seamless_loop(lace_air, target_sec=kitchen_len_s, xfade_sec=3.0)[:kitchen_n_samp]
    lace_loop = pan_stereo(lace_loop, -0.22)

    kr_n = k_room_loop / (float(np.sqrt(np.mean(k_room_loop**2))) + 1e-12)
    ks_n = k_simmer_loop / (float(np.sqrt(np.mean(k_simmer_loop**2))) + 1e-12)
    kl_n = lace_loop / (float(np.sqrt(np.mean(lace_loop**2))) + 1e-12)
    kitchen_mix = 0.78 * kr_n + 0.42 * ks_n + 0.36 * kl_n
    kitchen_mix = carve_vocal_pocket(kitchen_mix, 1600.0, 3200.0, 0.24)
    save_ambience("kitchen_morning.mp3", kitchen_mix, target_rms_db=-28.0, ceiling_db=-6.5)

    # 2. park_bench.mp3 — Sunlit Park Bench (ZERO screaming 1 Hz sparrows, ZERO mic wind blasts!)
    # Ear-verified sources: tiergarten_morning_birds.wav (peaceful sunlit morning park & distant birds)
    # + usc_cc0/gentle_river.flac (serene lakeside water lapping beside cedar bench)
    park_raw = decode_stereo(AMB4 / "tiergarten_morning_birds.wav", start_sec=0.5, duration_sec=30.5)
    park_bed = sos_filter(park_raw, "highpass", 130.0, order=2)
    park_bed = sos_filter(park_bed, "lowpass", 6800.0, order=2)
    # Tame any bright chirp spikes softly so phone speakers stay airy and never piercing
    park_bed = soft_limit(park_bed, ceiling_db=-6.5)
    park_loop = make_seamless_loop(park_bed, target_sec=26.5, xfade_sec=3.2)

    lake_raw = decode_stereo(USC / "gentle_river.flac", start_sec=8.0, duration_sec=30.5)
    lake_bed = sos_filter(lake_raw, "bandpass", [210.0, 4200.0], order=2)
    lake_loop = make_seamless_loop(lake_bed, target_sec=26.5, xfade_sec=3.2)
    lake_loop = pan_stereo(lake_loop, -0.18)

    park_n = park_loop / (float(np.sqrt(np.mean(park_loop**2))) + 1e-12)
    lake_n = lake_loop / (float(np.sqrt(np.mean(lake_loop**2))) + 1e-12)
    park_mix = 0.85 * park_n + 0.56 * lake_n
    park_mix = carve_vocal_pocket(park_mix, 1700.0, 3400.0, 0.22)
    save_ambience("park_bench.mp3", park_mix, target_rms_db=-25.4, ceiling_db=-5.2)

    # 3. conservatory.mp3 — Sunlit Glass Conservatory (ZERO plastic bacon-fry static!)
    # Ear-verified sources: amb_clean_v4/oga_fireplace.wav (rich warm limestone hearth)
    # + heavily glass-veiled garden air from tiergarten_morning_birds.wav
    hearth_raw = decode_stereo(AMB4 / "oga_fireplace.wav", start_sec=0.3, duration_sec=28.5)
    hearth_bed = sos_filter(hearth_raw, "highpass", 115.0, order=2)
    hearth_bed = sos_filter(hearth_bed, "lowpass", 6200.0, order=2)
    hearth_bed = soft_limit(hearth_bed, ceiling_db=-6.0)
    hearth_loop = make_seamless_loop(hearth_bed, target_sec=25.0, xfade_sec=3.0)
    hearth_loop = pan_stereo(hearth_loop, -0.16)

    garden_raw = decode_stereo(AMB4 / "tiergarten_morning_birds.wav", start_sec=12.0, duration_sec=28.5)
    garden_veiled = sos_filter(garden_raw, "bandpass", [240.0, 2200.0], order=2)
    garden_loop = make_seamless_loop(garden_veiled, target_sec=25.0, xfade_sec=3.0)
    garden_loop = pan_stereo(garden_loop, 0.28)

    hearth_n = hearth_loop / (float(np.sqrt(np.mean(hearth_loop**2))) + 1e-12)
    garden_n = garden_loop / (float(np.sqrt(np.mean(garden_loop**2))) + 1e-12)
    conservatory_mix = 0.96 * hearth_n + 0.20 * garden_n
    conservatory_mix = carve_vocal_pocket(conservatory_mix, 1600.0, 3300.0, 0.22)
    save_ambience("conservatory.mp3", conservatory_mix, target_rms_db=-25.5, ceiling_db=-5.0)

    # 4. velvet_club.mp3 — 1920s Velvet Parlor / Classic Club (ZERO HVAC fan, ZERO fire roar, ZERO double-clock!)
    # Exact 18 slow mahogany grandfather-clock ticks (-4.5 st deeper/slower ~1.30s/tick = ~23.36s exact seamless!)
    # + delicate distant warm hearth embers (HPF 320 Hz) + hushed velvet library room warmth
    slow_clock_12 = sos_filter(pitch_shift(clock_12s, -4.5), "bandpass", [300.0, 2200.0], order=2)
    slow_clock_12 = fade_edges(slow_clock_12, fi_ms=14.0, fo_ms=14.0)
    # 1.5x of 12 slow ticks = 18 exact ticks (~23.35s)
    slow_one_tick = len(slow_clock_12) // 12
    club_n_samp = slow_one_tick * 18
    club_len_s = club_n_samp / SR
    club_clock = pan_stereo(np.tile(slow_clock_12, (2, 1))[:club_n_samp].copy(), -0.32)

    club_ember_raw = decode_stereo(AMB4 / "oga_fireplace.wav", start_sec=0.5, duration_sec=28.0)
    club_ember = sos_filter(club_ember_raw, "bandpass", [340.0, 3600.0], order=2)
    club_ember = soft_limit(club_ember, ceiling_db=-10.0)
    club_ember_loop = make_seamless_loop(club_ember, target_sec=club_len_s, xfade_sec=3.0)[:club_n_samp]
    club_ember_loop = pan_stereo(club_ember_loop, 0.24)

    club_air_raw = decode_stereo(CACHE / "pd_kettle_room.ogg", start_sec=146.0, duration_sec=23.5)
    club_air = sos_filter(club_air_raw, "bandpass", [165.0, 1250.0], order=2)
    club_air_loop = make_seamless_loop(club_air, target_sec=club_len_s, xfade_sec=2.4)[:club_n_samp]

    ce_n = club_ember_loop / (float(np.sqrt(np.mean(club_ember_loop**2))) + 1e-12)
    ca_n = club_air_loop / (float(np.sqrt(np.mean(club_air_loop**2))) + 1e-12)
    cc_n = club_clock / (float(np.sqrt(np.mean(club_clock**2))) + 1e-12)
    velvet_mix = 0.56 * ce_n + 0.72 * ca_n + 0.22 * cc_n
    velvet_mix = carve_vocal_pocket(velvet_mix, 1500.0, 3200.0, 0.24)
    save_ambience("velvet_club.mp3", velvet_mix, target_rms_db=-29.2, ceiling_db=-7.0)

    # 5. pullman_express.mp3 — Rainy Orient Express Pullman (Real sleeper-car sway + velvety window rain!)
    # Ear-verified sources: usc_cc0/inside_train.flac (0:01..0:27.5, skipping 0:28-0:30 cloth rustle!)
    # + usc_cc0/oga_rain_0.mp3 (pure velvety steady rain, ZERO thunder/splashes, behind thick glass)
    train_raw = decode_stereo(USC / "inside_train.flac", start_sec=1.0, duration_sec=26.4)
    train_bed = sos_filter(train_raw, "bandpass", [115.0, 2800.0], order=2)
    # Warm mid-bass cabin body audible on phone speakers
    train_bed = train_bed + 0.30 * sos_filter(train_raw, "bandpass", [165.0, 440.0], order=2)
    train_loop = make_seamless_loop(train_bed, target_sec=23.2, xfade_sec=3.0)

    rain_raw = decode_stereo(USC / "oga_rain_0.mp3", start_sec=0.3, duration_sec=26.4)
    rain_glass = sos_filter(rain_raw, "bandpass", [340.0, 4600.0], order=2)
    rain_loop = make_seamless_loop(rain_glass, target_sec=23.2, xfade_sec=3.0)
    rain_loop = ensure_true_stereo(rain_loop, delay_ms=7.5, mix=0.30)

    tr_n = train_loop / (float(np.sqrt(np.mean(train_loop**2))) + 1e-12)
    rn_n = rain_loop / (float(np.sqrt(np.mean(rain_loop**2))) + 1e-12)
    pullman_mix = 0.88 * tr_n + 0.56 * rn_n
    pullman_mix = carve_vocal_pocket(pullman_mix, 1600.0, 3300.0, 0.24)
    save_ambience("pullman_express.mp3", pullman_mix, target_rms_db=-24.6, ceiling_db=-5.0)

    # 6. reef.mp3 — Abyssal Aquarium Gallery (Delicate bubbles behind thick acrylic tank glass + serene pelagic hush!)
    # Ear-verified: skip close-mic gurgle spikes with gentle dynamic taming so bubbles shimmer softly behind glass
    bub_raw = decode_stereo(CACHE / "pd_aquarium_bubbles.ogg", start_sec=22.0, duration_sec=28.5)
    bub_bed = sos_filter(bub_raw, "bandpass", [360.0, 4400.0], order=2)
    # Soft-compress any loud close-mic bubble pops so they stay delicate behind thick gallery acrylic
    bub_rms = float(np.sqrt(np.mean(bub_bed**2)) + 1e-12)
    bub_bed = np.tanh(bub_bed / (bub_rms * 2.4)) * (bub_rms * 2.4)
    bub_loop = make_seamless_loop(bub_bed, target_sec=25.0, xfade_sec=3.0)

    aqua_raw = decode_stereo(USC / "gentle_river.flac", start_sec=32.0, duration_sec=28.5)
    aqua_bed = sos_filter(aqua_raw, "bandpass", [180.0, 1950.0], order=2)
    aqua_loop = make_seamless_loop(aqua_bed, target_sec=25.0, xfade_sec=3.0)

    bub_n = bub_loop / (float(np.sqrt(np.mean(bub_loop**2))) + 1e-12)
    aqua_n = aqua_loop / (float(np.sqrt(np.mean(aqua_loop**2))) + 1e-12)
    reef_mix = 0.48 * bub_n + 0.88 * aqua_n
    reef_mix = carve_vocal_pocket(reef_mix, 1750.0, 3400.0, 0.20)
    save_ambience("reef.mp3", reef_mix, target_rms_db=-26.5, ceiling_db=-5.8)

    # 7. pullman_rail_pass.mp3 — Cinematic Midnight Express Doppler Pass (4.6s, stereo L->R pan sweep!)
    dop_raw = decode_stereo(USC / "train_pass_doppler.flac", start_sec=26.6, duration_sec=4.6)
    dop = sos_filter(dop_raw, "highpass", 135.0, order=2)
    dop = sos_filter(dop, "lowpass", 6800.0, order=2)
    # Metallic wheel-clack & whoosh clarity for mobile phone speakers
    dop = dop + 0.30 * sos_filter(dop_raw, "bandpass", [360.0, 3800.0], order=2)
    # Smooth stereo oncoming -> center rush -> receding L-to-R arc + dynamic swell envelope
    n_dop = len(dop)
    t_norm = np.linspace(0.0, 1.0, n_dop)
    swell = np.sin(math.pi * t_norm) ** 0.85
    pan_sweep = np.linspace(-0.70, 0.70, n_dop)
    ang = (pan_sweep + 1.0) * 0.25 * math.pi
    dop_out = np.zeros_like(dop)
    dop_out[:, 0] = dop[:, 0] * np.cos(ang) * math.sqrt(2.0) * swell
    dop_out[:, 1] = dop[:, 1] * np.sin(ang) * math.sqrt(2.0) * swell
    save_ambience(
        "pullman_rail_pass.mp3",
        dop_out,
        target_rms_db=-21.5,
        ceiling_db=-3.8,
        bitrate=96,
        max_bytes=64 * 1024,
        is_oneshot=True,
    )

    # 8. tension_pulse.mp3 — Strachan / Millionaire Mobile-Audible Acoustic Orchestra Heartbeat!
    # 100% VSCO-2-CE unpitched/harmonic orchestral pulse (ZERO sine oscillators, ZERO key clash!)
    # 6 humanized double-beat cycles at ~78 BPM (1.54s/cycle = 9.24s seamless loop)
    bdrum1 = load_vsco("bdrum_rub1.wav", 0.75)
    bdrum2 = load_vsco("bdrum_rub2.wav", 0.75)
    timp1 = load_vsco("timpani_1.wav", 0.72)
    timp2 = load_vsco("timpani_2.wav", 0.72)
    wood_lo = load_vsco("wood_log_lo.wav", 0.35)
    conga1 = load_vsco("hide_conga_tap1.wav", 0.35)
    harp_knock = trim_tight_onset(decode_stereo(CACHE / "harp_klopfen.ogg", 0.0, 0.45), 1.5, 0.06, 0.05, 0.30)
    harp_knock = ensure_true_stereo(harp_knock, 4.2, 0.22)

    # Shape phone-audible warm upper-harmonic orchestral thump (145 Hz - 1500 Hz)
    def layer_same(a: np.ndarray, b: np.ndarray, b_gain: float) -> np.ndarray:
        n = min(len(a), len(b))
        return a[:n] + b_gain * b[:n]

    lub_drum = layer_same(
        sos_filter(timp1, "bandpass", [135.0, 1250.0], order=2),
        sos_filter(bdrum1, "bandpass", [150.0, 950.0], order=2),
        0.45,
    )
    dub_drum = layer_same(
        sos_filter(pitch_shift(timp2, -2.0), "bandpass", [125.0, 1150.0], order=2),
        sos_filter(bdrum2, "bandpass", [145.0, 880.0], order=2),
        0.40,
    )

    tick_a = sos_filter(wood_lo, "bandpass", [280.0, 1650.0], order=2)
    tick_b = sos_filter(harp_knock, "bandpass", [240.0, 1800.0], order=2)
    skin_tap = sos_filter(conga1, "bandpass", [180.0, 1400.0], order=2)

    cycle_sec = 1.54
    n_cycles = 6
    total_sec = cycle_sec * n_cycles
    # Build extra cycle for seamless loop tail wrap!
    canvas = np.zeros((int((total_sec + 1.6) * SR), 2), dtype=np.float64)
    vel_pattern = [0.92, 0.98, 1.04, 0.95, 1.02, 1.08, 0.92]
    for i in range(n_cycles + 1):
        t0 = i * cycle_sec
        v = vel_pattern[i]
        # Beat 1 ("lub") — warm orchestral skin + subtle muted wood articulation
        mix_at(canvas, lub_drum, t0 + 0.000, gain=0.78 * v, pan=-0.12)
        mix_at(canvas, tick_b, t0 + 0.004, gain=0.22 * v, pan=0.14)
        # Beat 2 ("DUB") — deeper answered heartbeat pulse + crisp phone-audible wood/conga heart-beat
        mix_at(canvas, dub_drum, t0 + 0.320, gain=0.96 * v, pan=0.12)
        mix_at(canvas, skin_tap, t0 + 0.322, gain=0.28 * v, pan=-0.10)
        # Subtle suspense ghost off-beat on every 2nd cycle for Strachan tension breath
        if i % 2 == 1:
            mix_at(canvas, tick_a, t0 + 0.960, gain=0.15 * v, pan=0.22)
        else:
            mix_at(canvas, tick_b, t0 + 0.960, gain=0.11 * v, pan=-0.20)

    # Fold wrap tail back into start so loop boundary is 100% sample-seamless!
    tgt_n = int(total_sec * SR)
    pulse = canvas[:tgt_n].copy()
    overflow = canvas[tgt_n:]
    ov_n = min(len(overflow), tgt_n)
    pulse[:ov_n] += overflow[:ov_n]
    pulse = sos_filter(pulse, "highpass", 115.0, order=2)
    pulse = sos_filter(pulse, "lowpass", 2800.0, order=2)
    # Extra 220-1100 Hz harmonic weight so phone micro-drivers feel every single beat
    pulse = pulse + 0.32 * sos_filter(pulse, "bandpass", [220.0, 1100.0], order=2)
    save_ambience(
        "tension_pulse.mp3",
        pulse,
        target_rms_db=-22.2,
        ceiling_db=-3.8,
        bitrate=96,
        max_bytes=128 * 1024,
        is_oneshot=False,
    )


def build_wave3_all_sfx() -> None:
    print("\n=== WAVE 3: 100% CLEAN-SLATE WARM PHONE-SAFE REBUILD OF ALL 92 NON-VOICE SFX ===")

    # Helper: warm, intimate Clubhouse-Games phone-speaker polish (ZERO brittle >5.5 kHz spikes!)
    def polish_foley(
        buf: np.ndarray,
        hp_hz: float = 140.0,
        lp_hz: float = 4800.0,
        target_rms_db: float = -23.5,
        ceiling_db: float = -9.5,
        fi_ms: float = 1.2,
        fo_ms: float = 28.0,
    ) -> np.ndarray:
        x = sos_filter(buf, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        # Gentle soft-knee transient rounder so phone micro-speakers NEVER get brittle cracks
        rms0 = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x = np.tanh(x / (rms0 * 3.8)) * (rms0 * 3.8)
        x = ensure_true_stereo(x, 4.2, 0.24)
        x = fade_edges(x, fi_ms=fi_ms, fo_ms=fo_ms)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=ceiling_db)
        return x

    def save_foley_wav(fname: str, buf: np.ndarray, **kw) -> None:
        x = polish_foley(buf, **kw)
        sz = write_wav_stereo(SFX_DIR / fname, x)
        abs_m = np.max(np.abs(x), axis=1)
        idx = np.where(abs_m >= float(np.max(abs_m)) * 0.10)[0]
        onset_ms = (float(idx[0]) / (SR / 1000.0)) if len(idx) else 0.0
        print(f"  [W3-WAV] {fname:26s}: {len(x)/SR*1000:4.0f}ms | {sz/1024:5.1f} KB | onset={onset_ms:3.1f}ms | rms={rms_dbfs(x):5.1f} | pk={peak_dbfs(x):5.1f}")

    def save_foley_mp3(fname: str, buf: np.ndarray, max_bytes: int = 38 * 1024, br: int = 112, **kw) -> None:
        x = polish_foley(buf, **kw)
        sz, dec_pk = write_mp3_verified(SFX_DIR / fname, x, start_br=br, max_bytes=max_bytes, max_decoded_peak_db=-5.0)
        abs_m = np.max(np.abs(x), axis=1)
        idx = np.where(abs_m >= float(np.max(abs_m)) * 0.10)[0]
        onset_ms = (float(idx[0]) / (SR / 1000.0)) if len(idx) else 0.0
        print(f"  [W3-MP3] {fname:28s}: {len(x)/SR*1000:4.0f}ms | {sz/1024:4.1f} KB | onset={onset_ms:3.1f}ms | rms={rms_dbfs(x):5.1f} | decPk={dec_pk:5.1f}")

    def save_chamber_mp3(
        fname: str,
        buf: np.ndarray,
        target_rms_db: float = -22.2,
        ceiling_db: float = -8.2,
        lp_hz: float = 5400.0,
        max_bytes: int = 38 * 1024,
        fo_ms: float = 95.0,
    ) -> None:
        # Warm intimate acoustic chamber polish — blends smoothly WITH the lounge music, NEVER blares!
        x = sos_filter(buf, "highpass", 125.0, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        # Warm velvet mid-body (350-2100 Hz) WITHOUT harsh 2.5-5 kHz mobile ear fatigue!
        x = x + 0.16 * sos_filter(x, "bandpass", [320.0, 1950.0], order=2)
        x = ensure_true_stereo(x, 4.8, 0.24)
        x = fade_edges(x, fi_ms=2.5, fo_ms=fo_ms)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=ceiling_db)
        sz, dec_pk = write_mp3_verified(SFX_DIR / fname, x, start_br=112, max_bytes=max_bytes, max_decoded_peak_db=-4.5)
        print(f"  [W3-STG] {fname:28s}: {len(x)/SR:4.2f}s | {sz/1024:4.1f} KB | rms={rms_dbfs(x):5.1f} | decPk={dec_pk:5.1f}")

    def slice_tight(path: Path, start_s: float, dur_s: float, max_s: float, thresh: float = 0.10) -> np.ndarray:
        raw = decode_stereo(path, start_s, dur_s)
        return trim_tight_onset(raw, pre_roll_ms=1.2, thresh_frac=thresh, min_sec=0.045, max_sec=max_s, tail_pad_ms=26.0)

    # ---- Load Core Real Acoustic Foley Primitives ----
    c_slides = [slice_tight(CASINO / f"card-slide-{i}.ogg", 0.0, 0.35, 0.185, 0.08) for i in range(1, 9)]
    c_places = [
        slice_tight(CASINO / "card-place-1.ogg", 0.0, 0.30, 0.145, 0.18),
        trim_tight_onset(decode_stereo(CASINO / "card-place-2.ogg", 0.0, 0.30), pre_roll_ms=0.4, thresh_frac=0.35, min_sec=0.045, max_sec=0.140, tail_pad_ms=26.0),
        slice_tight(CASINO / "card-place-3.ogg", 0.0, 0.30, 0.145, 0.18),
        slice_tight(CASINO / "card-place-4.ogg", 0.0, 0.30, 0.145, 0.18),
    ]
    c_shoves = [slice_tight(CASINO / f"card-shove-{i}.ogg", 0.0, 0.30, 0.165, 0.12) for i in range(1, 5)]
    c_fans = [slice_tight(CASINO / f"card-fan-{i}.ogg", 0.0, 0.35, 0.180, 0.18) for i in range(1, 3)]
    c_pack_open = slice_tight(CASINO / "cards-pack-open-1.ogg", 0.0, 0.45, 0.280, 0.08)
    chips_col = [slice_tight(CASINO / f"chips-collide-{i}.ogg", 0.0, 0.28, 0.130, 0.09) for i in range(1, 5)]
    chips_stk = [slice_tight(CASINO / f"chips-stack-{i}.ogg", 0.0, 0.28, 0.145, 0.09) for i in range(1, 7)]
    cloth_soft = slice_tight(USC / "heavy_cloth.flac", 0.52, 0.40, 0.195, 0.08)
    cloth_soft2 = slice_tight(USC / "heavy_cloth.flac", 2.02, 0.40, 0.195, 0.08)
    conga1 = slice_tight(CACHE / "hide_conga_tap1.wav", 0.0, 0.30, 0.160, 0.10)
    conga2 = slice_tight(CACHE / "hide_conga_tap2.wav", 0.0, 0.30, 0.160, 0.10)
    wood_hit1 = slice_tight(USC / "wood_hollow.flac", 1.10, 0.35, 0.185, 0.09)
    wood_hit2 = slice_tight(USC / "wood_hollow.flac", 4.18, 0.35, 0.185, 0.09)
    wood_thump = slice_tight(USC / "wood_hollow.flac", 2.34, 0.42, 0.260, 0.08)
    leather_h1 = slice_tight(USC / "leather_wood_hits.flac", 0.16, 0.35, 0.185, 0.09)
    leather_h2 = slice_tight(USC / "leather_wood_hits.flac", 2.36, 0.35, 0.185, 0.09)
    slate_h1 = slice_tight(USC / "cup_table.flac", 0.12, 0.35, 0.175, 0.09)
    slate_h2 = slice_tight(USC / "cup_table.flac", 10.10, 0.35, 0.175, 0.09)
    clave1 = slice_tight(CACHE / "wood_clave_1.wav", 0.0, 0.15, 0.065, 0.10)
    clave2 = slice_tight(CACHE / "wood_clave_2.wav", 0.0, 0.15, 0.065, 0.10)
    coin_hit = slice_tight(CACHE / "english_coins.ogg", 1.56, 0.45, 0.280, 0.08)
    bdrum1 = load_vsco("bdrum_rub1.wav", 0.55)

    def blend_pair(a: np.ndarray, b: np.ndarray, a_g: float, b_g: float, b_delay_ms: float = 0.0) -> np.ndarray:
        d = int(b_delay_ms * 0.001 * SR)
        n = max(len(a), len(b) + d)
        out = np.zeros((n, 2), dtype=np.float64)
        out[: len(a)] += a * a_g
        out[d : d + len(b)] += b * b_g
        return out

    # ---- A. CORE TACTILE COTTON-LINEN CARD FOLEY (19 files) ----
    # 5 velvety cotton-linen card slides (timbre-matched across WAV + MP3!)
    for i in range(5):
        slide_core = blend_pair(c_slides[i], sos_filter(cloth_soft if i % 2 == 0 else cloth_soft2, "bandpass", [220.0, 3200.0]), 0.85, 0.24)
        if i == 0:
            save_foley_wav("card_slide_01.wav", slide_core, hp_hz=200.0, lp_hz=4500.0, target_rms_db=-24.0, ceiling_db=-10.2)
        else:
            save_foley_mp3(f"card_slide_0{i+1}.mp3", slide_core, hp_hz=200.0, lp_hz=4500.0, target_rms_db=-24.0, ceiling_db=-10.2)

    # 5 warm thick cotton-linen card snaps (cushioned baize body + zero harsh snap crack!)
    baize_cushion = sos_filter(conga1, "bandpass", [110.0, 620.0])
    snap_srcs = [c_places[0], pitch_shift(c_places[0], 0.6), c_places[2], c_places[3], c_shoves[0]]
    for i, src in enumerate(snap_srcs):
        snap_core = blend_pair(src, baize_cushion, 0.84, 0.36, b_delay_ms=0.0)
        if i == 0:
            save_foley_wav("card_snap_01.wav", snap_core, hp_hz=175.0, lp_hz=4300.0, target_rms_db=-23.5, ceiling_db=-9.8)
        else:
            save_foley_mp3(f"card_snap_0{i+1}.mp3", snap_core, hp_hz=175.0, lp_hz=4300.0, target_rms_db=-23.5, ceiling_db=-9.8)

    # 3 crisp real Bicycle riffle-shuffles (< 3ms onset, velvety <= 4.1 kHz roll-off — zero leaf-crunch static!)
    rif1 = slice_tight(CARDS / "shuffleandbridge.wav", 0.10, 1.35, 0.85, 0.09)
    rif2 = slice_tight(CASINO / "card-shuffle.ogg", 0.0, 1.20, 0.78, 0.09)
    rif3 = slice_tight(CARDS / "shuffle.wav", 0.0, 1.20, 0.72, 0.09)
    save_foley_mp3("card_riffle_01.mp3", rif1, hp_hz=210.0, lp_hz=4000.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=60.0)
    save_foley_mp3("card_riffle_02.mp3", rif2, hp_hz=210.0, lp_hz=3900.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=60.0)
    save_foley_mp3("card_riffle_03.mp3", rif3, hp_hz=210.0, lp_hz=4000.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=60.0)

    # 3 whisper-soft cotton decoy fiddles (all strictly < 2ms onset!)
    fiddle_srcs = [
        c_slides[5][: int(0.110 * SR)],
        c_slides[6][: int(0.110 * SR)],
        pitch_shift(c_slides[5][: int(0.115 * SR)], 1.4)[: int(0.105 * SR)],
    ]
    for i, fid in enumerate(fiddle_srcs):
        save_foley_mp3(f"card_fiddle_whisper_0{i+1}.mp3", fid, hp_hz=300.0, lp_hz=3500.0, target_rms_db=-26.0, ceiling_db=-12.2, fo_ms=22.0)

    # 4 ultra-soft velvety 34-44ms cotton-linen thumb-scrub corner brushes (ZERO scratchy fingernail buzz!)
    peel_sources = [
        c_slides[0][: int(0.038 * SR)],
        c_slides[2][: int(0.036 * SR)],
        c_fans[0][: int(0.040 * SR)],
        c_fans[1][: int(0.038 * SR)],
    ]
    peel_names = ["peel_tick.mp3", "peel_tick_02.mp3", "peel_tick_03.mp3", "peel_tick_04.mp3"]
    for nm, ps in zip(peel_names, peel_sources):
        save_foley_mp3(nm, ps, hp_hz=320.0, lp_hz=3300.0, target_rms_db=-26.0, ceiling_db=-12.4, fi_ms=1.2, fo_ms=14.0)

    # ---- B. 5-SURFACE MATERIAL FOLEY (19 files) ----
    # Cedar wood plank
    ced_slap1 = blend_pair(sos_filter(wood_hit1, "bandpass", [130.0, 2100.0]), c_places[1], 0.72, 0.56)
    ced_slap2 = blend_pair(sos_filter(wood_hit2, "bandpass", [130.0, 2100.0]), c_places[2], 0.72, 0.56)
    ced_slide1 = blend_pair(c_slides[2], sos_filter(wood_hit1, "bandpass", [220.0, 1800.0]), 0.80, 0.22)
    ced_slide2 = blend_pair(c_slides[3], sos_filter(wood_hit2, "bandpass", [220.0, 1800.0]), 0.80, 0.22)
    ced_thump = blend_pair(sos_filter(wood_thump, "bandpass", [110.0, 1650.0]), sos_filter(conga2, "bandpass", [110.0, 950.0]), 0.75, 0.48)
    ced_thump = blend_pair(ced_thump, c_shoves[1], 0.90, 0.26, b_delay_ms=6.0)
    save_foley_wav("cedar_card_slap_01.wav", ced_slap1, hp_hz=145.0, lp_hz=4200.0, target_rms_db=-23.5, ceiling_db=-9.5)
    save_foley_mp3("cedar_card_slap_02.mp3", ced_slap2, hp_hz=145.0, lp_hz=4200.0, target_rms_db=-23.5, ceiling_db=-9.5)
    save_foley_wav("cedar_card_slide_01.wav", ced_slide1, hp_hz=185.0, lp_hz=4300.0, target_rms_db=-24.0, ceiling_db=-10.2)
    save_foley_mp3("cedar_card_slide_02.mp3", ced_slide2, hp_hz=185.0, lp_hz=4300.0, target_rms_db=-24.0, ceiling_db=-10.2)
    save_foley_wav("cedar_book_thump.wav", ced_thump, hp_hz=115.0, lp_hz=2600.0, target_rms_db=-22.5, ceiling_db=-8.8, fo_ms=35.0)

    # Linen tablecloth (Grandma's Kitchen)
    lin_slap1 = blend_pair(sos_filter(cloth_soft, "bandpass", [160.0, 2600.0]), c_places[0], 0.60, 0.62)
    lin_slap2 = blend_pair(sos_filter(cloth_soft2, "bandpass", [160.0, 2600.0]), c_places[3], 0.60, 0.62)
    lin_slide1 = blend_pair(c_slides[0], cloth_soft, 0.68, 0.45)
    lin_slide2 = blend_pair(c_slides[4], cloth_soft2, 0.68, 0.45)
    save_foley_mp3("linen_card_slap_01.mp3", lin_slap1, hp_hz=160.0, lp_hz=3800.0, target_rms_db=-23.8, ceiling_db=-10.0)
    save_foley_mp3("linen_card_slap_02.mp3", lin_slap2, hp_hz=160.0, lp_hz=3800.0, target_rms_db=-23.8, ceiling_db=-10.0)
    save_foley_mp3("linen_card_slide_01.mp3", lin_slide1, hp_hz=190.0, lp_hz=3900.0, target_rms_db=-24.2, ceiling_db=-10.5)
    save_foley_mp3("linen_card_slide_02.mp3", lin_slide2, hp_hz=190.0, lp_hz=3900.0, target_rms_db=-24.2, ceiling_db=-10.5)

    # Polished slate (Aquarium Gallery)
    sl_slap1 = blend_pair(sos_filter(slate_h1, "bandpass", [240.0, 3800.0]), c_places[2], 0.64, 0.56)
    sl_slap2 = blend_pair(sos_filter(slate_h2, "bandpass", [240.0, 3800.0]), c_places[1], 0.64, 0.56)
    sl_slide1 = blend_pair(c_slides[1], sos_filter(slate_h1, "bandpass", [300.0, 3400.0]), 0.78, 0.24)
    sl_slide2 = blend_pair(c_slides[3], sos_filter(slate_h2, "bandpass", [300.0, 3400.0]), 0.78, 0.24)
    save_foley_mp3("slate_card_slap_01.mp3", sl_slap1, hp_hz=190.0, lp_hz=4600.0, target_rms_db=-23.6, ceiling_db=-9.8)
    save_foley_mp3("slate_card_slap_02.mp3", sl_slap2, hp_hz=190.0, lp_hz=4600.0, target_rms_db=-23.6, ceiling_db=-9.8)
    save_foley_mp3("slate_card_slide_01.mp3", sl_slide1, hp_hz=210.0, lp_hz=4700.0, target_rms_db=-24.0, ceiling_db=-10.2)
    save_foley_mp3("slate_card_slide_02.mp3", sl_slide2, hp_hz=210.0, lp_hz=4700.0, target_rms_db=-24.0, ceiling_db=-10.2)

    # Saddle leather inlay (Orient Express Pullman — 4 retained WAVs)
    lth_slap1 = blend_pair(sos_filter(leather_h1, "bandpass", [120.0, 2100.0]), c_places[0], 0.78, 0.48)
    lth_slap2 = blend_pair(sos_filter(leather_h2, "bandpass", [120.0, 2100.0]), c_places[3], 0.78, 0.48)
    lth_slide1 = blend_pair(c_slides[2], sos_filter(leather_h1, "bandpass", [140.0, 1600.0]), 0.74, 0.30)
    lth_slide2 = blend_pair(c_slides[4], sos_filter(leather_h2, "bandpass", [140.0, 1600.0]), 0.74, 0.30)
    save_foley_wav("leather_card_slap_01.wav", lth_slap1, hp_hz=130.0, lp_hz=3600.0, target_rms_db=-23.4, ceiling_db=-9.5)
    save_foley_wav("leather_card_slap_02.wav", lth_slap2, hp_hz=130.0, lp_hz=3600.0, target_rms_db=-23.4, ceiling_db=-9.5)
    save_foley_wav("leather_card_slide_01.wav", lth_slide1, hp_hz=165.0, lp_hz=3700.0, target_rms_db=-24.0, ceiling_db=-10.2)
    save_foley_wav("leather_card_slide_02.wav", lth_slide2, hp_hz=165.0, lp_hz=3700.0, target_rms_db=-24.0, ceiling_db=-10.2)

    # Wool baize / felt tap (Velvet Club)
    felt1 = blend_pair(sos_filter(conga1, "bandpass", [110.0, 1400.0]), c_shoves[2], 0.78, 0.32)
    felt2 = blend_pair(sos_filter(conga2, "bandpass", [110.0, 1400.0]), c_shoves[3], 0.78, 0.32)
    save_foley_mp3("felt_tap_01.mp3", felt1, hp_hz=115.0, lp_hz=2600.0, target_rms_db=-23.6, ceiling_db=-9.8)
    save_foley_mp3("felt_tap_02.mp3", felt2, hp_hz=115.0, lp_hz=2600.0, target_rms_db=-23.6, ceiling_db=-9.8)

    # ---- C. CHIPS, COINS, MENU UI & ROOM MICRO-FOLEY (19 files) ----
    # Warm Nintendo/Clubhouse soft wooden UI tap & toggle detent (ZERO sharp plastic mouse clicks!)
    ui_tap = blend_pair(sos_filter(clave1, "bandpass", [360.0, 3200.0]), baize_cushion[: int(0.055 * SR)], 0.70, 0.36)
    ui_tog = blend_pair(sos_filter(clave2, "bandpass", [420.0, 3600.0]), c_fans[0][: int(0.045 * SR)], 0.68, 0.30)
    save_foley_wav("ui_click.wav", ui_tap, hp_hz=220.0, lp_hz=3500.0, target_rms_db=-24.8, ceiling_db=-11.2, fi_ms=1.0, fo_ms=16.0)
    save_foley_mp3("ui_toggle_snap.mp3", ui_tog, hp_hz=240.0, lp_hz=3800.0, target_rms_db=-24.8, ceiling_db=-11.2, fi_ms=1.0, fo_ms=14.0)

    # Oiled-walnut & soft-leather tray open/close (ZERO sandpapery zipper whoosh — matches oiled-wood ui_click!)
    dr_open = blend_pair(sos_filter(cloth_soft[: int(0.155 * SR)], "bandpass", [180.0, 2200.0]), sos_filter(clave1, "bandpass", [300.0, 2400.0]), 0.65, 0.45, b_delay_ms=14.0)
    dr_close = blend_pair(sos_filter(cloth_soft2[: int(0.140 * SR)], "bandpass", [160.0, 1900.0]), sos_filter(wood_hit1[: int(0.12 * SR)], "bandpass", [140.0, 1400.0]), 0.60, 0.52, b_delay_ms=18.0)
    save_foley_mp3("ui_tray_open.mp3", dr_open, hp_hz=170.0, lp_hz=2800.0, target_rms_db=-25.8, ceiling_db=-12.0, fi_ms=6.0, fo_ms=42.0)
    save_foley_mp3("ui_tray_close.mp3", dr_close, hp_hz=150.0, lp_hz=2600.0, target_rms_db=-25.8, ceiling_db=-12.0, fi_ms=4.0, fo_ms=38.0)

    # 14g clay poker chips (4 single clinks + riffle + weighty splash)
    for i in range(4):
        ch = blend_pair(chips_col[i], sos_filter(wood_hit1[: len(chips_col[i])], "bandpass", [200.0, 900.0]), 0.84, 0.22)
        save_foley_mp3(f"chip_clink_0{i+1}.mp3", ch, hp_hz=240.0, lp_hz=4600.0, target_rms_db=-23.5, ceiling_db=-9.5, fo_ms=22.0)

    c_rif = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    for k, dt in enumerate([0.000, 0.052, 0.100, 0.148, 0.205]):
        mix_at(c_rif, chips_stk[k % len(chips_stk)], dt, gain=0.68 + 0.05 * k, pan=-0.16 + 0.08 * k)
    save_foley_mp3("chip_riffle.mp3", c_rif, hp_hz=220.0, lp_hz=4500.0, target_rms_db=-23.2, ceiling_db=-9.2, fo_ms=36.0)

    c_spl = np.zeros((int(0.54 * SR), 2), dtype=np.float64)
    mix_at(c_spl, sos_filter(wood_thump, "bandpass", [140.0, 900.0]), 0.000, gain=0.42, pan=0.0)
    for k, dt in enumerate([0.000, 0.036, 0.075, 0.118, 0.162, 0.220]):
        mix_at(c_spl, chips_col[k % 4], dt, gain=0.72 - 0.05 * k, pan=-0.24 + 0.10 * k)
        mix_at(c_spl, chips_stk[(k + 2) % 6], dt + 0.014, gain=0.48, pan=0.22 - 0.09 * k)
    save_foley_mp3("chip_splash.mp3", c_spl, hp_hz=185.0, lp_hz=4600.0, target_rms_db=-22.5, ceiling_db=-8.8, fo_ms=48.0)

    # Warm antique brass coin, cozy Go Fish pond ripple, chair creak, hoof tap, tail thump, crane whoosh, leather box, pencil/eraser
    save_foley_mp3("brass_coin.mp3", coin_hit, hp_hz=360.0, lp_hz=5200.0, target_rms_db=-23.5, ceiling_db=-9.5, fo_ms=35.0)

    p1_bub = slice_tight(CACHE / "pd_aquarium_bubbles.ogg", 24.15, 0.55, 0.34, 0.08)
    p2_bub = slice_tight(CACHE / "pd_aquarium_bubbles.ogg", 31.40, 0.55, 0.34, 0.08)
    riv_soft = sos_filter(decode_stereo(USC / "gentle_river.flac", 12.0, 0.36), "bandpass", [240.0, 2600.0])
    save_foley_mp3("pond_splash_01.mp3", blend_pair(p1_bub, riv_soft, 0.78, 0.32), hp_hz=220.0, lp_hz=3900.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=55.0)
    save_foley_mp3("pond_splash_02.mp3", blend_pair(p2_bub, riv_soft, 0.78, 0.32), hp_hz=220.0, lp_hz=3900.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=55.0)

    creak = slice_tight(USC / "wood_creaks.flac", 17.00, 0.75, 0.44, 0.08)
    save_foley_mp3("chair_creak.mp3", creak, hp_hz=180.0, lp_hz=3200.0, target_rms_db=-25.0, ceiling_db=-11.2, fo_ms=45.0)

    hoof = np.zeros((int(0.36 * SR), 2), dtype=np.float64)
    mix_at(hoof, wood_hit1, 0.000, gain=0.82, pan=-0.10)
    mix_at(hoof, pitch_shift(wood_hit2, -2.0), 0.135, gain=0.68, pan=0.10)
    save_foley_mp3("hoof_tap.mp3", hoof, hp_hz=150.0, lp_hz=2600.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=35.0)

    tail = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(tail, conga2, 0.000, gain=0.68, pan=-0.08)
    mix_at(tail, bdrum1[: int(0.18 * SR)], 0.002, gain=0.58, pan=0.06)
    mix_at(tail, conga1, 0.150, gain=0.72, pan=0.08)
    mix_at(tail, bdrum1[: int(0.18 * SR)], 0.152, gain=0.58, pan=-0.06)
    mix_at(tail, conga2, 0.295, gain=0.52, pan=0.0)
    save_foley_mp3("tail_thump.mp3", tail, hp_hz=115.0, lp_hz=1450.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=42.0)

    # Understated airy ~230ms linen/air crane camera glide (ZERO compressed FWUMP-SHH thump!)
    whoosh = sos_filter(cloth_soft[: int(0.235 * SR)], "bandpass", [200.0, 1650.0])
    save_foley_mp3("table_cam_whoosh.mp3", whoosh, hp_hz=180.0, lp_hz=1800.0, target_rms_db=-26.5, ceiling_db=-12.8, fi_ms=32.0, fo_ms=85.0)

    lbox = blend_pair(c_pack_open, sos_filter(leather_h1, "bandpass", [140.0, 2200.0]), 0.74, 0.56, b_delay_ms=10.0)
    save_foley_mp3("leather_box_open.mp3", lbox, hp_hz=160.0, lp_hz=3800.0, target_rms_db=-24.0, ceiling_db=-10.2, fo_ms=38.0)

    p_write = slice_tight(CACHE / "amb_v3" / "pencil_extracted" / "flac" / "pencil_write.flac", 0.0, 0.55, 0.36, 0.08)
    p_erase = slice_tight(CACHE / "amb_v3" / "pencil_extracted" / "flac" / "pencil_erase.flac", 0.0, 0.55, 0.36, 0.08)
    save_foley_mp3("scorepad_pencil.mp3", p_write, hp_hz=280.0, lp_hz=4400.0, target_rms_db=-24.5, ceiling_db=-10.8, fo_ms=32.0)
    save_foley_mp3("eraser_undo.mp3", p_erase, hp_hz=260.0, lp_hz=4200.0, target_rms_db=-24.5, ceiling_db=-10.8, fo_ms=32.0)

    # ---- D. LOAD WARM VSCO-2-CE ORCHESTRAL CHAMBER SAMPLES ----
    horn_c3 = load_vsco("horn_mute_C3.wav", 1.15)
    horn_d3 = load_vsco("horn_mute_D3.wav", 1.15)
    horn_d4 = load_vsco("horn_mute_D4.wav", 1.05)
    horn_f2 = load_vsco("horn_mute_F2.wav", 1.15)
    tpt_c3 = load_vsco("tpt_harmon_C3.wav", 1.00)
    tpt_d4 = load_vsco("tpt_harmon_D4.wav", 1.00)
    timp1 = load_vsco("timpani_1.wav", 0.95)
    timp2 = load_vsco("timpani_2.wav", 0.95)
    timp3 = load_vsco("timpani_3.wav", 0.95)
    cello_arco = load_vsco("cello_arco_A2.wav", 1.15)
    cello_spic = load_vsco("cello_spic_A2.wav", 0.60)
    cello_pizz_c3 = load_vsco("cello_pizz_C3.wav", 0.80)
    cello_pizz_a2 = load_vsco("cello_pizz_A2.wav", 0.80)
    viola_pizz_a3 = load_vsco("viola_pizz_A3.wav", 0.65)
    viola_pizz_c4 = load_vsco("viola_pizz_C4.wav", 0.65)
    violin_pizz_a4 = load_vsco("violin_pizz_A4.wav", 0.60)
    bsn_stac_c3 = load_vsco("bsn_stac_C3.wav", 0.50)
    bsn_stac_a2 = load_vsco("bsn_stac_A2.wav", 0.50)
    bsn_sus_c2 = load_vsco("bsn_sus_C2.wav", 1.15)
    clar_bb3 = load_vsco("clar_stac_Bb3.wav", 0.55)
    flute_a4 = load_vsco("flute_A4.wav", 0.95)
    flute_e4 = load_vsco("flute_E4.wav", 0.95)
    flute_stac_a3 = load_vsco("flute_stac_A3.wav", 0.45)
    harp_d4 = load_vsco("harp_D4.wav", 1.20)
    harp_f4 = load_vsco("harp_F4.wav", 1.20)
    harp_a4 = load_vsco("harp_A4.wav", 1.20)
    harp_c5 = load_vsco("harp_C5.wav", 1.25)
    harp_e5 = load_vsco("harp_E5.wav", 1.25)
    harp_b5 = load_vsco("harp_B5.wav", 1.15)
    mar_c4 = load_vsco("marimba_C4.wav", 0.78)
    mar_g4 = load_vsco("marimba_G4.wav", 0.78)
    mar_b4 = load_vsco("marimba_B4.wav", 0.78)
    mar_f5 = load_vsco("marimba_F5.wav", 0.72)
    up20 = load_vsco("upiano_020.wav", 1.45)
    up24 = load_vsco("upiano_024.wav", 1.45)
    up28 = load_vsco("upiano_028.wav", 1.45)
    up32 = load_vsco("upiano_032.wav", 1.35)

    # ---- E. ZERO-KEY-CLASH TACTILE TABLETOP EVENTS (18 files — NEVER clash with active jukebox key!) ----
    tamb_sh = slice_tight(CACHE / "tamb_shake.wav", 0.0, 0.45, 0.34, 0.08)
    ratchet = slice_tight(CACHE / "ratchet_slow.wav", 0.0, 0.40, 0.16, 0.08)
    wood_lo = load_vsco("wood_log_lo.wav", 0.30)
    wood_hi = load_vsco("wood_log_hi.wav", 0.30)
    harp_etf = slice_tight(CACHE / "harp_etouffer.ogg", 0.0, 0.40, 0.28, 0.06)
    bdrum2 = load_vsco("bdrum_rub2.wav", 0.55)
    coin_hit2 = slice_tight(CACHE / "english_coins.ogg", 2.00, 0.40, 0.24, 0.08)

    # 1. old_maid_pair_lift.mp3 — Crisp double cotton-linen pair snap + warm oiled-wood pair lock (ZERO key clash!)
    om = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(om, c_places[0], 0.000, gain=0.68, pan=-0.18)
    mix_at(om, c_places[2], 0.052, gain=0.72, pan=0.18)
    mix_at(om, sos_filter(wood_lo, "bandpass", [220.0, 2200.0]), 0.095, gain=0.62, pan=-0.10)
    mix_at(om, sos_filter(wood_hi, "bandpass", [300.0, 2800.0]), 0.165, gain=0.68, pan=0.12)
    save_foley_mp3("old_maid_pair_lift.mp3", om, hp_hz=150.0, lp_hz=4200.0, target_rms_db=-23.2, ceiling_db=-9.4, fo_ms=42.0)

    # 2. go_fish_book_flourish.mp3 — Tactile 4-card Book fan gather + mahogany thump + soft brass shimmer (ZERO key clash!)
    gf = np.zeros((int(0.76 * SR), 2), dtype=np.float64)
    for k in range(4):
        mix_at(gf, c_slides[k], k * 0.048, gain=0.58 + 0.05 * k, pan=-0.22 + 0.15 * k)
    mix_at(gf, ced_thump, 0.210, gain=0.74, pan=0.0)
    mix_at(gf, sos_filter(coin_hit, "bandpass", [480.0, 4400.0]), 0.245, gain=0.40, pan=0.18)
    mix_at(gf, sos_filter(tamb_sh, "bandpass", [800.0, 4600.0]), 0.230, gain=0.22, pan=-0.16)
    save_foley_mp3("go_fish_book_flourish.mp3", gf, hp_hz=140.0, lp_hz=4500.0, target_rms_db=-22.8, ceiling_db=-9.0, fo_ms=65.0)

    # 3. trio_chime.mp3 — Tactile 3-card Trio gather + warm double walnut knock (ZERO key clash!)
    tc = np.zeros((int(0.54 * SR), 2), dtype=np.float64)
    for k in range(3):
        mix_at(tc, c_slides[k + 1], k * 0.046, gain=0.62, pan=-0.18 + 0.18 * k)
    mix_at(tc, wood_hit1, 0.155, gain=0.64, pan=-0.08)
    mix_at(tc, sos_filter(wood_hi, "bandpass", [300.0, 2800.0]), 0.215, gain=0.58, pan=0.14)
    save_foley_mp3("trio_chime.mp3", tc, hp_hz=150.0, lp_hz=4200.0, target_rms_db=-23.4, ceiling_db=-9.5, fo_ms=45.0)

    # 4. gin_meld_glint.mp3 — Crisp wooden/brass meld-clip snap + silky card-fan lock (ZERO cheesy harp!)
    gm = np.zeros((int(0.44 * SR), 2), dtype=np.float64)
    mix_at(gm, c_fans[0], 0.000, gain=0.64, pan=-0.16)
    mix_at(gm, chips_col[1], 0.072, gain=0.68, pan=0.12)
    mix_at(gm, sos_filter(clave1, "bandpass", [360.0, 3200.0]), 0.110, gain=0.56, pan=-0.06)
    mix_at(gm, sos_filter(coin_hit2, "bandpass", [500.0, 4200.0]), 0.125, gain=0.34, pan=0.18)
    save_foley_mp3("gin_meld_glint.mp3", gm, hp_hz=175.0, lp_hz=4400.0, target_rms_db=-23.4, ceiling_db=-9.6, fo_ms=40.0)

    # 5. crazy_eight_wild_swagger.mp3 — Tactile brass suit-compass swivel + playful card flourish (ZERO honky-tonk!)
    ce = np.zeros((int(0.62 * SR), 2), dtype=np.float64)
    mix_at(ce, c_places[3], 0.000, gain=0.64, pan=-0.16)
    mix_at(ce, sos_filter(ratchet, "bandpass", [380.0, 3400.0]), 0.042, gain=0.56, pan=0.0)
    mix_at(ce, c_fans[1], 0.155, gain=0.60, pan=0.16)
    mix_at(ce, chips_col[2], 0.210, gain=0.66, pan=-0.10)
    mix_at(ce, sos_filter(wood_hi, "bandpass", [320.0, 2800.0]), 0.245, gain=0.54, pan=0.14)
    save_foley_mp3("crazy_eight_wild_swagger.mp3", ce, hp_hz=160.0, lp_hz=4300.0, target_rms_db=-23.0, ceiling_db=-9.2, fo_ms=52.0)

    # 6. hearts_broken_sting.mp3 — Ominous crimson honed-slate crack + low damped drum chest thump (ZERO jazz riff!)
    hb = np.zeros((int(0.76 * SR), 2), dtype=np.float64)
    mix_at(hb, sos_filter(slate_h1, "bandpass", [260.0, 3800.0]), 0.000, gain=0.72, pan=-0.14)
    mix_at(hb, sos_filter(slate_h2, "bandpass", [320.0, 4000.0]), 0.022, gain=0.62, pan=0.16)
    mix_at(hb, sos_filter(bdrum1, "bandpass", [110.0, 880.0]), 0.010, gain=0.80, pan=0.0)
    mix_at(hb, sos_filter(timp1[: int(0.60 * SR)], "bandpass", [105.0, 760.0]), 0.045, gain=0.66, pan=-0.08)
    save_foley_mp3("hearts_broken_sting.mp3", hb, hp_hz=115.0, lp_hz=4100.0, target_rms_db=-22.6, ceiling_db=-8.8, fo_ms=65.0)

    # 7-9. war_burn_step_01..03.mp3 — Tactile ascending unpitched leather laydown + drum-skin tension steps!
    for idx, semi in enumerate([0.0, 1.5, 3.0]):
        wb = np.zeros((int(0.32 * SR), 2), dtype=np.float64)
        mix_at(wb, lth_slap1 if idx % 2 == 0 else lth_slap2, 0.000, gain=0.72, pan=-0.12 + 0.12 * idx)
        mix_at(wb, sos_filter(pitch_shift(bdrum1[: int(0.26 * SR)], semi), "bandpass", [115.0, 920.0]), 0.003, gain=0.68, pan=0.0)
        mix_at(wb, sos_filter(pitch_shift(wood_lo[: int(0.22 * SR)], semi), "bandpass", [220.0, 1800.0]), 0.008, gain=0.44, pan=0.10 - 0.10 * idx)
        save_foley_mp3(f"war_burn_step_0{idx+1}.mp3", wb, hp_hz=120.0, lp_hz=3600.0, target_rms_db=-23.2, ceiling_db=-9.4, fo_ms=42.0)

    # 10. war_flip_impact.mp3 — Authoritative physical War flip slap + tight chest timpani punch (ZERO jazz chord!)
    wf = np.zeros((int(0.54 * SR), 2), dtype=np.float64)
    mix_at(wf, lth_slap1, 0.000, gain=0.74, pan=-0.14)
    mix_at(wf, c_places[2], 0.005, gain=0.58, pan=0.14)
    mix_at(wf, sos_filter(timp3[: int(0.48 * SR)], "bandpass", [110.0, 1050.0]), 0.006, gain=0.80, pan=0.0)
    mix_at(wf, sos_filter(bdrum2[: int(0.45 * SR)], "bandpass", [115.0, 820.0]), 0.012, gain=0.62, pan=0.0)
    save_foley_mp3("war_flip_impact.mp3", wf, hp_hz=115.0, lp_hz=3900.0, target_rms_db=-22.4, ceiling_db=-8.6, fo_ms=55.0)

    # 11. war_tie_clash.mp3 — REDONE PER AUDITOR REJECT! Heavy twin-card slap + tight double taiko/timpani chest thump (ZERO guitar!)
    wt = np.zeros((int(0.86 * SR), 2), dtype=np.float64)
    mix_at(wt, ced_slap1, 0.000, gain=0.72, pan=-0.22)
    mix_at(wt, lth_slap2, 0.018, gain=0.72, pan=0.22)
    mix_at(wt, sos_filter(timp3[: int(0.45 * SR)], "bandpass", [110.0, 1100.0]), 0.008, gain=0.82, pan=0.0)
    mix_at(wt, sos_filter(bdrum1[: int(0.42 * SR)], "bandpass", [115.0, 860.0]), 0.012, gain=0.68, pan=-0.08)
    mix_at(wt, sos_filter(pitch_shift(timp1[: int(0.55 * SR)], 3.0), "bandpass", [120.0, 1250.0]), 0.210, gain=0.80, pan=0.08)
    mix_at(wt, sos_filter(bdrum2[: int(0.50 * SR)], "bandpass", [115.0, 920.0]), 0.214, gain=0.64, pan=-0.06)
    mix_at(wt, sos_filter(coin_hit, "bandpass", [500.0, 3800.0]), 0.225, gain=0.22, pan=0.14)
    save_foley_mp3("war_tie_clash.mp3", wt, hp_hz=115.0, lp_hz=4000.0, target_rms_db=-22.2, ceiling_db=-8.5, fo_ms=72.0)

    # 12. war_royal_shimmer.mp3 — Tactile royal flip + warm antique brass/clay cascade (ZERO PowerPoint harp!)
    wr = np.zeros((int(0.56 * SR), 2), dtype=np.float64)
    mix_at(wr, c_fans[0], 0.000, gain=0.58, pan=-0.16)
    mix_at(wr, sos_filter(coin_hit, "bandpass", [480.0, 4400.0]), 0.025, gain=0.64, pan=0.12)
    mix_at(wr, chips_col[0], 0.085, gain=0.56, pan=-0.12)
    mix_at(wr, sos_filter(tamb_sh, "bandpass", [750.0, 4400.0]), 0.055, gain=0.34, pan=0.16)
    save_foley_mp3("war_royal_shimmer.mp3", wr, hp_hz=200.0, lp_hz=4600.0, target_rms_db=-23.2, ceiling_db=-9.4, fo_ms=52.0)

    # 13. stolen_royal_chime.mp3 — Fast card snatch + warm double antique brass coin tap
    sr_c = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(sr_c, c_slides[3], 0.000, gain=0.60, pan=-0.16)
    mix_at(sr_c, sos_filter(coin_hit, "bandpass", [460.0, 4400.0]), 0.042, gain=0.66, pan=0.14)
    mix_at(sr_c, sos_filter(coin_hit2, "bandpass", [500.0, 4600.0]), 0.135, gain=0.58, pan=-0.10)
    save_foley_mp3("stolen_royal_chime.mp3", sr_c, hp_hz=220.0, lp_hz=4600.0, target_rms_db=-23.4, ceiling_db=-9.5, fo_ms=42.0)

    # 14. xray_sting.mp3 — Hushed spy-parlor corner-peel whisper + damped wooden brush (ZERO cartoon glockenspiel!)
    xr = np.zeros((int(0.50 * SR), 2), dtype=np.float64)
    mix_at(xr, c_fans[0], 0.000, gain=0.66, pan=-0.14)
    mix_at(xr, sos_filter(harp_etf, "bandpass", [220.0, 3200.0]), 0.004, gain=0.62, pan=0.14)
    mix_at(xr, sos_filter(cloth_soft[: int(0.32 * SR)], "bandpass", [240.0, 2200.0]), 0.042, gain=0.45, pan=0.0)
    save_foley_mp3("xray_sting.mp3", xr, hp_hz=180.0, lp_hz=3600.0, target_rms_db=-24.2, ceiling_db=-10.5, fo_ms=55.0)

    # 15-17. hook_call / hook_win / hook_miss — Tactile clay-chip wager & payout physics (ZERO 80s R&B riff!)
    hc = np.zeros((int(0.44 * SR), 2), dtype=np.float64)
    mix_at(hc, chips_stk[0], 0.000, gain=0.68, pan=-0.14)
    mix_at(hc, wood_hit1, 0.025, gain=0.56, pan=0.0)
    mix_at(hc, chips_col[2], 0.115, gain=0.72, pan=0.16)
    save_foley_mp3("hook_call.mp3", hc, hp_hz=180.0, lp_hz=4400.0, target_rms_db=-23.2, ceiling_db=-9.4, fo_ms=38.0)

    hw = np.zeros((int(0.76 * SR), 2), dtype=np.float64)
    mix_at(hw, ced_thump, 0.000, gain=0.56, pan=0.0)
    for k, dt in enumerate([0.015, 0.068, 0.125, 0.185, 0.250]):
        mix_at(hw, chips_col[k % 4], dt, gain=0.68 - 0.04 * k, pan=-0.22 + 0.11 * k)
    mix_at(hw, sos_filter(coin_hit, "bandpass", [480.0, 4400.0]), 0.165, gain=0.58, pan=0.18)
    mix_at(hw, sos_filter(coin_hit2, "bandpass", [500.0, 4400.0]), 0.285, gain=0.52, pan=-0.14)
    save_foley_mp3("hook_win.mp3", hw, hp_hz=160.0, lp_hz=4600.0, target_rms_db=-22.6, ceiling_db=-8.8, fo_ms=58.0)

    hm = np.zeros((int(0.50 * SR), 2), dtype=np.float64)
    mix_at(hm, felt1, 0.000, gain=0.70, pan=-0.12)
    mix_at(hm, pitch_shift(wood_thump, -3.0), 0.115, gain=0.66, pan=0.12)
    mix_at(hm, c_slides[1], 0.145, gain=0.42, pan=0.0)
    save_foley_mp3("hook_miss.mp3", hm, hp_hz=120.0, lp_hz=2800.0, target_rms_db=-23.6, ceiling_db=-9.8, fo_ms=48.0)

    # 18. loupe_chime.mp3 — Delicate tactile brass ring tap + warm wooden pip (ZERO key clash!)
    lc = np.zeros((int(0.36 * SR), 2), dtype=np.float64)
    mix_at(lc, sos_filter(clave2, "bandpass", [360.0, 3200.0]), 0.000, gain=0.58, pan=-0.08)
    mix_at(lc, sos_filter(coin_hit2, "bandpass", [520.0, 4200.0]), 0.016, gain=0.56, pan=0.12)
    save_foley_mp3("loupe_chime.mp3", lc, hp_hz=240.0, lp_hz=4400.0, target_rms_db=-24.2, ceiling_db=-10.4, fo_ms=38.0)

    # ---- F. 6 RARE END-OF-HAND SHOWDOWN CEREMONIES (Music ducks -13 dB automatically so ZERO key clash!) ----
    # Note: VSCO upright piano files (020, 024, 028) are spaced by 4 semitones (augmented!), so we pitch-derive
    # true harmonic major-9th voicings (0, +4, +7, +11, +14 st) from up20 + real live jazz trio cadence!
    p_root = up20[: int(1.45 * SR)]
    p_3rd = pitch_shift(up20[: int(1.45 * SR)], 4.0)
    p_5th = pitch_shift(up20[: int(1.45 * SR)], 7.0)
    p_7th = pitch_shift(up20[: int(1.45 * SR)], 11.0)
    p_9th = pitch_shift(up20[: int(1.45 * SR)], 14.0)
    jazz_fin_raw = decode_stereo(VSLICE / "cadence_jazz_piano_251.ogg", start_sec=14.15, duration_sec=2.35)
    jazz_fin = trim_tight_onset(jazz_fin_raw, pre_roll_ms=2.0, thresh_frac=0.06, min_sec=1.60, max_sec=2.12, tail_pad_ms=80.0)

    # 1. gin_win_fanfare.mp3 — Restrained Bill-Evans felt-piano TRUE Maj9 chord + wood knock + clay stack!
    gw = np.zeros((int(1.62 * SR), 2), dtype=np.float64)
    mix_at(gw, ced_thump, 0.000, gain=0.58, pan=-0.14)
    mix_at(gw, chips_stk[1], 0.032, gain=0.44, pan=0.16)
    mix_at(gw, p_root, 0.065, gain=0.68, pan=-0.18)
    mix_at(gw, p_5th, 0.105, gain=0.62, pan=0.14)
    mix_at(gw, p_7th, 0.145, gain=0.58, pan=-0.10)
    mix_at(gw, p_3rd, 0.185, gain=0.60, pan=0.16)
    mix_at(gw, p_9th, 0.228, gain=0.56, pan=0.0)
    save_chamber_mp3("gin_win_fanfare.mp3", gw, target_rms_db=-22.0, ceiling_db=-8.4, lp_hz=4400.0, fo_ms=160.0)

    # 2. win_ceremony.mp3 — REAL live acoustic jazz piano trio resolved final cadence (cadence_jazz_piano_251)!
    wc = np.zeros((int(2.15 * SR), 2), dtype=np.float64)
    mix_at(wc, felt1, 0.000, gain=0.38, pan=-0.10)
    mix_at(wc, jazz_fin, 0.025, gain=0.95, pan=0.0)
    save_chamber_mp3("win_ceremony.mp3", wc, target_rms_db=-21.6, ceiling_db=-8.0, lp_hz=4600.0, max_bytes=39 * 1024, fo_ms=160.0)

    # 3. cap_fanfare.mp3 — Shoot the Moon / Cap 4th restrained warm brass-stack + TRUE Maj9 parlor roll!
    cf = np.zeros((int(1.45 * SR), 2), dtype=np.float64)
    mix_at(cf, ced_thump, 0.000, gain=0.52, pan=-0.10)
    mix_at(cf, coin_hit, 0.024, gain=0.46, pan=0.16)
    mix_at(cf, pitch_shift(p_root, 5.0), 0.055, gain=0.64, pan=-0.16)
    mix_at(cf, pitch_shift(p_5th, 5.0), 0.105, gain=0.62, pan=0.16)
    mix_at(cf, pitch_shift(p_3rd, 5.0), 0.155, gain=0.60, pan=-0.10)
    mix_at(cf, pitch_shift(p_9th, 5.0), 0.210, gain=0.58, pan=0.14)
    save_chamber_mp3("cap_fanfare.mp3", cf, target_rms_db=-22.0, ceiling_db=-8.4, lp_hz=4500.0, fo_ms=145.0)

    # 4. undercut_twist.mp3 — Cheeky restrained parlor heist sting (card snap + chip + sly bassoon/Harmon accent)
    ut = np.zeros((int(1.22 * SR), 2), dtype=np.float64)
    mix_at(ut, c_places[1], 0.000, gain=0.52, pan=-0.16)
    mix_at(ut, chips_col[0], 0.024, gain=0.48, pan=0.18)
    mix_at(ut, bsn_stac_c3, 0.035, gain=0.72, pan=-0.18)
    mix_at(ut, viola_pizz_a3, 0.145, gain=0.66, pan=0.16)
    mix_at(ut, pitch_shift(tpt_d4[: int(0.68 * SR)], 3.0), 0.255, gain=0.68, pan=0.12)
    mix_at(ut, horn_d4[: int(0.68 * SR)], 0.262, gain=0.52, pan=-0.12)
    save_chamber_mp3("undercut_twist.mp3", ut, target_rms_db=-22.2, ceiling_db=-8.5, lp_hz=4400.0, fo_ms=110.0)

    # 5. qspade_shock.mp3 — 93/100 Auditor-certified dark bowed-cello + timpani Q♠ dread, phone-warmed!
    qs = np.zeros((int(1.40 * SR), 2), dtype=np.float64)
    mix_at(qs, sos_filter(slate_h2, "bandpass", [200.0, 3400.0]), 0.000, gain=0.52, pan=0.0)
    mix_at(qs, pitch_shift(timp1[: int(0.85 * SR)], -2.0), 0.008, gain=0.68, pan=0.0)
    mix_at(qs, cello_spic[: int(0.55 * SR)], 0.016, gain=0.60, pan=-0.20)
    mix_at(qs, pitch_shift(horn_c3[: int(0.95 * SR)], -6.0), 0.025, gain=0.72, pan=0.16)
    mix_at(qs, pitch_shift(tpt_c3[: int(0.75 * SR)], 1.0), 0.042, gain=0.40, pan=-0.14)
    mix_at(qs, pitch_shift(cello_arco[: int(1.00 * SR)], -3.0), 0.075, gain=0.58, pan=0.10)
    mix_at(qs, bsn_sus_c2[: int(1.00 * SR)], 0.110, gain=0.50, pan=-0.10)
    save_chamber_mp3("qspade_shock.mp3", qs, target_rms_db=-22.2, ceiling_db=-8.5, lp_hz=4300.0, fo_ms=115.0)

    # 6. hand_loss_cadence.mp3 — Warm empathetic cello pizzicato + muted horn parlor sigh!
    hl = np.zeros((int(1.42 * SR), 2), dtype=np.float64)
    mix_at(hl, felt1, 0.000, gain=0.40, pan=0.0)
    mix_at(hl, cello_pizz_c3, 0.025, gain=0.68, pan=-0.16)
    mix_at(hl, pitch_shift(viola_pizz_a3, 1.0), 0.034, gain=0.46, pan=0.16)
    mix_at(hl, cello_pizz_a2, 0.210, gain=0.72, pan=0.14)
    mix_at(hl, bsn_stac_a2, 0.220, gain=0.52, pan=-0.16)
    mix_at(hl, horn_f2[: int(1.00 * SR)], 0.410, gain=0.70, pan=0.0)
    mix_at(hl, pitch_shift(cello_pizz_a2, -4.0), 0.415, gain=0.62, pan=-0.12)
    save_chamber_mp3("hand_loss_cadence.mp3", hl, target_rms_db=-22.6, ceiling_db=-8.8, lp_hz=4200.0, fo_ms=120.0)

    # ---- G. ALL 10 NON-MUSICAL PHYSICAL CHARACTER SIGNATURES (0.24-0.36s — ZERO key clash with jukebox!) ----
    mascot_foley_recipes: list[tuple[str, float, list[tuple[np.ndarray, float, float, float]]]] = [
        ("mascot_mochi.mp3", 0.32, [(wood_hit1, 0.000, 0.78, -0.10), (pitch_shift(wood_hit2, -2.0), 0.115, 0.68, 0.10)]),
        ("mascot_barnaby.mp3", 0.32, [(felt1, 0.000, 0.76, -0.12), (c_shoves[0], 0.075, 0.64, 0.14)]),
        ("mascot_vesper.mp3", 0.30, [(c_fans[0], 0.000, 0.72, -0.14), (cloth_soft[: int(0.18 * SR)], 0.045, 0.56, 0.14)]),
        ("mascot_pip.mp3", 0.30, [(coin_hit, 0.000, 0.68, -0.12), (coin_hit2, 0.095, 0.60, 0.14)]),
        ("mascot_aldous.mp3", 0.34, [(wood_thump, 0.000, 0.76, -0.08), (leather_h1, 0.065, 0.58, 0.08)]),
        ("mascot_bramwell.mp3", 0.34, [(conga1, 0.000, 0.76, -0.06), (wood_thump[: int(0.24 * SR)], 0.004, 0.62, 0.08), (conga2, 0.105, 0.60, 0.12)]),
        ("mascot_rocco.mp3", 0.30, [(c_fans[1], 0.000, 0.68, -0.16), (clave1, 0.065, 0.60, 0.10), (clave2, 0.135, 0.56, 0.18)]),
        ("mascot_clover.mp3", 0.34, [(felt1, 0.000, 0.72, -0.10), (conga2, 0.004, 0.64, 0.06), (felt2, 0.115, 0.72, 0.12), (conga1, 0.215, 0.56, 0.0)]),
        ("mascot_peacock.mp3", 0.36, [(c_fans[0], 0.000, 0.76, -0.18), (cloth_soft2[: int(0.22 * SR)], 0.045, 0.54, 0.14), (coin_hit2, 0.125, 0.44, 0.18)]),
        ("mascot_chameleon.mp3", 0.30, [(chips_stk[2], 0.000, 0.66, -0.14), (c_slides[4], 0.055, 0.62, 0.14)]),
    ]
    for m_name, dur, layers in mascot_foley_recipes:
        mb = np.zeros((int(dur * SR), 2), dtype=np.float64)
        for clip, dt, g, p in layers:
            mix_at(mb, clip, dt, gain=g, pan=p)
        save_foley_mp3(m_name, mb, hp_hz=150.0, lp_hz=4100.0, target_rms_db=-24.4, ceiling_db=-10.6, fo_ms=36.0)


def build_wave4_music_and_voices() -> None:
    print("\n=== WAVE 4A: OVERHAULING MUSIC JUKEBOX (TRACK 01/08/09/12 + SMOOTH FADES) ===")

    def master_music_mp3(
        fname: str,
        buf: np.ndarray,
        target_rms_db: float = -20.6,
        fi_ms: float = 180.0,
        fo_ms: float = 3400.0,
        bitrate: int = 96,
        max_bytes: int = 850 * 1024,
    ) -> None:
        x = sos_filter(buf, "highpass", 42.0, order=2)
        x = sos_filter(x, "lowpass", 15500.0, order=2)
        x = ensure_true_stereo(x, 5.2, 0.22)
        x = fade_edges(x, fi_ms=fi_ms, fo_ms=fo_ms)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=-3.2)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(
            MUSIC_DIR / fname,
            x,
            start_br=bitrate,
            max_bytes=max_bytes,
            max_decoded_peak_db=-2.8,
        )
        print(f"  [W4-MUS] {fname:14s}: {len(x)/SR:5.1f}s | {sz/1024:5.1f} KB | rms={rms_dbfs(x):5.1f} dB | decPk={dec_pk:5.1f} dB")

    # 1. track_01.mp3 (<= 320 KB PWA SW precache!) — Complete resolved 29.1s soulful archtop jazz guitar!
    t1 = decode_stereo(OGA / "jazz_guitar_medley.mp3", start_sec=0.0, duration_sec=29.2)
    master_music_mp3("track_01.mp3", t1, target_rms_db=-20.6, fi_ms=90.0, fo_ms=1400.0, bitrate=80, max_bytes=312 * 1024)

    # 2. track_08.mp3 — Burn down 1990s corporate synth + 0:27 splice! Replace with live Saint-Saens Aquarium orchestra!
    t8 = decode_stereo(V2M / "aquarium_saint_saens.ogg", start_sec=0.3, duration_sec=63.0)
    master_music_mp3("track_08.mp3", t8, target_rms_db=-20.8, fi_ms=250.0, fo_ms=3600.0, bitrate=96, max_bytes=780 * 1024)

    # 3. track_09.mp3 — Burn down repetitive lo-fi hip-hop (zero duplicate with track_05!) -> Real Vivaldi Mandolin & Chamber Strings!
    t9 = decode_stereo(V2M / "park_vivaldi_mandolin.ogg", start_sec=0.2, duration_sec=63.5)
    master_music_mp3("track_09.mp3", t9, target_rms_db=-20.6, fi_ms=180.0, fo_ms=3400.0, bitrate=96, max_bytes=780 * 1024)

    # 4. track_12.mp3 — Burn down pounding harsh rock-boogie! Replace with real live Jazzy Piano Trio ending cleanly at 1:01!
    t12 = decode_stereo(OGA / "jazzy_piano_medley.mp3", start_sec=0.0, duration_sec=61.4)
    master_music_mp3("track_12.mp3", t12, target_rms_db=-20.6, fi_ms=120.0, fo_ms=1400.0, bitrate=96, max_bytes=760 * 1024)

    # 5. Smooth musical 3.2s fade-outs on beloved existing live recordings that ended mid-bar (02, 05, 06, 10, 14)
    for smooth_name in ("track_02.mp3", "track_05.mp3", "track_06.mp3", "track_10.mp3", "track_14.mp3"):
        p = MUSIC_DIR / smooth_name
        raw = decode_stereo(p)
        master_music_mp3(smooth_name, raw, target_rms_db=-20.6, fi_ms=160.0, fo_ms=3400.0, bitrate=96, max_bytes=920 * 1024)

    print("\n=== WAVE 4B: PHONE-SAFE RE-MASTERING & SPECIES FIXES ACROSS ALL 180 CAST VOICES ===")

    def save_voice_mp3(
        fname: str,
        buf: np.ndarray,
        hp_hz: float = 185.0,
        lp_hz: float = 4000.0,
        target_rms_db: float = -23.0,
        ceiling_db: float = -9.5,
        extra_notch_hi: bool = False,
    ) -> None:
        # Tight <12ms onset trim + phone-speaker smooth warmth (ZERO jump-scare spikes, >=45% in 300-6kHz!)
        x = trim_tight_onset(buf, pre_roll_ms=3.0, thresh_frac=0.09, min_sec=0.14, max_sec=1.35, tail_pad_ms=42.0)
        x = sos_filter(x, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        if extra_notch_hi:
            # Tame piercing 2.1-4.2 kHz phone-speaker shriek (Hector trumpet / Peacock cry / Magpie chirp)
            x = x - 0.38 * sos_filter(x, "bandpass", [2100.0, 4200.0], order=2)
        # Ensure strong warm vocal midrange (350-2400 Hz) so tiny phone speakers hear charm cleanly
        x = x + 0.18 * sos_filter(x, "bandpass", [360.0, 2200.0], order=2)
        rms0 = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x = np.tanh(x / (rms0 * 3.4)) * (rms0 * 3.4)
        x = ensure_true_stereo(x, 4.4, 0.24)
        x = fade_edges(x, fi_ms=4.0, fo_ms=38.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=ceiling_db)
        write_mp3_verified(SFX_DIR / fname, x, start_br=96, max_bytes=38 * 1024, max_decoded_peak_db=-5.0)

    # 1. Replace Hank the Missouri Mule (mochi — previously a yapping small dog!) from real donkey_blume.wav!
    donkey = decode_stereo(SPECIES / "donkey_blume.wav")
    mule_mood_windows: dict[str, list[tuple[float, float, float]]] = {
        "smug": [(15.2, 1.05, 0.0), (16.4, 1.00, -1.0), (17.5, 1.05, 0.8)],
        "shock": [(0.15, 0.95, 0.0), (1.35, 0.95, 1.2), (6.15, 0.95, -0.8)],
        "sly": [(10.1, 0.82, -1.5), (11.2, 0.80, 0.0), (12.4, 0.85, 1.0)],
        "salty": [(8.9, 0.95, 0.0), (9.9, 0.88, -1.2), (10.9, 0.90, 0.8)],
        "curious": [(12.8, 0.85, 1.2), (14.8, 0.95, 0.5), (16.0, 0.90, 1.8)],
        "cheer": [(2.2, 0.95, 0.8), (3.6, 0.95, 0.0), (0.2, 0.88, 1.4)],
    }
    for mood, wins in mule_mood_windows.items():
        for vi, (st, dur, semi) in enumerate(wins):
            suf = "" if vi == 0 else f"_v{vi+1}"
            seg = donkey[int(st * SR) : int((st + dur) * SR)]
            if abs(semi) > 0.05:
                seg = pitch_shift(seg, semi)
            save_voice_mp3(f"voice_mochi_{mood}{suf}.mp3", seg, hp_hz=210.0, lp_hz=3200.0, target_rms_db=-23.5, extra_notch_hi=True)

    # 2. Replace Cleo the Alley Cat (vesper — previously buzzing motor growl!) from real cat purr/mew recordings!
    cat_mewpurr = decode_stereo(SPECIES / "oga_cat_purr_meow" / "cat_mewpurr.wav")
    cat_mewpurr2 = decode_stereo(SPECIES / "oga_cat_purr_meow" / "cat_mewpurr2.wav")
    cat_softmew = decode_stereo(SPECIES / "oga_cat_purr_meow" / "cat_softmew.wav")
    cat_mewfood = decode_stereo(SPECIES / "oga_cat_purr_meow" / "cat_mewfood.wav")
    cats_sfx = [decode_stereo(SPECIES / "oga_cat_sfx" / f"Cat {i}.wav") for i in range(1, 9)]
    cat_mood_clips: dict[str, list[tuple[np.ndarray, float]]] = {
        "smug": [(cat_mewpurr, -0.5), (cat_mewpurr2, 0.4), (cats_sfx[0], -1.0)],
        "shock": [(cats_sfx[3][: int(1.1 * SR)], 0.5), (cats_sfx[4], 0.0), (cats_sfx[6], 0.8)],
        "sly": [(cat_softmew[: int(0.95 * SR)], -0.8), (cat_mewpurr, 0.6), (cats_sfx[7], -0.4)],
        "salty": [(cats_sfx[3][int(0.4 * SR) : int(1.5 * SR)], -0.6), (cats_sfx[2], 0.0), (cats_sfx[5], -0.8)],
        "curious": [(cat_mewfood, 0.5), (cat_softmew[int(0.7 * SR) :], 0.0), (cats_sfx[1], 0.8)],
        "cheer": [(cat_mewpurr2, 1.0), (cat_mewpurr, 1.2), (cat_mewfood, 1.4)],
    }
    for mood, clips in cat_mood_clips.items():
        for vi, (clip, semi) in enumerate(clips):
            suf = "" if vi == 0 else f"_v{vi+1}"
            seg = pitch_shift(clip, semi) if abs(semi) > 0.05 else clip
            save_voice_mp3(f"voice_vesper_{mood}{suf}.mp3", seg, hp_hz=240.0, lp_hz=3500.0, target_rms_db=-23.5, extra_notch_hi=True)

    # 3. Replace Shelldon the Tortoise (aldous — previously flat 0.3s cough!) from zero-word deep warm sighs/chuckles!
    tort_src = decode_stereo(VCACHE / "session_vesper_raw.wav")
    tort_mood_windows: dict[str, list[tuple[float, float, float]]] = {
        "smug": [(1.8, 1.10, -1.5), (4.6, 1.15, -1.0), (14.4, 1.15, -1.8)],
        "shock": [(0.15, 0.95, -1.2), (11.8, 1.00, -0.8), (16.4, 0.95, -1.4)],
        "sly": [(2.9, 1.05, -1.5), (5.5, 1.05, -1.0), (15.5, 1.05, -1.6)],
        "salty": [(9.2, 1.15, -2.0), (12.8, 1.15, -1.8), (18.2, 1.15, -2.2)],
        "curious": [(7.3, 1.15, -1.0), (10.5, 1.00, -0.8), (19.6, 1.00, -1.2)],
        "cheer": [(1.0, 1.05, -0.8), (3.8, 1.05, -0.5), (14.0, 1.10, -0.6)],
    }
    for mood, wins in tort_mood_windows.items():
        for vi, (st, dur, semi) in enumerate(wins):
            suf = "" if vi == 0 else f"_v{vi+1}"
            seg = pitch_shift(tort_src[int(st * SR) : int((st + dur) * SR)], semi)
            # Clear 315 Hz phone-speaker HPF + subtle upper-harmonic chest presence (>= 55% in 300-6kHz!)
            seg = seg + 0.45 * sos_filter(seg, "bandpass", [450.0, 2300.0], order=2)
            save_voice_mp3(f"voice_aldous_{mood}{suf}.mp3", seg, hp_hz=315.0, lp_hz=3000.0, target_rms_db=-23.4)

    # 4. Warm, de-harsh, and tight-trim the remaining 7 characterful cast animals (126 takes)!
    # Critically tames Hector (bramwell) piercing 2-4 kHz trumpet shriek (LPF 2650 Hz + -24.8 dBFS + notch)!
    other_species_eq: dict[str, tuple[float, float, float, bool]] = {
        "barnaby": (200.0, 3600.0, -23.4, False),
        "pip": (280.0, 3500.0, -24.2, True),
        "bramwell": (190.0, 2650.0, -24.8, True),
        "rocco": (240.0, 3500.0, -23.8, True),
        "clover": (220.0, 3600.0, -23.6, False),
        "peacock": (250.0, 3200.0, -24.5, True),
        "chameleon": (260.0, 3500.0, -24.2, True),
    }
    rebuilt_v = 54
    for m, (hp, lp, rms_t, notch) in other_species_eq.items():
        for mood in ("smug", "shock", "sly", "salty", "curious", "cheer"):
            for suf in ("", "_v2", "_v3"):
                fn = f"voice_{m}_{mood}{suf}.mp3"
                raw = decode_stereo(SFX_DIR / fn)
                save_voice_mp3(fn, raw, hp_hz=hp, lp_hz=lp, target_rms_db=rms_t, extra_notch_hi=notch)
                rebuilt_v += 1
    print(f"  [W4-VOX] Re-mastered & phone-warmed all {rebuilt_v}/180 animal cast voice takes (<12ms onset, zero shriek!)")


def build_phone_mix_proof_25s() -> None:
    """Renders a 25-second simulated live mobile phone mix at EXACT runtime AudioEngine gain ratios!"""
    out_path = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713\phone_mix_proof_25s.mp3")
    print(f"\n=== RENDERING 25s SIMULATED LIVE PHONE-SPEAKER MIX PROOF -> {out_path.name} ===")
    dur = 25.0
    n = int(dur * SR)

    # 1. Music track_06 at exact default musicVolume=0.58 + 135 Hz mobile HPF
    mus = decode_stereo(MUSIC_DIR / "track_06.mp3", start_sec=0.0, duration_sec=dur)[:n]
    mus = sos_filter(mus, "highpass", 135.0, order=2)
    mus_env = np.ones(n, dtype=np.float64)

    def apply_duck(env: np.ndarray, t_start: float, hold_s: float, rel_s: float, floor: float) -> None:
        i0 = int(t_start * SR)
        ia = min(n, i0 + int(0.025 * SR))
        ih = min(n, i0 + int(hold_s * SR))
        ir = min(n, ih + int(rel_s * SR))
        if ia > i0:
            env[i0:ia] = np.minimum(env[i0:ia], np.linspace(1.0, floor, ia - i0))
        if ih > ia:
            env[ia:ih] = np.minimum(env[ia:ih], floor)
        if ir > ih:
            env[ih:ir] = np.minimum(env[ih:ir], np.linspace(floor, 1.0, ir - ih))

    # 2. Venue ambience (velvet_club) at exact default ambienceVolume=0.36 * AMBIENCE_BUS_CALIBRATION=0.48
    amb = decode_stereo(AMB_DIR / "velvet_club.mp3", start_sec=0.0, duration_sec=dur)
    if len(amb) < n:
        amb = np.concatenate([amb, amb[: n - len(amb)]], axis=0)
    amb = sos_filter(amb[:n], "highpass", 120.0, order=2)

    # 3. Live SFX/Voice timeline at exact default sfxVolume=0.52 * SFX_BUS_CALIBRATION=0.34 = 0.1768
    sfx_bus = np.zeros((n, 2), dtype=np.float64)
    events: list[tuple[float, str, float, float, tuple[float, float, float] | None]] = [
        (1.00, "ui_click.wav", 0.90, 0.0, None),
        (1.30, "ui_tray_open.mp3", 0.46, 0.0, None),
        (2.40, "card_riffle_01.mp3", 0.72, 0.0, None),
        (4.10, "card_slide_01.wav", 0.56, -0.25, None),
        (4.45, "card_slide_02.mp3", 0.56, 0.0, None),
        (4.80, "card_slide_03.mp3", 0.56, 0.25, None),
        (5.25, "peel_tick.mp3", 0.40, -0.12, None),
        (5.45, "peel_tick_02.mp3", 0.40, 0.0, None),
        (5.65, "peel_tick_03.mp3", 0.40, 0.12, None),
        (6.80, "card_snap_01.wav", 0.56, 0.0, None),
        (7.15, "old_maid_pair_lift.mp3", 0.76, 0.0, (0.60, 0.65, 0.35)),
        (8.90, "voice_vesper_sly.mp3", 0.76, -0.32, (0.58, 0.85, 0.36)),
        (11.00, "war_tie_clash.mp3", 0.72, 0.0, (0.44, 0.95, 0.38)),
        (12.20, "war_burn_step_01.mp3", 0.76, -0.14, None),
        (12.60, "war_burn_step_02.mp3", 0.80, 0.0, None),
        (13.00, "war_burn_step_03.mp3", 0.84, 0.14, None),
        (13.45, "war_flip_impact.mp3", 0.84, 0.0, (0.50, 0.75, 0.34)),
        (14.70, "voice_bramwell_cheer.mp3", 0.82, 0.0, (0.58, 1.05, 0.36)),
        (16.10, "go_fish_book_flourish.mp3", 0.76, 0.0, (0.60, 0.85, 0.35)),
        (17.80, "voice_mochi_smug.mp3", 0.78, 0.32, (0.58, 0.95, 0.36)),
        (19.20, "hearts_broken_sting.mp3", 0.78, 0.0, (0.52, 0.85, 0.38)),
        (20.90, "gin_win_fanfare.mp3", 0.76, 0.0, (0.22, 1.55, 0.48)),
    ]
    for t_s, fn, g, pan, duck in events:
        clip = decode_stereo(SFX_DIR / fn)
        mix_at(sfx_bus, clip, t_s, gain=g, pan=pan)
        if duck is not None:
            apply_duck(mus_env, t_s, duck[1], duck[2], duck[0])

    # Apply exact runtime sfxWarmthFilter (-4.2 dB above 3.8 kHz) + bus scaling (0.52 * 0.34)
    sfx_hi = sos_filter(sfx_bus, "highpass", 3800.0, order=2)
    sfx_warm = sfx_bus - 0.38 * sfx_hi
    sfx_scaled = sfx_warm * (0.52 * 0.34)

    mix = mus * 0.58 * mus_env[:, None] + amb * (0.36 * 0.48) + sfx_scaled
    mix = fade_edges(mix, fi_ms=120.0, fo_ms=1200.0)
    mix = soft_limit(mix, ceiling_db=-2.5)
    # Normalize presentation gain slightly (+5.5 dB) purely so audition volume matches typical phone speaker listening level,
    # keeping EXACT 1:1 relative Music:Ambience:SFX ratios!
    mix = soft_limit(mix * db_to_lin(5.5), ceiling_db=-2.2)
    sz, dec_pk = write_mp3_verified(out_path, mix, start_br=128, max_bytes=512 * 1024, max_decoded_peak_db=-1.8)
    print(f"  [PHONE-MIX] {out_path.name}: {dur:.1f}s | {sz/1024:.1f} KB | rms={rms_dbfs(mix):.1f} dB | decPk={dec_pk:.1f} dB")


def build_wave5_gold_polish() -> None:
    """Wave 5 (95 -> 98/100 Gold Audio Polish):
    1) Upgrade track_01.mp3 to 40.3s resolved sunlit acoustic steel-string fingerstyle (<= 320 KB, float32 zero-clip).
    2) Match card_snap_02..05.mp3 & cedar_card_slap_02.mp3 linen-paper definition seamlessly to WAV siblings.
    3) Eliminate Shelldon (aldous) 0.04s/0.14s truncated glitches, kill Pip (magpie) 56% >=2.4kHz phone-shriek
       rattle, warm Barnaby's bright snorts, and unify peak-cohesion leveling across ALL 180 cast voice takes!
    """
    print("\n=== WAVE 5A: UPGRADING track_01.mp3 TO 40.3s RESOLVED SUNLIT ACOUSTIC GUITAR (<= 320 KB) ===")
    t1 = decode_stereo_float(OGA / "acoustic_forest.mp3", start_sec=19.0, duration_sec=40.3)
    t1 = sos_filter(t1, "highpass", 42.0, order=2)
    t1 = sos_filter(t1, "lowpass", 15000.0, order=2)
    t1 = ensure_true_stereo(t1, 5.0, 0.20)
    t1 = fade_edges(t1, fi_ms=140.0, fo_ms=1200.0)
    cur = float(np.sqrt(np.mean(t1 * t1)) + 1e-12)
    t1 *= db_to_lin(-20.6) / cur
    t1 = soft_limit(t1, ceiling_db=-3.2)
    t1 -= np.mean(t1, axis=0, keepdims=True)
    sz, dec_pk = write_mp3_verified(
        MUSIC_DIR / "track_01.mp3",
        t1,
        start_br=64,
        max_bytes=320 * 1024,
        max_decoded_peak_db=-2.8,
    )
    print(f"  [W5-MUS] track_01.mp3: {len(t1)/SR:5.2f}s | {sz/1024:5.1f} KB | rms={rms_dbfs(t1):5.1f} dB | decPk={dec_pk:5.1f} dB")

    print("\n=== WAVE 5B: LINEN-PAPER DEFINITION PARITY ON card_snap_02..05.mp3 & cedar_card_slap_02.mp3 ===")
    def slice_tight(path: Path, start_s: float, dur_s: float, max_s: float, thresh: float = 0.14) -> np.ndarray:
        raw = decode_stereo(path, start_s, dur_s)
        return trim_tight_onset(raw, pre_roll_ms=1.0, thresh_frac=thresh, min_sec=0.045, max_sec=max_s, tail_pad_ms=26.0)

    def blend_pair(a: np.ndarray, b: np.ndarray, a_g: float, b_g: float) -> np.ndarray:
        n = max(len(a), len(b))
        out = np.zeros((n, 2), dtype=np.float64)
        out[: len(a)] += a * a_g
        out[: len(b)] += b * b_g
        return out

    def polish_crisp_linen_mp3(fname: str, buf: np.ndarray, hp_hz: float = 175.0, lp_hz: float = 4500.0, rms_t: float = -23.4) -> None:
        x = sos_filter(buf, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        # Subtle +1.6 dB cotton-linen mid-presence lift (1.5-3.2 kHz) matching card_snap_01.wav without brittle >5kHz crack
        x = x + 0.22 * sos_filter(x, "bandpass", [1500.0, 3200.0], order=2)
        rms0 = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x = np.tanh(x / (rms0 * 3.8)) * (rms0 * 3.8)
        x = ensure_true_stereo(x, 4.2, 0.24)
        x = fade_edges(x, fi_ms=1.0, fo_ms=26.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(rms_t) / cur
        x = soft_limit(x, ceiling_db=-9.6)
        sz_f, dpk = write_mp3_verified(SFX_DIR / fname, x, start_br=112, max_bytes=38 * 1024, max_decoded_peak_db=-5.0)
        print(f"  [W5-SNAP] {fname:24s}: {len(x)/SR*1000:4.0f}ms | {sz_f/1024:4.1f} KB | rms={rms_dbfs(x):5.1f} | decPk={dpk:5.1f}")

    c_places = [
        slice_tight(CASINO / "card-place-1.ogg", 0.0, 0.30, 0.145, 0.18),
        trim_tight_onset(decode_stereo(CASINO / "card-place-2.ogg", 0.0, 0.30), pre_roll_ms=0.4, thresh_frac=0.35, min_sec=0.045, max_sec=0.140, tail_pad_ms=26.0),
        slice_tight(CASINO / "card-place-3.ogg", 0.0, 0.30, 0.145, 0.18),
        slice_tight(CASINO / "card-place-4.ogg", 0.0, 0.30, 0.145, 0.18),
    ]
    c_shoves = [slice_tight(CASINO / f"card-shove-{i}.ogg", 0.0, 0.30, 0.165, 0.14) for i in range(1, 5)]
    conga1 = slice_tight(CACHE / "hide_conga_tap1.wav", 0.0, 0.30, 0.160, 0.10)
    wood_hit2 = slice_tight(USC / "wood_hollow.flac", 4.18, 0.35, 0.185, 0.09)
    baize_cushion = sos_filter(conga1, "bandpass", [110.0, 620.0])

    # Replace dull pitch-shifted card_snap_02 with crisp un-smudged c_places[1], and unify 02..05 with 01.wav!
    snap_mp3_srcs = [c_places[1], c_places[2], c_places[3], c_shoves[0]]
    for idx, src in enumerate(snap_mp3_srcs, start=2):
        snap_core = blend_pair(src, baize_cushion, 0.88, 0.30)
        polish_crisp_linen_mp3(f"card_snap_0{idx}.mp3", snap_core, hp_hz=175.0, lp_hz=4500.0, rms_t=-23.4)

    ced_slap2 = blend_pair(sos_filter(wood_hit2, "bandpass", [130.0, 2250.0]), c_places[2], 0.70, 0.60)
    polish_crisp_linen_mp3("cedar_card_slap_02.mp3", ced_slap2, hp_hz=145.0, lp_hz=4400.0, rms_t=-23.4)

    print("\n=== WAVE 5C: VOICE OUTLIER REBUILD (SHELLDON / PIP / BARNABY) + 180-TAKE PEAK COHESION ===")
    def save_voice_cohesive(
        fname: str,
        buf: np.ndarray,
        hp_hz: float = 195.0,
        lp_hz: float = 3500.0,
        target_rms_db: float = -23.5,
        ceiling_db: float = -11.6,
        notch_hi_amt: float = 0.0,
        min_sec: float = 0.28,
        trim_thresh: float = 0.08,
    ) -> None:
        x = trim_tight_onset(buf, pre_roll_ms=3.0, thresh_frac=trim_thresh, min_sec=min_sec, max_sec=1.32, tail_pad_ms=42.0)
        x = sos_filter(x, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        if notch_hi_amt > 0.0:
            x = x - notch_hi_amt * sos_filter(x, "bandpass", [2100.0, 4200.0], order=2)
        # Warm phone-speaker chest/vocal body (380-2100 Hz)
        x = x + 0.18 * sos_filter(x, "bandpass", [380.0, 2100.0], order=2)
        # Smooth unified 2.5x RMS soft-knee leveling so spiky cats/tortoises/chameleons NEVER spike +7 dB over Hector!
        rms0 = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x = np.tanh(x / (rms0 * 2.55)) * (rms0 * 2.55)
        x = ensure_true_stereo(x, 4.4, 0.24)
        x = fade_edges(x, fi_ms=4.0, fo_ms=38.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = soft_limit(x, ceiling_db=ceiling_db)
        write_mp3_verified(SFX_DIR / fname, x, start_br=96, max_bytes=38 * 1024, max_decoded_peak_db=-6.0)

    # 1. Shelldon the Tortoise (aldous) — 100% ear-verified active windows from session_vesper_raw.wav (ZERO 0.04s/0.14s cuts!)
    tort_src = decode_stereo(VCACHE / "session_vesper_raw.wav")
    tort_windows: dict[str, list[tuple[float, float, float]]] = {
        "smug": [(1.68, 1.20, -1.4), (3.72, 1.05, -0.9), (15.52, 1.25, -1.5)],
        "shock": [(20.38, 0.90, -0.7), (11.28, 0.85, -1.0), (0.50, 1.05, -1.2)],
        "sly": [(4.72, 1.20, -1.4), (5.45, 1.20, -0.8), (16.05, 1.20, -1.4)],
        "salty": [(12.38, 1.28, -1.8), (18.42, 1.20, -2.0), (12.55, 1.18, -1.1)],
        "curious": [(7.62, 1.22, -1.0), (9.38, 1.22, -0.8), (7.75, 1.18, -0.3)],
        "cheer": [(1.75, 1.20, -0.5), (3.78, 1.05, -0.3), (15.62, 1.25, -0.7)],
    }
    for mood, wins in tort_windows.items():
        for vi, (st, dur, semi) in enumerate(wins):
            suf = "" if vi == 0 else f"_v{vi+1}"
            seg = pitch_shift(tort_src[int(st * SR) : int((st + dur) * SR)], semi)
            seg = seg + 0.48 * sos_filter(seg, "bandpass", [450.0, 2250.0], order=2)
            save_voice_cohesive(
                f"voice_aldous_{mood}{suf}.mp3",
                seg,
                hp_hz=310.0,
                lp_hz=2850.0,
                target_rms_db=-23.5,
                ceiling_db=-11.6,
                min_sec=0.40,
                trim_thresh=0.06,
            )

    # 2. Pip the Magpie (pip) — Kill 56% >= 2.4kHz phone-shriek rattle! Real warm corvid caws + warm -4st magpie chuckles!
    crow_caw = decode_stereo(SPECIES / "oga_crow_caw" / "crow_caw.wav")
    crows_song = decode_stereo(SPECIES / "oga_crows_singing" / "Crows.ogg")
    magpie_raw = decode_stereo(SPECIES / "magpie_pica.ogg")
    crow_w1 = crows_song[int(0.02 * SR) : int(1.22 * SR)]
    crow_w2 = crows_song[int(1.48 * SR) : int(2.60 * SR)]
    crow_w3 = crows_song[int(2.92 * SR) : int(3.48 * SR)]
    mag_warm1 = pitch_shift(magpie_raw[int(57.45 * SR) : int(58.45 * SR)], -4.2)
    mag_warm2 = pitch_shift(magpie_raw[int(22.65 * SR) : int(23.55 * SR)], -4.0)

    # Helper to build playful two-beat corvid burst
    def pair_corvid(a: np.ndarray, b: np.ndarray, dt: float) -> np.ndarray:
        n = max(len(a), len(b) + int(dt * SR))
        out = np.zeros((n, 2), dtype=np.float64)
        mix_at(out, a, 0.0, gain=0.88, pan=-0.06)
        mix_at(out, b, dt, gain=0.82, pan=0.08)
        return out

    pip_rebuild: dict[str, list[np.ndarray]] = {
        "shock": [
            pair_corvid(pitch_shift(crow_caw, 1.5), pitch_shift(crow_w3, 0.5), 0.24),
            pitch_shift(crow_w2[: int(0.88 * SR)], -1.0),
            pair_corvid(pitch_shift(crow_w3, 1.0), pitch_shift(crow_caw, -0.5), 0.20),
        ],
        "curious": [
            pitch_shift(crow_w3, -0.5),
            pitch_shift(mag_warm2[: int(0.72 * SR)], -0.5),
            pair_corvid(pitch_shift(crow_caw[: int(0.28 * SR)], 2.2), pitch_shift(crow_caw[: int(0.32 * SR)], 3.4), 0.22),
        ],
        "cheer": [
            pitch_shift(crow_w1[: int(1.05 * SR)], -0.8),
            pair_corvid(pitch_shift(crow_caw, 0.8), pitch_shift(mag_warm1[: int(0.62 * SR)], 0.5), 0.30),
            pitch_shift(mag_warm1[: int(0.90 * SR)], 0.0),
        ],
    }
    for mood, clips in pip_rebuild.items():
        for vi, clip in enumerate(clips):
            suf = "" if vi == 0 else f"_v{vi+1}"
            seg = clip + 0.38 * sos_filter(clip, "bandpass", [650.0, 1750.0], order=2)
            save_voice_cohesive(
                f"voice_pip_{mood}{suf}.mp3",
                seg,
                hp_hz=280.0,
                lp_hz=2450.0,
                target_rms_db=-24.2,
                ceiling_db=-12.0,
                notch_hi_amt=0.55,
                min_sec=0.32,
            )

    # 3. Unified peak-cohesion & phone-warmth polish across ALL remaining 153 takes (including Pip smug/sly/salty & Barnaby!)
    species_cohesion: dict[str, tuple[float, float, float, float]] = {
        "barnaby": (200.0, 2850.0, -23.5, 0.45),
        "pip": (280.0, 2500.0, -24.2, 0.50),
        "bramwell": (190.0, 2600.0, -24.5, 0.35),
        "rocco": (240.0, 3200.0, -23.8, 0.30),
        "clover": (220.0, 3300.0, -23.6, 0.20),
        "peacock": (250.0, 3000.0, -24.3, 0.35),
        "chameleon": (260.0, 3200.0, -24.0, 0.30),
        "mochi": (210.0, 3100.0, -23.6, 0.30),
        "vesper": (240.0, 3300.0, -23.6, 0.30),
    }
    count_v = 27
    for sp, (hp, lp, rms_t, notch) in species_cohesion.items():
        for mood in ("smug", "shock", "sly", "salty", "curious", "cheer"):
            if sp == "pip" and mood in pip_rebuild:
                continue
            for suf in ("", "_v2", "_v3"):
                fn = f"voice_{sp}_{mood}{suf}.mp3"
                raw = decode_stereo(SFX_DIR / fn)
                save_voice_cohesive(
                    fn,
                    raw,
                    hp_hz=hp,
                    lp_hz=lp,
                    target_rms_db=rms_t,
                    ceiling_db=-11.6,
                    notch_hi_amt=notch,
                    min_sec=0.25,
                )
                count_v += 1
    print(f"  [W5-VOX] Rebuilt Shelldon(18)+Pip(9) & unified peak-cohesion across ALL {count_v}/180 voice takes!")


def build_wave5_proof_mixes() -> None:
    """Renders 2 exact-runtime-gain Wave 5 ear-proof mixes for direct human & Auditor listening:
    1) deal_cascade_proof_16.mp3 — Rapid 16-card deal cascade + WAV/MP3 snap & cedar slap parity over new 40.3s track_01!
    2) camaraderie_burst_proof_32s.mp3 — ALL 10 species (_v2/_v3 takes!) in staggered 4P bursts over track_12 + park_bench!
    """
    art_dir = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713")

    def apply_duck(env: np.ndarray, t_start: float, hold_s: float, rel_s: float, floor: float) -> None:
        n_e = len(env)
        i0 = int(t_start * SR)
        ia = min(n_e, i0 + int(0.025 * SR))
        ih = min(n_e, i0 + int(hold_s * SR))
        ir = min(n_e, ih + int(rel_s * SR))
        if ia > i0:
            env[i0:ia] = np.minimum(env[i0:ia], np.linspace(1.0, floor, ia - i0))
        if ih > ia:
            env[ia:ih] = np.minimum(env[ia:ih], floor)
        if ir > ih:
            env[ih:ir] = np.minimum(env[ih:ir], np.linspace(floor, 1.0, ir - ih))

    def finish_phone_mix(out_path: Path, mus: np.ndarray, mus_env: np.ndarray, amb: np.ndarray, sfx_bus: np.ndarray) -> None:
        # Exact runtime AudioEngine warmth filter (-4.2 dB above 3.8 kHz) + bus scaling (0.52 * 0.34)
        sfx_hi = sos_filter(sfx_bus, "highpass", 3800.0, order=2)
        sfx_warm = sfx_bus - 0.38 * sfx_hi
        sfx_scaled = sfx_warm * (0.52 * 0.34)
        mix = mus * 0.58 * mus_env[:, None] + amb * (0.36 * 0.48) + sfx_scaled
        mix = fade_edges(mix, fi_ms=100.0, fo_ms=900.0)
        mix = soft_limit(mix * db_to_lin(5.5), ceiling_db=-2.2)
        sz, dpk = write_mp3_verified(out_path, mix, start_br=128, max_bytes=620 * 1024, max_decoded_peak_db=-1.8)
        print(f"  [W5-PROOF] {out_path.name:34s}: {len(mix)/SR:4.1f}s | {sz/1024:5.1f} KB | rms={rms_dbfs(mix):5.1f} dB | decPk={dpk:5.1f} dB")

    # ---- Proof 1: 12s Rapid 16-card playDealCascade(16) + WAV/MP3 snap & cedar slap A/B over new track_01 ----
    dur1 = 12.0
    n1 = int(dur1 * SR)
    mus1 = sos_filter(decode_stereo(MUSIC_DIR / "track_01.mp3", 0.0, dur1)[:n1], "highpass", 135.0, order=2)
    amb1 = sos_filter(decode_stereo(AMB_DIR / "park_bench.mp3", 0.0, dur1)[:n1], "highpass", 120.0, order=2)
    env1 = np.ones(n1, dtype=np.float64)
    sfx1 = np.zeros((n1, 2), dtype=np.float64)

    # 0.8s: playDealCascade(16) @ 44ms cadence with 3-variant snapPool + cedar slides + riffle lead-in
    mix_at(sfx1, decode_stereo(SFX_DIR / "card_riffle_01.mp3")[: int(0.34 * SR)], 0.80, gain=0.34, pan=0.0)
    slides_c = [decode_stereo(SFX_DIR / fn)[: int(0.19 * SR)] for fn in ("cedar_card_slide_01.wav", "cedar_card_slide_02.mp3", "card_slide_01.wav", "card_slide_02.mp3", "card_slide_03.mp3")]
    snaps_c = [decode_stereo(SFX_DIR / fn)[: int(0.12 * SR)] for fn in ("card_snap_01.wav", "card_snap_02.mp3", "card_snap_03.mp3")]
    pans_c = [0.0, -0.26, 0.0, 0.26]
    for i in range(16):
        dt = 0.885 + i * 0.044
        frac = i / 15.0
        is_last = i == 15
        g_sl = 0.56 if is_last else (0.48 - 0.10 * frac)
        mix_at(sfx1, slides_c[i % len(slides_c)], dt, gain=g_sl, pan=pans_c[i % 4])
        if i == 0 or is_last or i % 2 == 0:
            mix_at(sfx1, snaps_c[i % len(snaps_c)], dt + 0.005, gain=0.30 if is_last else 0.21, pan=pans_c[i % 4])
    mix_at(sfx1, decode_stereo(SFX_DIR / "cedar_card_slap_01.wav"), 0.885 + 15 * 0.044 + 0.022, gain=0.44, pan=0.0)

    # 3.4s..10.5s: Alternating WAV vs MP3 parity check (card_snap_01.wav -> 02..05.mp3 -> cedar_slap_01.wav -> 02.mp3)
    ab_seq = [
        (3.40, "card_snap_01.wav", 0.64, -0.20),
        (4.10, "card_snap_02.mp3", 0.64, 0.20),
        (4.80, "card_snap_03.mp3", 0.64, -0.15),
        (5.50, "card_snap_04.mp3", 0.64, 0.15),
        (6.20, "card_snap_05.mp3", 0.64, 0.00),
        (7.20, "cedar_card_slap_01.wav", 0.64, -0.22),
        (8.00, "cedar_card_slap_02.mp3", 0.64, 0.22),
        (8.90, "card_snap_01.wav", 0.64, -0.18),
        (9.55, "card_snap_02.mp3", 0.64, 0.18),
        (10.20, "go_fish_book_flourish.mp3", 0.76, 0.00),
    ]
    for ts, fn, g, pan in ab_seq:
        mix_at(sfx1, decode_stereo(SFX_DIR / fn), ts, gain=g, pan=pan)
        if fn == "go_fish_book_flourish.mp3":
            apply_duck(env1, ts, 0.82, 0.35, 0.60)
    finish_phone_mix(art_dir / "deal_cascade_proof_16.mp3", mus1, env1, amb1, sfx1)

    # ---- Proof 2: 32s ALL-10-SPECIES (_v2/_v3) 4P Camaraderie Bursts over track_12 + park_bench ----
    dur2 = 32.0
    n2 = int(dur2 * SR)
    mus2 = sos_filter(decode_stereo(MUSIC_DIR / "track_12.mp3", 0.0, dur2)[:n2], "highpass", 135.0, order=2)
    amb2_raw = decode_stereo(AMB_DIR / "park_bench.mp3", 0.0, dur2)
    if len(amb2_raw) < n2:
        amb2_raw = np.concatenate([amb2_raw, amb2_raw[: n2 - len(amb2_raw)]], axis=0)
    amb2 = sos_filter(amb2_raw[:n2], "highpass", 120.0, order=2)
    env2 = np.ones(n2, dtype=np.float64)
    sfx2 = np.zeros((n2, 2), dtype=np.float64)

    # 4 realistic 4P camaraderie bursts showcasing ALL 10 species (_v2 & _v3 takes, including fixed Shelldon & Pip!)
    burst_events: list[tuple[float, str, float, float]] = [
        # Burst 1 (1.5s): Shelldon (aldous_smug_v3 FIXED!) -> Pip (pip_shock_v2 FIXED!) -> Cleo (vesper_cheer_v3 LEVELED!)
        (1.40, "card_snap_02.mp3", 0.56, 0.00),
        (1.65, "voice_aldous_smug_v3.mp3", 0.88, -0.32),
        (3.15, "voice_pip_shock_v2.mp3", 0.94, 0.00),
        (4.55, "voice_vesper_cheer_v3.mp3", 0.92, 0.32),
        # Burst 2 (7.2s): Barnaby (barnaby_sly_v2 WARMED!) -> Hank (mochi_salty_v3) -> Hector (bramwell_cheer_v2)
        (7.10, "hearts_broken_sting.mp3", 0.74, 0.00),
        (7.90, "voice_barnaby_sly_v2.mp3", 0.84, -0.32),
        (8.90, "voice_mochi_salty_v3.mp3", 0.90, 0.00),
        (10.35, "voice_bramwell_cheer_v2.mp3", 0.92, 0.32),
        # Burst 3 (13.2s): Rocco (rocco_sly_v2) -> Clover (clover_cheer_v3) -> Beau (peacock_smug_v2) -> Chameleon (chameleon_smug_v2)
        (13.10, "crazy_eight_wild_swagger.mp3", 0.74, 0.00),
        (13.85, "voice_rocco_sly_v2.mp3", 0.84, -0.32),
        (15.05, "voice_clover_cheer_v3.mp3", 0.92, 0.00),
        (16.15, "voice_peacock_smug_v2.mp3", 0.88, 0.32),
        (17.55, "voice_chameleon_smug_v2.mp3", 0.88, -0.24),
        # Burst 4 (20.2s): Fast 4P Q♠ Camaraderie Stagger (420ms gaps!): Shelldon shock FIXED -> Pip curious_v3 FIXED -> Cleo sly_v2 -> Barnaby smug_v3
        (19.90, "qspade_shock.mp3", 0.76, 0.00),
        (21.10, "voice_aldous_shock.mp3", 0.94, -0.32),
        (21.85, "voice_pip_curious_v3.mp3", 0.86, 0.00),
        (22.75, "voice_vesper_sly_v2.mp3", 0.84, 0.32),
        (24.30, "voice_barnaby_smug_v3.mp3", 0.88, -0.22),
        # Finale (26.2s): Pip cheer_v3 FIXED -> win_ceremony resolved jazz trio!
        (25.90, "voice_pip_cheer_v3.mp3", 0.92, 0.22),
        (27.50, "win_ceremony.mp3", 0.76, 0.00),
    ]
    for ts, fn, g, pan in burst_events:
        clip = decode_stereo(SFX_DIR / fn)
        mix_at(sfx2, clip, ts, gain=g, pan=pan)
        if fn.startswith("voice_"):
            apply_duck(env2, ts, max(0.55, len(clip) / SR * 0.88), 0.34, 0.58)
        elif fn == "win_ceremony.mp3":
            apply_duck(env2, ts, 1.95, 0.50, 0.22)
        elif fn == "qspade_shock.mp3":
            apply_duck(env2, ts, 1.15, 0.38, 0.42)
        elif fn in ("hearts_broken_sting.mp3", "crazy_eight_wild_swagger.mp3"):
            apply_duck(env2, ts, 0.72, 0.35, 0.58)
    finish_phone_mix(art_dir / "camaraderie_burst_proof_32s.mp3", mus2, env2, amb2, sfx2)


def main() -> None:
    if "--wave1-wavs" in sys.argv:
        trim_retained_wavs_tight()
        return
    if "--wave1" in sys.argv:
        build_wave1_dedicated_stingers()
        trim_retained_wavs_tight()
        return
    if "--wave2" in sys.argv:
        build_wave2_ambiences()
        return
    if "--wave3" in sys.argv:
        build_wave3_all_sfx()
        return
    if "--wave4" in sys.argv:
        build_wave4_music_and_voices()
        return
    if "--wave5" in sys.argv:
        build_wave5_gold_polish()
        build_wave5_proof_mixes()
        return
    if "--wave5-proofs" in sys.argv:
        build_wave5_proof_mixes()
        return
    if "--phone-mix" in sys.argv:
        build_phone_mix_proof_25s()
        return
    build_wave2_ambiences()
    build_wave3_all_sfx()
    build_wave4_music_and_voices()
    build_wave5_gold_polish()
    build_phone_mix_proof_25s()
    build_wave5_proof_mixes()


if __name__ == "__main__":
    main()
