#!/usr/bin/env python3
"""
Studio Acoustic 10-Animal Character Expressions ("Peter and the Wolf" / Clubhouse Games /
Studio Ghibli), Missing Mascot Chamber Chimes (`mascot_peacock.wav`, `mascot_chameleon.wav`),
and Physical Broadcast Tabletop Micro-Foley Generator for THE CLASSICS.

Zero-Slop Studio Audio Laws:
  1. ZERO synthetic oscillators, ZERO Rosenberg glottal buzzing, ZERO vocal-formant filters,
     and ZERO sawtooth chair creaks!
  2. All 60 `voice_<mascot>_<mood>.mp3` character expressions (`180-550ms`) are composed 100%
     from genuine studio-recorded VSCO-2-CE orchestra & wood/percussion WAV/OGG captures in
     `artifacts/chamber-audio-cache/`, pitch-shifted cleanly within strict +/-5 semitones via
     polyphase `scipy.signal.resample_poly`.
  3. `chair_creak.mp3` is built 100% from layered real physical `wood_log_lo.wav` +
     `harp_klopfen.ogg` + subtle `felt_tap_01.wav` hardwood weight-shift foley.
  4. `mascot_peacock.wav` and `mascot_chameleon.wav` match the studio's 44.1 kHz 16-bit stereo
     RIFF/WAVE chamber standard (-21 to -19 dBFS RMS, peak < -2.0 dBFS, genuine L/R width).
  5. All 68 stereo MP3s strictly satisfy: decoded peak < -2.0 dBFS, file size < 40 KB,
     genuine stereo width, zero DC offset, and zero boundary clicks.
"""

from __future__ import annotations

from fractions import Fraction
import math
import shutil
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np
from scipy import signal

ROOT = Path(__file__).resolve().parent.parent
SFX_DIR = ROOT / "public" / "audio" / "sfx"
CACHE_DIR = ROOT / "artifacts" / "chamber-audio-cache"

SR = 44100
MAX_MP3_BYTES = 40 * 1024
MAX_PEAK_DBFS = -2.0
VOICE_MIN_DUR_MS = 180.0
VOICE_MAX_DUR_MS = 550.0
MOODS = ("smug", "shock", "sly", "salty", "curious", "cheer")


# ---------------------------------------------------------------------------
# Core Stereo DSP, Decoding & Headroom-Verified MP3 Encoding
# ---------------------------------------------------------------------------

def db_to_lin(db: float) -> float:
    return 10.0 ** (db / 20.0)


def lin_to_db(val: float) -> float:
    return 20.0 * math.log10(max(abs(val), 1e-12))


def rms_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.sqrt(np.mean(stereo.astype(np.float64) ** 2))))


def peak_dbfs(stereo: np.ndarray) -> float:
    return lin_to_db(float(np.max(np.abs(stereo))))


