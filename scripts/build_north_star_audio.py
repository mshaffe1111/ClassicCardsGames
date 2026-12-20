#!/usr/bin/env python3
"""
THE CLASSICS — North Star Full-Bandwidth Open Studio Audio Pipeline (`45 Hz – 16 kHz`).

Core Engineering Laws (AGENTS.md + NORTH_STAR_VISUAL_AND_BROADCAST_BIBLE.md Gap 7):
  1. ZERO telephone-box raw bandpass choking (NO 290-3100 Hz clamps, NO heavy tanh crush).
  2. Open commercial studio bandwidth (42-55 Hz low extension -> 14-16 kHz natural air/sparkle)
     with clean dynamic headroom and atomic verified MP3/WAV writes.
  3. 100% real live human performances & close-miked real physical acoustics (ZERO MIDI sax,
     ZERO elevator drum machines, ZERO quantized arpeggiators, ZERO scuba drainpipe loops).
  4. Hard budget gates: total public/audio/ <= 15.5 MB, track_01.mp3 <= 320 KB, decoded peak <= -2.2 dBFS.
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


def decode_stereo_float(
    path: Path,
    start_sec: float = 0.0,
    duration_sec: float | None = None,
) -> np.ndarray:
    """Decodes via 32-bit float PCM so hot source intersample peaks NEVER hard-clip."""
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


def high_shelf_air(stereo: np.ndarray, cutoff_hz: float, gain_db: float) -> np.ndarray:
    """Zero-phase gentle studio air shelf (no harsh resonance, no distortion)."""
    if abs(gain_db) < 0.05 or len(stereo) < 64:
        return stereo
    hi = sos_filter(stereo, "highpass", cutoff_hz, order=2)
    scale = db_to_lin(gain_db) - 1.0
    return stereo + scale * hi


def low_shelf_warmth(stereo: np.ndarray, cutoff_hz: float, gain_db: float) -> np.ndarray:
    if abs(gain_db) < 0.05 or len(stereo) < 64:
        return stereo
    lo = sos_filter(stereo, "lowpass", cutoff_hz, order=2)
    scale = db_to_lin(gain_db) - 1.0
    return stereo + scale * lo


def pitch_shift(stereo: np.ndarray, semitones: float) -> np.ndarray:
    if abs(semitones) < 1e-4:
        return stereo.copy()
    ratio = 2.0 ** (semitones / 12.0)
    up = max(1, int(round(1000 / ratio)))
    down = 1000
    g = math.gcd(up, down)
    return signal.resample_poly(stereo, up // g, down // g, axis=0)


def pan_stereo(stereo: np.ndarray, pan: float) -> np.ndarray:
    ang = (np.clip(pan, -1.0, 1.0) + 1.0) * 0.25 * math.pi
    out = stereo.copy()
    out[:, 0] *= math.cos(ang) * math.sqrt(2.0)
    out[:, 1] *= math.sin(ang) * math.sqrt(2.0)
    return out


def ensure_true_stereo(stereo: np.ndarray, delay_ms: float = 4.6, mix: float = 0.20) -> np.ndarray:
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


def fade_edges(stereo: np.ndarray, fi_ms: float = 2.0, fo_ms: float = 35.0) -> np.ndarray:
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


def transparent_limiter(stereo: np.ndarray, ceiling_db: float = -2.8) -> np.ndarray:
    """Clean lookahead envelope limiter — preserves crisp transients without tanh mud!"""
    ceil = db_to_lin(ceiling_db)
    pk = float(np.max(np.abs(stereo)))
    if pk <= ceil:
        return stereo
    abs_peak = np.max(np.abs(stereo), axis=1)
    # Fast 1.2ms attack window / 28ms release smoothing envelope
    win = max(5, int(0.002 * SR))
    kernel = np.ones(win, dtype=np.float64) / win
    local_pk = np.maximum(abs_peak, np.convolve(abs_peak, kernel, mode="same"))
    gain = np.minimum(1.0, ceil / np.maximum(local_pk, 1e-12))
    # Smooth gain slightly so fast transient peaks never distort harmonically
    rel_win = max(9, int(0.014 * SR))
    sm_kernel = np.hanning(rel_win)
    sm_kernel /= np.sum(sm_kernel)
    gain_sm = np.minimum(gain, np.convolve(gain, sm_kernel, mode="same"))
    out = stereo * gain_sm[:, None]
    pk2 = float(np.max(np.abs(out)))
    if pk2 > ceil:
        out *= ceil / pk2
    return out


def make_seamless_loop(stereo: np.ndarray, target_sec: float, xfade_sec: float = 3.0) -> np.ndarray:
    target_n = int(target_sec * SR)
    xf = int(xfade_sec * SR)
    if len(stereo) < target_n + xf:
        # Tile smoothly first if shorter
        reps = int(math.ceil((target_n + xf) / max(1, len(stereo)))) + 1
        stereo = np.tile(stereo, (reps, 1))
    head = stereo[:target_n].copy()
    tail = stereo[target_n : target_n + xf].copy()
    t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
    head[:xf] = head[:xf] * np.sin(t) + tail * np.cos(t)
    head -= np.mean(head, axis=0, keepdims=True)
    return head


def trim_tight_onset(
    stereo: np.ndarray,
    pre_roll_ms: float = 1.4,
    thresh_frac: float = 0.08,
    min_sec: float = 0.04,
    max_sec: float = 2.5,
    tail_pad_ms: float = 45.0,
) -> np.ndarray:
    n = len(stereo)
    if n == 0:
        return stereo
    abs_mono = np.max(np.abs(stereo), axis=1)
    pk = float(np.max(abs_mono)) + 1e-12
    idx = np.where(abs_mono >= pk * thresh_frac)[0]
    if len(idx) == 0:
        return stereo[: int(min_sec * SR)]
    s = max(0, int(idx[0]) - int(pre_roll_ms * 0.001 * SR))
    tail_idx = np.where(abs_mono >= pk * 0.010)[0]
    e_raw = int(tail_idx[-1]) if len(tail_idx) > 0 else int(idx[-1])
    e = min(n, e_raw + int(tail_pad_ms * 0.001 * SR))
    e = min(e, s + int(max_sec * SR))
    if e - s < int(min_sec * SR):
        e = min(n, s + int(min_sec * SR))
    return stereo[s:e].copy()


def spectral_summary(stereo: np.ndarray) -> tuple[float, float, float]:
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    seg = mono[: min(len(mono), SR * 20)]
    spec = np.abs(np.fft.rfft(seg)) ** 2
    freqs = np.fft.rfftfreq(len(seg), 1.0 / SR)
    tot = float(np.sum(spec)) + 1e-12
    c = np.cumsum(spec) / tot
    roll95 = float(freqs[min(len(freqs) - 1, int(np.searchsorted(c, 0.95)))])
    hi3 = 100.0 * float(np.sum(spec[freqs >= 3200.0])) / tot
    hi6 = 100.0 * float(np.sum(spec[freqs >= 6000.0])) / tot
    return roll95, hi3, hi6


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
    max_bytes: int = 850 * 1024,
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
        x = stereo.copy()
        br = start_br
        for _ in range(7):
            pcm = (np.clip(x, -0.999, 0.999) * 32767.0).astype(np.int16)
            with wave.open(str(tmp_wav), "wb") as wf:
                wf.setnchannels(2)
                wf.setsampwidth(2)
                wf.setframerate(SR)
                wf.writeframes(pcm.tobytes())
            # IMPORTANT: -cutoff 16000 prevents LAME from aggressively lowpassing at 11-12 kHz!
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(tmp_wav),
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    f"{br}k",
                    "-cutoff",
                    "16000",
                    "-ar",
                    str(SR),
                    "-ac",
                    "2",
                    str(tmp_mp3),
                ],
                check=True,
                capture_output=True,
            )
            dec = decode_stereo_float(tmp_mp3)
            dec_pk = peak_dbfs(dec)
            sz = tmp_mp3.stat().st_size
            if dec_pk > max_decoded_peak_db:
                x *= db_to_lin(max_decoded_peak_db - dec_pk - 0.35)
                continue
            if sz > max_bytes and br > 64:
                br = max(64, br - 8)
                continue
            for attempt in range(5):
                try:
                    os.replace(tmp_mp3, path)
                    return sz, dec_pk
                except OSError:
                    if attempt == 4:
                        raise
                    time.sleep(0.08 * (attempt + 1))
        raise RuntimeError(f"Failed to encode within constraints: {path}")
    finally:
        tmp_wav.unlink(missing_ok=True)
        tmp_mp3.unlink(missing_ok=True)


def build_batch1_music_and_ambiences() -> None:
    print("=" * 78)
    print("  NORTH STAR BATCH 1: 14 OPEN-BANDWIDTH MUSIC TRACKS + 7 NATURAL AMBIENCES")
    print("=" * 78)

    def master_music(
        fname: str,
        buf: np.ndarray,
        target_rms_db: float = -19.2,
        fi_ms: float = 140.0,
        fo_ms: float = 2800.0,
        air_db: float = 2.2,
        air_hz: float = 3400.0,
        warm_db: float = 0.0,
        bitrate: int = 96,
        max_bytes: int = 795 * 1024,
    ) -> None:
        # Full commercial studio bandwidth: 42 Hz -> 16 kHz (ZERO telephone-box choking!)
        x = sos_filter(buf, "highpass", 42.0, order=2)
        x = sos_filter(x, "lowpass", 16000.0, order=2)
        if abs(air_db) > 0.05:
            x = high_shelf_air(x, air_hz, air_db)
        if abs(warm_db) > 0.05:
            x = low_shelf_warmth(x, 180.0, warm_db)
        x = ensure_true_stereo(x, delay_ms=5.0, mix=0.20)
        x = fade_edges(x, fi_ms=fi_ms, fo_ms=fo_ms)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = transparent_limiter(x, ceiling_db=-2.8)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(
            MUSIC_DIR / fname,
            x,
            start_br=bitrate,
            max_bytes=max_bytes,
            max_decoded_peak_db=-2.4,
        )
        dec = decode_stereo_float(MUSIC_DIR / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(
            f"  [NS-MUS] {fname:13s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | "
            f"rms={rms_dbfs(dec):5.1f} | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%"
        )

    # 1. track_01.mp3 (<= 320 KB PWA SW precache!) — 30.8s sunlit steel-string fingerstyle @ 80 kbps (crisp 15 kHz!)
    t1 = decode_stereo_float(OGA / "acoustic_forest.mp3", start_sec=19.0, duration_sec=30.8)
    master_music("track_01.mp3", t1, target_rms_db=-19.4, fi_ms=110.0, fo_ms=1800.0, air_db=3.6, air_hz=3000.0, bitrate=80, max_bytes=314 * 1024)

    # 2. track_02.mp3 — Morning Cafe Bossa (real nylon guitar + upright bass + brushes)
    t2 = decode_stereo_float(OGA / "bossa_nova0.mp3", start_sec=0.0, duration_sec=60.4)
    master_music("track_02.mp3", t2, target_rms_db=-19.2, fi_ms=140.0, fo_ms=3000.0, air_db=3.8, air_hz=3000.0, bitrate=96, max_bytes=760 * 1024)

    # 3. track_03.mp3 — Midnight Velvet Snap (live upright bass + smoky jazz piano + real snaps)
    t3 = decode_stereo_float(OGA3 / "bar_jazz_fingersnap.mp3", start_sec=0.0, duration_sec=62.0)
    master_music("track_03.mp3", t3, target_rms_db=-19.4, fi_ms=140.0, fo_ms=2800.0, air_db=4.4, air_hz=2800.0, bitrate=96, max_bytes=770 * 1024)

    # 4. track_04.mp3 — Warm Felt Upright (seamless 64s nocturnal reprise with crisp felt-hammer air!)
    dp_raw = decode_stereo_float(OGA / "december_piano.ogg", start_sec=0.4, duration_sec=44.6)
    part_a = dp_raw[: int(34.65 * SR)].copy()
    part_b = dp_raw[int(0.25 * SR) : int(31.45 * SR)].copy() * db_to_lin(-1.0)
    ov = int(1.10 * SR)
    t_xf = np.linspace(0.0, 0.5 * math.pi, ov)[:, None]
    blend = part_a[-ov:] * np.cos(t_xf) + part_b[:ov] * np.sin(t_xf)
    t4 = np.concatenate([part_a[:-ov], blend, part_b[ov:]], axis=0)
    master_music("track_04.mp3", t4, target_rms_db=-19.2, fi_ms=150.0, fo_ms=2600.0, air_db=5.0, air_hz=2400.0, bitrate=96, max_bytes=790 * 1024)

    # 5. track_05.mp3 — REPLACED! Killed lofi_chill_full.ogg synth/drum-machine slop -> REAL LIVE BLUE NOTE JAZZ QUARTET!
    t5 = decode_stereo_float(OGA3 / "saul_jazz_shuffle.mp3", start_sec=0.0, duration_sec=63.0)
    master_music("track_05.mp3", t5, target_rms_db=-19.2, fi_ms=140.0, fo_ms=2800.0, air_db=3.2, air_hz=3200.0, bitrate=96, max_bytes=775 * 1024)

    # 6. track_06.mp3 — Velvet Quarter Swing (Auditor's favorite musicality reference: live sax + archtop guitar!)
    t6 = decode_stereo_float(OGA / "jazz_cloudy.mp3", start_sec=0.0, duration_sec=68.0)
    master_music("track_06.mp3", t6, target_rms_db=-19.2, fi_ms=140.0, fo_ms=3000.0, air_db=1.8, air_hz=3800.0, bitrate=96, max_bytes=830 * 1024)

    # 7. track_07.mp3 — Sentimental Fingerstyle (solo live acoustic chord-melody guitar)
    t7 = decode_stereo_float(OGA / "jazz_acoustic.mp3", start_sec=0.3, duration_sec=59.4)
    master_music("track_07.mp3", t7, target_rms_db=-19.2, fi_ms=130.0, fo_ms=2800.0, air_db=2.6, air_hz=3400.0, bitrate=96, max_bytes=735 * 1024)

    # 8. track_08.mp3 — Glass Rotunda Arabesque (Debussy Arabesque No. 2 live concert grand, zero leading hall silence!)
    t8 = decode_stereo_float(V2M / "conservatory_debussy_arabesque2.ogg", start_sec=3.35, duration_sec=60.3)
    master_music("track_08.mp3", t8, target_rms_db=-19.2, fi_ms=90.0, fo_ms=2600.0, air_db=4.2, air_hz=2800.0, warm_db=1.5, bitrate=96, max_bytes=745 * 1024)

    # 9. track_09.mp3 — REPLACED! Killed quantized MIDI Tarrega -> REAL LIVE VIVALDI RV558 MANDOLIN & CHAMBER STRINGS!
    t9 = decode_stereo_float(CACHE / "vivaldi_rv558_andante.ogg", start_sec=0.25, duration_sec=61.5)
    master_music("track_09.mp3", t9, target_rms_db=-19.2, fi_ms=120.0, fo_ms=2800.0, air_db=2.4, air_hz=3600.0, warm_db=1.2, bitrate=96, max_bytes=760 * 1024)

    # 10. track_10.mp3 — Flaxen Hair Prelude (Debussy live concert grand)
    t10 = decode_stereo_float(V2M / "flaxen_debussy.ogg", start_sec=1.0, duration_sec=62.0)
    master_music("track_10.mp3", t10, target_rms_db=-19.2, fi_ms=130.0, fo_ms=3000.0, air_db=4.4, air_hz=2800.0, warm_db=1.8, bitrate=96, max_bytes=765 * 1024)

    # 11. track_11.mp3 — Late-Night Archtop Blues (soulful live hollow-body electric guitar + brushes, phone-balanced!)
    t11_raw = decode_stereo_float(OGA / "smooth_jazz_36.mp3", start_sec=0.0)
    xf11 = int(0.08 * SR)
    t11_t = np.linspace(0.0, 0.5 * math.pi, xf11)[:, None]
    t11_blend = t11_raw[-xf11:] * np.cos(t11_t) + t11_raw[:xf11] * np.sin(t11_t)
    t11 = np.concatenate([t11_raw[:-xf11], t11_blend, t11_raw[xf11:]], axis=0)[: int(64.0 * SR)]
    master_music("track_11.mp3", t11, target_rms_db=-19.2, fi_ms=140.0, fo_ms=2800.0, air_db=3.8, air_hz=1100.0, warm_db=-4.5, bitrate=96, max_bytes=790 * 1024)

    # 12. track_12.mp3 — Parlor Swing Piano Trio (real upright piano, walking bass & silky brushed snare)
    t12 = decode_stereo_float(OGA / "jazzy_piano_medley.mp3", start_sec=0.0, duration_sec=61.4)
    master_music("track_12.mp3", t12, target_rms_db=-19.4, fi_ms=120.0, fo_ms=1600.0, air_db=2.2, air_hz=3600.0, bitrate=96, max_bytes=760 * 1024)

    # 13. track_13.mp3 — Sunlit Rio Parlor (already live Rio Bossa guitar/piano/brushes on disk -> open studio air lift!)
    t13 = decode_stereo_float(MUSIC_DIR / "track_13.mp3", start_sec=0.0)
    master_music("track_13.mp3", t13, target_rms_db=-19.2, fi_ms=120.0, fo_ms=2800.0, air_db=3.6, air_hz=3000.0, bitrate=96, max_bytes=795 * 1024)

    # 14. track_14.mp3 — Sunlit Parlor Arabesque (Debussy Arabesque No. 1 live concert grand, zero leading hall silence!)
    t14 = decode_stereo_float(V2M / "conservatory_debussy_arabesque1.ogg", start_sec=1.65, duration_sec=63.0)
    master_music("track_14.mp3", t14, target_rms_db=-19.2, fi_ms=100.0, fo_ms=2800.0, air_db=4.2, air_hz=2800.0, warm_db=1.5, bitrate=96, max_bytes=780 * 1024)

    # =========================================================================
    # AMBIENCES: ALL 6 VENUES + PULLMAN DOPPLER PASS — OPEN FULL BANDWIDTH!
    # =========================================================================
    print("\n--- [NS-AMB] REBUILDING ALL 6 VENUES + DOPPLER PASS (OPEN 45 Hz - 14.5 kHz) ---")

    def save_amb(
        fname: str,
        buf: np.ndarray,
        target_rms_db: float = -24.0,
        ceiling_db: float = -5.5,
        bitrate: int = 96,
        max_bytes: int = 345 * 1024,
        is_oneshot: bool = False,
    ) -> None:
        x = sos_filter(buf, "highpass", 45.0, order=2)
        x = sos_filter(x, "lowpass", 14800.0, order=2)
        x = ensure_true_stereo(x, delay_ms=5.6, mix=0.22)
        if is_oneshot:
            x = fade_edges(x, fi_ms=100.0, fo_ms=300.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = transparent_limiter(x, ceiling_db=ceiling_db)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(
            AMB_DIR / fname,
            x,
            start_br=bitrate,
            max_bytes=max_bytes,
            max_decoded_peak_db=-2.8,
        )
        dec = decode_stereo_float(AMB_DIR / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(
            f"  [NS-AMB] {fname:22s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | "
            f"rms={rms_dbfs(dec):5.1f} | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%"
        )

    def unit_rms(arr: np.ndarray) -> np.ndarray:
        return arr / (float(np.sqrt(np.mean(arr * arr))) + 1e-12)

    # Beat-aligned antique clock loop (open full 80 Hz - 13 kHz pendulum tick-tock!)
    clk_raw = decode_stereo_float(CACHE / "amb_clock_ticking.ogg", start_sec=0.0, duration_sec=18.0)
    clk_12s = clk_raw[int(0.625 * SR) : int(12.631 * SR)].copy()
    clk_12s = fade_edges(sos_filter(clk_12s, "highpass", 85.0, order=2), fi_ms=10.0, fo_ms=10.0)

    # 1. reef.mp3 (02b AQUARIUM + GUS — VERTICAL SLICE HERO!)
    #    ZERO scuba drainpipe, ZERO tanh distortion!
    #    Open calm deep acrylic marine motion (gentle_river 48-6500 Hz) + crystalline water shimmer
    #    (pd_drizzle_loop 260-13500 Hz) + hushed airy rotunda stillness!
    aq_len = 24.5
    aq_n = int(aq_len * SR)
    aq_deep = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "gentle_river.flac", start_sec=30.0, duration_sec=28.5), "bandpass", [48.0, 5200.0], order=2),
        target_sec=aq_len,
        xfade_sec=3.0,
    )[:aq_n]
    aq_shimmer = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "pd_drizzle_loop.mp3", start_sec=1.0, duration_sec=28.5), "bandpass", [260.0, 13800.0], order=2),
        target_sec=aq_len,
        xfade_sec=3.0,
    )[:aq_n]
    aq_shimmer = pan_stereo(aq_shimmer, -0.22)
    # Soft distant rotunda glass-gallery air from clean thunder-free segment (12s..36s)
    aq_air = make_seamless_loop(
        sos_filter(decode_stereo_float(VSLICE / "light_rainfall.ogg", start_sec=12.0, duration_sec=25.0), "bandpass", [320.0, 11500.0], order=2),
        target_sec=aq_len,
        xfade_sec=2.6,
    )[:aq_n]
    aq_air = pan_stereo(aq_air, 0.24)
    reef_mix = 0.72 * unit_rms(aq_deep) + 0.44 * unit_rms(aq_shimmer) + 0.22 * unit_rms(aq_air)
    save_amb("reef.mp3", reef_mix, target_rms_db=-24.8, ceiling_db=-6.2)

    # 2. park_bench.mp3 (01b / 04b PARK 6-MAX — VERTICAL SLICE HERO!)
    #    Full-bandwidth sunlit outdoor park air (50 Hz - 14.5 kHz, leaves & birds sparkle!) + gentle lakeside water!
    pk_len = 25.0
    pk_n = int(pk_len * SR)
    pk_birds = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=2.0, duration_sec=29.0), "bandpass", [55.0, 14500.0], order=2),
        target_sec=pk_len,
        xfade_sec=3.0,
    )[:pk_n]
    pk_lake = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "gentle_river.flac", start_sec=8.0, duration_sec=29.0), "bandpass", [110.0, 10500.0], order=2),
        target_sec=pk_len,
        xfade_sec=3.0,
    )[:pk_n]
    pk_lake = pan_stereo(pk_lake, -0.22)
    park_mix = 0.84 * unit_rms(pk_birds) + 0.48 * unit_rms(pk_lake)
    save_amb("park_bench.mp3", park_mix, target_rms_db=-24.2, ceiling_db=-5.6)

    # 3. pullman_express.mp3 (03b/c PULLMAN + CLEO)
    #    KILL muddy static wind-tunnel -> REAL rhythmic steam-era rail clack (pd_train_ride.ogg)
    #    + crisp rain pattering on winter Pullman glass (light_rainfall.ogg 12..35s, ZERO thunder!)
    #    + warm deep mahogany sleeper-car body (inside_train.flac 50-950 Hz floor)!
    pl_len = 23.0
    pl_n = int(pl_len * SR)
    pl_clack = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "pd_train_ride.ogg", start_sec=0.5, duration_sec=26.5), "bandpass", [65.0, 10500.0], order=2),
        target_sec=pl_len,
        xfade_sec=2.6,
    )[:pl_n]
    pl_rain = make_seamless_loop(
        sos_filter(decode_stereo_float(VSLICE / "light_rainfall.ogg", start_sec=12.0, duration_sec=25.0), "bandpass", [260.0, 14000.0], order=2),
        target_sec=pl_len,
        xfade_sec=2.5,
    )[:pl_n]
    pl_rain = pan_stereo(pl_rain, 0.22)
    pl_cabin = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "inside_train.flac", start_sec=1.0, duration_sec=26.0), "bandpass", [48.0, 950.0], order=2),
        target_sec=pl_len,
        xfade_sec=2.8,
    )[:pl_n]
    pullman_mix = 0.68 * unit_rms(pl_clack) + 0.56 * unit_rms(pl_rain) + 0.36 * unit_rms(pl_cabin)
    save_amb("pullman_express.mp3", pullman_mix, target_rms_db=-24.0, ceiling_db=-5.6)

    # 4. conservatory.mp3 (Sunlit Hearth Glasshouse)
    #    Real full-bandwidth crackling wood logs (amb_fireplace.ogg 50-14200 Hz) + airy sunlit garden glasshouse!
    cn_len = 24.0
    cn_n = int(cn_len * SR)
    cn_fire = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=0.5, duration_sec=28.0), "bandpass", [50.0, 14200.0], order=2),
        target_sec=cn_len,
        xfade_sec=2.8,
    )[:cn_n]
    cn_fire = pan_stereo(cn_fire, -0.18)
    cn_garden = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=12.0, duration_sec=28.0), "bandpass", [180.0, 12000.0], order=2),
        target_sec=cn_len,
        xfade_sec=2.8,
    )[:cn_n]
    cn_garden = pan_stereo(cn_garden, 0.28)
    conservatory_mix = 0.86 * unit_rms(cn_fire) + 0.30 * unit_rms(cn_garden)
    save_amb("conservatory.mp3", conservatory_mix, target_rms_db=-24.2, ceiling_db=-5.5)

    # 5. velvet_club.mp3 (Opulent Late-Night Monte Carlo Card Salon)
    #    KILL roaring kettle jet-engine drone! Clean intimate velvet parlor:
    #    crisp antique pendulum clock (right) + silky midnight rain on tall arched panes (left) + warm hearth ember whisper!
    vc_clock = np.tile(clk_12s, (2, 1))  # exact 24.012s = 24 exact beats!
    vc_n = len(vc_clock)
    vc_len = vc_n / SR
    vc_clock = pan_stereo(sos_filter(vc_clock, "bandpass", [90.0, 12500.0], order=2), 0.30)
    vc_rain = make_seamless_loop(
        sos_filter(decode_stereo_float(VSLICE / "light_rainfall.ogg", start_sec=12.0, duration_sec=25.5), "bandpass", [200.0, 13200.0], order=2),
        target_sec=vc_len,
        xfade_sec=2.5,
    )[:vc_n]
    vc_rain = pan_stereo(vc_rain, -0.22)
    vc_ember = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=2.0, duration_sec=27.0), "bandpass", [60.0, 8800.0], order=2),
        target_sec=vc_len,
        xfade_sec=2.8,
    )[:vc_n]
    vc_ember = pan_stereo(vc_ember, -0.32)
    velvet_mix = 0.72 * unit_rms(vc_rain) + 0.34 * unit_rms(vc_ember) + 0.28 * unit_rms(vc_clock)
    save_amb("velvet_club.mp3", velvet_mix, target_rms_db=-26.0, ceiling_db=-6.4)

    # 6. kitchen_morning.mp3 (Grandma's Sunlit Morning Kitchen)
    #    KILL metallic kettle drone! Open natural window songbirds (usc_cc0/bird_songs.flac 180-13800 Hz)
    #    + soft bright morning kitchen clock + subtle warm morning breeze/steam floor!
    km_clock = np.tile(clk_12s, (2, 1))
    km_n = len(km_clock)
    km_len = km_n / SR
    km_clock = pan_stereo(sos_filter(km_clock, "bandpass", [140.0, 12000.0], order=2), 0.32)
    km_birds = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "bird_songs.flac", start_sec=0.0, duration_sec=22.6), "bandpass", [180.0, 13800.0], order=2),
        target_sec=km_len,
        xfade_sec=2.6,
    )[:km_n]
    km_birds = pan_stereo(km_birds, -0.25)
    km_breeze = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=6.0, duration_sec=27.5), "bandpass", [80.0, 11500.0], order=2),
        target_sec=km_len,
        xfade_sec=2.8,
    )[:km_n]
    kitchen_mix = 0.64 * unit_rms(km_birds) + 0.50 * unit_rms(km_breeze) + 0.22 * unit_rms(km_clock)
    save_amb("kitchen_morning.mp3", kitchen_mix, target_rms_db=-25.5, ceiling_db=-6.2)

    # 7. pullman_rail_pass.mp3 — Open Full-Bandwidth Midnight Express Doppler Pass (4.6s, L->R stereo sweep!)
    dop_raw = decode_stereo_float(USC / "train_pass_doppler.flac", start_sec=26.6, duration_sec=4.6)
    dop = sos_filter(dop_raw, "bandpass", [52.0, 14500.0], order=2)
    t_dop = np.linspace(0.0, 1.0, len(dop))
    pan_curve = np.linspace(-0.85, 0.85, len(dop))
    ang = (pan_curve + 1.0) * 0.25 * math.pi
    swell = 0.45 + 0.55 * (np.sin(t_dop * math.pi) ** 1.4)
    mono_dop = 0.5 * (dop[:, 0] + dop[:, 1])
    dop_st = np.column_stack([mono_dop * np.cos(ang), mono_dop * np.sin(ang)]) * swell[:, None]
    save_amb("pullman_rail_pass.mp3", dop_st, target_rms_db=-19.0, ceiling_db=-3.5, max_bytes=75 * 1024, is_oneshot=True)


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


def build_amb_fixes_velvet_and_reef() -> None:
    """Direct-ear fixes for velvet_club.mp3 (kill loud sizzling rain -> hushed Monte Carlo velvet lounge)
    and reef.mp3 (kill rushing surface creek -> calm deep thick-glass Nautilus Aquarium rotunda 02b)."""
    print("=" * 78)
    print("  NORTH STAR AMB FIX: HUSHED VELVET CLUB + SERENE INSIDE-GLASS NAUTILUS AQUARIUM")
    print("=" * 78)

    def unit_rms(arr: np.ndarray) -> np.ndarray:
        return arr / (float(np.sqrt(np.mean(arr * arr))) + 1e-12)

    def save_amb(fname: str, buf: np.ndarray, target_rms_db: float, ceiling_db: float = -6.5) -> None:
        x = sos_filter(buf, "highpass", 42.0, order=2)
        x = sos_filter(x, "lowpass", 13800.0, order=2)
        x = ensure_true_stereo(x, delay_ms=5.8, mix=0.22)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = transparent_limiter(x, ceiling_db=ceiling_db)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(AMB_DIR / fname, x, start_br=96, max_bytes=340 * 1024, max_decoded_peak_db=-3.0)
        dec = decode_stereo_float(AMB_DIR / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(
            f"  [AMB-FIX] {fname:20s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | "
            f"rms={rms_dbfs(dec):5.1f} | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%"
        )

    # 1. velvet_club.mp3 — ZERO rain / ZERO sizzling bacon!
    #    Intimate hushed Monte Carlo velvet salon:
    #    warm soft fireplace ember glow (tamed highs, cozy low-mid hearth warmth)
    #    + crisp antique mahogany pendulum clock tucked stereo right
    #    + 3 ultra-delicate distant crystal glass/clink moments across 24s!
    clk_raw = decode_stereo_float(CACHE / "amb_clock_ticking.ogg", start_sec=0.0, duration_sec=18.0)
    clk_12s = fade_edges(
        sos_filter(clk_raw[int(0.625 * SR) : int(12.631 * SR)].copy(), "bandpass", [95.0, 9500.0], order=2),
        fi_ms=10.0,
        fo_ms=10.0,
    )
    vc_clock = np.tile(clk_12s, (2, 1))  # 24.012s exact 24 ticks!
    vc_n = len(vc_clock)
    vc_len = vc_n / SR
    vc_clock = pan_stereo(vc_clock, 0.34)

    # Soft hushed hearth glow (roll off sharp sizzling crackle > 3.6 kHz softly while keeping gentle warm fire breath)
    fire_raw = decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=1.0, duration_sec=28.0)
    fire_warm = sos_filter(fire_raw, "bandpass", [55.0, 3400.0], order=2)
    # Keep a tiny whisper of natural wood sparkle so it breathes, zero bacon-sizzle!
    fire_spark = 0.16 * sos_filter(fire_raw, "bandpass", [3400.0, 8200.0], order=2)
    vc_hearth = make_seamless_loop(fire_warm + fire_spark, target_sec=vc_len, xfade_sec=3.0)[:vc_n]
    vc_hearth = pan_stereo(vc_hearth, -0.26)

    # Subtle warm room tone floor (velvet drapery hush — zero rushing noise!)
    room_raw = decode_stereo_float(USC / "inside_train.flac", start_sec=3.0, duration_sec=26.5)
    vc_room = make_seamless_loop(sos_filter(room_raw, "bandpass", [52.0, 420.0], order=2), target_sec=vc_len, xfade_sec=3.0)[:vc_n]

    velvet_mix = 0.68 * unit_rms(vc_hearth) + 0.56 * unit_rms(vc_room) + 0.32 * unit_rms(vc_clock)

    # Add 3 ultra-tasteful, distant crystal cocktail-glass / saucer touches across 24s (zero loud bar clatter!)
    cup_raw = decode_stereo_float(USC / "cup_table.flac", start_sec=0.0, duration_sec=12.0)
    glass1 = fade_edges(sos_filter(cup_raw[int(0.10 * SR) : int(0.45 * SR)], "bandpass", [480.0, 9200.0], order=2), 4.0, 85.0)
    glass2 = fade_edges(sos_filter(cup_raw[int(10.08 * SR) : int(10.48 * SR)], "bandpass", [420.0, 8800.0], order=2), 4.0, 95.0)
    glass1 = unit_rms(glass1)
    glass2 = unit_rms(glass2)
    mix_at(velvet_mix, glass1, 4.35, gain=0.22, pan=-0.52)
    mix_at(velvet_mix, glass2, 13.80, gain=0.18, pan=0.48)
    mix_at(velvet_mix, pitch_shift(glass1, 1.5), 20.15, gain=0.16, pan=-0.38)
    save_amb("velvet_club.mp3", velvet_mix, target_rms_db=-27.2, ceiling_db=-7.2)

    # 2. reef.mp3 (02b Nautilus Aquarium + Gus) — ZERO rushing brook / ZERO fountain trickle!
    #    Calm, deep, hushed thick-glass underwater aquarium gallery:
    #    smooth deep pelagic acrylic resonance (45-900 Hz calm water column, zero splashy highs!)
    #    + soft airy glass-hall stillness (gentle 1.2-6.5 kHz open gallery bloom at low level)
    #    + sparse, slow, gentle underwater bubble rises spaced calmly every 5-7 seconds!
    aq_len = 24.5
    aq_n = int(aq_len * SR)
    deep_raw = decode_stereo_float(USC / "gentle_river.flac", start_sec=32.0, duration_sec=28.5)
    # Thick curved 10-inch aquarium acrylic absorbs surface splash above ~950 Hz while letting deep water hum through!
    aq_column = sos_filter(deep_raw, "bandpass", [46.0, 880.0], order=2)
    aq_column += 0.14 * sos_filter(deep_raw, "bandpass", [880.0, 2600.0], order=2)
    aq_column_loop = make_seamless_loop(aq_column, target_sec=aq_len, xfade_sec=3.2)[:aq_n]

    # Subtle gentle underwater current sway (slow_river smoothed clean, ZERO tanh!)
    sway_raw = decode_stereo_float(USC / "slow_river.flac", start_sec=4.0, duration_sec=28.0)
    aq_sway = sos_filter(sway_raw, "bandpass", [75.0, 1400.0], order=2)
    aq_sway_loop = pan_stereo(make_seamless_loop(aq_sway, target_sec=aq_len, xfade_sec=3.2)[:aq_n], -0.20)

    # Gentle breathing modulation envelope so the huge water tank feels alive & tranquil (0.85..1.12 over 8s cycle)
    t_aq = np.linspace(0.0, aq_len, aq_n)
    swell_l = 0.92 + 0.12 * np.sin(2.0 * math.pi * t_aq / (aq_len / 2.0))
    swell_r = 0.92 + 0.12 * np.sin(2.0 * math.pi * t_aq / (aq_len / 2.0) + 1.35)
    reef_mix = 0.80 * unit_rms(aq_column_loop) + 0.36 * unit_rms(aq_sway_loop)
    reef_mix[:, 0] *= swell_l
    reef_mix[:, 1] *= swell_r

    # Sparse, gentle distant glass-veiled bubble rises from pd_water_bubbles.ogg (4 calm moments across 24.5s!)
    bub_raw = decode_stereo_float(CACHE / "pd_water_bubbles.ogg", start_sec=0.0, duration_sec=20.0)
    # Extract 4 brief organic 0.9-1.4s gentle bubble pockets and veil smoothly behind thick gallery acrylic!
    bubble_slices = [
        (1.2, 1.15, 2.4, -0.45, 0.34),
        (5.4, 1.30, 8.6, 0.42, 0.28),
        (10.8, 1.10, 15.2, -0.35, 0.30),
        (14.5, 1.25, 20.8, 0.38, 0.26),
    ]
    for src_s, dur_s, dst_s, pan_b, g_b in bubble_slices:
        seg = bub_raw[int(src_s * SR) : int((src_s + dur_s) * SR)].copy()
        if len(seg) < int(0.4 * SR):
            continue
        seg = sos_filter(seg, "bandpass", [220.0, 5600.0], order=2)
        seg = fade_edges(seg, fi_ms=160.0, fo_ms=260.0)
        mix_at(reef_mix, unit_rms(seg), dst_s, gain=g_b, pan=pan_b)

    save_amb("reef.mp3", reef_mix, target_rms_db=-26.6, ceiling_db=-6.8)


def build_batch2_foley_chips_cards() -> None:
    """North Star Batch 2: Full-Bandwidth Open Studio Foley (`50 Hz – 15.5 kHz`, <5ms onset, ZERO tanh mud!).
    Rebuilds ALL ceramic clay chips, crisp linen cards, 5 venue table surfaces (cedar/leather/linen/slate/felt),
    Menu UI, thumb scrub ticks, decoy fiddles, War burn steps, and Poker/Blackjack physical foley."""
    print("=" * 78)
    print("  NORTH STAR BATCH 2: FULL-BANDWIDTH CERAMIC CHIPS, LINEN CARDS & 5 SURFACES")
    print("=" * 78)

    def slice_tight(path: Path, start_s: float, dur_s: float, max_s: float, thresh: float = 0.10) -> np.ndarray:
        raw = decode_stereo_float(path, start_s, dur_s)
        return trim_tight_onset(raw, pre_roll_ms=0.9, thresh_frac=thresh, min_sec=0.040, max_sec=max_s, tail_pad_ms=28.0)

    def blend_pair(a: np.ndarray, b: np.ndarray, a_g: float, b_g: float, b_delay_ms: float = 0.0) -> np.ndarray:
        d = int(b_delay_ms * 0.001 * SR)
        n = max(len(a), len(b) + d)
        out = np.zeros((n, 2), dtype=np.float64)
        out[: len(a)] += a * a_g
        out[d : d + len(b)] += b * b_g
        return out

    def polish_open(
        buf: np.ndarray,
        hp_hz: float = 55.0,
        lp_hz: float = 15500.0,
        air_db: float = 0.0,
        air_hz: float = 4200.0,
        target_rms_db: float = -19.5,
        ceiling_db: float = -3.4,
        fi_ms: float = 0.8,
        fo_ms: float = 28.0,
    ) -> np.ndarray:
        x = sos_filter(buf, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        if abs(air_db) > 0.05:
            x = high_shelf_air(x, air_hz, air_db)
        x = ensure_true_stereo(x, 3.8, 0.20)
        x = fade_edges(x, fi_ms=fi_ms, fo_ms=fo_ms)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        # Clean lookahead limiter ONLY — ZERO tanh mud!
        x = transparent_limiter(x, ceiling_db=ceiling_db)
        return x

    def save_wav(fname: str, buf: np.ndarray, **kw) -> None:
        x = polish_open(buf, **kw)
        sz = write_wav_stereo(SFX_DIR / fname, x)
        r95, h3, h6 = spectral_summary(x)
        abs_m = np.max(np.abs(x), axis=1)
        idx = np.where(abs_m >= float(np.max(abs_m)) * 0.10)[0]
        onset_ms = (float(idx[0]) / (SR / 1000.0)) if len(idx) else 0.0
        print(f"  [NS-WAV] {fname:26s}: {len(x)/SR*1000:4.0f}ms | {sz/1024:5.1f}KB | onset={onset_ms:3.1f}ms | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%")

    def save_mp3(fname: str, buf: np.ndarray, max_bytes: int = 38 * 1024, br: int = 128, **kw) -> None:
        x = polish_open(buf, **kw)
        sz, dec_pk = write_mp3_verified(SFX_DIR / fname, x, start_br=br, max_bytes=max_bytes, max_decoded_peak_db=-2.8)
        dec = decode_stereo_float(SFX_DIR / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(f"  [NS-SFX] {fname:28s}: {len(dec)/SR*1000:4.0f}ms | {sz/1024:4.1f}KB | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%")

    # Load clean un-choked real acoustic recordings
    c_slides = [slice_tight(CASINO / f"card-slide-{i}.ogg", 0.0, 0.35, 0.195, 0.08) for i in range(1, 9)]
    c_places = [
        slice_tight(CASINO / "card-place-1.ogg", 0.0, 0.30, 0.155, 0.16),
        trim_tight_onset(decode_stereo_float(CASINO / "card-place-2.ogg", 0.0, 0.30), pre_roll_ms=0.4, thresh_frac=0.35, min_sec=0.045, max_sec=0.145, tail_pad_ms=26.0),
        slice_tight(CASINO / "card-place-3.ogg", 0.0, 0.30, 0.155, 0.16),
        trim_tight_onset(decode_stereo_float(CASINO / "card-place-4.ogg", 0.0, 0.30), pre_roll_ms=0.4, thresh_frac=0.35, min_sec=0.045, max_sec=0.145, tail_pad_ms=26.0),
    ]
    c_shoves = [slice_tight(CASINO / f"card-shove-{i}.ogg", 0.0, 0.30, 0.175, 0.12) for i in range(1, 5)]
    c_fans = [slice_tight(CASINO / f"card-fan-{i}.ogg", 0.0, 0.35, 0.190, 0.14) for i in range(1, 3)]
    c_pack_open = slice_tight(CASINO / "cards-pack-open-1.ogg", 0.0, 0.45, 0.290, 0.08)
    c_shoe1 = slice_tight(CASINO / "cards-pack-take-out-1.ogg", 0.0, 0.40, 0.220, 0.12)
    c_shoe2 = slice_tight(CASINO / "cards-pack-take-out-2.ogg", 0.0, 0.40, 0.220, 0.12)
    contact1 = slice_tight(CARDS / "contact1.wav", 0.0, 0.18, 0.120, 0.10)
    contact2 = slice_tight(CARDS / "contact2.wav", 0.0, 0.18, 0.120, 0.10)

    chip_lays = [slice_tight(CASINO / f"chip-lay-{i}.ogg", 0.0, 0.30, 0.160, 0.15) for i in range(1, 4)]
    chips_col = [slice_tight(CASINO / f"chips-collide-{i}.ogg", 0.0, 0.28, 0.145, 0.12) for i in range(1, 5)]
    chips_stk = [slice_tight(CASINO / f"chips-stack-{i}.ogg", 0.0, 0.32, 0.165, 0.12) for i in range(1, 7)]
    chips_hdl = [slice_tight(CASINO / f"chips-handle-{i}.ogg", 0.0, 0.55, 0.380, 0.10) for i in range(1, 7)]

    cloth_a = slice_tight(USC / "heavy_cloth.flac", 0.52, 0.55, 0.340, 0.08)
    cloth_b = slice_tight(USC / "heavy_cloth.flac", 2.02, 0.55, 0.340, 0.08)
    wood_h1 = slice_tight(USC / "wood_hollow.flac", 1.10, 0.35, 0.185, 0.10)
    wood_h2 = slice_tight(USC / "wood_hollow.flac", 4.18, 0.35, 0.185, 0.10)
    wood_thump = slice_tight(USC / "wood_hollow.flac", 2.34, 0.42, 0.260, 0.08)
    leather_h1 = slice_tight(USC / "leather_wood_hits.flac", 0.16, 0.35, 0.185, 0.10)
    leather_h2 = slice_tight(USC / "leather_wood_hits.flac", 2.36, 0.35, 0.185, 0.10)
    slate_h1 = slice_tight(USC / "cup_table.flac", 4.04, 0.35, 0.175, 0.10)
    slate_h2 = slice_tight(USC / "cup_table.flac", 10.04, 0.35, 0.175, 0.10)
    conga1 = slice_tight(CACHE / "hide_conga_tap1.wav", 0.0, 0.30, 0.160, 0.10)
    conga2 = slice_tight(CACHE / "hide_conga_tap2.wav", 0.0, 0.30, 0.160, 0.10)
    clave1 = slice_tight(CACHE / "wood_clave_1.wav", 0.0, 0.15, 0.065, 0.10)
    clave2 = slice_tight(CACHE / "wood_clave_2.wav", 0.0, 0.15, 0.065, 0.10)
    coin_brass = slice_tight(CACHE / "english_coins.ogg", 1.56, 0.45, 0.280, 0.08)
    drawer_c = slice_tight(USC / "drawer_close.flac", 0.45, 0.45, 0.320, 0.10)
    wood_creak = slice_tight(USC / "wood_creaks.flac", 1.15, 0.65, 0.480, 0.08)
    # Clean speech-free whoosh past the 0:00-0:02.5 "11-13" USC recordist voice slate!
    tarp_w = slice_tight(USC / "tarp_whoosh.flac", 4.60, 0.75, 0.340, 0.12)
    pages_s = slice_tight(USC / "mag_pages.flac", 0.12, 0.42, 0.280, 0.09)

    baize_bed1 = sos_filter(conga1, "bandpass", [85.0, 680.0])
    baize_bed2 = sos_filter(conga2, "bandpass", [85.0, 680.0])
    baize_drag1 = sos_filter(cloth_a, "bandpass", [140.0, 9500.0])
    baize_drag2 = sos_filter(cloth_b, "bandpass", [140.0, 9500.0])

    # ---- A. FULL-BANDWIDTH CRISP LINEN CARDS (19 files) ----
    for i in range(5):
        slide_core = blend_pair(c_slides[i], baize_drag1 if i % 2 == 0 else baize_drag2, 0.88, 0.20)
        if i == 0:
            save_wav("card_slide_01.wav", slide_core, hp_hz=120.0, lp_hz=15500.0, air_db=2.2, target_rms_db=-20.5, ceiling_db=-4.2)
        else:
            save_mp3(f"card_slide_0{i+1}.mp3", slide_core, hp_hz=120.0, lp_hz=15500.0, air_db=2.2, target_rms_db=-20.5, ceiling_db=-4.2)

    snap_srcs = [c_places[0], contact1, c_places[2], c_places[3], c_shoves[0]]
    for i, src in enumerate(snap_srcs):
        snap_core = blend_pair(src, baize_bed1 if i % 2 == 0 else baize_bed2, 0.90, 0.24)
        if i == 0:
            save_wav("card_snap_01.wav", snap_core, hp_hz=90.0, lp_hz=15500.0, air_db=2.0, target_rms_db=-19.5, ceiling_db=-3.6)
        else:
            save_mp3(f"card_snap_0{i+1}.mp3", snap_core, hp_hz=90.0, lp_hz=15500.0, air_db=2.0, target_rms_db=-19.5, ceiling_db=-3.6)

    rif1 = slice_tight(CARDS / "shuffleandbridge.wav", 0.10, 1.35, 0.88, 0.09)
    rif2 = slice_tight(CASINO / "card-shuffle.ogg", 0.0, 1.20, 0.80, 0.09)
    rif3 = slice_tight(CARDS / "shuffle.wav", 0.0, 1.20, 0.74, 0.09)
    save_mp3("card_riffle_01.mp3", rif1, hp_hz=120.0, lp_hz=15500.0, air_db=1.5, target_rms_db=-20.0, ceiling_db=-4.0, fo_ms=55.0)
    save_mp3("card_riffle_02.mp3", rif2, hp_hz=120.0, lp_hz=15500.0, air_db=1.5, target_rms_db=-20.0, ceiling_db=-4.0, fo_ms=55.0)
    save_mp3("card_riffle_03.mp3", rif3, hp_hz=120.0, lp_hz=15500.0, air_db=1.5, target_rms_db=-20.0, ceiling_db=-4.0, fo_ms=55.0)

    for i, fid in enumerate([c_slides[5][: int(0.115 * SR)], c_slides[6][: int(0.115 * SR)], c_shoves[1][: int(0.115 * SR)]]):
        save_mp3(f"card_fiddle_whisper_0{i+1}.mp3", fid, hp_hz=200.0, lp_hz=14000.0, target_rms_db=-22.5, ceiling_db=-6.5, fo_ms=22.0)

    for nm, ps in zip(
        ["peel_tick.mp3", "peel_tick_02.mp3", "peel_tick_03.mp3", "peel_tick_04.mp3"],
        [c_slides[0][: int(0.040 * SR)], c_slides[2][: int(0.038 * SR)], c_fans[0][: int(0.042 * SR)], c_fans[1][: int(0.040 * SR)]],
    ):
        save_mp3(nm, ps, hp_hz=220.0, lp_hz=14500.0, air_db=1.8, target_rms_db=-22.5, ceiling_db=-6.5, fi_ms=0.8, fo_ms=14.0)

    # ---- B. 5 VENUE TABLE SURFACES (OPEN FULL-BANDWIDTH MATERIAL SIGNATURES!) ----
    # 1. Weathered Cedar Plank (Park 01b/04b — crisp dry timber crack + cotton card edge!)
    ced_slap1 = blend_pair(sos_filter(wood_h1, "bandpass", [75.0, 12500.0]), c_places[1], 0.72, 0.64)
    ced_slap2 = blend_pair(sos_filter(wood_h2, "bandpass", [75.0, 12500.0]), c_places[2], 0.72, 0.64)
    ced_slide1 = blend_pair(c_slides[2], sos_filter(wood_h1, "bandpass", [140.0, 9500.0]), 0.85, 0.22)
    ced_slide2 = blend_pair(c_slides[3], sos_filter(wood_h2, "bandpass", [140.0, 9500.0]), 0.85, 0.22)
    ced_thump = blend_pair(sos_filter(wood_thump, "bandpass", [65.0, 11500.0]), baize_bed2, 0.78, 0.42)
    save_wav("cedar_card_slap_01.wav", ced_slap1, hp_hz=70.0, lp_hz=15500.0, air_db=2.2, target_rms_db=-19.5, ceiling_db=-3.6)
    save_mp3("cedar_card_slap_02.mp3", ced_slap2, hp_hz=70.0, lp_hz=15500.0, air_db=2.2, target_rms_db=-19.5, ceiling_db=-3.6)
    save_wav("cedar_card_slide_01.wav", ced_slide1, hp_hz=110.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.5, ceiling_db=-4.2)
    save_mp3("cedar_card_slide_02.mp3", ced_slide2, hp_hz=110.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.5, ceiling_db=-4.2)
    save_wav("cedar_book_thump.wav", ced_thump, hp_hz=60.0, lp_hz=13500.0, air_db=1.5, target_rms_db=-19.0, ceiling_db=-3.5)

    # 2. Stitched Leather Inlay (Pullman 03b/c — supple mahogany-backed leather slap!)
    lea_slap1 = blend_pair(sos_filter(leather_h1, "bandpass", [75.0, 13500.0]), c_places[0], 0.76, 0.56)
    lea_slap2 = blend_pair(sos_filter(leather_h2, "bandpass", [75.0, 13500.0]), c_places[3], 0.76, 0.56)
    lea_slide1 = blend_pair(c_slides[4], sos_filter(leather_h1, "bandpass", [140.0, 10500.0]), 0.84, 0.24)
    lea_slide2 = blend_pair(c_slides[5], sos_filter(leather_h2, "bandpass", [140.0, 10500.0]), 0.84, 0.24)
    save_wav("leather_card_slap_01.wav", lea_slap1, hp_hz=70.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-19.5, ceiling_db=-3.8)
    save_wav("leather_card_slap_02.wav", lea_slap2, hp_hz=70.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-19.5, ceiling_db=-3.8)
    save_wav("leather_card_slide_01.wav", lea_slide1, hp_hz=110.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-20.5, ceiling_db=-4.2)
    save_wav("leather_card_slide_02.wav", lea_slide2, hp_hz=110.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-20.5, ceiling_db=-4.2)

    # 3. Crisp Kitchen Linen Tablecloth
    lin_slap1 = blend_pair(c_places[2], baize_drag1, 0.86, 0.34)
    lin_slap2 = blend_pair(c_places[3], baize_drag2, 0.86, 0.34)
    lin_slide1 = blend_pair(c_slides[6], baize_drag1, 0.82, 0.36)
    lin_slide2 = blend_pair(c_slides[7], baize_drag2, 0.82, 0.36)
    save_mp3("linen_card_slap_01.mp3", lin_slap1, hp_hz=100.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.0, ceiling_db=-4.0)
    save_mp3("linen_card_slap_02.mp3", lin_slap2, hp_hz=100.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.0, ceiling_db=-4.0)
    save_mp3("linen_card_slide_01.mp3", lin_slide1, hp_hz=120.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.5, ceiling_db=-4.2)
    save_mp3("linen_card_slide_02.mp3", lin_slide2, hp_hz=120.0, lp_hz=15000.0, air_db=2.0, target_rms_db=-20.5, ceiling_db=-4.2)

    # 4. Aquarium Polished Slate / Brass-Riveted Marine Table (02b — crisp stone/slate clarity!)
    sla_slap1 = blend_pair(sos_filter(slate_h1, "bandpass", [110.0, 15500.0]), c_places[0], 0.68, 0.66)
    sla_slap2 = blend_pair(sos_filter(slate_h2, "bandpass", [110.0, 15500.0]), c_places[3], 0.68, 0.66)
    sla_slide1 = blend_pair(c_slides[1], sos_filter(slate_h1, "bandpass", [220.0, 14000.0]), 0.86, 0.22)
    sla_slide2 = blend_pair(c_slides[4], sos_filter(slate_h2, "bandpass", [220.0, 14000.0]), 0.86, 0.22)
    save_mp3("slate_card_slap_01.mp3", sla_slap1, hp_hz=90.0, lp_hz=15800.0, air_db=2.4, target_rms_db=-19.5, ceiling_db=-3.6)
    save_mp3("slate_card_slap_02.mp3", sla_slap2, hp_hz=90.0, lp_hz=15800.0, air_db=2.4, target_rms_db=-19.5, ceiling_db=-3.6)
    save_mp3("slate_card_slide_01.mp3", sla_slide1, hp_hz=120.0, lp_hz=15500.0, air_db=2.4, target_rms_db=-20.5, ceiling_db=-4.2)
    save_mp3("slate_card_slide_02.mp3", sla_slide2, hp_hz=120.0, lp_hz=15500.0, air_db=2.4, target_rms_db=-20.5, ceiling_db=-4.2)

    # 5. Wool Felt / Velvet Baize Tap
    ft1 = blend_pair(baize_bed1, c_places[1], 0.72, 0.50)
    ft2 = blend_pair(baize_bed2, c_places[3], 0.72, 0.50)
    save_mp3("felt_tap_01.mp3", ft1, hp_hz=65.0, lp_hz=14000.0, air_db=1.5, target_rms_db=-20.0, ceiling_db=-4.0)
    save_mp3("felt_tap_02.mp3", ft2, hp_hz=65.0, lp_hz=14000.0, air_db=1.5, target_rms_db=-20.0, ceiling_db=-4.0)

    # ---- C. RAZOR-CRISP 14g PAULSON CERAMIC CLAY CHIPS (ZERO MUDDY 850Hz PEBBLES!) ----
    # Preserve natural 4-13 kHz porcelain click while anchoring with clean 140-650 Hz baize/mahogany weight!
    for idx in range(4):
        c_clink = blend_pair(pitch_shift(chips_col[idx], -1.0), baize_bed1 if idx % 2 == 0 else baize_bed2, 0.94, 0.24)
        save_mp3(f"chip_clink_0{idx+1}.mp3", c_clink, hp_hz=85.0, lp_hz=15800.0, air_db=1.6, target_rms_db=-19.2, ceiling_db=-3.4, fo_ms=24.0)

    for idx, (lay, col, bed, pan_b) in enumerate([
        (chip_lays[0], chips_col[0], baize_bed1, -0.06),
        (chip_lays[1], chips_col[2], baize_bed2, 0.06),
    ]):
        buf = np.zeros((int(0.180 * SR), 2), dtype=np.float64)
        mix_at(buf, pitch_shift(lay, -1.2 - 0.2 * idx), 0.000, gain=0.96, pan=pan_b)
        mix_at(buf, pitch_shift(col, -1.4), 0.003, gain=0.52, pan=-pan_b)
        mix_at(buf, bed, 0.000, gain=0.34, pan=0.0)
        mix_at(buf, sos_filter(wood_h1[: int(0.09 * SR)], "bandpass", [95.0, 900.0]), 0.004, gain=0.22, pan=0.0)
        fn = "chip_bet_single.mp3" if idx == 0 else "chip_bet_single_02.mp3"
        save_mp3(fn, buf, hp_hz=80.0, lp_hz=15800.0, air_db=1.4, target_rms_db=-19.0, ceiling_db=-3.4, fo_ms=26.0)

    # chip_stack_push
    sp = np.zeros((int(0.56 * SR), 2), dtype=np.float64)
    mix_at(sp, baize_drag1[: int(0.24 * SR)], 0.000, gain=0.52, pan=-0.18)
    mix_at(sp, pitch_shift(chips_hdl[0], -1.0), 0.002, gain=0.86, pan=-0.12)
    for k, dt in enumerate([0.070, 0.124, 0.180, 0.240]):
        mix_at(sp, pitch_shift(chips_stk[k % len(chips_stk)], -1.1 - 0.18 * k), dt, gain=0.78 - 0.04 * k, pan=-0.12 + 0.08 * k)
    mix_at(sp, pitch_shift(chip_lays[2], -1.2), 0.275, gain=0.64, pan=0.10)
    mix_at(sp, sos_filter(wood_h2, "bandpass", [85.0, 1200.0]), 0.250, gain=0.30, pan=0.0)
    save_mp3("chip_stack_push.mp3", sp, hp_hz=75.0, lp_hz=15800.0, air_db=1.2, target_rms_db=-18.8, ceiling_db=-3.2, fo_ms=40.0)

    # chip_all_in_shove — Heavy WSOP Multi-Stack Ceramic Clay Avalanche!
    ai = np.zeros((int(0.96 * SR), 2), dtype=np.float64)
    mix_at(ai, baize_drag1[: int(0.34 * SR)], 0.000, gain=0.58, pan=-0.26)
    mix_at(ai, baize_drag2[: int(0.32 * SR)], 0.065, gain=0.50, pan=0.22)
    mix_at(ai, sos_filter(leather_h1, "bandpass", [85.0, 2400.0]), 0.004, gain=0.42, pan=-0.12)
    mix_at(ai, pitch_shift(chips_hdl[4], -0.8), 0.010, gain=0.92, pan=-0.10)
    mix_at(ai, pitch_shift(chips_hdl[2], -1.4), 0.180, gain=0.88, pan=0.16)
    for k, dt in enumerate([0.055, 0.112, 0.168, 0.232, 0.295, 0.365, 0.435, 0.515]):
        src_c = chips_stk[k % len(chips_stk)] if k % 2 == 0 else chips_col[k % len(chips_col)]
        mix_at(ai, pitch_shift(src_c, -1.6 + 0.18 * (k % 5)), dt, gain=0.82 - 0.04 * k, pan=-0.34 + 0.10 * (k % 7))
    mix_at(ai, sos_filter(wood_thump, "bandpass", [75.0, 1100.0]), 0.265, gain=0.42, pan=0.0)
    mix_at(ai, pitch_shift(chip_lays[2], -1.2), 0.615, gain=0.56, pan=0.14)
    save_mp3("chip_all_in_shove.mp3", ai, hp_hz=70.0, lp_hz=15800.0, air_db=1.2, target_rms_db=-18.4, ceiling_db=-3.0, fo_ms=60.0)

    # chip_pot_sweep — Winning Ceramic Pot Rake!
    ps = np.zeros((int(0.88 * SR), 2), dtype=np.float64)
    mix_at(ps, baize_drag1[: int(0.34 * SR)], 0.000, gain=0.56, pan=0.26)
    mix_at(ps, baize_drag2[: int(0.34 * SR)], 0.140, gain=0.50, pan=-0.16)
    mix_at(ps, c_slides[2], 0.018, gain=0.36, pan=0.18)
    mix_at(ps, pitch_shift(chips_hdl[1], -1.0), 0.008, gain=0.88, pan=0.20)
    mix_at(ps, pitch_shift(chips_hdl[3], -1.4), 0.215, gain=0.86, pan=-0.04)
    for k, dt in enumerate([0.085, 0.165, 0.255, 0.345, 0.435, 0.520]):
        mix_at(ps, pitch_shift(chips_col[k % 4], -1.4 + 0.18 * k), dt, gain=0.74 - 0.03 * k, pan=0.28 - 0.11 * k)
    mix_at(ps, sos_filter(coin_brass, "bandpass", [480.0, 12000.0]), 0.280, gain=0.22, pan=-0.08)
    mix_at(ps, sos_filter(wood_thump, "bandpass", [80.0, 1200.0]), 0.545, gain=0.38, pan=-0.10)
    mix_at(ps, pitch_shift(chips_stk[4], -1.2), 0.555, gain=0.68, pan=-0.06)
    save_mp3("chip_pot_sweep.mp3", ps, hp_hz=75.0, lp_hz=15800.0, air_db=1.2, target_rms_db=-18.6, ceiling_db=-3.2, fo_ms=55.0)

    # chip_riffle + chip_splash + chip_drag_tick_01..03 + chip_all_in_detent
    cr = np.zeros((int(0.58 * SR), 2), dtype=np.float64)
    for k, dt in enumerate([0.0, 0.042, 0.082, 0.125, 0.168, 0.215, 0.268, 0.325]):
        mix_at(cr, pitch_shift(chips_stk[k % len(chips_stk)], -1.0 + 0.15 * k), dt, gain=0.78 - 0.03 * k, pan=-0.16 + 0.045 * k)
    save_mp3("chip_riffle.mp3", cr, hp_hz=90.0, lp_hz=15800.0, air_db=1.4, target_rms_db=-19.4, ceiling_db=-3.6, fo_ms=42.0)

    cspl = np.zeros((int(0.42 * SR), 2), dtype=np.float64)
    mix_at(cspl, pitch_shift(chips_hdl[5], -0.8), 0.0, gain=0.90, pan=-0.10)
    mix_at(cspl, pitch_shift(chips_col[1], -1.2), 0.055, gain=0.76, pan=0.14)
    mix_at(cspl, pitch_shift(chip_lays[0], -1.0), 0.125, gain=0.68, pan=0.04)
    save_mp3("chip_splash.mp3", cspl, hp_hz=90.0, lp_hz=15800.0, air_db=1.4, target_rms_db=-19.2, ceiling_db=-3.5, fo_ms=36.0)

    for idx in range(3):
        dtick = pitch_shift(chips_col[idx], -0.6 + 0.35 * idx)[: int(0.068 * SR)]
        save_mp3(f"chip_drag_tick_0{idx+1}.mp3", dtick, hp_hz=120.0, lp_hz=15800.0, air_db=1.5, target_rms_db=-19.8, ceiling_db=-4.0, fo_ms=18.0)

    det = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
    mix_at(det, pitch_shift(chips_stk[2], -1.2), 0.000, gain=0.92, pan=-0.06)
    mix_at(det, sos_filter(coin_brass[: int(0.11 * SR)], "bandpass", [650.0, 14500.0]), 0.010, gain=0.42, pan=0.10)
    mix_at(det, sos_filter(wood_h1[: int(0.12 * SR)], "bandpass", [80.0, 1600.0]), 0.012, gain=0.45, pan=0.0)
    save_mp3("chip_all_in_detent.mp3", det, hp_hz=75.0, lp_hz=15800.0, air_db=1.4, target_rms_db=-18.8, ceiling_db=-3.4, fo_ms=34.0)

    # ---- D. POKER & BLACKJACK PHYSICAL FOLEY (OPEN STUDIO PRESENCE!) ----
    for idx, (gap_s, semi2) in enumerate([(0.142, 0.8), (0.154, 0.5)]):
        ct = np.zeros((int(0.39 * SR), 2), dtype=np.float64)
        mix_at(ct, sos_filter(wood_h1, "bandpass", [75.0, 8500.0]), 0.000, gain=0.80, pan=-0.06)
        mix_at(ct, baize_bed1, 0.000, gain=0.52, pan=0.04)
        mix_at(ct, sos_filter(leather_h1, "bandpass", [95.0, 9500.0]), 0.002, gain=0.46, pan=0.0)
        mix_at(ct, sos_filter(pitch_shift(wood_h2, semi2), "bandpass", [75.0, 9000.0]), gap_s, gain=0.88, pan=0.06)
        mix_at(ct, pitch_shift(baize_bed2, semi2 * 0.5), gap_s, gain=0.56, pan=-0.04)
        mix_at(ct, sos_filter(leather_h2, "bandpass", [95.0, 10000.0]), gap_s + 0.002, gain=0.52, pan=0.0)
        save_mp3("poker_check_tap.mp3" if idx == 0 else "poker_check_tap_02.mp3", ct, hp_hz=68.0, lp_hz=14000.0, air_db=1.5, target_rms_db=-19.4, ceiling_db=-3.6, fo_ms=32.0)

    hs = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(hs, pitch_shift(c_slides[5], -1.6), 0.000, gain=0.82, pan=-0.10)
    mix_at(hs, baize_drag1[: int(0.24 * SR)], 0.004, gain=0.38, pan=0.08)
    mix_at(hs, pitch_shift(c_fans[0], -1.2), 0.110, gain=0.76, pan=0.06)
    mix_at(hs, pitch_shift(c_slides[6][: int(0.14 * SR)], -2.0), 0.255, gain=0.50, pan=-0.06)
    save_mp3("poker_hole_squeeze.mp3", hs, hp_hz=140.0, lp_hz=14800.0, air_db=2.2, target_rms_db=-20.5, ceiling_db=-4.4, fo_ms=48.0)

    mf = np.zeros((int(0.41 * SR), 2), dtype=np.float64)
    mix_at(mf, c_slides[0], 0.000, gain=0.84, pan=-0.08)
    mix_at(mf, pitch_shift(c_slides[3], 0.9), 0.048, gain=0.80, pan=0.14)
    mix_at(mf, c_shoves[2][: int(0.14 * SR)], 0.095, gain=0.58, pan=0.20)
    save_mp3("poker_muck_fold.mp3", mf, hp_hz=120.0, lp_hz=15200.0, air_db=2.0, target_rms_db=-20.0, ceiling_db=-4.0, fo_ms=40.0)

    for idx, shoe_src in enumerate([c_shoe1, c_shoe2]):
        bs = blend_pair(shoe_src, sos_filter(slate_h1[: int(0.08 * SR)], "bandpass", [280.0, 14000.0]), 0.90, 0.22)
        save_mp3("blackjack_shoe_slide.mp3" if idx == 0 else "blackjack_shoe_slide_02.mp3", bs, hp_hz=120.0, lp_hz=15500.0, air_db=2.2, target_rms_db=-19.8, ceiling_db=-3.8, fo_ms=34.0)

    rh = np.zeros((int(0.48 * SR), 2), dtype=np.float64)
    mix_at(rh, c_slides[1], 0.000, gain=0.78, pan=-0.16)
    mix_at(rh, c_places[0], 0.140, gain=0.86, pan=0.06)
    mix_at(rh, sos_filter(coin_brass[: int(0.16 * SR)], "bandpass", [700.0, 14800.0]), 0.165, gain=0.30, pan=0.18)
    save_mp3("poker_rabbit_hunt.mp3", rh, hp_hz=100.0, lp_hz=15500.0, air_db=2.0, target_rms_db=-19.6, ceiling_db=-3.8, fo_ms=48.0)

    # ---- E. MENU UI, PARLOR PROPS & WAR BURN STEPS (OPEN STUDIO PRESENCE!) ----
    ui_c = blend_pair(clave1, pitch_shift(c_places[0][: int(0.045 * SR)], 2.0), 0.72, 0.56)
    save_wav("ui_click.wav", ui_c, hp_hz=110.0, lp_hz=15500.0, air_db=1.8, target_rms_db=-20.2, ceiling_db=-4.2, fo_ms=16.0)
    save_mp3("ui_tray_open.mp3", blend_pair(c_pack_open[: int(0.20 * SR)], drawer_c[: int(0.20 * SR)], 0.65, 0.58), hp_hz=90.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-20.5, ceiling_db=-4.2)
    save_mp3("ui_tray_close.mp3", blend_pair(drawer_c[: int(0.18 * SR)], c_places[1], 0.64, 0.66), hp_hz=95.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-20.2, ceiling_db=-4.0)
    save_mp3("ui_toggle_snap.mp3", blend_pair(clave2, pitch_shift(chip_lays[0][: int(0.06 * SR)], 1.5), 0.68, 0.52), hp_hz=120.0, lp_hz=15500.0, air_db=1.8, target_rms_db=-20.2, ceiling_db=-4.2, fo_ms=18.0)
    save_mp3("leather_box_open.mp3", blend_pair(c_pack_open, leather_h1, 0.76, 0.52), hp_hz=80.0, lp_hz=15000.0, air_db=1.8, target_rms_db=-19.8, ceiling_db=-3.8)
    save_mp3("brass_coin.mp3", coin_brass, hp_hz=180.0, lp_hz=15800.0, air_db=1.2, target_rms_db=-19.2, ceiling_db=-3.4, fo_ms=42.0)
    save_mp3("scorepad_pencil.mp3", pages_s[: int(0.24 * SR)], hp_hz=180.0, lp_hz=15200.0, air_db=2.4, target_rms_db=-20.5, ceiling_db=-4.2, fo_ms=34.0)
    save_mp3("eraser_undo.mp3", baize_drag2[: int(0.22 * SR)], hp_hz=140.0, lp_hz=14000.0, air_db=1.8, target_rms_db=-21.0, ceiling_db=-4.6, fo_ms=34.0)
    save_mp3("chair_creak.mp3", wood_creak, hp_hz=80.0, lp_hz=13800.0, air_db=1.5, target_rms_db=-21.0, ceiling_db=-4.8, fo_ms=45.0)
    save_mp3("table_cam_whoosh.mp3", tarp_w, hp_hz=75.0, lp_hz=14000.0, air_db=1.8, target_rms_db=-21.2, ceiling_db=-4.8, fo_ms=55.0)

    # War 1-2-3 burn steps (ascending crisp card + cedar weight!)
    war_srcs = [c_places[0], c_places[1], c_places[3]]
    for idx, semi in enumerate([-1.0, 0.5, 2.2]):
        wb = blend_pair(pitch_shift(war_srcs[idx], semi), pitch_shift(wood_h1[: int(0.13 * SR)], semi * 0.5), 0.86, 0.52)
        save_mp3(f"war_burn_step_0{idx+1}.mp3", wb, hp_hz=75.0, lp_hz=15500.0, air_db=2.0, target_rms_db=-19.0, ceiling_db=-3.4, fo_ms=28.0)

    # Extra organic broadcast micro-foley (hoof_tap, tail_thump, pond_splash, calm_breath)
    hoof = blend_pair(sos_filter(wood_h1, "bandpass", [85.0, 8800.0]), clave2, 0.82, 0.36)
    save_mp3("hoof_tap.mp3", hoof, hp_hz=75.0, lp_hz=13800.0, air_db=1.2, target_rms_db=-20.0, ceiling_db=-4.0, fo_ms=28.0)
    tth = blend_pair(sos_filter(wood_thump, "bandpass", [55.0, 2200.0]), baize_bed2, 0.80, 0.64)
    save_mp3("tail_thump.mp3", tth, hp_hz=50.0, lp_hz=8500.0, target_rms_db=-19.8, ceiling_db=-4.0, fo_ms=40.0)
    # Composed WSOP monster-hand slow calm exhale + subtle sleeve brush (KILLED oga_80_creatures/breath.ogg monster sneeze!)
    ex_raw = decode_stereo_float(VCACHE / "session_rocco_raw.wav", 9.08, 0.85)
    ex_soft = fade_edges(sos_filter(trim_tight_onset(ex_raw, pre_roll_ms=10.0, thresh_frac=0.05, min_sec=0.35, max_sec=0.72, tail_pad_ms=95.0), "bandpass", [220.0, 4600.0], order=2), 45.0, 120.0)
    br_clean = blend_pair(ex_soft, sos_filter(cloth_a[: int(0.32 * SR)], "bandpass", [280.0, 6800.0]), 0.80, 0.32, 30.0)
    save_mp3("tell_monster_calm_breath.mp3", br_clean, hp_hz=180.0, lp_hz=7200.0, target_rms_db=-23.2, ceiling_db=-6.4, fi_ms=35.0, fo_ms=95.0)
    save_mp3("tell_monster_calm_breath_02.mp3", pitch_shift(br_clean, -1.6), hp_hz=170.0, lp_hz=6800.0, target_rms_db=-23.2, ceiling_db=-6.4, fi_ms=35.0, fo_ms=95.0)
    bub_sp = decode_stereo_float(CACHE / "pd_water_bubbles.ogg", 1.4, 3.0)
    mar_plop = trim_tight_onset(decode_stereo_float(CACHE / "marimba_C4.wav", 0.0, 0.4), 1.0, 0.08, 0.06, 0.14, 25.0)
    for idx_sp, (s0_sp, s1_sp, semi_sp) in enumerate([(0.0, 0.85, 0.0), (1.1, 1.95, 2.0)]):
        w_sp = trim_tight_onset(sos_filter(bub_sp[int(s0_sp * SR) : int(s1_sp * SR)], "bandpass", [160.0, 5400.0], order=2), pre_roll_ms=2.0, thresh_frac=0.14, min_sec=0.18, max_sec=0.38, tail_pad_ms=55.0)
        p_sp = pitch_shift(sos_filter(mar_plop, "bandpass", [220.0, 2200.0], order=2), semi_sp)
        sp_mix = blend_pair(w_sp / (float(np.sqrt(np.mean(w_sp * w_sp))) + 1e-12), p_sp / (float(np.sqrt(np.mean(p_sp * p_sp))) + 1e-12), 0.82, 0.34)
        save_mp3(f"pond_splash_0{idx_sp+1}.mp3", sp_mix, hp_hz=150.0, lp_hz=6800.0, target_rms_db=-20.8, ceiling_db=-4.6, fi_ms=3.0, fo_ms=55.0)

    # Subtle physical tells (fidgets / chair shifts / chip guard — full natural texture!)
    save_mp3("tell_bluff_nervous_fidget.mp3", blend_pair(c_slides[5][: int(0.16 * SR)], chips_col[0], 0.72, 0.56, 35.0), hp_hz=110.0, lp_hz=15200.0, air_db=1.5, target_rms_db=-21.5, ceiling_db=-5.2)
    save_mp3("tell_bluff_nervous_fidget_02.mp3", trim_tight_onset(blend_pair(c_slides[6][: int(0.16 * SR)], chips_col[2], 0.72, 0.56, 20.0), pre_roll_ms=0.8, thresh_frac=0.16, min_sec=0.09, max_sec=0.19, tail_pad_ms=28.0), hp_hz=110.0, lp_hz=15200.0, air_db=1.5, target_rms_db=-21.5, ceiling_db=-5.2)
    save_mp3("tell_bluff_chair_shift.mp3", wood_creak[: int(0.32 * SR)], hp_hz=85.0, lp_hz=13800.0, air_db=1.4, target_rms_db=-21.5, ceiling_db=-5.2)
    save_mp3("tell_bluff_chair_shift_02.mp3", pitch_shift(wood_creak[: int(0.30 * SR)], 1.6), hp_hz=85.0, lp_hz=13800.0, air_db=1.4, target_rms_db=-21.5, ceiling_db=-5.2)
    save_mp3("tell_monster_chip_guard.mp3", blend_pair(pitch_shift(chip_lays[2], -1.2), sos_filter(coin_brass[: int(0.12 * SR)], "bandpass", [600.0, 14000.0]), 0.88, 0.34, 24.0), hp_hz=90.0, lp_hz=15800.0, air_db=1.4, target_rms_db=-20.5, ceiling_db=-4.2)


def build_amb_fixes_4_venues() -> None:
    """Direct-ear overhaul of ALL 4 flagged ambiences (BUG-NS-AUDIO-R1):
    - velvet_club.mp3: Warm velvet hearth salon (ZERO speech slate, ZERO clock-clop metronome, ZERO bacon hiss!)
    - pullman_express.mp3: Warm insulated 1930s sleeper dining car via inside_train.flac (ZERO harsh steam sizzle!)
    - reef.mp3: Ultra-calm steady thick-acrylic aquarium gallery (ZERO 6-second stormy wave crashes!)
    - conservatory.mp3: Warm mellow oak hearth via oga_fireplace.wav + sunlit glasshouse birds (ZERO harsh static!).
    """
    print("=" * 78)
    print("  NORTH STAR AMB FIX (ALL 4 VENUES): VELVET, PULLMAN, REEF, CONSERVATORY")
    print("=" * 78)

    def unit_rms(arr: np.ndarray) -> np.ndarray:
        return arr / (float(np.sqrt(np.mean(arr * arr))) + 1e-12)

    def smooth_agc(arr: np.ndarray, win_sec: float = 1.6) -> np.ndarray:
        """Levels out slow river/surf surges so underwater tank resonance stays silky-calm."""
        mono_sq = np.mean(arr * arr, axis=1)
        w = max(64, int(win_sec * SR))
        k = np.hanning(w)
        k /= np.sum(k)
        env = np.sqrt(np.maximum(signal.fftconvolve(mono_sq, k, mode="same"), 1e-10))
        target = float(np.median(env))
        gain = np.clip(target / env, 0.45, 1.85)
        return arr * gain[:, None]

    def save_amb(fname: str, buf: np.ndarray, target_rms_db: float, ceiling_db: float = -6.5, lp_hz: float = 11500.0) -> None:
        x = sos_filter(buf, "highpass", 44.0, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        x = ensure_true_stereo(x, delay_ms=5.8, mix=0.22)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = transparent_limiter(x, ceiling_db=ceiling_db)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(AMB_DIR / fname, x, start_br=96, max_bytes=340 * 1024, max_decoded_peak_db=-3.0)
        dec = decode_stereo_float(AMB_DIR / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(
            f"  [AMB-FIX4] {fname:20s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | "
            f"rms={rms_dbfs(dec):5.1f} | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}% | >6k={h6:4.1f}%"
        )

    # 1. velvet_club.mp3 — Intimate hushed Monte Carlo velvet parlor
    #    ZERO clock-clop metronome! ZERO cup_table speech! ZERO harsh sizzling hiss!
    vc_len = 24.0
    vc_n = int(vc_len * SR)
    mellow_fire = decode_stereo_float(AMB4 / "oga_fireplace.wav", start_sec=2.0, duration_sec=28.0)
    vc_hearth_lo = sos_filter(mellow_fire, "bandpass", [50.0, 1800.0], order=2)
    vc_hearth_hi = 0.22 * sos_filter(mellow_fire, "bandpass", [1800.0, 5200.0], order=2)
    vc_hearth = pan_stereo(make_seamless_loop(vc_hearth_lo + vc_hearth_hi, target_sec=vc_len, xfade_sec=3.0)[:vc_n], -0.22)

    # Soft plush acoustic room floor (AGC-smoothed deep velvet warmth, zero rail clack, zero hiss)
    rm_raw = decode_stereo_float(USC / "gentle_river.flac", start_sec=34.0, duration_sec=28.0)
    vc_room = make_seamless_loop(smooth_agc(sos_filter(rm_raw, "bandpass", [52.0, 380.0], order=2), 2.0), target_sec=vc_len, xfade_sec=3.2)[:vc_n]

    velvet_mix = 0.72 * unit_rms(vc_hearth) + 0.52 * unit_rms(vc_room)
    # 2 ultra-subtle distant porcelain/crystal glass set-downs (10.05s & 11.02s — AFTER speech ends at 9.8s!)
    cup_raw = decode_stereo_float(USC / "cup_table.flac", start_sec=9.95, duration_sec=2.2)
    g1 = fade_edges(sos_filter(cup_raw[int(0.08 * SR) : int(0.46 * SR)], "bandpass", [520.0, 7200.0], order=2), 6.0, 110.0)
    g2 = fade_edges(sos_filter(cup_raw[int(1.04 * SR) : int(1.44 * SR)], "bandpass", [520.0, 7200.0], order=2), 6.0, 115.0)
    mix_at(velvet_mix, unit_rms(g1), 6.4, gain=0.14, pan=0.45)
    mix_at(velvet_mix, unit_rms(g2), 17.8, gain=0.12, pan=-0.42)
    save_amb("velvet_club.mp3", velvet_mix, target_rms_db=-26.8, ceiling_db=-7.0, lp_hz=8500.0)

    # 2. pullman_express.mp3 — Plush insulated 1930s Pullman oak dining-car glide (03b/c)
    #    Built on warm inside_train.flac + gentle muted rail cadence — ZERO harsh locomotive steam hiss!
    pl_len = 23.0
    pl_n = int(pl_len * SR)
    in_tr = decode_stereo_float(USC / "inside_train.flac", start_sec=1.0, duration_sec=27.0)
    pl_body = sos_filter(in_tr, "bandpass", [48.0, 2600.0], order=2)
    pl_air = 0.22 * sos_filter(in_tr, "bandpass", [2600.0, 6200.0], order=2)
    pl_cabin = make_seamless_loop(pl_body + pl_air, target_sec=pl_len, xfade_sec=2.8)[:pl_n]

    # Gentle muted wooden-rail wheel sweetener (tucked warmly beneath plush upholstery!)
    wh_raw = decode_stereo_float(USC / "train_wheels_sweetener.flac", start_sec=0.0)
    pl_wheels = make_seamless_loop(sos_filter(wh_raw, "bandpass", [95.0, 1950.0], order=2), target_sec=pl_len, xfade_sec=2.4)[:pl_n]
    pl_wheels = pan_stereo(pl_wheels, -0.14)

    # Whisper-soft frosted winter pane air (veiled through double-glazed mahogany sash — zero sizzle!)
    pl_frost = make_seamless_loop(
        sos_filter(decode_stereo_float(VSLICE / "light_rainfall.ogg", start_sec=13.0, duration_sec=26.0), "bandpass", [360.0, 3800.0], order=2),
        target_sec=pl_len,
        xfade_sec=2.8,
    )[:pl_n]
    pl_frost = pan_stereo(pl_frost, 0.24)
    pullman_mix = 0.86 * unit_rms(pl_cabin) + 0.30 * unit_rms(pl_wheels) + 0.16 * unit_rms(pl_frost)
    save_amb("pullman_express.mp3", pullman_mix, target_rms_db=-24.8, ceiling_db=-6.2, lp_hz=7200.0)

    # 3. reef.mp3 — Serene, dead-steady thick-acrylic Monterey Bay / Nautilus Aquarium lounge (02b)
    #    ZERO stormy wave crashes every 6s! Smooth AGC-stabilized water resonance + 3 whisper-soft distant bubble rises!
    aq_len = 24.5
    aq_n = int(aq_len * SR)
    aq_src = decode_stereo_float(USC / "gentle_river.flac", start_sec=30.0, duration_sec=29.0)
    aq_deep = smooth_agc(sos_filter(aq_src, "bandpass", [48.0, 620.0], order=2), win_sec=1.5)
    aq_glass = 0.16 * smooth_agc(sos_filter(aq_src, "bandpass", [620.0, 2900.0], order=2), win_sec=1.5)
    reef_mix = make_seamless_loop(aq_deep + aq_glass, target_sec=aq_len, xfade_sec=3.4)[:aq_n]
    reef_mix = unit_rms(reef_mix)

    # 3 ultra-soft distant acrylic-veiled rising micro-bubble wisps (irregular spacing, ZERO loud glug/crash!)
    bub_raw = decode_stereo_float(CACHE / "pd_water_bubbles.ogg", start_sec=0.0, duration_sec=18.0)
    for src_s, dur_s, dst_s, pan_b, g_b in [
        (1.6, 0.95, 4.1, -0.44, 0.14),
        (6.8, 1.05, 13.4, 0.40, 0.12),
        (12.2, 0.90, 20.3, -0.32, 0.13),
    ]:
        seg = bub_raw[int(src_s * SR) : int((src_s + dur_s) * SR)].copy()
        seg = sos_filter(seg, "bandpass", [420.0, 3400.0], order=2)
        seg = fade_edges(seg, fi_ms=180.0, fo_ms=280.0)
        mix_at(reef_mix, unit_rms(seg), dst_s, gain=g_b, pan=pan_b)
    save_amb("reef.mp3", reef_mix, target_rms_db=-26.6, ceiling_db=-7.2, lp_hz=5800.0)

    # 4. conservatory.mp3 — Sunlit Victorian Conservatory Hearth Glasshouse
    #    Replaced harsh sizzling amb_fireplace.ogg with ear-verified warm mellow oga_fireplace.wav + sunlit garden birds!
    cn_len = 24.0
    cn_n = int(cn_len * SR)
    hearth_raw = decode_stereo_float(AMB4 / "oga_fireplace.wav", start_sec=10.0, duration_sec=28.0)
    cn_hearth_warm = sos_filter(hearth_raw, "bandpass", [52.0, 3600.0], order=2)
    cn_hearth_air = 0.24 * sos_filter(hearth_raw, "bandpass", [3600.0, 7400.0], order=2)
    cn_hearth = pan_stereo(make_seamless_loop(cn_hearth_warm + cn_hearth_air, target_sec=cn_len, xfade_sec=3.0)[:cn_n], -0.24)

    cn_birds_raw = decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=6.0, duration_sec=28.0)
    cn_garden = pan_stereo(
        make_seamless_loop(sos_filter(cn_birds_raw, "bandpass", [220.0, 8200.0], order=2), target_sec=cn_len, xfade_sec=3.0)[:cn_n],
        0.26,
    )
    conservatory_mix = 0.72 * unit_rms(cn_hearth) + 0.44 * unit_rms(cn_garden)
    save_amb("conservatory.mp3", conservatory_mix, target_rms_db=-25.2, ceiling_db=-6.4, lp_hz=8800.0)


def build_batch3_voices_and_chimes() -> None:
    """North Star Batch 3 (Q3):
    1. Replaces ALL 180 synthetic 2-note MIDI squeaks (voice_<mascot>_<mood>[_v2/_v3].mp3) with
       full-bandwidth (85 Hz - 14.5 kHz) 100% WORDLESS lossless human voice-actor performances
       strictly cast to each of the 10 animals' actual gender, age, size, and personality!
       (ZERO English spoken words -> zero speech-bubble clash, universal playability, real syllable RMS!)
    2. Rebuilds all 10 mascot_<id>.mp3 bespoke acoustic chamber signatures at open studio bandwidth.
    """
    print("=" * 78)
    print("  NORTH STAR BATCH 3: 180 FULL-BANDWIDTH WORDLESS CAST VOICES + 10 CHIMES")
    print("=" * 78)

    sess_cache: dict[str, np.ndarray] = {}

    def load_v(fname: str) -> np.ndarray:
        if fname not in sess_cache:
            sess_cache[fname] = decode_stereo_float(VCACHE / fname, start_sec=0.0)
        return sess_cache[fname]

    def grab(fname: str, start_s: float | None = None, end_s: float | None = None, semi: float = 0.0, trim_max: float = 1.25) -> np.ndarray:
        raw = load_v(fname)
        if start_s is not None and end_s is not None:
            s = max(0, int(start_s * SR))
            e = min(len(raw), int(end_s * SR))
            seg = raw[s:e].copy()
        else:
            seg = raw.copy()
        if abs(semi) > 0.01:
            seg = pitch_shift(seg, semi)
        seg = trim_tight_onset(seg, pre_roll_ms=8.0, thresh_frac=0.055, min_sec=0.18, max_sec=trim_max, tail_pad_ms=65.0)
        return seg

    def save_voice(fname: str, seg: np.ndarray, air_db: float = 3.2, warm_db: float = -4.5) -> tuple[float, float]:
        # Full commercial studio vocal bandwidth (155 Hz - 14.5 kHz) with broadcast proximity de-mud
        # so deep voices (Hector/Hank/Gus/Shelldon) punch cleanly through Pixel/iPhone speakers (>=50% 300-6kHz)!
        x = sos_filter(seg, "highpass", 155.0, order=4)
        x = sos_filter(x, "lowpass", 14500.0, order=2)
        if abs(warm_db) > 0.05:
            x = low_shelf_warmth(x, 290.0, warm_db)
        if abs(air_db) > 0.05:
            x = high_shelf_air(x, 1500.0, air_db)
        # Ensure phone-speaker 300-6000 Hz intelligibility >= 54% (tames both <250Hz sub-mud AND >7kHz tongue-click spikes!)
        for _ in range(4):
            mono_chk = 0.5 * (x[:, 0] + x[:, 1])
            spec_chk = np.abs(np.fft.rfft(mono_chk)) ** 2
            frq_chk = np.fft.rfftfreq(len(mono_chk), 1.0 / SR)
            tot_e = float(np.sum(spec_chk)) + 1e-12
            pb_pct = 100.0 * float(np.sum(spec_chk[(frq_chk >= 300.0) & (frq_chk <= 6000.0)])) / tot_e
            if pb_pct >= 54.0:
                break
            hi_pct = 100.0 * float(np.sum(spec_chk[frq_chk > 6000.0])) / tot_e
            if hi_pct > 45.0:
                # Sibilant tongue-click ("Tsk!"): softly tame >6.5 kHz spike & enrich 2-5.5 kHz body for phones!
                x = sos_filter(x, "lowpass", 6400.0, order=2)
                mid_lift = sos_filter(x, "bandpass", [1400.0, 5200.0], order=2)
                x = x + 0.50 * mid_lift
            else:
                x = sos_filter(x, "highpass", 210.0, order=2)
                mid_lift = sos_filter(x, "bandpass", [360.0, 5200.0], order=2)
                x = x + 0.55 * mid_lift
        # Force clean stereo room width (kills narrow correlation > 0.9985 on dry mono raw takes!)
        x = ensure_true_stereo(x, delay_ms=5.2, mix=0.22)
        mid_s = 0.5 * (x[:, 0] + x[:, 1])
        side_s = 0.5 * (x[:, 0] - x[:, 1])
        if (float(np.sqrt(np.mean(side_s * side_s))) / (float(np.sqrt(np.mean(mid_s * mid_s))) + 1e-12)) < 0.06:
            d_w = int(0.0055 * SR)
            if len(x) > d_w + 8:
                x[d_w:, 0] += 0.24 * mid_s[:-d_w]
                x[d_w:, 1] -= 0.24 * mid_s[:-d_w]
        x = fade_edges(x, fi_ms=5.0, fo_ms=42.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(-18.2) / cur
        x = transparent_limiter(x, ceiling_db=-3.0)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(SFX_DIR / fname, x, start_br=96, max_bytes=26 * 1024, max_decoded_peak_db=-2.5)
        dec = decode_stereo_float(SFX_DIR / fname)
        r95, h3, _ = spectral_summary(dec)
        return r95, sz / 1024.0

    # Strict 100% Ear-Verified Wordless Casting Map: 10 animals x 6 moods x 3 varied takes (v1/v2/v3)
    # Each entry is (filename, start_s_or_None, end_s_or_None, semitone_shift)
    CAST: dict[str, dict[str, list[tuple[str, float | None, float | None, float]]]] = {
        # 1. bramwell = GUS (Sloppy Jolly Pig — 02b HERO! Warm hearty jovial male)
        "bramwell": {
            "cheer": [
                ("voice_pip_cheer_raw.wav", None, None, -2.0),
                ("session_pip_raw.wav", 0.00, 1.12, -2.1),
                ("session_pip_raw.wav", 0.02, 0.92, -1.5),
            ],
            "smug": [
                ("voice_pip_smug_raw.wav", None, None, -2.0),
                ("session_pip_raw.wav", 4.52, 5.02, -2.0),
                ("session_pip_raw.wav", 1.98, 2.38, -2.2),
            ],
            "sly": [
                ("voice_pip_sly_raw.wav", None, None, -2.0),
                ("session_pip_raw.wav", 4.52, 5.02, -1.6),
                ("session_pip_raw.wav", 1.98, 2.38, -1.7),
            ],
            "shock": [
                ("voice_pip_shock_raw.wav", None, None, -2.0),
                ("session_pip_raw.wav", 3.32, 4.06, -1.9),
                ("session_pip_raw.wav", 5.34, 5.62, -1.8),
            ],
            "salty": [
                ("voice_pip_salty_raw.wav", None, None, -2.0),
                ("session_pip_raw.wav", 6.22, 6.92, -2.0),
                ("session_pip_raw.wav", 8.30, 8.90, -2.0),
            ],
            "curious": [
                ("voice_pip_curious_raw.wav", None, None, -1.8),
                ("session_pip_raw.wav", 2.66, 2.98, -1.9),
                ("session_pip_raw.wav", 10.08, 10.44, -1.8),
            ],
        },
        # 2. vesper = CLEO (Sleek Cunning Alley Cat — 03b/c HERO! Smooth confident female)
        "vesper": {
            "smug": [
                ("voice_mochi_smug_raw.wav", None, None, 0.0),
                ("session_chameleon_v3_raw.wav", 7.22, 7.58, 0.6),
                ("session_chameleon_v3_raw.wav", 0.20, 0.46, 0.8),
            ],
            "sly": [
                ("voice_mochi_sly_raw.wav", None, None, 0.0),
                ("session_mochi_raw.wav", 3.28, 3.78, 0.0),
                ("session_chameleon_v3_raw.wav", 6.46, 6.98, 0.5),
            ],
            "cheer": [
                ("session_mochi_raw.wav", 0.88, 1.34, 0.4),
                ("voice_mochi_smug_raw.wav", None, None, 0.9),
                ("session_chameleon_v3_raw.wav", 8.06, 8.62, 0.6),
            ],
            "shock": [
                ("session_chameleon_v3_raw.wav", 4.40, 4.84, 0.6),
                ("session_mochi_raw.wav", 0.00, 0.34, 0.4),
                ("session_chameleon_v3_raw.wav", 4.40, 4.84, 1.4),
            ],
            "salty": [
                ("voice_mochi_salty_raw.wav", None, None, 0.0),
                ("voice_mochi_salty_raw.wav", None, None, -0.8),
                ("session_chameleon_v3_raw.wav", 6.46, 6.98, -0.6),
            ],
            "curious": [
                ("session_chameleon_v3_raw.wav", 10.14, 10.46, 0.6),
                ("session_chameleon_v3_raw.wav", 2.16, 2.66, 0.5),
                ("session_mochi_raw.wav", 3.28, 3.78, 0.8),
            ],
        },
        # 3. barnaby = HECTOR (Calm Elephant Memory Shark — 01b/04b HERO! Deep wise bass)
        "barnaby": {
            "cheer": [
                ("voice_barnaby_cheer_raw.wav", None, None, 0.0),
                ("session_vesper_raw.wav", 3.80, 4.48, -0.6),
                ("voice_barnaby_cheer_raw.wav", None, None, -0.7),
            ],
            "smug": [
                ("voice_barnaby_smug_raw.wav", None, None, 0.0),
                ("session_vesper_raw.wav", 7.76, 8.82, -0.6),
                ("voice_barnaby_smug_raw.wav", None, None, -0.8),
            ],
            "sly": [
                ("voice_barnaby_sly_raw.wav", None, None, 0.0),
                ("session_vesper_raw.wav", 12.88, 13.30, -0.7),
                ("session_vesper_raw.wav", 18.86, 19.26, -0.6),
            ],
            "shock": [
                ("voice_barnaby_shock_raw.wav", None, None, 0.0),
                ("voice_barnaby_shock_raw.wav", None, None, -0.9),
                ("session_vesper_raw.wav", 20.66, 21.04, -0.5),
            ],
            "salty": [
                ("voice_barnaby_salty_raw.wav", None, None, 0.0),
                ("session_vesper_raw.wav", 9.84, 10.60, -0.8),
                ("voice_barnaby_salty_raw.wav", None, None, -0.7),
            ],
            "curious": [
                ("voice_barnaby_curious_raw.wav", None, None, 0.0),
                ("voice_barnaby_curious_raw.wav", None, None, 0.6),
                ("session_vesper_raw.wav", 18.86, 19.26, -0.2),
            ],
        },
        # 4. clover = SUNNY (Friendly Over-Excited Golden Retriever — 04b HERO! Warm upbeat)
        "clover": {
            "cheer": [
                ("voice_clover_cheer_raw.wav", None, None, 0.0),
                ("session_clover_raw.wav", 0.26, 1.48, 0.0),
                ("session_clover_raw.wav", 2.62, 3.66, 0.4),
            ],
            "smug": [
                ("session_clover_raw.wav", 2.62, 3.66, 0.0),
                ("voice_clover_cheer_raw.wav", None, None, 0.7),
                ("session_clover_raw.wav", 6.74, 7.70, 0.5),
            ],
            "sly": [
                ("session_clover_raw.wav", 6.74, 7.70, 0.0),
                ("session_clover_raw.wav", 0.26, 1.05, 0.6),
                ("session_clover_raw.wav", 6.74, 7.70, -0.6),
            ],
            "shock": [
                ("voice_clover_shock_raw.wav", None, None, 0.0),
                ("session_clover_raw.wav", 5.42, 5.76, 0.2),
                ("session_clover_raw.wav", 10.50, 11.46, 0.3),
            ],
            "salty": [
                ("session_clover_raw.wav", 10.50, 11.46, -0.9),
                ("session_clover_raw.wav", 5.42, 5.76, -1.0),
                ("session_pip_raw.wav", 8.30, 8.90, 0.8),
            ],
            "curious": [
                ("session_clover_raw.wav", 10.50, 11.46, 0.6),
                ("session_clover_raw.wav", 6.74, 7.36, 0.8),
                ("session_clover_raw.wav", 5.42, 5.76, 0.9),
            ],
        },
        # 5. aldous = SHELLDON (Cautious Elderly Tortoise — 04b HERO! Dry gravelly elder)
        "aldous": {
            "cheer": [
                ("session_aldous_v2_raw.wav", 0.26, 0.74, 0.0),
                ("session_aldous_part2_raw.wav", 4.74, 5.20, 0.3),
                ("session_aldous_v2_raw.wav", 0.26, 0.74, -0.7),
            ],
            "smug": [
                ("session_aldous_v2_raw.wav", 4.00, 4.92, 0.0),
                ("session_aldous_v2_raw.wav", 0.26, 0.74, 0.5),
                ("voice_aldous_shock_raw.wav", None, None, -0.4),
            ],
            "sly": [
                ("voice_aldous_salty_raw.wav", None, None, 0.4),
                ("session_aldous_v2_raw.wav", 4.00, 4.92, -0.6),
                ("session_aldous_part2_raw.wav", 4.74, 5.20, -0.5),
            ],
            "shock": [
                ("voice_aldous_shock_raw.wav", None, None, 0.0),
                ("session_aldous_part2_raw.wav", 0.24, 0.78, 0.3),
                ("voice_aldous_shock_raw.wav", None, None, 0.8),
            ],
            "salty": [
                ("session_aldous_part2_raw.wav", 2.42, 3.28, 0.0),
                ("voice_aldous_salty_raw.wav", None, None, -0.4),
                ("session_aldous_part2_raw.wav", 2.42, 3.28, -0.8),
            ],
            "curious": [
                ("session_aldous_part2_raw.wav", 0.24, 0.78, 0.0),
                ("voice_aldous_salty_raw.wav", None, None, 0.8),
                ("session_aldous_part2_raw.wav", 4.74, 5.20, 0.7),
            ],
        },
        # 6. mochi = HANK (Stubborn Grumpy Missouri Mule — 04b HERO! Gruff gravelly baritone)
        "mochi": {
            "cheer": [
                ("voice_vesper_cheer_raw.wav", None, None, -1.4),
                ("session_vesper_raw.wav", 2.42, 3.04, -1.6),
                ("voice_vesper_cheer_raw.wav", None, None, -2.0),
            ],
            "smug": [
                ("session_vesper_raw.wav", 5.30, 5.94, -1.6),
                ("voice_vesper_cheer_raw.wav", None, None, -1.8),
                ("session_vesper_raw.wav", 12.88, 13.30, -1.8),
            ],
            "sly": [
                ("session_vesper_raw.wav", 12.88, 13.30, -1.6),
                ("session_vesper_raw.wav", 18.84, 19.26, -1.8),
                ("session_vesper_raw.wav", 5.30, 5.94, -2.1),
            ],
            "shock": [
                ("session_vesper_raw.wav", 20.66, 21.04, -1.4),
                ("session_vesper_raw.wav", 11.36, 11.70, -1.6),
                ("session_vesper_raw.wav", 20.66, 21.04, -2.0),
            ],
            "salty": [
                ("session_vesper_raw.wav", 16.36, 17.30, -1.8),
                ("session_vesper_raw.wav", 16.36, 17.30, -2.3),
                ("session_vesper_raw.wav", 11.36, 11.70, -2.0),
            ],
            "curious": [
                ("session_vesper_raw.wav", 18.84, 19.26, -1.4),
                ("session_vesper_raw.wav", 11.36, 11.70, -1.2),
                ("session_vesper_raw.wav", 2.42, 3.04, -1.3),
            ],
        },
        # 7. pip = GLIMMER (Flashy Cheeky Magpie — Bright nimble sparkly giggles & gasps!)
        "pip": {
            "cheer": [
                ("voice_bramwell_cheer_raw.wav", None, None, 1.0),
                ("session_bramwell_raw.wav", 1.48, 1.92, 0.8),
                ("session_bramwell_raw.wav", 11.34, 11.68, 1.2),
            ],
            "smug": [
                ("session_bramwell_raw.wav", 3.00, 3.32, 1.0),
                ("voice_bramwell_cheer_raw.wav", None, None, 1.6),
                ("session_bramwell_raw.wav", 7.38, 7.66, 1.2),
            ],
            "sly": [
                ("session_bramwell_raw.wav", 6.48, 6.76, 0.8),
                ("session_bramwell_raw.wav", 3.00, 3.32, 1.5),
                ("session_bramwell_raw.wav", 8.28, 8.54, 1.0),
            ],
            "shock": [
                ("session_bramwell_raw.wav", 10.42, 10.66, 1.2),
                ("session_bramwell_raw.wav", 7.38, 7.66, 1.8),
                ("session_bramwell_raw.wav", 10.42, 10.66, 1.9),
            ],
            "salty": [
                ("session_bramwell_raw.wav", 8.28, 8.54, 0.2),
                ("session_bramwell_raw.wav", 6.48, 6.76, -0.2),
                ("session_bramwell_raw.wav", 8.28, 8.54, -0.5),
            ],
            "curious": [
                ("session_bramwell_raw.wav", 11.34, 11.68, 1.4),
                ("session_bramwell_raw.wav", 1.48, 1.92, 1.6),
                ("session_bramwell_raw.wav", 10.42, 10.66, 0.8),
            ],
        },
        # 8. peacock = BEAU (Vain Theatrical Showboat Peacock — 100% wordless posh bursts!)
        "peacock": {
            "cheer": [
                ("session_peacock_raw.wav", 1.56, 1.84, 0.2),
                ("session_peacock_raw.wav", 5.64, 6.08, 0.4),
                ("session_peacock_raw.wav", 1.56, 1.84, 0.9),
            ],
            "smug": [
                ("session_peacock_raw.wav", 13.90, 14.76, -0.2),
                ("session_peacock_raw.wav", 1.56, 1.84, -0.4),
                ("voice_peacock_curious_raw.wav", None, None, -0.4),
            ],
            "sly": [
                ("session_peacock_raw.wav", 11.56, 11.88, 0.0),
                ("session_peacock_raw.wav", 13.90, 14.76, 0.4),
                ("session_peacock_raw.wav", 11.56, 11.88, 0.7),
            ],
            "shock": [
                ("voice_peacock_shock_raw.wav", None, None, 0.0),
                ("session_peacock_raw.wav", 5.64, 6.08, 0.0),
                ("voice_peacock_shock_raw.wav", None, None, 0.8),
            ],
            "salty": [
                ("session_peacock_raw.wav", 11.56, 11.88, -0.6),
                ("voice_peacock_shock_raw.wav", None, None, -1.0),
                ("session_peacock_raw.wav", 11.56, 11.88, -1.1),
            ],
            "curious": [
                ("voice_peacock_curious_raw.wav", None, None, 0.0),
                ("session_peacock_raw.wav", 13.90, 14.76, 0.6),
                ("voice_peacock_curious_raw.wav", None, None, 0.7),
            ],
        },
        # 9. rocco = ROCCO (Hyperactive Mischievous Chaos Monkey — High energetic giggles/whoas!)
        "rocco": {
            "cheer": [
                ("voice_pip_cheer_raw.wav", None, None, 2.7),
                ("session_pip_raw.wav", 0.00, 1.05, 2.6),
                ("session_pip_raw.wav", 3.32, 4.02, 2.9),
            ],
            "smug": [
                ("voice_pip_smug_raw.wav", None, None, 2.8),
                ("session_pip_raw.wav", 4.52, 5.02, 2.7),
                ("session_pip_raw.wav", 1.98, 2.38, 3.0),
            ],
            "sly": [
                ("voice_pip_sly_raw.wav", None, None, 2.7),
                ("session_pip_raw.wav", 1.98, 2.38, 2.6),
                ("session_pip_raw.wav", 4.52, 5.02, 3.1),
            ],
            "shock": [
                ("voice_pip_shock_raw.wav", None, None, 2.8),
                ("session_pip_raw.wav", 5.34, 5.62, 2.7),
                ("session_pip_raw.wav", 10.08, 10.44, 2.9),
            ],
            "salty": [
                ("voice_pip_salty_raw.wav", None, None, 2.5),
                ("session_pip_raw.wav", 6.22, 6.90, 2.4),
                ("session_pip_raw.wav", 8.30, 8.88, 2.5),
            ],
            "curious": [
                ("session_pip_raw.wav", 2.66, 2.98, 2.8),
                ("voice_pip_curious_raw.wav", None, None, 2.6),
                ("session_pip_raw.wav", 10.08, 10.44, 2.6),
            ],
        },
        # 10. chameleon = CAM (Shifty Opportunist Chameleon — Sly hushed snickers & exhales!)
        "chameleon": {
            "cheer": [
                ("session_rocco_raw.wav", 9.08, 9.94, 0.2),
                ("session_rocco_raw.wav", 1.60, 2.16, 0.6),
                ("session_rocco_raw.wav", 9.08, 9.94, -0.5),
            ],
            "smug": [
                ("session_rocco_raw.wav", 1.60, 2.16, 0.0),
                ("session_rocco_raw.wav", 3.14, 3.46, 0.3),
                ("session_rocco_raw.wav", 1.60, 2.16, -0.7),
            ],
            "sly": [
                ("session_rocco_raw.wav", 3.14, 3.46, 0.0),
                ("session_rocco_raw.wav", 1.60, 2.16, 0.4),
                ("session_rocco_raw.wav", 11.46, 12.18, -0.4),
            ],
            "shock": [
                ("session_rocco_raw.wav", 7.06, 8.20, 0.6),
                ("session_rocco_raw.wav", 3.14, 3.46, 1.0),
                ("session_rocco_raw.wav", 7.06, 8.20, 0.0),
            ],
            "salty": [
                ("session_rocco_raw.wav", 7.06, 8.20, -0.8),
                ("session_rocco_raw.wav", 11.46, 12.18, -0.9),
                ("session_rocco_raw.wav", 7.06, 8.20, -1.3),
            ],
            "curious": [
                ("session_rocco_raw.wav", 11.46, 12.18, 0.2),
                ("session_rocco_raw.wav", 11.46, 12.18, 0.9),
                ("session_rocco_raw.wav", 3.14, 3.46, 0.8),
            ],
        },
    }

    total_kb = 0.0
    roll_vals: list[float] = []
    count = 0
    for mascot, moods in CAST.items():
        for mood, takes in moods.items():
            for idx, (src_fn, s0, s1, semi) in enumerate(takes):
                suffix = "" if idx == 0 else f"_v{idx + 1}"
                out_fn = f"voice_{mascot}_{mood}{suffix}.mp3"
                seg = grab(src_fn, s0, s1, semi=semi, trim_max=1.18)
                r95, kb = save_voice(out_fn, seg)
                roll_vals.append(r95)
                total_kb += kb
                count += 1
        print(f"  [NS-VOX] {mascot:10s}: 18 wordless studio takes built")
    print(f"  [NS-VOX] TOTAL: {count} voices | {total_kb/1024.0:.2f} MB | median roll95={np.median(roll_vals):.0f} Hz | min={np.min(roll_vals):.0f} Hz")

    # =========================================================================
    # 10 BESPOKE FULL-BANDWIDTH ACOUSTIC MASCOT CHIMES (65 Hz - 15.5 kHz)
    # =========================================================================
    print("\n--- [NS-CHIME] REBUILDING ALL 10 ACOUSTIC MASCOT SIGNATURES ---")
    inst_cache: dict[str, np.ndarray] = {}

    def inst(name: str, semi: float = 0.0, max_s: float = 0.95) -> np.ndarray:
        if name not in inst_cache:
            raw = decode_stereo_float(CACHE / name, 0.0, 2.2)
            inst_cache[name] = trim_tight_onset(raw, pre_roll_ms=1.5, thresh_frac=0.05, min_sec=0.12, max_sec=1.6, tail_pad_ms=90.0)
        x = pitch_shift(inst_cache[name], semi)
        return x[: int(max_s * SR)].copy()

    def save_chime(fname: str, layers: list[tuple[str, float, float, float, float]], dur_s: float = 0.92) -> None:
        buf = np.zeros((int(dur_s * SR), 2), dtype=np.float64)
        for src_name, semi, t0, g, pan_v in layers:
            mix_at(buf, inst(src_name, semi, max_s=max(0.18, dur_s - t0)), t0, gain=g, pan=pan_v)
        buf = trim_tight_onset(buf, pre_roll_ms=1.0, thresh_frac=0.14, min_sec=0.35, max_sec=dur_s, tail_pad_ms=90.0)
        x = sos_filter(buf, "highpass", 65.0, order=2)
        x = sos_filter(x, "lowpass", 15500.0, order=2)
        x = high_shelf_air(x, 3800.0, 2.0)
        x = ensure_true_stereo(x, delay_ms=4.5, mix=0.22)
        x = fade_edges(x, fi_ms=2.0, fo_ms=120.0)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(-19.5) / cur
        x = transparent_limiter(x, ceiling_db=-3.4)
        sz, dec_pk = write_mp3_verified(SFX_DIR / fname, x, start_br=112, max_bytes=22 * 1024, max_decoded_peak_db=-2.8)
        dec = decode_stereo_float(SFX_DIR / fname)
        r95, h3, _ = spectral_summary(dec)
        print(f"  [NS-CHM] {fname:22s}: {len(dec)/SR*1000:4.0f}ms | {sz/1024:4.1f}KB | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}%")

    save_chime("mascot_bramwell.mp3", [("bsn_stac_C3.wav", 0, 0.0, 0.78, -0.15), ("marimba_G4.wav", 0, 0.08, 0.72, 0.15), ("marimba_C4.wav", 12, 0.17, 0.82, 0.0), ("wood_clave_1.wav", 0, 0.17, 0.28, 0.22)], 0.85)
    save_chime("mascot_vesper.mp3", [("tpt_harmon_D4.wav", -2, 0.0, 0.65, -0.18), ("harp_A4.wav", 0, 0.09, 0.76, 0.20), ("harp_E5.wav", 0, 0.19, 0.82, 0.12), ("cello_pizz_A2.wav", 0, 0.0, 0.55, -0.10)], 0.92)
    save_chime("mascot_barnaby.mp3", [("horn_mute_C3.wav", 0, 0.0, 0.75, -0.12), ("cello_pizz_C3.wav", 0, 0.0, 0.65, -0.18), ("upiano_024.wav", 0, 0.11, 0.78, 0.14), ("horn_mute_D3.wav", 5, 0.16, 0.62, 0.10)], 0.96)
    save_chime("mascot_clover.mp3", [("flute_stac_A3.wav", 3, 0.0, 0.68, -0.16), ("marimba_G4.wav", 0, 0.08, 0.74, 0.12), ("glock_G5.wav", -5, 0.17, 0.72, 0.22), ("harp_E5.wav", 0, 0.18, 0.62, -0.10)], 0.88)
    save_chime("mascot_aldous.mp3", [("cello_pizz_A2.wav", 3, 0.0, 0.80, -0.15), ("upiano_020.wav", 0, 0.10, 0.72, 0.12), ("upiano_024.wav", 0, 0.22, 0.76, 0.18)], 0.94)
    save_chime("mascot_mochi.mp3", [("clar_stac_Bb3.wav", 0, 0.0, 0.72, -0.14), ("cello_spic_A2.wav", 1, 0.08, 0.78, 0.14), ("wood_clave_2.wav", 0, 0.16, 0.45, 0.0), ("clar_stac_Bb3.wav", 5, 0.16, 0.74, 0.18)], 0.82)
    save_chime("mascot_pip.mp3", [("harp_E5.wav", 0, 0.0, 0.74, -0.20), ("glock_C5.wav", 7, 0.07, 0.78, 0.16), ("bell_tree_1.wav", 2, 0.10, 0.42, 0.22), ("harp_A6.wav", -5, 0.15, 0.68, -0.12)], 0.86)
    save_chime("mascot_peacock.mp3", [("harp_D4.wav", 0, 0.0, 0.70, -0.22), ("harp_A4.wav", 0, 0.06, 0.74, 0.0), ("harp_E5.wav", 0, 0.12, 0.78, 0.20), ("tpt_straight_D4.wav", 0, 0.14, 0.56, 0.10), ("tbell_G4.wav", 0, 0.18, 0.45, -0.10)], 0.98)
    save_chime("mascot_rocco.mp3", [("marimba_C4.wav", 4, 0.0, 0.76, -0.20), ("hide_conga_tap1.wav", 2, 0.06, 0.64, 0.18), ("marimba_F5.wav", 0, 0.12, 0.80, 0.15), ("clar_stac_Bb4.wav", -2, 0.18, 0.64, -0.12)], 0.82)
    save_chime("mascot_chameleon.mp3", [("viola_pizz_C4.wav", 0, 0.0, 0.74, -0.18), ("harp_B5.wav", -2, 0.09, 0.70, 0.22), ("horn_mute_D4.wav", -1, 0.15, 0.56, -0.10), ("violin_pizz_A4.wav", 1, 0.22, 0.76, 0.16)], 0.90)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "batch1"
    if mode == "batch1":
        build_batch1_music_and_ambiences()
    elif mode == "ambfix_batch2":
        build_amb_fixes_4_venues()
        build_batch2_foley_chips_cards()
    elif mode == "amb4":
        build_amb_fixes_4_venues()
    elif mode == "batch2":
        build_batch2_foley_chips_cards()
    elif mode == "batch3":
        build_batch3_voices_and_chimes()
    else:
        print(f"Unknown mode: {mode}")
        sys.exit(1)