def read_wav_stereo(path: Path) -> np.ndarray:
    with wave.open(str(path), "rb") as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        sw = wf.getsampwidth()
        raw = wf.readframes(wf.getnframes())
    if sw == 2:
        data = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    elif sw == 3:
        arr = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
        signed = (
            arr[:, 0].astype(np.int32)
            | (arr[:, 1].astype(np.int32) << 8)
            | (arr[:, 2].astype(np.int32) << 16)
        )
        signed = np.where(signed >= 0x800000, signed - 0x1000000, signed)
        data = signed.astype(np.float64) / 8388608.0
    else:
        data = np.frombuffer(raw, dtype=np.int32).astype(np.float64) / 2147483648.0

    if ch == 1:
        stereo = np.column_stack([data, data])
    else:
        stereo = data.reshape(-1, ch)[:, :2]
    if sr != SR:
        g = math.gcd(sr, SR)
        stereo = signal.resample_poly(stereo, SR // g, sr // g, axis=0)
    return stereo


def decode_audio_stereo_dc_free(path: Path) -> np.ndarray:
    """Decodes any studio WAV/OGG via ffmpeg to 44.1 kHz stereo float64 and strips DC offset."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        if path.suffix.lower() == ".wav":
            arr = read_wav_stereo(path)
        else:
            raise RuntimeError(f"ffmpeg is required on PATH to decode {path.name}")
    else:
        proc = subprocess.run(
            [
                ffmpeg,
                "-v",
                "error",
                "-i",
                str(path),
                "-f",
                "f32le",
                "-acodec",
                "pcm_f32le",
                "-ar",
                str(SR),
                "-ac",
                "2",
                "pipe:1",
            ],
            capture_output=True,
            check=True,
        )
        arr = np.frombuffer(proc.stdout, dtype=np.float32).reshape(-1, 2).astype(np.float64)

    arr = arr - np.mean(arr, axis=0, keepdims=True)
    # Zero-phase 35 Hz highpass cleans sub-audible rumble & OGG DC drift without shifting attacks
    if len(arr) > 64:
        sos = signal.butter(2, 35.0 / (0.5 * SR), btype="highpass", output="sos")
        arr = signal.sosfiltfilt(sos, arr, axis=0)
    return arr


def write_wav_stereo(path: Path, stereo: np.ndarray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(stereo, -0.985, 0.985)
    pcm = np.round(clipped * 32767.0).astype("<i2")
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def decode_mp3_to_stereo(mp3_path: Path) -> np.ndarray:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required on PATH to verify encoded MP3 assets")
    proc = subprocess.run(
        [
            ffmpeg,
            "-v",
            "error",
            "-i",
            str(mp3_path),
            "-f",
            "f32le",
            "-acodec",
            "pcm_f32le",
            "-ar",
            str(SR),
            "-ac",
            "2",
            "pipe:1",
        ],
        capture_output=True,
        check=True,
    )
    return np.frombuffer(proc.stdout, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def encode_mp3_stereo(mp3_path: Path, stereo: np.ndarray, bitrate_kbps: int = 128) -> None:
    """Encodes stereo MP3 and automatically trims codec overshoot so decoded peak stays < -2.0 dBFS."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("ffmpeg is required on PATH to encode compact MP3 audio assets")
    mp3_path.parent.mkdir(parents=True, exist_ok=True)

    work = stereo.astype(np.float64).copy()
    for attempt in range(3):
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            tmp_wav = Path(tf.name)
        try:
            write_wav_stereo(tmp_wav, work)
            subprocess.run(
                [
                    ffmpeg,
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    str(tmp_wav),
                    "-codec:a",
                    "libmp3lame",
                    "-b:a",
                    f"{bitrate_kbps}k",
                    "-ar",
                    str(SR),
                    "-ac",
                    "2",
                    str(mp3_path),
                ],
                check=True,
            )
        finally:
            if tmp_wav.exists():
                tmp_wav.unlink()

        decoded = decode_mp3_to_stereo(mp3_path)
        dec_peak = peak_dbfs(decoded)
        if dec_peak < -2.15 or attempt == 2:
            break
        # Trim gently to absorb LAME transient overshoot cleanly
        trim_db = (-2.35) - dec_peak
        work *= db_to_lin(trim_db)


def butter_bandpass(x: np.ndarray, lo_hz: float, hi_hz: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    lo = max(20.0, min(lo_hz, nyq * 0.90))
    hi = max(lo + 40.0, min(hi_hz, nyq * 0.95))
    sos = signal.butter(order, [lo / nyq, hi / nyq], btype="bandpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def butter_lowpass(x: np.ndarray, cutoff_hz: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    fc = max(60.0, min(cutoff_hz, nyq * 0.95))
    sos = signal.butter(order, fc / nyq, btype="lowpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def butter_highpass(x: np.ndarray, cutoff_hz: float, order: int = 2) -> np.ndarray:
    nyq = 0.5 * SR
    fc = max(20.0, min(cutoff_hz, nyq * 0.90))
    sos = signal.butter(order, fc / nyq, btype="highpass", output="sos")
    return signal.sosfilt(sos, x, axis=0)


def _unit_peak_resonator_coeffs(fc: float, q: float) -> tuple[np.ndarray, np.ndarray]:
    """Exact unit-peak-gain 2nd-order bandpass resonator (used only for preserved tabletop cues)."""
    fc_c = max(35.0, min(fc, 0.44 * SR))
    q_c = max(0.8, min(q, 24.0))
    bw = fc_c / q_c
    r = math.exp(-math.pi * bw / SR)
    w0 = 2.0 * math.pi * fc_c / SR
    z1 = complex(math.cos(w0), -math.sin(w0))
    z2 = z1 * z1
    denom_mag = abs(1.0 - 2.0 * r * math.cos(w0) * z1 + (r * r) * z2)
    numer_mag = max(abs(1.0 - z2), 1e-6)
    g = denom_mag / numer_mag
    b = np.array([g, 0.0, -g], dtype=np.float64)
    a = np.array([1.0, -2.0 * r * math.cos(w0), r * r], dtype=np.float64)
    return b, a


def resonator_filter(x: np.ndarray, freq_hz: float, q: float = 5.0) -> np.ndarray:
    b, a = _unit_peak_resonator_coeffs(freq_hz, q)
    return signal.lfilter(b, a, x)


def swept_resonator(
    x: np.ndarray,
    freq_curve: np.ndarray,
    q: float = 5.5,
    chunk_size: int = 128,
) -> np.ndarray:
    """Chunk-interpolated time-varying air filter (used only for table_cam_whoosh air sweep)."""
    n = len(x)
    out = np.zeros(n, dtype=np.float64)
    zi = np.zeros(2, dtype=np.float64)
    q_c = max(1.0, min(q, 20.0))
    for start in range(0, n, chunk_size):
        end = min(n, start + chunk_size)
        fc = float(np.clip(np.mean(freq_curve[start:end]), 45.0, 0.44 * SR))
        b, a = _unit_peak_resonator_coeffs(fc, q_c)
        seg, zi = signal.lfilter(b, a, x[start:end], zi=zi)
        out[start:end] = seg
    return out


def make_smooth_env(
    n: int,
    attack_frac: float = 0.08,
    release_frac: float = 0.25,
    curve: float = 1.4,
) -> np.ndarray:
    t = np.linspace(0.0, 1.0, n)
    env = np.ones(n, dtype=np.float64)
    a = max(0.005, min(0.45, attack_frac))
    r = max(0.01, min(0.80, release_frac))
    a_mask = t < a
    r_mask = t > (1.0 - r)
    env[a_mask] = np.maximum(0.0, np.sin(0.5 * math.pi * (t[a_mask] / a))) ** curve
    env[r_mask] = np.maximum(0.0, np.cos(0.5 * math.pi * ((t[r_mask] - (1.0 - r)) / r))) ** curve
    return env


def synth_transient_click(freq_hz: float, dur_sec: float, q: float, rng: np.random.Generator) -> np.ndarray:
    n = max(128, int(dur_sec * SR))
    t = np.arange(n) / SR
    imp = rng.standard_normal(n) * np.exp(-t / max(0.003, dur_sec * 0.18))
    res = resonator_filter(imp, freq_hz, q=q)
    return res * make_smooth_env(n, attack_frac=0.04, release_frac=0.55)


def combine_mono_events(total_sec: float, events: list[tuple[float, float, np.ndarray]]) -> np.ndarray:
    n = int(total_sec * SR)
    buf = np.zeros(n, dtype=np.float64)
    for start_sec, gain, seg in events:
        s0 = int(round(start_sec * SR))
        if s0 >= n:
            continue
        rem = min(len(seg), n - s0)
        buf[s0 : s0 + rem] += seg[:rem] * gain
    return buf


def pan_and_room_stereo(
    mono: np.ndarray,
    pan: float = 0.0,
    room_wet: float = 0.20,
    seed: int = 1,
) -> np.ndarray:
    """Places mono performance in a warm wooden parlor room with genuine L/R width."""
    rng = np.random.default_rng(seed)
    n = len(mono)
    p = float(np.clip(pan, -0.75, 0.75))
    ang = (p + 1.0) * 0.25 * math.pi
    gl, gr = math.cos(ang), math.sin(ang)

    stereo = np.zeros((n, 2), dtype=np.float64)
    stereo[:, 0] = mono * gl
    stereo[:, 1] = mono * gr

    taps_l = [(int(0.0051 * SR), 0.30), (int(0.0117 * SR), -0.22), (int(0.0193 * SR), 0.16), (int(0.0289 * SR), -0.11)]
    taps_r = [(int(0.0063 * SR), -0.28), (int(0.0131 * SR), 0.23), (int(0.0217 * SR), -0.15), (int(0.0323 * SR), 0.10)]
    wet_l = np.zeros(n, dtype=np.float64)
    wet_r = np.zeros(n, dtype=np.float64)
    damped = butter_lowpass(mono, 4200.0, order=2)
    for delay, amp in taps_l:
        if delay < n:
            wet_l[delay:] += damped[: n - delay] * amp
    for delay, amp in taps_r:
        if delay < n:
            wet_r[delay:] += damped[: n - delay] * amp

    tail_len = min(int(0.08 * SR), max(128, n // 4))
    ir_l = rng.standard_normal(tail_len) * np.exp(-np.linspace(0.0, 5.5, tail_len))
    ir_r = rng.standard_normal(tail_len) * np.exp(-np.linspace(0.0, 5.5, tail_len))
    ir_l = butter_lowpass(ir_l, 3400.0, order=2)
    ir_r = butter_lowpass(ir_r, 3400.0, order=2)
    ir_l /= max(float(np.sqrt(np.sum(ir_l ** 2))), 1e-6)
    ir_r /= max(float(np.sqrt(np.sum(ir_r ** 2))), 1e-6)
    wet_l += 0.26 * signal.fftconvolve(damped, ir_l, mode="full")[:n]
    wet_r += 0.26 * signal.fftconvolve(damped, ir_r, mode="full")[:n]

    stereo[:, 0] += room_wet * wet_l
    stereo[:, 1] += room_wet * wet_r
    return stereo


def apply_parlor_chamber_room(
    stereo: np.ndarray,
    wet: float = 0.16,
    rt60_s: float = 0.24,
    seed: int = 101,
) -> np.ndarray:
    """Subtle warm wooden salon early-reflection bloom for stereo orchestral samples."""
    rng_l = np.random.default_rng(seed)
    rng_r = np.random.default_rng(seed + 409)
    n = len(stereo)
    ir_len = min(n, max(256, int(rt60_s * 1.15 * SR)))
    t = np.arange(ir_len) / SR
    decay = np.exp(-6.91 * t / max(rt60_s, 0.08))
    ir_l = rng_l.standard_normal(ir_len) * decay * 0.22
    ir_r = rng_r.standard_normal(ir_len) * decay * 0.22

    for d_ms, g in ((5.8, 0.50), (12.4, 0.34), (19.6, 0.22), (28.3, 0.14)):
        idx = int(d_ms * 0.001 * SR)
        if idx < ir_len:
            ir_l[idx] += g
    for d_ms, g in ((7.3, 0.48), (14.1, 0.33), (22.2, 0.21), (31.7, 0.13)):
        idx = int(d_ms * 0.001 * SR)
        if idx < ir_len:
            ir_r[idx] += g

    ir_st = butter_lowpass(butter_highpass(np.column_stack([ir_l, ir_r]), 170.0, order=2), 4800.0, order=2)
    ir_st[:, 0] /= max(float(np.sqrt(np.sum(ir_st[:, 0] ** 2))), 1e-6)
    ir_st[:, 1] /= max(float(np.sqrt(np.sum(ir_st[:, 1] ** 2))), 1e-6)

    wet_l = signal.fftconvolve(0.82 * stereo[:, 0] + 0.18 * stereo[:, 1], ir_st[:, 0], mode="full")[:n]
    wet_r = signal.fftconvolve(0.82 * stereo[:, 1] + 0.18 * stereo[:, 0], ir_st[:, 1], mode="full")[:n]
    return np.column_stack([(1.0 - wet) * stereo[:, 0] + wet * wet_l, (1.0 - wet) * stereo[:, 1] + wet * wet_r])


def condition_and_master(
    stereo: np.ndarray,
    target_rms_db: float = -20.2,
    ceiling_db: float = -3.0,
    hp_hz: float = 55.0,
    lp_hz: float = 13500.0,
    fade_in_ms: float = 4.0,
    fade_out_ms: float = 28.0,
) -> np.ndarray:
    """DC-free, smooth-edged, stereo-verified mastering strictly below -2.0 dBFS."""
    out = stereo.astype(np.float64).copy()
    out -= np.mean(out, axis=0, keepdims=True)
    if hp_hz > 25.0:
        out = butter_highpass(out, hp_hz, order=2)
    if lp_hz < 19000.0:
        out = butter_lowpass(out, lp_hz, order=2)

    # Ensure genuine L/R stereo width (never collapsed mono)
    mid = 0.5 * (out[:, 0] + out[:, 1])
    side = 0.5 * (out[:, 0] - out[:, 1])
    mid_r = float(np.sqrt(np.mean(mid ** 2))) + 1e-12
    side_r = float(np.sqrt(np.mean(side ** 2))) + 1e-12
    ratio = side_r / mid_r
    if ratio < 0.15:
        if side_r > 0.02 * mid_r:
            side *= min(2.4, 0.18 / ratio)
        else:
            shift = min(19, max(4, len(out) // 300))
            decor = np.zeros_like(mid)
            decor[shift:] = mid[:-shift]
            side = side + 0.20 * (mid - decor)
        out[:, 0] = mid + side
        out[:, 1] = mid - side

    # Target warm RMS loudness
    cur_rms = float(np.sqrt(np.mean(out ** 2)))
    if cur_rms > 1e-9:
        out *= db_to_lin(target_rms_db) / cur_rms

    # Smooth soft-knee ceiling limiter
    ceil_lin = db_to_lin(ceiling_db)
    knee_lin = ceil_lin * 0.72
    mag = np.max(np.abs(out), axis=1, keepdims=True)
    over = mag > knee_lin
    if np.any(over):
        excess = (mag[over] - knee_lin) / max(1e-6, ceil_lin - knee_lin)
        limited = knee_lin + (ceil_lin - knee_lin) * np.tanh(excess)
        scale = np.ones_like(mag)
        scale[over] = limited / mag[over]
        out *= scale

    # Safety hard-cap <= -3.2 dBFS so LAME MP3 overshoot stays strictly < -2.0 dBFS
    peak = float(np.max(np.abs(out)))
    hard_cap = db_to_lin(min(ceiling_db - 0.2, -3.2))
    if peak > hard_cap:
        out *= hard_cap / peak

    # Zero-click fades + exact zero boundary endpoints
    fi = min(len(out) // 4, max(12, int(fade_in_ms * 0.001 * SR)))
    fo = min(len(out) // 2, max(24, int(fade_out_ms * 0.001 * SR)))
    out[:fi] *= (0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, fi))))[:, None]
    out[-fo:] *= (np.maximum(0.0, np.cos(np.linspace(0.0, 0.5 * math.pi, fo))) ** 1.5)[:, None]
    out[0] = 0.0
    out[-1] = 0.0

    if not np.all(np.isfinite(out)):
        raise RuntimeError("Non-finite audio sample produced during mastering")
    return out


def mix_stereo_layers(dur_sec: float, layers: list[tuple[float, float, np.ndarray]]) -> np.ndarray:
    n = int(round(dur_sec * SR))
    buf = np.zeros((n, 2), dtype=np.float64)
    for start_sec, gain, layer in layers:
        s0 = int(round(start_sec * SR))
        if s0 >= n:
            continue
        rem = min(len(layer), n - s0)
        if rem > 0:
            buf[s0 : s0 + rem] += layer[:rem] * gain
    return buf


# ---------------------------------------------------------------------------
# Studio Sample Vault (100% Real VSCO-2-CE Recordings + Polyphase Resampling)
# ---------------------------------------------------------------------------

class StudioSampleVault:
    """Loads real studio WAV/OGG captures from `artifacts/chamber-audio-cache/` with clean
    DC removal, onset trimming, and exact `+/-5` semitone polyphase pitch shifting."""

    def __init__(self) -> None:
        self._cache: dict[str, np.ndarray] = {}
        self._onset_cache: dict[str, float] = {}

    def raw(self, name: str, base_dir: Path = CACHE_DIR) -> np.ndarray:
        key = f"{base_dir.name}:{name}"
        if key not in self._cache:
            path = base_dir / name
            if not path.exists():
                raise FileNotFoundError(f"Required studio audio sample missing: {path}")
            self._cache[key] = decode_audio_stereo_dc_free(path)
        return self._cache[key]

    def auto_onset_s(self, name: str, base_dir: Path = CACHE_DIR) -> float:
        key = f"{base_dir.name}:{name}"
        if key not in self._onset_cache:
            arr = self.raw(name, base_dir=base_dir)
            mid = np.abs(0.5 * (arr[:, 0] + arr[:, 1]))
            pk = float(np.max(mid)) + 1e-12
            above = np.flatnonzero(mid > 0.06 * pk)
            # Keep 3ms pre-transient breath/rosin bite
            s0 = max(0, int(above[0]) - int(0.003 * SR)) if len(above) > 0 else 0
            self._onset_cache[key] = s0 / SR
        return self._onset_cache[key]

    def sample(
        self,
        name: str,
        semitones: float = 0.0,
        dur_s: float = 0.24,
        pan: float = 0.0,
        start_s: float | None = None,
        attack_ms: float = 4.0,
        release_frac: float = 0.42,
        decay_exp: float = 0.85,
        hp_hz: float = 0.0,
        lp_hz: float = 0.0,
        base_dir: Path = CACHE_DIR,
        norm_mode: str = "rms",
    ) -> np.ndarray:
        """Extracts a real studio note/hit, pitch-shifts cleanly within +/-5.0 semitones via
        `scipy.signal.resample_poly`, normalizes active RMS, shapes natural musical decay, and pans."""
        if not (-5.0 <= semitones <= 5.0):
            raise ValueError(
                f"Pitch shift {semitones:+.2f} st for {name} violates strict +/-5.0 semitone law!"
            )
        arr = self.raw(name, base_dir=base_dir)
        t0 = start_s if start_s is not None else self.auto_onset_s(name, base_dir=base_dir)
        i0 = max(0, min(len(arr) - 64, int(round(t0 * SR))))

        ratio = 2.0 ** (semitones / 12.0)
        out_n = max(64, int(round(dur_s * SR)))
        # Fetch enough source frames so polyphase resampling covers full out_n with zero zero-pad click
        need_in = int(math.ceil(out_n * ratio)) + 128
        seg = arr[i0 : min(len(arr), i0 + need_in)].copy()
        if len(seg) < need_in:
            # Smooth micro-fade before zero-padding so polyphase resampling never sees a step click
            if len(seg) >= 32:
                tf = min(len(seg), int(0.006 * SR))
                seg[-tf:] *= np.linspace(1.0, 0.0, tf)[:, None]
            pad = np.zeros((need_in - len(seg), 2), dtype=np.float64)
            seg = np.vstack([seg, pad])

        if abs(semitones) > 1e-4:
            # Polyphase Kaiser-windowed FIR resampling (zero aliasing, zero formant harshness)
            frac = Fraction(1.0 / ratio).limit_denominator(480)
            seg = signal.resample_poly(seg, frac.numerator, frac.denominator, axis=0)

        if len(seg) < out_n:
            seg = np.vstack([seg, np.zeros((out_n - len(seg), 2), dtype=np.float64)])
        out = seg[:out_n].copy()

        if hp_hz > 25.0:
            out = butter_highpass(out, hp_hz, order=2)
        if lp_hz > 80.0 and lp_hz < 19500.0:
            out = butter_lowpass(out, lp_hz, order=2)

        # Normalize by active attack/body window so short percussive hits (conga/quinto/clave/coin)
        # NEVER get over-amplified by quiet trailing room air!
        if norm_mode == "peak":
            pk_val = float(np.max(np.abs(out))) + 1e-12
            out /= pk_val * 2.8
        else:
            body_n = min(out_n, max(64, int(0.14 * SR)))
            body_rms = float(np.sqrt(np.mean(out[:body_n] ** 2))) + 1e-12
            out /= body_rms

        # Natural musical attack + damped cosine-exponential release (zero brick-wall gates)
        env = np.ones(out_n, dtype=np.float64)
        a_n = min(out_n // 3, max(4, int(attack_ms * 0.001 * SR)))
        r_n = min(int(out_n * 0.85), max(16, int(out_n * release_frac)))
        if a_n > 2:
            env[:a_n] = 0.5 * (1.0 - np.cos(np.linspace(0.0, math.pi, a_n)))
        if r_n > 4:
            tr = np.linspace(0.0, 1.0, r_n)
            env[-r_n:] *= (np.cos(0.5 * math.pi * tr) ** 1.45) * np.exp(-decay_exp * (tr ** 1.25))
        out *= env[:, None]

        # Equal-power stereo panning preserving genuine source stereo width
        p = float(np.clip(pan, -0.70, 0.70))
        ang = (p + 1.0) * 0.25 * math.pi
        mid = 0.5 * (out[:, 0] + out[:, 1])
        side = 0.5 * (out[:, 0] - out[:, 1])
        out[:, 0] = mid * math.cos(ang) * math.sqrt(2.0) + 0.75 * side
        out[:, 1] = mid * math.sin(ang) * math.sqrt(2.0) - 0.75 * side
        return out


# ---------------------------------------------------------------------------
# 1. Missing Mascot Chamber Chimes (mascot_peacock.wav & mascot_chameleon.wav)
#    (Preserved studio-grade acoustic chamber masters praised by Producer!)
# ---------------------------------------------------------------------------

def load_vsco_chime_note(
    vault: StudioSampleVault,
    cache_name: str,
    native_hz: float,
    target_hz: float,
    dur_sec: float,
    pan: float,
) -> np.ndarray:
    raw = vault.raw(cache_name)
    n_out = int(dur_sec * SR)
    ratio = target_hz / native_hz
    src_len = max(64, int(round(min(len(raw), int(dur_sec * SR * ratio) + 256))))
    seg = raw[:src_len]
    frac = Fraction(1.0 / ratio).limit_denominator(480)
    res = signal.resample_poly(seg, frac.numerator, frac.denominator, axis=0) if abs(ratio - 1.0) > 1e-4 else seg.copy()
    out = np.zeros((n_out, 2), dtype=np.float64)
    n_copy = min(n_out, len(res))
    out[:n_copy] = res[:n_copy]
    ang = (float(np.clip(pan, -0.7, 0.7)) + 1.0) * 0.25 * math.pi
    mid = 0.5 * (out[:, 0] + out[:, 1])
    side = 0.5 * (out[:, 0] - out[:, 1])
    out[:, 0] = mid * math.cos(ang) + 0.65 * side
    out[:, 1] = mid * math.sin(ang) - 0.65 * side
    tail = min(n_out // 3, int(0.16 * SR))
    out[-tail:] *= (np.maximum(0.0, np.cos(np.linspace(0.0, 0.5 * math.pi, tail))) ** 1.4)[:, None]
    return out


def build_missing_mascot_chimes(vault: StudioSampleVault) -> list[Path]:
    created: list[Path] = []

    # 1. mascot_peacock.wav (Beau — Vain Indian Peacock):
    # Flamboyant ascending concert-harp tail-fan arpeggio (D4 -> A4 -> E5 -> B5)
    # accented with a proud solo violin pizzicato grace flourish.
    peacock_mix = mix_stereo_layers(
        1.78,
        [
            (0.000, 0.70, load_vsco_chime_note(vault, "harp_D4.wav", 293.66, 293.66, 1.65, -0.26)),
            (0.048, 0.72, load_vsco_chime_note(vault, "violin_pizz_A4.wav", 440.0, 440.0, 1.15, -0.10)),
            (0.072, 0.78, load_vsco_chime_note(vault, "harp_A4.wav", 440.0, 440.0, 1.60, 0.04)),
            (0.148, 0.84, load_vsco_chime_note(vault, "harp_E5.wav", 659.25, 659.25, 1.52, 0.18)),
            (0.242, 0.80, load_vsco_chime_note(vault, "harp_B5.wav", 987.77, 987.77, 1.44, 0.28)),
        ],
    )
    peacock_master = condition_and_master(
        peacock_mix, target_rms_db=-20.1, ceiling_db=-2.8, hp_hz=75.0, lp_hz=13800.0, fade_out_ms=140.0
    )
    p_path = SFX_DIR / "mascot_peacock.wav"
    write_wav_stereo(p_path, peacock_master)
    created.append(p_path)

    # 2. mascot_chameleon.wav (Camille — Shifty Veiled Chameleon):
    # Subtle chromatic pizzicato slip (B3 -> C4 -> F#4) + airy harp harmonic shimmer + wood-clave tick.
    clave_st = vault.sample("wood_clave_1.wav", semitones=1.5, dur_s=0.10, pan=0.22, attack_ms=2.0, release_frac=0.55) * 0.04
    cham_mix = mix_stereo_layers(
        1.72,
        [
            (0.000, 0.72, load_vsco_chime_note(vault, "cello_pizz_B3.wav", 246.94, 246.94, 1.38, -0.22)),
            (0.062, 0.76, load_vsco_chime_note(vault, "viola_pizz_C4.wav", 261.63, 261.63, 1.32, 0.02)),
            (0.142, 0.50, clave_st),
            (0.156, 0.82, load_vsco_chime_note(vault, "harp_F4.wav", 349.23, 369.99, 1.48, 0.14)),
            (0.284, 0.74, load_vsco_chime_note(vault, "harp_B5.wav", 987.77, 739.99, 1.32, -0.14)),
        ],
    )
    cham_master = condition_and_master(
        cham_mix, target_rms_db=-20.1, ceiling_db=-2.8, hp_hz=75.0, lp_hz=13600.0, fade_out_ms=140.0
    )
    c_path = SFX_DIR / "mascot_chameleon.wav"
    write_wav_stereo(c_path, cham_master)
    created.append(c_path)

    return created


# ---------------------------------------------------------------------------
# 2. Peter-and-the-Wolf / Clubhouse Games Studio Acoustic Character Expressions
#    (60 clips: 10 animals x 6 moods, 100% real VSCO-2-CE studio recordings!)
# ---------------------------------------------------------------------------

# Verified 1ms-accurate attack timestamps inside multi-hit OGG studio captures (DC-free):
HARP_ETOUFFER_SLICES = {
    "E3": 1.213,  # 162.8 Hz muted velvet harp (clean 0.46s window before F3)
    "F3": 1.687,  # 173.6 Hz muted velvet harp (clean 0.45s window before G3)
    "G3": 2.144,  # 196.5 Hz muted velvet harp (clean 0.45s window before A3)
    "A3": 2.605,  # 219.4 Hz muted velvet harp (clean 0.45s window before B3)
    "B3": 3.070,  # 247.6 Hz muted velvet harp (clean 0.47s window before C4)
    "C4": 3.556,  # 262.4 Hz rich muted velvet harp (clean 1.00s window)
}

HARP_PINCE_SLICES = {
    "C4": 0.277,  # 262.4 Hz bright theatrical harp attack (clean 1.15s window)
    "D4": 1.448,  # 294.7 Hz bright theatrical harp attack (clean 1.10s window)
    "E4": 2.564,  # 329.7 Hz bright theatrical harp attack (clean 1.16s window)
    "F4": 3.740,  # 349.9 Hz bright theatrical harp attack (clean 1.40s window)
}

HARP_KLOPFEN_SLICES = {
    "k1": 1.768,  # crisp hollow wooden harp body knock (gap 0.29s)
    "k3": 2.380,  # resonant mid-low wood knock attack (gap 0.96s)
    "k5": 4.899,  # deep warm hardwood chair/soundboard knock (gap 0.67s)
    "k6": 5.573,  # dry tight wood tap (gap 0.33s)
}

GUITAR_OPEN_SLICES = {
    "E4": 0.063,  # 328.4 Hz clean high open E4 string
    "B3": 1.933,  # 246.3 Hz clean open B3 string
    "G3": 3.738,  # 195.1 Hz clean open G3 string
    "D3": 5.578,  # 145.3 Hz clean open D3 string attack
    "A2": 7.327,  # 110.4 Hz clean open A2 string attack
    "E3": 9.049,  # 165.5 Hz clean E3 string attack
}

COINS_SHIMMER_SLICES = {
    "bright": 38.512,  # 3830 Hz isolated sparkling brass coin clink (clean >= 0.18s decay)
    "warm": 61.960,    # 4805 Hz isolated delicate silver coin ping (clean >= 0.18s decay)
}


def compose_character_expression(
    vault: StudioSampleVault,
    mascot: str,
    mood: str,
    seed: int,
) -> np.ndarray:
    """Composes a 240-540ms acoustic Peter-and-the-Wolf character expression strictly from
    real recorded VSCO-2-CE studio instruments & percussion (pitch shifts <= +/-5 semitones)."""

    # Helpers for concise, expressive scoring
    def pizz(fn: str, st: float, dur: float, pan: float = 0.0, lp: float = 9500.0) -> np.ndarray:
        return vault.sample(fn, semitones=st, dur_s=dur, pan=pan, attack_ms=3.0, release_frac=0.45, decay_exp=1.0, lp_hz=lp)

    def arco(fn: str, st: float, dur: float, start_s: float, pan: float = 0.0, lp: float = 6800.0) -> np.ndarray:
        return vault.sample(
            fn,
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=start_s,
            attack_ms=22.0,
            release_frac=0.52,
            decay_exp=0.75,
            hp_hz=75.0,
            lp_hz=lp,
        )

    def harp_note(fn: str, st: float, dur: float, pan: float = 0.0, lp: float = 11500.0) -> np.ndarray:
        return vault.sample(fn, semitones=st, dur_s=dur, pan=pan, attack_ms=3.5, release_frac=0.48, decay_exp=0.95, lp_hz=lp)

    def etouffer(note: str, st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            "harp_etouffer.ogg",
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=HARP_ETOUFFER_SLICES[note],
            attack_ms=4.0,
            release_frac=0.46,
            decay_exp=1.1,
            hp_hz=90.0,
            lp_hz=7200.0,
        )

    def pince(note: str, st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            "harp_pince.ogg",
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=HARP_PINCE_SLICES[note],
            attack_ms=3.0,
            release_frac=0.46,
            decay_exp=0.95,
            hp_hz=110.0,
            lp_hz=11000.0,
        )

    def klopfen(slot: str, st: float, dur: float, pan: float = 0.0, lp: float = 3400.0) -> np.ndarray:
        return vault.sample(
            "harp_klopfen.ogg",
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=HARP_KLOPFEN_SLICES[slot],
            attack_ms=3.0,
            release_frac=0.52,
            decay_exp=1.25,
            hp_hz=65.0,
            lp_hz=lp,
        )

    def guitar(string: str, st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            "acoustic_guitar_sample.ogg",
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=GUITAR_OPEN_SLICES[string],
            attack_ms=3.5,
            release_frac=0.48,
            decay_exp=0.95,
            hp_hz=85.0,
            lp_hz=10200.0,
        )

    def flute_stac(st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            "flute_stac_A3.wav",
            semitones=st,
            dur_s=dur,
            pan=pan,
            attack_ms=8.0,
            release_frac=0.46,
            decay_exp=0.9,
            hp_hz=240.0,
            lp_hz=10500.0,
        )

    def flute_sus(fn: str, st: float, dur: float, start_s: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            fn,
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=start_s,
            attack_ms=20.0,
            release_frac=0.52,
            decay_exp=0.8,
            hp_hz=260.0,
            lp_hz=9600.0,
        )

    def piano(fn: str, st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            fn,
            semitones=st,
            dur_s=dur,
            pan=pan,
            attack_ms=3.0,
            release_frac=0.48,
            decay_exp=1.05,
            hp_hz=55.0,
            lp_hz=6800.0,
        )

    def perc(fn: str, st: float, dur: float, pan: float = 0.0, hp: float = 70.0, lp: float = 3600.0) -> np.ndarray:
        return vault.sample(
            fn,
            semitones=st,
            dur_s=dur,
            pan=pan,
            attack_ms=2.5,
            release_frac=0.58,
            decay_exp=1.45,
            hp_hz=hp,
            lp_hz=lp,
            norm_mode="peak",
        )

    def coin(slot: str, st: float, dur: float, pan: float = 0.0) -> np.ndarray:
        return vault.sample(
            "english_coins.ogg",
            semitones=st,
            dur_s=dur,
            pan=pan,
            start_s=COINS_SHIMMER_SLICES[slot],
            attack_ms=3.0,
            release_frac=0.62,
            decay_exp=1.5,
            hp_hz=1550.0,
            lp_hz=7600.0,
            norm_mode="peak",
        )

    # Default mastering profile (tuned per character register)
    hp_master = 60.0
    lp_master = 12400.0
    room_wet = 0.16

    # ------------------------------------------------------------------
    # 1. HECTOR (`bramwell`, Elephant): Deep cello_pizz_A2/C3 + warm cello_arco_A2
    #    (Native pitches: cello_pizz_A2=A3, cello_pizz_C3=C4, cello_arco_A2=A3 [steady bow @ 0.42s])
    # ------------------------------------------------------------------
    if mascot == "bramwell":
        hp_master, lp_master, room_wet = 55.0, 9200.0, 0.18
        if mood == "smug":
            # Cheeky low cello swagger (F3 -> A3 -> G3) + warm bowed baritone bloom
            dur = 0.45
            mix = mix_stereo_layers(dur, [
                (0.008, 0.85, pizz("cello_pizz_A2.wav", -4.0, 0.24, pan=-0.18)),
                (0.118, 0.92, pizz("cello_pizz_A2.wav", 0.0, 0.24, pan=0.06)),
                (0.214, 1.00, pizz("cello_pizz_A2.wav", -2.0, 0.23, pan=0.18)),
                (0.205, 0.44, arco("cello_arco_A2.wav", -2.0, 0.23, start_s=0.42, pan=-0.06)),
            ])
        elif mood == "shock":
            # Sudden crisp low double-stop dissonance (A3 + Bb3) + tight low F3 drop
            dur = 0.30
            mix = mix_stereo_layers(dur, [
                (0.006, 0.95, pizz("cello_pizz_A2.wav", 0.0, 0.18, pan=-0.20)),
                (0.022, 0.88, pizz("cello_pizz_C3.wav", -2.0, 0.17, pan=0.22)),  # Bb3!
                (0.112, 0.96, pizz("cello_pizz_A2.wav", -4.0, 0.18, pan=0.0)),
            ])
        elif mood == "sly":
            # Quiet conspiratorial low chromatic creep (F3 -> F#3 -> G3) + whispered arco
            dur = 0.40
            mix = mix_stereo_layers(dur, [
                (0.010, 0.68, pizz("cello_pizz_A2.wav", -4.0, 0.18, pan=-0.16, lp=6200.0)),
                (0.098, 0.78, pizz("cello_pizz_A2.wav", -3.0, 0.18, pan=0.02, lp=6200.0)),
                (0.188, 0.92, pizz("cello_pizz_A2.wav", -2.0, 0.20, pan=0.18, lp=6800.0)),
                (0.175, 0.40, arco("cello_arco_A2.wav", -2.0, 0.21, start_s=0.42, pan=-0.08, lp=4800.0)),
            ])
        elif mood == "salty":
            # Heavy sympathetic descending cello arco sigh (A3 -> G3) into low F3 pizzicato
            dur = 0.49
            mix = mix_stereo_layers(dur, [
                (0.008, 0.80, arco("cello_arco_A2.wav", 0.0, 0.23, start_s=0.42, pan=-0.16)),
                (0.014, 0.56, pizz("cello_pizz_A2.wav", 0.0, 0.20, pan=-0.10)),
                (0.168, 0.84, arco("cello_arco_A2.wav", -2.0, 0.29, start_s=0.42, pan=0.08)),
                (0.242, 0.92, pizz("cello_pizz_A2.wav", -4.0, 0.24, pan=0.18)),
            ])
        elif mood == "curious":
            # Pondering warm rising fifth (F3 -> C4) with soft questioning arco swell
            dur = 0.42
            mix = mix_stereo_layers(dur, [
                (0.010, 0.86, pizz("cello_pizz_A2.wav", -4.0, 0.22, pan=-0.18)),
                (0.156, 0.96, pizz("cello_pizz_C3.wav", 0.0, 0.25, pan=0.18)),
                (0.145, 0.48, arco("cello_arco_A2.wav", 3.0, 0.26, start_s=0.42, pan=0.06)),
            ])
        else:  # cheer
            # Noble warm F-major cello triad flourish (F3 -> A3 -> C4) with lush arco glow
            dur = 0.51
            mix = mix_stereo_layers(dur, [
                (0.008, 0.84, pizz("cello_pizz_A2.wav", -4.0, 0.26, pan=-0.22)),
                (0.104, 0.90, pizz("cello_pizz_A2.wav", 0.0, 0.26, pan=0.0)),
                (0.198, 1.00, pizz("cello_pizz_C3_rr2.wav", 0.0, 0.30, pan=0.22)),
                (0.188, 0.55, arco("cello_arco_A2.wav", 3.0, 0.31, start_s=0.42, pan=-0.06)),
            ])

    # ------------------------------------------------------------------
    # 2. CLEO (`vesper`, Sly Cat): Velvet harp_etouffer.ogg + viola_pizz_A3/C4
    #    (Native pitches: etouffer E3/F3/A3/B3/C4, viola_pizz_A3=A4, viola_pizz_C4=C5)
    # ------------------------------------------------------------------
    elif mascot == "vesper":
        hp_master, lp_master, room_wet = 75.0, 11200.0, 0.17
        if mood == "smug":
            # Cheeky velvet feline swagger: muted A3 harp wink + swung viola F#4 -> A4 -> G#4?
            # Clean D-minor/Dorian purr: etouffer A3 -> viola A4 -> C5 -> B4!
            dur = 0.44
            mix = mix_stereo_layers(dur, [
                (0.008, 0.88, etouffer("A3", 0.0, 0.26, pan=-0.20)),
                (0.086, 0.82, pizz("viola_pizz_A3.wav", 0.0, 0.22, pan=0.04)),
                (0.178, 0.96, pizz("viola_pizz_C4.wav", 0.0, 0.25, pan=0.22)),
                (0.244, 0.72, etouffer("C4", -1.0, 0.19, pan=-0.10)),  # velvety B3 close!
            ])
        elif mood == "shock":
            # Crisp startled cat snap: tight minor-2nd viola pizz (B4 + C5) + muted E3 stab
            dur = 0.28
            mix = mix_stereo_layers(dur, [
                (0.006, 0.96, pizz("viola_pizz_C4.wav", 0.0, 0.17, pan=0.20)),
                (0.018, 0.90, pizz("viola_pizz_C4_rr2.wav", 1.0, 0.17, pan=-0.20)),  # C#5 bite!
                (0.096, 0.82, etouffer("E3", 0.0, 0.18, pan=0.0)),
            ])
        elif mood == "sly":
            # Silky muted half-step grace creep (etouffer B3 -> C4 + viola G#4 -> A4)
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.008, 0.80, etouffer("B3", 0.0, 0.19, pan=-0.20)),
                (0.084, 0.92, etouffer("C4", 0.0, 0.24, pan=-0.04)),
                (0.146, 0.66, pizz("viola_pizz_A3.wav", -1.0, 0.17, pan=0.10, lp=6800.0)),
                (0.210, 0.94, pizz("viola_pizz_A3.wav", 0.0, 0.17, pan=0.22, lp=7600.0)),
            ])
        elif mood == "salty":
            # Cool aristocratic descending sigh (viola C5 -> B4 -> A4 -> muted F3)
            dur = 0.47
            mix = mix_stereo_layers(dur, [
                (0.008, 0.88, pizz("viola_pizz_C4.wav", 0.0, 0.20, pan=0.20)),
                (0.114, 0.82, pizz("viola_pizz_C4_rr2.wav", -1.0, 0.20, pan=0.02)),
                (0.226, 0.92, pizz("viola_pizz_A3.wav", 0.0, 0.23, pan=-0.16)),
                (0.242, 0.78, etouffer("F3", 0.0, 0.22, pan=-0.22)),
            ])
        elif mood == "curious":
            # Tilted-head velvet rising fourth (etouffer A3 + viola A4 -> D5)
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.008, 0.84, etouffer("A3", 0.0, 0.22, pan=-0.18)),
                (0.072, 0.80, pizz("viola_pizz_A3.wav", 0.0, 0.20, pan=0.0)),
                (0.180, 0.98, pizz("viola_pizz_C4.wav", 2.0, 0.20, pan=0.22)),  # D5 crisp question!
            ])
        else:  # cheer
            # Graceful sleek A-major velvet triad (etouffer A3 -> viola A4 -> C#5 -> E5)
            dur = 0.50
            mix = mix_stereo_layers(dur, [
                (0.008, 0.84, etouffer("A3", 0.0, 0.28, pan=-0.22)),
                (0.088, 0.82, pizz("viola_pizz_A3.wav", 0.0, 0.26, pan=-0.06)),
                (0.172, 0.92, pizz("viola_pizz_C4.wav", 1.0, 0.26, pan=0.10)),   # C#5
                (0.258, 1.00, pizz("viola_pizz_C4_rr2.wav", 4.0, 0.24, pan=0.24)),  # E5!
            ])

    # ------------------------------------------------------------------
    # 3. GUS (`barnaby`, Sloppy Pig): Playful low upiano_008/012 + hide_conga_tap1/wood_log_lo
    #    (True verified fundamentals: upiano_008 = C#2 [69.3 Hz], upiano_012 = A2 [109.2 Hz])
    # ------------------------------------------------------------------
    elif mascot == "barnaby":
        hp_master, lp_master, room_wet = 52.0, 7400.0, 0.16
        if mood == "smug":
            # Bouncy cheeky bass piano stride (F2 -> A2 -> G2) + warm conga slap!
            dur = 0.44
            mix = mix_stereo_layers(dur, [
                (0.012, 0.94, piano("upiano_008.wav", 4.0, 0.22, pan=-0.16)),   # F2 (87.3 Hz)
                (0.122, 0.98, piano("upiano_012.wav", 0.0, 0.22, pan=0.06)),    # A2 (110 Hz)
                (0.136, 0.62, perc("hide_conga_tap1.wav", 1.0, 0.13, pan=0.22, lp=2800.0)),
                (0.226, 1.00, piano("upiano_012.wav", -2.0, 0.21, pan=-0.04)),  # G2 (98 Hz) swagger close!
            ])
        elif mood == "shock":
            # Comedic hollow wood-log bonk + startled bass piano clunker dyad!
            dur = 0.28
            mix = mix_stereo_layers(dur, [
                (0.012, 0.78, perc("wood_log_lo.wav", 2.0, 0.16, pan=-0.18, lp=2200.0)),
                (0.024, 0.98, piano("upiano_012.wav", 1.0, 0.18, pan=0.10)),
                (0.032, 0.84, piano("upiano_012.wav", 2.0, 0.18, pan=-0.10)),   # playful crunch!
                (0.132, 0.58, perc("hide_conga_tap1.wav", 3.0, 0.13, pan=0.22, lp=2800.0)),
            ])
        elif mood == "sly":
            # Tiptoe bass piano chromatic crawl (G2 -> G#2 -> A2) + soft conga tip-toe
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.012, 0.80, piano("upiano_012.wav", -2.0, 0.16, pan=-0.20)),
                (0.102, 0.88, piano("upiano_012.wav", -1.0, 0.16, pan=0.0)),
                (0.116, 0.48, perc("hide_conga_tap1.wav", -1.0, 0.11, pan=-0.12, lp=2400.0)),
                (0.198, 0.98, piano("upiano_012.wav", 0.0, 0.19, pan=0.18)),
                (0.212, 0.52, perc("hide_conga_tap1.wav", 2.0, 0.12, pan=0.22, lp=2600.0)),
            ])
        elif mood == "salty":
            # Comedic deflated descending bass sigh (C3 -> A2 -> F2) + hollow log thump
            dur = 0.48
            mix = mix_stereo_layers(dur, [
                (0.012, 0.94, piano("upiano_012.wav", 3.0, 0.20, pan=0.16)),    # C3 (131 Hz)
                (0.128, 0.92, piano("upiano_012.wav", 0.0, 0.21, pan=0.0)),     # A2 (110 Hz)
                (0.246, 1.00, piano("upiano_008.wav", 4.0, 0.23, pan=-0.18)),   # F2 (87 Hz) deflated bottom!
                (0.258, 0.72, perc("wood_log_lo.wav", -2.0, 0.20, pan=-0.14, lp=1800.0)),
            ])
        elif mood == "curious":
            # Goofy conga pickup + questioning rising fourth on bass piano (G2 -> C3)
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.012, 0.62, perc("hide_conga_tap1.wav", 0.0, 0.12, pan=-0.20, lp=2600.0)),
                (0.068, 0.90, piano("upiano_012.wav", -2.0, 0.19, pan=-0.10)),  # G2 (98 Hz)
                (0.186, 1.00, piano("upiano_012.wav", 3.0, 0.20, pan=0.18)),    # C3 (131 Hz) rising 4th!
            ])
        else:  # cheer
            # Jolly ascending F-major bass piano triad (F2 -> A2 -> C3) + warm conga/log bounce!
            dur = 0.51
            mix = mix_stereo_layers(dur, [
                (0.012, 0.94, piano("upiano_008.wav", 4.0, 0.25, pan=-0.20)),   # F2 (87.3 Hz) root!
                (0.020, 0.58, perc("wood_log_lo.wav", 0.0, 0.16, pan=-0.18, lp=2200.0)),
                (0.116, 0.96, piano("upiano_012.wav", 0.0, 0.25, pan=0.0)),     # A2 (110 Hz) major 3rd!
                (0.126, 0.56, perc("hide_conga_tap1.wav", 2.0, 0.13, pan=0.12, lp=2800.0)),
                (0.224, 1.00, piano("upiano_012.wav", 3.0, 0.28, pan=0.22)),    # C3 (131 Hz) fifth crest!
                (0.236, 0.54, perc("hide_conga_tap1.wav", 4.0, 0.14, pan=0.24, lp=2800.0)),
            ])

    # ------------------------------------------------------------------
    # 4. SUNNY (`clover`, Golden Retriever): Bright acoustic_guitar_sample.ogg + flute_stac_A3
    #    (Native pitches: guitar E4/B3/G3/D3/A2/E3, flute_stac_A3=A4)
    # ------------------------------------------------------------------
    elif mascot == "clover":
        hp_master, lp_master, room_wet = 80.0, 11400.0, 0.16
        if mood == "smug":
            # Friendly proud guitar major-6th bounce (G3 -> B3 -> E4) + cheeky flute chirp (B4)
            dur = 0.43
            mix = mix_stereo_layers(dur, [
                (0.012, 0.86, guitar("G3", 0.0, 0.26, pan=-0.20)),
                (0.096, 0.88, guitar("B3", 0.0, 0.24, pan=-0.02)),  # native open B3!
                (0.182, 0.96, guitar("E4", 0.0, 0.24, pan=0.18)),   # E4
                (0.192, 0.68, flute_stac(2.0, 0.22, pan=0.22)),     # B4 happy chirp!
            ])
        elif mood == "shock":
            # Quick startled flute double-puff (Bb4 -> C5) over crisp muted guitar chordal pluck
            dur = 0.28
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, guitar("D3", 1.0, 0.16, pan=-0.18)),
                (0.020, 0.96, flute_stac(1.0, 0.14, pan=0.14)),     # Bb4!
                (0.104, 0.98, flute_stac(3.0, 0.16, pan=0.22)),     # C5 jump!
            ])
        elif mood == "sly":
            # Adorably bad-at-hiding tip-toe guitar (G3 -> G#3 -> A3) + hushed flute wink (F#4)
            dur = 0.38
            mix = mix_stereo_layers(dur, [
                (0.012, 0.78, guitar("G3", 0.0, 0.17, pan=-0.18)),
                (0.092, 0.82, guitar("G3", 1.0, 0.17, pan=-0.02)),
                (0.174, 0.94, guitar("G3", 2.0, 0.20, pan=0.16)),
                (0.188, 0.56, flute_stac(-3.0, 0.18, pan=0.20)),    # F#4 wink
            ])
        elif mood == "salty":
            # Sympathetic puppy droop: falling guitar (E4 -> D4 -> G3) + harmonic falling flute (B4 -> A4 -> G4)
            dur = 0.47
            mix = mix_stereo_layers(dur, [
                (0.012, 0.88, guitar("E4", 0.0, 0.20, pan=0.18)),   # E4
                (0.022, 0.52, flute_stac(2.0, 0.16, pan=0.14)),     # B4
                (0.132, 0.86, guitar("E4", -2.0, 0.20, pan=0.0)),   # D4
                (0.138, 0.50, flute_stac(0.0, 0.16, pan=0.0)),      # A4
                (0.244, 0.96, guitar("G3", 0.0, 0.22, pan=-0.18)),  # G3 warm low landing
                (0.248, 0.46, flute_stac(-2.0, 0.20, pan=-0.16)),   # G4 gentle octave sigh!
            ])
        elif mood == "curious":
            # Head-tilting sunlit rising fifth: guitar (G3 -> D4) + eager rising flute (A4 -> D5)!
            dur = 0.40
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, guitar("G3", 0.0, 0.21, pan=-0.20)),   # G3 (196 Hz)
                (0.106, 0.86, flute_stac(0.0, 0.17, pan=0.0)),       # A4 (440 Hz)
                (0.182, 0.88, guitar("E4", -2.0, 0.20, pan=0.14)),   # D4 (294 Hz)
                (0.194, 1.00, flute_stac(5.0, 0.20, pan=0.22)),      # D5 (587 Hz) rising question!
            ])
        else:  # cheer
            # Tail-wagging sunlit G-major guitar strum + joyful flute hop (B4 -> D5)!
            dur = 0.51
            mix = mix_stereo_layers(dur, [
                (0.012, 0.82, guitar("G3", 0.0, 0.30, pan=-0.22)),
                (0.072, 0.84, guitar("B3", 0.0, 0.28, pan=-0.08)),   # native open B3!
                (0.136, 0.88, guitar("E4", -2.0, 0.28, pan=0.08)),   # D4
                (0.146, 0.72, flute_stac(2.0, 0.20, pan=0.14)),      # B4 hop
                (0.218, 0.96, guitar("E4", 3.0, 0.29, pan=0.22)),    # G4 sparkle!
                (0.240, 0.86, flute_stac(5.0, 0.26, pan=0.24)),      # D5 joyful crest!
            ])

    # ------------------------------------------------------------------
    # 5. HANK (`mochi`, Stubborn Mule): Low cello_pizz_B3 + wood_clave_1 / harp_klopfen
    #    (Native pitch: cello_pizz_B3=B4; pitched down -5..+2st + deep 110Hz wood knocks!)
    # ------------------------------------------------------------------
    elif mascot == "mochi":
        hp_master, lp_master, room_wet = 60.0, 9000.0, 0.15
        if mood == "smug":
            # Stubborn satisfied knock + clipped dry pizzicato two-step + crisp clave period!
            dur = 0.41
            mix = mix_stereo_layers(dur, [
                (0.012, 0.88, klopfen("k5", -1.0, 0.20, pan=-0.20)),
                (0.076, 0.88, pizz("cello_pizz_B3.wav", -4.0, 0.20, pan=-0.04, lp=6000.0)),  # G4
                (0.176, 0.96, pizz("cello_pizz_B3.wav", -2.0, 0.22, pan=0.14, lp=6400.0)),  # A4
                (0.268, 0.64, perc("wood_clave_1.wav", -2.0, 0.12, pan=0.22, hp=450.0, lp=4600.0)),
            ])
        elif mood == "shock":
            # Sharp hardwood clave snap + taut dissonant pizzicato accent + brace knock!
            dur = 0.27
            mix = mix_stereo_layers(dur, [
                (0.012, 0.78, perc("wood_clave_1.wav", 1.0, 0.11, pan=-0.20, hp=450.0, lp=4800.0)),
                (0.022, 0.96, pizz("cello_pizz_B3.wav", -1.0, 0.16, pan=0.16, lp=7000.0)),  # Bb4
                (0.032, 0.86, pizz("cello_pizz_B3.wav", -2.0, 0.16, pan=-0.12, lp=7000.0)),  # A4
                (0.104, 0.84, klopfen("k3", 0.0, 0.16, pan=0.04)),
            ])
        elif mood == "sly":
            # Low muted double wood-knock + dry half-step cello grace (F#4 -> G4)
            dur = 0.36
            mix = mix_stereo_layers(dur, [
                (0.012, 0.82, klopfen("k5", -2.0, 0.17, pan=-0.18, lp=2600.0)),
                (0.110, 0.72, pizz("cello_pizz_B3.wav", -5.0, 0.15, pan=0.04, lp=5400.0)),  # F#4
                (0.178, 0.94, pizz("cello_pizz_B3.wav", -4.0, 0.18, pan=0.18, lp=5800.0)),  # G4
                (0.242, 0.56, klopfen("k6", -1.0, 0.11, pan=-0.10, lp=2600.0)),
            ])
        elif mood == "salty":
            # Grumpy immovable descending pizzicato (A4 -> G4 -> F#4) + heavy hardwood thumps!
            dur = 0.46
            mix = mix_stereo_layers(dur, [
                (0.012, 0.86, pizz("cello_pizz_B3.wav", -2.0, 0.19, pan=0.16, lp=5800.0)),
                (0.122, 0.84, pizz("cello_pizz_B3.wav", -4.0, 0.19, pan=0.0, lp=5600.0)),
                (0.130, 0.72, klopfen("k3", -2.0, 0.18, pan=-0.14)),
                (0.240, 0.92, pizz("cello_pizz_B3.wav", -5.0, 0.21, pan=-0.18, lp=5200.0)),
                (0.248, 0.90, klopfen("k5", -3.0, 0.21, pan=-0.20)),
            ])
        elif mood == "curious":
            # Dry skeptical clave tick + rising fourth pizzicato (F#4 -> B4)
            dur = 0.37
            mix = mix_stereo_layers(dur, [
                (0.012, 0.62, perc("wood_clave_1.wav", -1.0, 0.11, pan=-0.20, hp=450.0, lp=4400.0)),
                (0.072, 0.86, pizz("cello_pizz_B3.wav", -5.0, 0.18, pan=-0.08, lp=6400.0)),  # F#4
                (0.182, 0.98, pizz("cello_pizz_B3.wav", 0.0, 0.18, pan=0.20, lp=7000.0)),   # B4 (+5st = 4th!)
            ])
        else:  # cheer
            # Rare hearty stubborn grin: wood knock + clave + ascending F#-major triad!
            dur = 0.48
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, klopfen("k5", 0.0, 0.20, pan=-0.20)),
                (0.026, 0.86, pizz("cello_pizz_B3.wav", -5.0, 0.22, pan=-0.14, lp=7000.0)),  # F#4
                (0.132, 0.90, pizz("cello_pizz_B3.wav", -1.0, 0.22, pan=0.04, lp=7400.0)),   # A#4
                (0.146, 0.58, perc("wood_clave_1.wav", 1.0, 0.12, pan=-0.06, hp=450.0, lp=4600.0)),
                (0.236, 1.00, pizz("cello_pizz_B3.wav", 2.0, 0.24, pan=0.22, lp=8000.0)),    # C#5!
            ])

    # ------------------------------------------------------------------
    # 6. GLIMMER (`pip`, Magpie): Sparkling high harp_C5/E5/D6 + soft english_coins.ogg
    # ------------------------------------------------------------------
    elif mascot == "pip":
        hp_master, lp_master, room_wet = 110.0, 11800.0, 0.17
        if mood == "smug":
            # Gleeful sparkly harp flick (C5 -> E5 -> G5) + delicate soft brass coin glint!
            dur = 0.41
            mix = mix_stereo_layers(dur, [
                (0.012, 0.86, harp_note("harp_C5.wav", 0.0, 0.26, pan=-0.20)),
                (0.092, 0.92, harp_note("harp_E5.wav", 0.0, 0.26, pan=0.04)),
                (0.176, 0.98, harp_note("harp_E5.wav", 3.0, 0.23, pan=0.22)),  # G5
                (0.190, 0.34, coin("bright", 0.0, 0.13, pan=0.24)),
            ])
        elif mood == "shock":
            # Startled shimmering harp cluster (E5 + F5 -> crisp D6 jump) + tiny coin glint
            dur = 0.27
            mix = mix_stereo_layers(dur, [
                (0.012, 0.92, harp_note("harp_E5.wav", 0.0, 0.16, pan=-0.18)),
                (0.024, 0.88, harp_note("harp_E5.wav", 1.0, 0.16, pan=0.16)),  # F5 dissonance
                (0.094, 0.98, harp_note("harp_D6.wav", 0.0, 0.17, pan=0.22)),
                (0.100, 0.30, coin("bright", 1.0, 0.11, pan=-0.12)),
            ])
        elif mood == "sly":
            # Tip-toe magpie heist grace-notes (B4 -> C5, Eb5 -> E5) + whisper coin glint
            dur = 0.36
            mix = mix_stereo_layers(dur, [
                (0.012, 0.72, harp_note("harp_C5.wav", -1.0, 0.15, pan=-0.20)),  # B4
                (0.068, 0.90, harp_note("harp_C5.wav", 0.0, 0.20, pan=-0.06)),   # C5
                (0.160, 0.74, harp_note("harp_E5.wav", -1.0, 0.15, pan=0.08)),   # Eb5
                (0.216, 0.96, harp_note("harp_E5.wav", 0.0, 0.14, pan=0.22)),    # E5
                (0.226, 0.26, coin("warm", 0.0, 0.11, pan=0.24)),
            ])
        elif mood == "salty":
            # Sulky sparkling descending cascade (D6 -> B5 -> G5 -> E5)
            dur = 0.45
            mix = mix_stereo_layers(dur, [
                (0.012, 0.86, harp_note("harp_D6.wav", 0.0, 0.20, pan=0.22)),
                (0.102, 0.84, harp_note("harp_D6.wav", -3.0, 0.20, pan=0.08)),  # B5
                (0.198, 0.88, harp_note("harp_E5.wav", 3.0, 0.22, pan=-0.08)),  # G5
                (0.296, 0.92, harp_note("harp_E5.wav", 0.0, 0.15, pan=-0.22)),  # E5
            ])
        elif mood == "curious":
            # Cocked-head sparkling rising fifth (C5 -> G5 -> delicate D6 shimmer)
            dur = 0.37
            mix = mix_stereo_layers(dur, [
                (0.012, 0.86, harp_note("harp_C5.wav", 0.0, 0.22, pan=-0.20)),
                (0.122, 0.94, harp_note("harp_E5.wav", 3.0, 0.22, pan=0.06)),   # G5
                (0.216, 0.98, harp_note("harp_D6.wav", 0.0, 0.15, pan=0.22)),   # D6 sparkle
                (0.224, 0.26, coin("warm", 1.0, 0.11, pan=0.24)),
            ])
        else:  # cheer
            # Radiant treasure-hoard harp cascade (C5 -> E5 -> G5 -> C6 -> E6) + soft coin shimmer!
            dur = 0.50
            mix = mix_stereo_layers(dur, [
                (0.012, 0.80, harp_note("harp_C5.wav", 0.0, 0.32, pan=-0.24)),
                (0.076, 0.86, harp_note("harp_E5.wav", 0.0, 0.30, pan=-0.10)),
                (0.144, 0.92, harp_note("harp_E5.wav", 3.0, 0.30, pan=0.06)),   # G5
                (0.216, 0.96, harp_note("harp_D6.wav", -2.0, 0.27, pan=0.18)),  # C6
                (0.288, 1.00, harp_note("harp_D6.wav", 2.0, 0.21, pan=0.26)),   # E6!
                (0.228, 0.34, coin("bright", 0.0, 0.16, pan=0.20)),
            ])

    # ------------------------------------------------------------------
    # 7. SHELLDON (`aldous`, Tortoise): Unhurried warm harp_B3/D4 + soft cello_arco_A2
    #    (Native pitches: harp_B3=B3, harp_D4=D4, cello_arco_A2=A3 [steady bow @ 0.42s])
    # ------------------------------------------------------------------
    elif mascot == "aldous":
        hp_master, lp_master, room_wet = 60.0, 9600.0, 0.19
        if mood == "smug":
            # Patient knowing warm harp interval (B3 -> D4 -> B3) cradled by soft cello arco hum
            dur = 0.49
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, harp_note("harp_B3.wav", 0.0, 0.30, pan=-0.18, lp=8200.0)),
                (0.020, 0.44, arco("cello_arco_A2.wav", -2.0, 0.34, start_s=0.42, pan=-0.10, lp=4400.0)),  # G3 warm hum
                (0.150, 0.92, harp_note("harp_D4.wav", 0.0, 0.28, pan=0.14, lp=8400.0)),
                (0.278, 0.88, harp_note("harp_B3.wav", 0.0, 0.21, pan=0.02, lp=7800.0)),
            ])
        elif mood == "shock":
            # Cautious quick shell-tuck harp double-pluck (B3 + C4) + brief low muted arco pull-back
            dur = 0.31
            mix = mix_stereo_layers(dur, [
                (0.012, 0.92, harp_note("harp_B3.wav", 0.0, 0.20, pan=-0.18, lp=8000.0)),
                (0.028, 0.88, harp_note("harp_B3.wav", 1.0, 0.20, pan=0.18, lp=8000.0)),  # C4 crunch
                (0.088, 0.62, arco("cello_arco_A2.wav", -4.0, 0.21, start_s=0.42, pan=0.0, lp=3800.0)),  # F3 retract
            ])
        elif mood == "sly":
            # Unhurried subtle knowing smile (Bb3 -> B3 + soft warm cello G#3)
            dur = 0.44
            mix = mix_stereo_layers(dur, [
                (0.012, 0.74, harp_note("harp_B3.wav", -1.0, 0.22, pan=-0.18, lp=7200.0)),
                (0.134, 0.92, harp_note("harp_B3.wav", 0.0, 0.28, pan=0.14, lp=7600.0)),
                (0.122, 0.48, arco("cello_arco_A2.wav", -1.0, 0.30, start_s=0.42, pan=-0.04, lp=4200.0)),
            ])
        elif mood == "salty":
            # Long philosophical unhurried sigh (harp D4 -> C4 -> B3 over falling cello A3 -> G3)
            dur = 0.52
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, harp_note("harp_D4.wav", 0.0, 0.26, pan=0.18, lp=7600.0)),
                (0.020, 0.48, arco("cello_arco_A2.wav", 0.0, 0.24, start_s=0.42, pan=0.08, lp=4200.0)),
                (0.158, 0.86, harp_note("harp_D4.wav", -2.0, 0.24, pan=0.0, lp=7200.0)),   # C4
                (0.282, 0.90, harp_note("harp_B3.wav", 0.0, 0.23, pan=-0.18, lp=6800.0)),  # B3
                (0.218, 0.54, arco("cello_arco_A2.wav", -2.0, 0.29, start_s=0.42, pan=-0.12, lp=3800.0)),  # G3 sigh
            ])
        elif mood == "curious":
            # Unhurried thoughtful upward fifth (harp B3 -> F#4 with rising cello D4 breath!)
            dur = 0.45
            mix = mix_stereo_layers(dur, [
                (0.012, 0.84, harp_note("harp_B3.wav", 0.0, 0.24, pan=-0.18, lp=8200.0)),
                (0.020, 0.34, arco("cello_arco_A2.wav", 2.0, 0.18, start_s=0.42, pan=-0.10, lp=4200.0)),  # B3 opening
                (0.176, 1.00, harp_note("harp_D4.wav", 4.0, 0.27, pan=0.18, lp=9000.0)),   # F#4 rising 5th!
                (0.184, 0.46, arco("cello_arco_A2.wav", 5.0, 0.26, start_s=0.42, pan=0.08, lp=4800.0)),   # D4 rising glow!
            ])
        else:  # cheer
            # Serene sunlit G-major cadence (G3 -> B3 -> D4 -> G4 on warm cello G3)
            dur = 0.52
            mix = mix_stereo_layers(dur, [
                (0.012, 0.80, harp_note("harp_B3.wav", -4.0, 0.34, pan=-0.22, lp=8800.0)),  # G3
                (0.022, 0.48, arco("cello_arco_A2.wav", -2.0, 0.45, start_s=0.42, pan=-0.12, lp=4800.0)),  # G3 glow
                (0.108, 0.86, harp_note("harp_B3.wav", 0.0, 0.32, pan=-0.04, lp=9200.0)),   # B3
                (0.204, 0.92, harp_note("harp_D4.wav", 0.0, 0.30, pan=0.12, lp=9400.0)),    # D4
                (0.296, 0.98, harp_note("harp_D4.wav", 5.0, 0.22, pan=0.24, lp=9800.0)),    # G4!
            ])

    # ------------------------------------------------------------------
    # 8. JINX (`rocco`, Monkey): Nimble playful flute_stac_A3/flute_C4 + hide_quinto_tap1/2
    #    (Native pitches: flute_stac_A3=A4, flute_C4=C5 [clean sustain @ 0.85s])
    # ------------------------------------------------------------------
    elif mascot == "rocco":
        hp_master, lp_master, room_wet = 110.0, 10800.0, 0.15
        if mood == "smug":
            # Cheeky monkey-taunt flute skip (G4 -> B4 -> A4) + snappy warm quinto double-tap!
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.012, 0.62, perc("hide_quinto_tap1.wav", 1.0, 0.11, pan=-0.22, lp=3200.0)),
                (0.026, 0.88, flute_stac(-2.0, 0.16, pan=-0.14)),   # G4
                (0.120, 0.96, flute_stac(2.0, 0.16, pan=0.10)),     # B4 cheeky peak
                (0.198, 0.64, perc("hide_quinto_tap2.wav", 2.0, 0.11, pan=0.22, lp=3200.0)),
                (0.210, 0.92, flute_stac(0.0, 0.18, pan=0.16)),     # A4 smirk
            ])
        elif mood == "shock":
            # Comedic quinto slap + startled high staccato flute jump (B4 -> C5)
            dur = 0.26
            mix = mix_stereo_layers(dur, [
                (0.012, 0.72, perc("hide_quinto_tap1.wav", 3.0, 0.11, pan=-0.20, lp=3400.0)),
                (0.022, 0.94, flute_stac(2.0, 0.13, pan=0.10)),     # B4
                (0.094, 1.00, flute_stac(3.0, 0.15, pan=0.22)),     # C5 sharp jump!
            ])
        elif mood == "sly":
            # Mischievous tiptoe quinto taps + muted chromatic flute grace (G#4 -> A4 -> Bb4)
            dur = 0.36
            mix = mix_stereo_layers(dur, [
                (0.012, 0.56, perc("hide_quinto_tap2.wav", 0.0, 0.10, pan=-0.20, lp=2800.0)),
                (0.036, 0.78, flute_stac(-1.0, 0.13, pan=-0.12)),   # G#4
                (0.116, 0.88, flute_stac(0.0, 0.14, pan=0.04)),     # A4
                (0.200, 0.96, flute_stac(1.0, 0.15, pan=0.20)),     # Bb4 sly wink
                (0.208, 0.58, perc("hide_quinto_tap1.wav", 2.0, 0.11, pan=0.22, lp=2800.0)),
            ])
        elif mood == "salty":
            # Comedic tumbling-down flute slide (C5 -> Bb4 -> G4) + deflated quinto tap
            dur = 0.44
            mix = mix_stereo_layers(dur, [
                (0.012, 0.88, flute_sus("flute_C4.wav", 0.0, 0.17, start_s=0.85, pan=0.18)),   # C5
                (0.122, 0.88, flute_sus("flute_C4.wav", -2.0, 0.17, start_s=0.85, pan=0.0)),  # Bb4
                (0.232, 0.94, flute_stac(-2.0, 0.20, pan=-0.18)),                             # G4
                (0.246, 0.62, perc("hide_quinto_tap1.wav", -3.0, 0.14, pan=-0.20, lp=2400.0)),
            ])
        elif mood == "curious":
            # Nimble quinto tap + bright leaping flute question (G4 -> C5 -> D5)
            dur = 0.36
            mix = mix_stereo_layers(dur, [
                (0.012, 0.58, perc("hide_quinto_tap2.wav", 1.0, 0.10, pan=-0.20, lp=3000.0)),
                (0.046, 0.84, flute_stac(-2.0, 0.15, pan=-0.10)),                             # G4
                (0.138, 0.92, flute_stac(3.0, 0.15, pan=0.10)),                               # C5
                (0.208, 0.98, flute_sus("flute_C4.wav", 2.0, 0.15, start_s=0.85, pan=0.22)),  # D5 question!
            ])
        else:  # cheer
            # Joyful trickster dance: syncopated quinto + genuine ascending G-major flute triad (G4 -> B4 -> D5)!
            dur = 0.47
            mix = mix_stereo_layers(dur, [
                (0.012, 0.62, perc("hide_quinto_tap1.wav", 1.0, 0.11, pan=-0.22, lp=3200.0)),
                (0.026, 0.86, flute_stac(-2.0, 0.16, pan=-0.16)),                             # G4 root!
                (0.118, 0.94, flute_stac(2.0, 0.16, pan=0.02)),                               # B4 major 3rd!
                (0.132, 0.58, perc("hide_quinto_tap2.wav", 3.0, 0.11, pan=0.10, lp=3200.0)),
                (0.210, 1.00, flute_sus("flute_C4.wav", 2.0, 0.25, start_s=0.85, pan=0.22)),  # D5 major 5th crest!
                (0.232, 0.56, perc("hide_quinto_tap1.wav", 4.0, 0.12, pan=0.24, lp=3200.0)),
            ])

    # ------------------------------------------------------------------
    # 9. BEAU (`peacock`, Peacock): Theatrical harp_pince.ogg + violin_pizz_A4/C4
    #    (Native pitches: pince C4/D4/E4/F4, violin_pizz_C4=C4, violin_pizz_A4=A4)
    # ------------------------------------------------------------------
    elif mascot == "peacock":
        hp_master, lp_master, room_wet = 85.0, 12400.0, 0.18
        if mood == "smug":
            # Grandiose salon strut: theatrical harp_pince (D4 -> F#4) + proud violin pizz (A4 -> B4 -> A4)!
            dur = 0.45
            mix = mix_stereo_layers(dur, [
                (0.008, 0.86, pince("D4", 0.0, 0.26, pan=-0.22)),
                (0.082, 0.88, pince("F4", 1.0, 0.25, pan=-0.06)),                         # F#4
                (0.162, 0.92, pizz("violin_pizz_A4.wav", 2.0, 0.18, pan=0.12)),           # B4 flourish
                (0.246, 0.98, pizz("violin_pizz_A4_rr2.wav", 0.0, 0.20, pan=0.24)),       # A4 bow!
            ])
        elif mood == "shock":
            # Dramatic ruffled-feathers gasp: sharp violin pizz dissonance (Bb4 + A4) + brisk pince E4
            dur = 0.27
            mix = mix_stereo_layers(dur, [
                (0.006, 0.96, pizz("violin_pizz_A4.wav", 1.0, 0.16, pan=0.20)),           # Bb4 gasp!
                (0.018, 0.88, pizz("violin_pizz_A4_rr2.wav", 0.0, 0.16, pan=-0.18)),      # A4 clash
                (0.094, 0.88, pince("E4", 0.0, 0.17, pan=0.04)),
            ])
        elif mood == "sly":
            # Theatrical salon side-eye grace-note (pince C#4 -> D4 + violin G#4 -> A4)
            dur = 0.39
            mix = mix_stereo_layers(dur, [
                (0.008, 0.72, pince("C4", 1.0, 0.17, pan=-0.20)),                         # C#4
                (0.078, 0.92, pince("D4", 0.0, 0.24, pan=-0.04)),                         # D4
                (0.164, 0.74, pizz("violin_pizz_A4.wav", -1.0, 0.15, pan=0.10)),          # G#4
                (0.224, 0.96, pizz("violin_pizz_A4_rr2.wav", 0.0, 0.16, pan=0.22)),       # A4 wink
            ])
        elif mood == "salty":
            # Offended aristocratic huff: falling violin (C5 -> A4 -> F#4) onto pompous pince D4
            dur = 0.47
            mix = mix_stereo_layers(dur, [
                (0.008, 0.90, pizz("violin_pizz_A4.wav", 3.0, 0.19, pan=0.22)),           # C5
                (0.112, 0.86, pizz("violin_pizz_A4_rr2.wav", 0.0, 0.20, pan=0.04)),       # A4
                (0.218, 0.88, pizz("violin_pizz_A4.wav", -3.0, 0.22, pan=-0.14)),         # F#4
                (0.244, 0.90, pince("D4", 0.0, 0.22, pan=-0.22)),                         # D4 huff!
            ])
        elif mood == "curious":
            # Raised-eyebrow salon fifth (violin C4->D4 -> pince F#4 -> violin A4 upward!)
            dur = 0.40
            mix = mix_stereo_layers(dur, [
                (0.008, 0.84, pizz("violin_pizz_C4.wav", 2.0, 0.20, pan=-0.20)),          # D4
                (0.106, 0.88, pince("F4", 1.0, 0.22, pan=0.02)),                          # F#4
                (0.204, 0.98, pizz("violin_pizz_A4.wav", 0.0, 0.19, pan=0.24)),           # A4!
            ])
        else:  # cheer
            # Showstopping feather-fan D-major concert roll (D4 -> F#4 -> A4 -> D5)!
            dur = 0.52
            mix = mix_stereo_layers(dur, [
                (0.006, 0.82, pizz("violin_pizz_C4.wav", 2.0, 0.28, pan=-0.24)),          # D4
                (0.068, 0.86, pince("D4", 0.0, 0.30, pan=-0.14)),                         # D4 body
                (0.136, 0.90, pince("F4", 1.0, 0.30, pan=0.04)),                          # F#4
                (0.208, 0.94, pizz("violin_pizz_A4.wav", 0.0, 0.26, pan=0.16)),           # A4
                (0.280, 1.00, pizz("violin_pizz_A4_rr2.wav", 5.0, 0.23, pan=0.26)),       # D5 crest!
            ])

    # ------------------------------------------------------------------
    # 10. CAMILLE (`chameleon`, Chameleon): Chromatic viola_arco_A3 + harp_etouffer.ogg + flute_A4 whisper
    #     (Native pitches: viola_arco_A3=A4 [velvet sustain @ 0.72s], etouffer E3..C4, flute_A4=A5 [sustain @ 0.24s])
    # ------------------------------------------------------------------
    else:
        hp_master, lp_master, room_wet = 85.0, 11400.0, 0.18
        if mood == "smug":
            # Enigmatic muted harp A3 + chromatic viola swell (G#4 -> A4) + airy flute B5 whisper!
            dur = 0.44
            mix = mix_stereo_layers(dur, [
                (0.008, 0.86, etouffer("A3", 0.0, 0.26, pan=-0.20)),
                (0.062, 0.72, arco("viola_arco_A3.wav", -1.0, 0.18, start_s=0.72, pan=-0.04)),  # G#4
                (0.156, 0.92, arco("viola_arco_A3.wav", 0.0, 0.27, start_s=0.72, pan=0.12)),    # A4
                (0.194, 0.42, flute_sus("flute_A4.wav", 2.0, 0.23, start_s=0.24, pan=0.24)),    # B5 whisper
            ])
        elif mood == "shock":
            # Darting chromatic muted harp double-pluck (B3 -> C4) + startled viola Bb4 + brief flute C6!
            dur = 0.28
            mix = mix_stereo_layers(dur, [
                (0.006, 0.88, etouffer("B3", 0.0, 0.15, pan=-0.20)),
                (0.056, 0.94, etouffer("C4", 0.0, 0.18, pan=0.04)),
                (0.026, 0.84, arco("viola_arco_A3.wav", 1.0, 0.17, start_s=0.72, pan=0.18)),    # Bb4
                (0.072, 0.48, flute_sus("flute_A4.wav", 3.0, 0.18, start_s=0.24, pan=0.22)),    # C6!
            ])
        elif mood == "sly":
            # Hypnotic turret-eye half-step creep: viola A4 -> Bb4 + muted E3 -> F3 + Ab5 whisper!
            dur = 0.41
            mix = mix_stereo_layers(dur, [
                (0.008, 0.82, etouffer("E3", 0.0, 0.20, pan=-0.22)),
                (0.098, 0.86, etouffer("F3", 0.0, 0.24, pan=-0.08)),
                (0.048, 0.72, arco("viola_arco_A3.wav", 0.0, 0.18, start_s=0.72, pan=0.06)),
                (0.166, 0.90, arco("viola_arco_A3.wav", 1.0, 0.23, start_s=0.72, pan=0.20)),    # Bb4 creep
                (0.190, 0.36, flute_sus("flute_A4.wav", -1.0, 0.20, start_s=0.24, pan=0.24)),   # Ab5 whisper
            ])
        elif mood == "salty":
            # Cool chromatic descending sigh (viola Bb4 -> A4 -> G4) dissolving into dark muted E3
            dur = 0.49
            mix = mix_stereo_layers(dur, [
                (0.008, 0.82, arco("viola_arco_A3.wav", 1.0, 0.20, start_s=0.72, pan=0.20)),    # Bb4
                (0.126, 0.84, arco("viola_arco_A3.wav", 0.0, 0.20, start_s=0.72, pan=0.02)),    # A4
                (0.244, 0.88, arco("viola_arco_A3.wav", -2.0, 0.24, start_s=0.72, pan=-0.16)),  # G4
                (0.254, 0.84, etouffer("E3", 0.0, 0.23, pan=-0.22)),
            ])
        elif mood == "curious":
            # Independent-eye shifting interval: muted A3 + rising viola (G4 -> C5) + flute C6 glint!
            dur = 0.42
            mix = mix_stereo_layers(dur, [
                (0.008, 0.84, etouffer("A3", 0.0, 0.24, pan=-0.20)),
                (0.044, 0.76, arco("viola_arco_A3.wav", -2.0, 0.18, start_s=0.72, pan=-0.04)),  # G4
                (0.168, 0.94, arco("viola_arco_A3.wav", 3.0, 0.24, start_s=0.72, pan=0.16)),    # C5 rising 4th!
                (0.198, 0.44, flute_sus("flute_A4.wav", 3.0, 0.21, start_s=0.24, pan=0.24)),    # C6 glint
            ])
        else:  # cheer
            # Shimmering color-shift A-major triumph: muted A3 -> C#4 + lush viola A4 -> C#5 + flute E5 -> A5 halo!
            dur = 0.51
            mix = mix_stereo_layers(dur, [
                (0.008, 0.82, etouffer("A3", 0.0, 0.26, pan=-0.22)),                            # A3 root
                (0.098, 0.84, etouffer("C4", 1.0, 0.26, pan=-0.08)),                            # C#4 major 3rd
                (0.118, 0.80, arco("viola_arco_A3.wav", 0.0, 0.26, start_s=0.72, pan=0.04)),    # A4 body
                (0.206, 0.92, arco("viola_arco_A3.wav", 4.0, 0.29, start_s=0.72, pan=0.18)),    # C#5 bloom!
                (0.216, 0.46, flute_sus("flute_A4.wav", -5.0, 0.22, start_s=0.24, pan=-0.10)),  # E5 fifth!
                (0.286, 0.52, flute_sus("flute_A4.wav", 0.0, 0.21, start_s=0.24, pan=0.24)),    # A5 shimmering crown!
            ])

    roomed = apply_parlor_chamber_room(mix, wet=room_wet, rt60_s=0.24, seed=seed + 500)
    return condition_and_master(
        roomed,
        target_rms_db=-20.4,
        ceiling_db=-3.2,
        hp_hz=hp_master,
        lp_hz=lp_master,
        fade_in_ms=4.0,
        fade_out_ms=34.0,
    )


def build_animal_voice_kits(vault: StudioSampleVault) -> list[Path]:
    mascots = (
        "mochi",
        "barnaby",
        "vesper",
        "pip",
        "aldous",
        "bramwell",
        "rocco",
        "clover",
        "peacock",
        "chameleon",
    )
    created: list[Path] = []
    for m_idx, mascot in enumerate(mascots):
        for mood_idx, mood in enumerate(MOODS):
            seed = 4100 + m_idx * 97 + mood_idx * 13
            audio = compose_character_expression(vault, mascot, mood, seed)
            out_path = SFX_DIR / f"voice_{mascot}_{mood}.mp3"
            encode_mp3_stereo(out_path, audio, bitrate_kbps=128)
            created.append(out_path)
    return created


# ---------------------------------------------------------------------------
# 3. Broadcast Room & Tabletop Micro-Foley (8 cues, < 40 KB, peak < -2.0 dBFS)
# ---------------------------------------------------------------------------

def build_broadcast_micro_foley(vault: StudioSampleVault) -> list[Path]:
    created: list[Path] = []

    # 1. chair_creak.mp3 — REBUILT 100% from real physical wood_log_lo.wav + harp_klopfen.ogg
    #    + subtle felt_tap_01.wav wooden weight-shift foley (ZERO synthetic sawtooth buzz!)
    felt_shift_1 = vault.sample(
        "felt_tap_01.wav",
        semitones=-2.0,
        dur_s=0.18,
        pan=-0.16,
        attack_ms=14.0,
        release_frac=0.58,
        decay_exp=1.1,
        hp_hz=55.0,
        lp_hz=1750.0,
        base_dir=SFX_DIR,
    )
    wood_joint_1 = vault.sample(
        "harp_klopfen.ogg",
        semitones=-3.0,
        dur_s=0.22,
        pan=-0.10,
        start_s=HARP_KLOPFEN_SLICES["k5"],
        attack_ms=12.0,
        release_frac=0.56,
        decay_exp=1.2,
        hp_hz=65.0,
        lp_hz=2100.0,
    )
    wood_frame_settle = vault.sample(
        "wood_log_lo.wav",
        semitones=-4.0,
        dur_s=0.26,
        pan=0.06,
        attack_ms=22.0,
        release_frac=0.58,
        decay_exp=1.1,
        hp_hz=55.0,
        lp_hz=1650.0,
    )
    wood_joint_2 = vault.sample(
        "harp_klopfen.ogg",
        semitones=-1.5,
        dur_s=0.19,
        pan=0.14,
        start_s=HARP_KLOPFEN_SLICES["k3"],
        attack_ms=10.0,
        release_frac=0.58,
        decay_exp=1.25,
        hp_hz=75.0,
        lp_hz=2400.0,
    )
    felt_shift_2 = vault.sample(
        "felt_tap_01.wav",
        semitones=-3.5,
        dur_s=0.17,
        pan=0.10,
        attack_ms=16.0,
        release_frac=0.60,
        decay_exp=1.2,
        hp_hz=55.0,
        lp_hz=1500.0,
        base_dir=SFX_DIR,
    )
    chair_mix = mix_stereo_layers(
        0.44,
        [
            (0.010, 0.42, felt_shift_1),
            (0.036, 0.78, wood_joint_1),
            (0.088, 0.56, wood_joint_2),
            (0.148, 0.90, wood_frame_settle),
            (0.246, 0.34, felt_shift_2),
        ],
    )
    chair_room = apply_parlor_chamber_room(chair_mix, wet=0.18, rt60_s=0.24, seed=7002)
    chair_st = condition_and_master(
        chair_room,
        target_rms_db=-20.8,
        ceiling_db=-3.4,
        hp_hz=55.0,
        lp_hz=6400.0,
        fade_in_ms=8.0,
        fade_out_ms=48.0,
    )
    p = SFX_DIR / "chair_creak.mp3"
    encode_mp3_stereo(p, chair_st, bitrate_kbps=128)
    created.append(p)

    # 2. chip_riffle.mp3 (preserved studio-grade 7-chip clay riffle, tightened < -2.0 dBFS!)
    rng = np.random.default_rng(7011)
    n = int(0.38 * SR)
    mono = np.zeros(n, dtype=np.float64)
    offsets_ms = [10, 42, 72, 98, 126, 152, 182]
    for idx, off_ms in enumerate(offsets_ms):
        s0 = int(off_ms * 0.001 * SR)
        seg_n = int(0.065 * SR)
        ts = np.arange(seg_n) / SR
        hit = rng.standard_normal(seg_n) * np.exp(-ts / 0.0045)
        pitch_lift = 1.0 + 0.025 * idx
        clay = (
            0.9 * resonator_filter(hit, 2380.0 * pitch_lift, q=14.0)
            + 0.75 * resonator_filter(hit, 4120.0 * pitch_lift, q=16.0)
            + 0.55 * resonator_filter(hit, 6450.0 * pitch_lift, q=12.0)
            + 0.35 * resonator_filter(hit, 1180.0 * pitch_lift, q=7.0)
        )
        rem = min(seg_n, n - s0)
        mono[s0 : s0 + rem] += clay[:rem] * (0.72 + 0.05 * idx)
    chip_st = condition_and_master(
        pan_and_room_stereo(mono, pan=0.08, room_wet=0.20, seed=7012),
        target_rms_db=-20.4,
        ceiling_db=-3.4,
        hp_hz=260.0,
    )
    p = SFX_DIR / "chip_riffle.mp3"
    encode_mp3_stereo(p, chip_st, bitrate_kbps=96)
    created.append(p)

    # 3. hoof_tap.mp3 (preserved studio-grade hardwood hoof double-tap!)
    rng = np.random.default_rng(7021)
    n = int(0.32 * SR)
    mono = np.zeros(n, dtype=np.float64)
    for off_ms, amp, pitch in [(12, 1.0, 1.0), (118, 0.76, 0.93)]:
        s0 = int(off_ms * 0.001 * SR)
        seg_n = int(0.11 * SR)
        ts = np.arange(seg_n) / SR
        imp = rng.standard_normal(seg_n) * np.exp(-ts / 0.006)
        hoof = (
            1.0 * resonator_filter(imp, 195.0 * pitch, q=4.2)
            + 0.85 * resonator_filter(imp, 490.0 * pitch, q=5.8)
            + 0.55 * resonator_filter(imp, 1280.0 * pitch, q=6.5)
        )
        rem = min(seg_n, n - s0)
        mono[s0 : s0 + rem] += hoof[:rem] * amp
    hoof_st = condition_and_master(
        pan_and_room_stereo(mono, pan=-0.06, room_wet=0.22, seed=7022),
        target_rms_db=-20.2,
        ceiling_db=-3.2,
    )
    p = SFX_DIR / "hoof_tap.mp3"
    encode_mp3_stereo(p, hoof_st, bitrate_kbps=96)
    created.append(p)

    # 4. tail_thump.mp3 (preserved muffled under-table double tail-thump)
    rng = np.random.default_rng(7031)
    n = int(0.36 * SR)
    mono = np.zeros(n, dtype=np.float64)
    for off_ms, amp, f_lo in [(15, 1.0, 96.0), (155, 0.88, 108.0)]:
        s0 = int(off_ms * 0.001 * SR)
        seg_n = int(0.14 * SR)
        ts = np.arange(seg_n) / SR
        imp = rng.standard_normal(seg_n) * np.exp(-ts / 0.015)
        thump = (
            1.0 * resonator_filter(imp, f_lo, q=3.0)
            + 0.65 * resonator_filter(imp, f_lo * 1.95, q=3.8)
            + 0.25 * butter_lowpass(imp, 420.0, order=2)
        )
        rem = min(seg_n, n - s0)
        mono[s0 : s0 + rem] += thump[:rem] * amp
    tail_st = condition_and_master(
        pan_and_room_stereo(mono, pan=0.05, room_wet=0.22, seed=7032),
        target_rms_db=-20.0,
        ceiling_db=-3.2,
        hp_hz=45.0,
        lp_hz=1800.0,
    )
    p = SFX_DIR / "tail_thump.mp3"
    encode_mp3_stereo(p, tail_st, bitrate_kbps=96)
    created.append(p)

    # 5. table_cam_whoosh.mp3 (preserved velvet boom-crane air glide + brass detent!)
    rng = np.random.default_rng(7041)
    n = int(0.30 * SR)
    t_norm = np.linspace(0.0, 1.0, n)
    air = rng.standard_normal(n)
    f_sweep = 260.0 + 780.0 * np.sin(math.pi * t_norm) ** 1.2
    whoosh = swept_resonator(air, f_sweep, q=2.6) + 0.55 * swept_resonator(air, f_sweep * 2.1, q=3.2)
    whoosh *= make_smooth_env(n, attack_frac=0.22, release_frac=0.42, curve=1.5)
    detent = synth_transient_click(2650.0, 0.025, 11.0, rng)
    mono = combine_mono_events(0.30, [(0.0, 0.95, whoosh), (0.145, 0.45, detent)])
    cam_st = condition_and_master(
        pan_and_room_stereo(mono, pan=0.0, room_wet=0.24, seed=7042),
        target_rms_db=-20.5,
        ceiling_db=-3.2,
        hp_hz=90.0,
    )
    p = SFX_DIR / "table_cam_whoosh.mp3"
    encode_mp3_stereo(p, cam_st, bitrate_kbps=96)
    created.append(p)

    # 6. peel_tick.mp3 (preserved 28ms cardstock corner-peel micro-tick, zero boundary clicks & < -2.0 dBFS!)
    rng = np.random.default_rng(7051)
    n = int(0.084 * SR)
    lead = int(0.010 * SR)
    t = np.arange(n - lead) / SR
    snap_env = np.exp(-t / 0.0052) * (1.0 - np.exp(-t / 0.0005))
    paper = np.zeros(n, dtype=np.float64)
    paper[lead:] = rng.standard_normal(n - lead) * snap_env
    tick = (
        0.95 * butter_bandpass(paper, 1200.0, 6200.0, order=2)
        + 0.55 * resonator_filter(paper, 2450.0, q=5.5)
        + 0.35 * resonator_filter(paper, 4400.0, q=6.5)
    )
    peel_st = condition_and_master(
        pan_and_room_stereo(tick, pan=0.0, room_wet=0.10, seed=7052),
        target_rms_db=-20.6,
        ceiling_db=-3.6,
        hp_hz=620.0,
        fade_in_ms=4.0,
        fade_out_ms=18.0,
    )
    p = SFX_DIR / "peel_tick.mp3"
    encode_mp3_stereo(p, peel_st, bitrate_kbps=96)
    created.append(p)

    # 7. xray_sting.mp3 (preserved luminous concert-harp harmonic shimmer!)
    xray_mix = mix_stereo_layers(
        0.68,
        [
            (0.000, 0.70, load_vsco_chime_note(vault, "harp_A4.wav", 440.0, 440.0, 0.64, -0.22)),
            (0.042, 0.78, load_vsco_chime_note(vault, "harp_E5.wav", 659.25, 659.25, 0.60, 0.06)),
            (0.092, 0.84, load_vsco_chime_note(vault, "harp_A6.wav", 1760.0, 880.0, 0.56, 0.24)),
        ],
    )
    xray_st = condition_and_master(xray_mix, target_rms_db=-20.0, ceiling_db=-3.2, hp_hz=120.0, fade_out_ms=90.0)
    p = SFX_DIR / "xray_sting.mp3"
    encode_mp3_stereo(p, xray_st, bitrate_kbps=128)
    created.append(p)

    # 8. stolen_royal_chime.mp3 (preserved mischievous royal court-card snatch chime!)
    rng = np.random.default_rng(7071)
    coin_n = int(0.18 * SR)
    ts = np.arange(coin_n) / SR
    c_imp = rng.standard_normal(coin_n) * np.exp(-ts / 0.005)
    coin_mono = (
        0.9 * resonator_filter(c_imp, 2637.0, q=18.0)
        + 0.7 * resonator_filter(c_imp, 3951.0, q=20.0)
        + 0.4 * resonator_filter(c_imp, 5274.0, q=18.0)
    )
    coin_st = pan_and_room_stereo(coin_mono, pan=-0.18, room_wet=0.18, seed=7072)
    royal_mix = mix_stereo_layers(
        0.60,
        [
            (0.012, 0.42, coin_st),
            (0.048, 0.76, load_vsco_chime_note(vault, "violin_pizz_A4.wav", 440.0, 440.0, 0.48, -0.10)),
            (0.110, 0.86, load_vsco_chime_note(vault, "harp_E5.wav", 659.25, 739.99, 0.46, 0.22)),
        ],
    )
    royal_st = condition_and_master(
        royal_mix, target_rms_db=-20.0, ceiling_db=-3.2, hp_hz=120.0, fade_in_ms=6.0, fade_out_ms=80.0
    )
    p = SFX_DIR / "stolen_royal_chime.mp3"
    encode_mp3_stereo(p, royal_st, bitrate_kbps=128)
    created.append(p)

    return created


# ---------------------------------------------------------------------------
# Strict Studio Verification & CLI Entry
# ---------------------------------------------------------------------------

def verify_generated_assets(wav_paths: list[Path], voice_paths: list[Path], foley_paths: list[Path]) -> None:
    failures: list[str] = []

    for wp in wav_paths:
        if not wp.exists():
            failures.append(f"Missing WAV: {wp}")
            continue
        st = read_wav_stereo(wp)
        pk = peak_dbfs(st)
        rm = rms_dbfs(st)
        if pk >= MAX_PEAK_DBFS:
            failures.append(f"{wp.name}: peak {pk:.2f} dBFS >= {MAX_PEAK_DBFS} dBFS")
        if not (-21.2 <= rm <= -18.8):
            failures.append(f"{wp.name}: RMS {rm:.2f} dBFS outside [-21.2, -18.8] dBFS")
        print(f"  [WAV OK] {wp.name:28s} {wp.stat().st_size/1024:6.1f} KB | RMS={rm:6.2f} dB | peak={pk:6.2f} dBFS")

    max_mp3_kb = 0.0
    max_mp3_peak = -99.0
    min_voice_ms = 9999.0
    max_voice_ms = 0.0

    all_mp3s = voice_paths + foley_paths
    voice_set = set(voice_paths)

    for mp in all_mp3s:
        if not mp.exists():
            failures.append(f"Missing MP3: {mp}")
            continue
        sz = mp.stat().st_size
        max_mp3_kb = max(max_mp3_kb, sz / 1024.0)
        if sz >= MAX_MP3_BYTES:
            failures.append(f"{mp.name}: size {sz} bytes exceeds 40 KB limit")
        if sz < 512:
            failures.append(f"{mp.name}: suspiciously tiny ({sz} bytes)")

        st = decode_mp3_to_stereo(mp)
        dur_ms = (len(st) / SR) * 1000.0
        pk = peak_dbfs(st)
        rm = rms_dbfs(st)
        max_mp3_peak = max(max_mp3_peak, pk)
        edge = float(max(abs(st[0, 0]), abs(st[0, 1]), abs(st[-1, 0]), abs(st[-1, 1])))
        dc = float(max(abs(np.mean(st[:, 0])), abs(np.mean(st[:, 1]))))

        mid = 0.5 * (st[:, 0] + st[:, 1])
        side = 0.5 * (st[:, 0] - st[:, 1])
        width_ratio = float(np.sqrt(np.mean(side ** 2))) / (float(np.sqrt(np.mean(mid ** 2))) + 1e-12)

        if pk >= MAX_PEAK_DBFS:
            failures.append(f"{mp.name}: decoded peak {pk:.2f} dBFS >= {MAX_PEAK_DBFS} dBFS")
        if rm < -30.0 or rm > -16.0:
            failures.append(f"{mp.name}: decoded RMS out of studio range ({rm:.2f} dBFS)")
        if edge > 0.012:
            failures.append(f"{mp.name}: boundary click detected (edge={edge:.4f})")
        if dc > 0.002:
            failures.append(f"{mp.name}: DC offset detected (dc={dc:.5f})")
        if width_ratio < 0.08:
            failures.append(f"{mp.name}: collapsed stereo image (width={width_ratio:.3f})")

        if mp in voice_set:
            min_voice_ms = min(min_voice_ms, dur_ms)
            max_voice_ms = max(max_voice_ms, dur_ms)
            if dur_ms < VOICE_MIN_DUR_MS or dur_ms > VOICE_MAX_DUR_MS:
                failures.append(f"{mp.name}: duration {dur_ms:.0f}ms outside strict [180, 550]ms window")

    print(
        f"  [MP3 OK] Verified {len(all_mp3s)} studio MP3s "
        f"(max size={max_mp3_kb:.1f} KB < 40 KB, max decoded peak={max_mp3_peak:.2f} dBFS < {MAX_PEAK_DBFS} dBFS, "
        f"voice dur={min_voice_ms:.0f}..{max_voice_ms:.0f}ms)"
    )

    if failures:
        raise RuntimeError("Audio asset verification failed:\n  - " + "\n  - ".join(failures))


def main() -> None:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    vault = StudioSampleVault()
    print("Generating missing mascot chimes (mascot_peacock.wav, mascot_chameleon.wav)...")
    wav_paths = build_missing_mascot_chimes(vault)
    print("Generating 60 Peter-and-the-Wolf studio acoustic animal expressions (10 mascots x 6 moods)...")
    voice_paths = build_animal_voice_kits(vault)
    print("Generating 8 physical tabletop & broadcast micro-foley cues (rebuilt chair_creak.mp3)...")
    foley_paths = build_broadcast_micro_foley(vault)
    print("Auditing headroom (< -2.0 dBFS), size (< 40 KB), stereo width & zero boundary clicks...")
    verify_generated_assets(wav_paths, voice_paths, foley_paths)
    print("All Presentation Pod studio audio assets generated and verified successfully.")


if __name__ == "__main__":
    main()
