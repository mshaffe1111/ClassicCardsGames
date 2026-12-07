#!/usr/bin/env python3
"""
Baked Studio-Grade 44.1 kHz Stereo Audio Generator for THE CLASSICS (Gate 3).
Synthesizes:
  - 26 Foley & Musical Event SFX (44,100 Hz 16-bit STEREO PCM, <= 1.8s)
  - 4 World Ambience Beds (44,100 Hz 16-bit STEREO PCM, 13.0s seamless loops)
  - 4 Multi-Section A-B-A'-C Parlor Lounge Tracks (44,100 Hz 16-bit STEREO PCM, 46-48s seamless loops)
"""

from __future__ import annotations

import math
import wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
AUDIO_DIR = ROOT / "public" / "audio"
SFX_DIR = AUDIO_DIR / "sfx"
AMBIENCE_DIR = AUDIO_DIR / "ambience"
MUSIC_DIR = AUDIO_DIR / "music"

SR = 44100


def ensure_dirs() -> None:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    AMBIENCE_DIR.mkdir(parents=True, exist_ok=True)
    MUSIC_DIR.mkdir(parents=True, exist_ok=True)


def write_wav_stereo(path: Path, stereo: np.ndarray, sr: int = SR) -> None:
    """Write shape (2, N) float64 [-1, 1] array as 16-bit interleaved stereo PCM WAV."""
    if stereo.ndim != 2 or stereo.shape[0] != 2:
        raise ValueError(f"Expected (2, N) stereo array, got {stereo.shape}")
    clipped = np.clip(stereo, -0.985, 0.985)
    interleaved = np.empty((stereo.shape[1] * 2,), dtype=np.int16)
    interleaved[0::2] = (clipped[0] * 32767.0).astype(np.int16)
    interleaved[1::2] = (clipped[1] * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(interleaved.tobytes())


def normalize_stereo_peak(stereo: np.ndarray, target_peak: float = 0.85) -> np.ndarray:
    peak = float(np.max(np.abs(stereo))) if stereo.size > 0 else 0.0
    if peak < 1e-9:
        return stereo.astype(np.float64)
    return (stereo / peak) * target_peak


def pan_stereo(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    """Constant-power stereo pan: pan in [-1.0 (left), +1.0 (right)]."""
    p = max(-1.0, min(1.0, pan))
    angle = (p + 1.0) * (math.pi * 0.25)
    return np.vstack((mono * math.cos(angle), mono * math.sin(angle)))


def pan_sweep(mono: np.ndarray, pan_start: float, pan_end: float) -> np.ndarray:
    p = np.linspace(max(-1.0, min(1.0, pan_start)), max(-1.0, min(1.0, pan_end)), len(mono))
    angle = (p + 1.0) * (math.pi * 0.25)
    return np.vstack((mono * np.cos(angle), mono * np.sin(angle)))


# ---------------------------------------------------------------------------
# Core DSP Primitives
# ---------------------------------------------------------------------------

def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0)
    freqs[0] = 1.0
    shaping = 1.0 / np.sqrt(freqs)
    shaping[0] = 0.0
    pink = np.fft.irfft(spec * shaping, n=n)
    return pink / (np.std(pink) + 1e-9)


def brown_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    white = rng.standard_normal(n)
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0)
    freqs[0] = 1.0
    shaping = 1.0 / (freqs + 0.002)
    shaping[0] = 0.0
    brown = np.fft.irfft(spec * shaping, n=n)
    return brown / (np.std(brown) + 1e-9)


def fft_bandpass(x: np.ndarray, sr: int, low_hz: float, high_hz: float, slope: float = 2.0) -> np.ndarray:
    n = len(x)
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    lo = np.where(freqs > 0, 1.0 / (1.0 + (low_hz / np.maximum(freqs, 1e-3)) ** (2 * slope)), 0.0)
    hi = 1.0 / (1.0 + (freqs / max(high_hz, 1.0)) ** (2 * slope))
    return np.fft.irfft(spec * lo * hi, n=n)


def fft_lowpass(x: np.ndarray, sr: int, cutoff_hz: float, slope: float = 2.0) -> np.ndarray:
    n = len(x)
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    resp = 1.0 / (1.0 + (freqs / max(cutoff_hz, 1.0)) ** (2 * slope))
    return np.fft.irfft(spec * resp, n=n)


def stereo_lowpass(stereo: np.ndarray, sr: int, cutoff_hz: float, slope: float = 1.5) -> np.ndarray:
    return np.vstack((fft_lowpass(stereo[0], sr, cutoff_hz, slope), fft_lowpass(stereo[1], sr, cutoff_hz, slope)))


def stereo_reverb(
    stereo: np.ndarray,
    sr: int = SR,
    wet: float = 0.24,
    rt60: float = 0.65,
    seed: int = 7,
) -> np.ndarray:
    """True stereo diffused hall/parlor reverb with decorrelated L/R early reflections."""
    rng_l = np.random.default_rng(seed)
    rng_r = np.random.default_rng(seed + 1009)
    ir_len = int(sr * min(rt60 * 1.45, 1.4))
    t = np.arange(ir_len) / sr
    decay = np.exp(-6.91 * t / max(rt60, 0.05))

    ir_l = rng_l.standard_normal(ir_len) * decay
    ir_r = rng_r.standard_normal(ir_len) * decay

    for delay_ms, gain in [(6.8, 0.55), (12.7, 0.42), (19.5, 0.34), (27.9, 0.25), (36.8, 0.18)]:
        idx = int(delay_ms * 0.001 * sr)
        if idx < ir_len:
            ir_l[idx] += gain
    for delay_ms, gain in [(8.4, 0.55), (14.6, 0.40), (22.1, 0.32), (31.2, 0.23), (41.0, 0.17)]:
        idx = int(delay_ms * 0.001 * sr)
        if idx < ir_len:
            ir_r[idx] += gain

    ir_l = fft_lowpass(ir_l, sr, 4600.0, slope=1.5)
    ir_r = fft_lowpass(ir_r, sr, 4600.0, slope=1.5)
    ir_l /= np.sqrt(np.sum(ir_l ** 2) + 1e-9)
    ir_r /= np.sqrt(np.sum(ir_r ** 2) + 1e-9)

    n = stereo.shape[1]
    n_fft = 1 << int(math.ceil(math.log2(n + ir_len)))
    spec_l = np.fft.rfft(stereo[0], n=n_fft)
    spec_r = np.fft.rfft(stereo[1], n=n_fft)
    spec_irl = np.fft.rfft(ir_l, n=n_fft)
    spec_irr = np.fft.rfft(ir_r, n=n_fft)

    wet_l = np.fft.irfft((0.82 * spec_l + 0.18 * spec_r) * spec_irl, n=n_fft)[:n]
    wet_r = np.fft.irfft((0.82 * spec_r + 0.18 * spec_l) * spec_irr, n=n_fft)[:n]
    return np.vstack(((1.0 - wet) * stereo[0] + wet * wet_l, (1.0 - wet) * stereo[1] + wet * wet_r))


def make_seamless_stereo_loop(signal_with_tail: np.ndarray, loop_samples: int, fade_samples: int) -> np.ndarray:
    """Fold reverb/release overhang into loop head & smooth seam on both L and R channels."""
    out = signal_with_tail[:, :loop_samples].copy()
    tail_len = min(fade_samples, signal_with_tail.shape[1] - loop_samples)
    if tail_len > 0:
        out[:, :tail_len] += signal_with_tail[:, loop_samples : loop_samples + tail_len]
    seam = min(int(loop_samples * 0.015), 512)
    if seam > 4:
        w = np.linspace(0.0, 1.0, seam)
        for ch in range(2):
            start_orig = out[ch, :seam].copy()
            end_orig = out[ch, -seam:].copy()
            mid_val = 0.5 * (start_orig[0] + end_orig[-1])
            out[ch, :seam] = (1.0 - w) * mid_val + w * start_orig
            out[ch, -seam:] = (1.0 - w) * end_orig + w * mid_val
    return out


def adsr(n: int, sr: int, attack_s: float, decay_s: float, sustain: float, release_s: float) -> np.ndarray:
    a = min(int(attack_s * sr), n)
    d = min(int(decay_s * sr), max(0, n - a))
    r = min(int(release_s * sr), max(0, n - a - d))
    s = max(0, n - a - d - r)
    env = np.zeros(n, dtype=np.float64)
    idx = 0
    if a > 0:
        env[idx : idx + a] = np.linspace(0.0, 1.0, a) ** 0.7
        idx += a
    if d > 0:
        env[idx : idx + d] = sustain + (1.0 - sustain) * np.exp(-4.5 * np.linspace(0.0, 1.0, d))
        idx += d
    if s > 0:
        env[idx : idx + s] = sustain
        idx += s
    if r > 0:
        start_v = env[idx - 1] if idx > 0 else sustain
        env[idx : idx + r] = start_v * np.linspace(1.0, 0.0, r) ** 1.3
    return env


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


# ---------------------------------------------------------------------------
# Stereo Acoustic Instrument Voices
# ---------------------------------------------------------------------------

def synth_vibraphone_stereo(freq: float, dur_s: float, sr: int = SR, vel: float = 0.8, pan: float = 0.12) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    rng = np.random.default_rng(int(freq * 100) & 0xFFFF)
    mallet_n = min(int(0.025 * sr), n)
    mallet = np.zeros(n)
    if mallet_n > 0:
        mallet[:mallet_n] = fft_bandpass(rng.standard_normal(mallet_n), sr, 1200, 5200) * np.exp(-t[:mallet_n] / 0.004) * 0.28
    body = (
        1.00 * np.sin(2 * np.pi * freq * t) * np.exp(-t / max(dur_s * 0.56, 0.26))
        + 0.35 * np.sin(2 * np.pi * (freq * 2.002) * t + 0.3) * np.exp(-t / max(dur_s * 0.32, 0.14))
        + 0.16 * np.sin(2 * np.pi * (freq * 3.99) * t + 0.7) * np.exp(-t / max(dur_s * 0.14, 0.06))
        + 0.05 * np.sin(2 * np.pi * (freq * 5.96) * t) * np.exp(-t / 0.04)
    )
    # Subtle stereo shimmer: slightly different L/R tremolo phase
    trem_l = 1.0 - 0.12 * (1.0 - np.cos(2 * np.pi * 4.5 * t)) * np.minimum(1.0, t / 0.18)
    trem_r = 1.0 - 0.12 * (1.0 - np.cos(2 * np.pi * 4.5 * t + 0.9)) * np.minimum(1.0, t / 0.18)
    env = np.minimum(1.0, t / 0.004) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.04))
    p = max(-1.0, min(1.0, pan))
    ang = (p + 1.0) * (math.pi * 0.25)
    sig_l = vel * (body * trem_l + mallet) * env * math.cos(ang)
    sig_r = vel * (body * trem_r + mallet) * env * math.sin(ang)
    return np.vstack((sig_l, sig_r))


def synth_marimba_note(freq: float, dur_s: float, sr: int = SR, vel: float = 0.85) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    rng = np.random.default_rng((int(freq * 77) + 13) & 0xFFFF)
    thump = fft_bandpass(rng.standard_normal(n), sr, 250, 1800) * np.exp(-t / 0.008) * 0.32
    partials = (
        1.00 * np.sin(2 * np.pi * freq * t) * np.exp(-t / min(dur_s * 0.42, 0.38))
        + 0.42 * np.sin(2 * np.pi * (freq * 3.98) * t) * np.exp(-t / 0.08)
        + 0.12 * np.sin(2 * np.pi * (freq * 9.15) * t) * np.exp(-t / 0.022)
    )
    env = np.minimum(1.0, t / 0.0025) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.02))
    return vel * (partials + thump) * env


def synth_rhodes_stereo(freq: float, dur_s: float, sr: int = SR, vel: float = 0.7, pan: float = -0.15) -> np.ndarray:
    """Warm stereo Rhodes/Wurlitzer with stereo chorus detune & gentle pan autopan."""
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    mod = np.sin(2 * np.pi * (freq * 7.0) * t) * np.exp(-t / 0.06) * (0.45 * vel)
    tine = np.sin(2 * np.pi * freq * t + mod) * np.exp(-t / max(dur_s * 0.65, 0.35))
    warm_l = (
        0.55 * np.sin(2 * np.pi * (freq * 1.0018) * t + 0.35) * np.exp(-t / max(dur_s * 0.72, 0.4))
        + 0.22 * np.sin(2 * np.pi * (freq * 2.0) * t) * np.exp(-t / max(dur_s * 0.35, 0.2))
        + 0.08 * np.sin(2 * np.pi * (freq * 3.0) * t) * np.exp(-t / 0.14)
    )
    warm_r = (
        0.55 * np.sin(2 * np.pi * (freq * 0.9984) * t + 1.15) * np.exp(-t / max(dur_s * 0.72, 0.4))
        + 0.22 * np.sin(2 * np.pi * (freq * 2.001) * t + 0.5) * np.exp(-t / max(dur_s * 0.35, 0.2))
        + 0.08 * np.sin(2 * np.pi * (freq * 3.0) * t + 0.4) * np.exp(-t / 0.14)
    )
    tine_ping = 0.14 * np.sin(2 * np.pi * (freq * 7.02) * t) * np.exp(-t / 0.028)
    env = np.minimum(1.0, t / 0.005) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.05))
    p = max(-1.0, min(1.0, pan))
    ang = (p + 1.0) * (math.pi * 0.25)
    l_ch = vel * (0.72 * tine + 0.45 * warm_l + tine_ping) * env * math.cos(ang) * 1.15
    r_ch = vel * (0.72 * tine + 0.45 * warm_r + tine_ping) * env * math.sin(ang) * 1.15
    return np.vstack((l_ch, r_ch))


def synth_upright_bass(freq: float, dur_s: float, sr: int = SR, vel: float = 0.8) -> np.ndarray:
    n = int(dur_s * sr)
    delay = max(4, int(round(sr / freq)))
    rng = np.random.default_rng((int(freq * 19) + 5) & 0xFFFF)
    exc = fft_lowpass(rng.standard_normal(delay * 2), sr, min(freq * 5.5, 1600.0), slope=1.5)[:delay]
    buf = np.zeros(n + delay, dtype=np.float64)
    buf[:delay] = exc / (np.max(np.abs(exc)) + 1e-9)
    damp = 0.996 if freq < 120 else 0.994
    for i in range(delay, n):
        buf[i] = damp * 0.5 * (buf[i - delay] + buf[i - delay - 1])
    sig = buf[:n]
    t = np.arange(n) / sr
    body = 0.55 * np.sin(2 * np.pi * freq * t) * np.exp(-t / max(dur_s * 0.65, 0.25))
    thump = 0.24 * np.sin(2 * np.pi * min(freq * 2.5, 220.0) * t) * np.exp(-t / 0.025)
    sig = fft_lowpass(sig, sr, min(freq * 7.0, 1400.0), slope=1.2)
    env = np.minimum(1.0, t / 0.006) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.04))
    return vel * (0.65 * sig + body + thump) * env


def synth_nylon_guitar(freq: float, dur_s: float, sr: int = SR, vel: float = 0.72) -> np.ndarray:
    """Warm plucked classical/bossa nylon guitar via Karplus-Strong + wooden soundboard resonance."""
    n = int(dur_s * sr)
    delay = max(4, int(round(sr / freq)))
    rng = np.random.default_rng((int(freq * 31) + 7) & 0xFFFF)
    exc = fft_lowpass(rng.standard_normal(delay * 2), sr, min(freq * 7.5, 3400.0), slope=1.3)[:delay]
    buf = np.zeros(n + delay, dtype=np.float64)
    buf[:delay] = exc / (np.max(np.abs(exc)) + 1e-9)
    damp = 0.9935
    for i in range(delay, n):
        buf[i] = damp * 0.5 * (buf[i - delay] + buf[i - delay - 1])
    sig = buf[:n]
    t = np.arange(n) / sr
    warmth = 0.28 * np.sin(2 * np.pi * freq * t) * np.exp(-t / max(dur_s * 0.5, 0.2))
    env = np.minimum(1.0, t / 0.003) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.03))
    return vel * (0.78 * sig + warmth) * env


def synth_harp_note(freq: float, dur_s: float, sr: int = SR, vel: float = 0.75) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    sig = (
        1.00 * np.sin(2 * np.pi * freq * t) * np.exp(-t / max(dur_s * 0.52, 0.25))
        + 0.48 * np.sin(2 * np.pi * (freq * 2.0) * t + 0.2) * np.exp(-t / max(dur_s * 0.34, 0.16))
        + 0.24 * np.sin(2 * np.pi * (freq * 3.0) * t + 0.5) * np.exp(-t / max(dur_s * 0.20, 0.09))
        + 0.11 * np.sin(2 * np.pi * (freq * 4.0) * t + 0.9) * np.exp(-t / 0.06)
    )
    env = np.minimum(1.0, t / 0.003) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.035))
    return vel * sig * env


def synth_warm_brass_note(freq: float, dur_s: float, sr: int = SR, vel: float = 0.75) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    f_inst = freq * (1.0 - 0.014 * np.exp(-t / 0.025))
    phase = 2.0 * np.pi * np.cumsum(f_inst) / sr
    sig = np.zeros(n)
    weights = [1.0, 0.68, 0.42, 0.24, 0.12, 0.05]
    for k, w in enumerate(weights, start=1):
        bloom = np.minimum(1.0, t / (0.018 + 0.012 * k))
        sig += w * bloom * np.sin(k * phase + 0.15 * k)
    env = adsr(n, sr, 0.032, 0.09, 0.72, min(0.14, dur_s * 0.35))
    return vel * fft_lowpass(sig, sr, freq * 6.5, slope=1.4) * env * 0.45


def synth_woodwind_note(freq: float, dur_s: float, sr: int = SR, vel: float = 0.75) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    rng = np.random.default_rng((int(freq * 41) + 99) & 0xFFFF)
    vib = 1.0 + 0.005 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1.0, t / 0.12)
    phase = 2.0 * np.pi * np.cumsum(freq * vib) / sr
    tone = 1.00 * np.sin(phase) + 0.28 * np.sin(2 * phase + 0.2) + 0.14 * np.sin(3 * phase) + 0.05 * np.sin(4 * phase)
    breath = fft_bandpass(rng.standard_normal(n), sr, freq * 0.9, min(freq * 3.5, 4500.0))
    breath_env = 0.14 * np.exp(-t / 0.055) + 0.035
    env = adsr(n, sr, 0.028, 0.06, 0.78, min(0.12, dur_s * 0.3))
    return vel * (0.65 * tone + breath * breath_env) * env


# ---------------------------------------------------------------------------
# Foley SFX (44,100 Hz Stereo, <= 1.8s)
# ---------------------------------------------------------------------------

def gen_card_slide(variant: int) -> np.ndarray:
    rng = np.random.default_rng(100 + variant)
    dur = 0.26 + 0.03 * variant
    n = int(dur * SR)
    t = np.arange(n) / SR

    pink_l = pink_noise(n, rng)
    pink_r = pink_noise(n, rng)
    slide_l = fft_bandpass(pink_l, SR, 1300 + variant * 180, 4200 + variant * 250, slope=2.0)
    slide_r = fft_bandpass(pink_r, SR, 1380 + variant * 180, 4350 + variant * 250, slope=2.0)
    air = fft_bandpass(pink_noise(n, rng), SR, 4200, 8800, slope=1.6)
    felt_lo = fft_bandpass(brown_noise(n, rng), SR, 180, 720, slope=1.8)

    center = dur * (0.38 + 0.04 * variant)
    width = dur * 0.24
    swell = np.exp(-0.5 * ((t - center) / width) ** 2)
    micro_tex = 1.0 + 0.22 * np.sin(2 * np.pi * (48 + 7 * variant) * t + rng.uniform(0, 3))
    fade = np.minimum(1.0, t / 0.015) * np.minimum(1.0, (dur - t) / 0.035)

    # Subtle spatial slide sweep across the felt
    pan_a = -0.38 if variant % 2 == 1 else 0.38
    pan_b = -pan_a
    core = pan_sweep((0.28 * air + 0.35 * felt_lo) * swell * fade, pan_a, pan_b)
    core[0] += 0.55 * slide_l * micro_tex * swell * fade
    core[1] += 0.55 * slide_r * micro_tex * swell * fade
    return normalize_stereo_peak(stereo_reverb(core, SR, wet=0.18, rt60=0.30, seed=10 + variant), 0.78)


def gen_card_snap(variant: int) -> np.ndarray:
    rng = np.random.default_rng(200 + variant)
    dur = 0.20 + 0.02 * variant
    n = int(dur * SR)
    t = np.arange(n) / SR

    snap_t = 0.012
    dt = np.maximum(0.0, t - snap_t)
    active = (t >= snap_t).astype(np.float64)

    pre = fft_bandpass(pink_noise(n, rng), SR, 1800, 5200) * np.exp(-((t - 0.006) / 0.005) ** 2) * 0.22
    crack = fft_bandpass(rng.standard_normal(n), SR, 1600, 7800, slope=1.4) * np.exp(-dt / 0.008) * active
    f0 = 310.0 + 35.0 * variant
    body = (
        0.55 * np.sin(2 * np.pi * f0 * dt) * np.exp(-dt / 0.014)
        + 0.30 * np.sin(2 * np.pi * (f0 * 2.18) * dt + 0.5) * np.exp(-dt / 0.009)
        + 0.18 * np.sin(2 * np.pi * (f0 * 3.41) * dt) * np.exp(-dt / 0.006)
    ) * active

    fade = np.minimum(1.0, (dur - t) / 0.02)
    pan_pos = -0.22 + 0.22 * (variant - 1)
    stereo = pan_stereo((pre + 0.78 * crack + 0.52 * body) * fade, pan_pos)
    return normalize_stereo_peak(stereo_reverb(stereo, SR, wet=0.22, rt60=0.32, seed=20 + variant), 0.88)


def gen_card_riffle(variant: int) -> np.ndarray:
    rng = np.random.default_rng(300 + variant)
    dur = 0.54 + 0.06 * variant
    n = int(dur * SR)
    out = np.zeros((2, n), dtype=np.float64)

    count = 12 + variant * 2
    for i in range(count):
        frac = i / max(1, count - 1)
        t_pos = 0.02 + (dur - 0.14) * (frac ** 0.88)
        idx = int(t_pos * SR)
        sub_len = min(int(0.055 * SR), n - idx)
        if sub_len <= 10:
            continue
        ts = np.arange(sub_len) / SR
        f_card = 420.0 + 260.0 * frac + rng.uniform(-35, 35)
        flick = fft_bandpass(rng.standard_normal(sub_len), SR, 1500, 6800) * np.exp(-ts / 0.006)
        tone = np.sin(2 * np.pi * f_card * ts) * np.exp(-ts / 0.009) * 0.45
        gain = (0.7 + 0.35 * math.sin(math.pi * frac)) * rng.uniform(0.82, 1.08)
        # Subtle L->R or R->L thumb cascade
        pan = (-0.42 + 0.84 * frac) if variant == 1 else (0.42 - 0.84 * frac)
        out[:, idx : idx + sub_len] += pan_stereo(gain * (flick + tone), pan)

    end_idx = int((dur - 0.11) * SR)
    thump_len = min(int(0.09 * SR), n - end_idx)
    if thump_len > 10:
        ts = np.arange(thump_len) / SR
        thump = 0.35 * fft_bandpass(pink_noise(thump_len, rng), SR, 240, 1400) * np.exp(-ts / 0.022)
        out[:, end_idx : end_idx + thump_len] += pan_stereo(thump, 0.0)

    fade = np.minimum(1.0, np.arange(n) / (0.005 * SR)) * np.minimum(1.0, (n - 1 - np.arange(n)) / (0.03 * SR))
    out *= fade
    return normalize_stereo_peak(stereo_reverb(out, SR, wet=0.24, rt60=0.38, seed=30 + variant), 0.86)


def gen_felt_tap(variant: int) -> np.ndarray:
    rng = np.random.default_rng(400 + variant)
    dur = 0.24
    n = int(dur * SR)
    t = np.arange(n) / SR

    f_low = 145.0 + 18.0 * variant
    wood = (
        0.55 * np.sin(2 * np.pi * f_low * np.exp(-t * 3.5) * t) * np.exp(-t / 0.036)
        + 0.48 * np.sin(2 * np.pi * (f_low * 1.85) * t + 0.3) * np.exp(-t / 0.024)
        + 0.34 * np.sin(2 * np.pi * (f_low * 3.12) * t + 0.7) * np.exp(-t / 0.015)
        + 0.22 * np.sin(2 * np.pi * (f_low * 4.75) * t) * np.exp(-t / 0.009)
    )
    puff = fft_bandpass(pink_noise(n, rng), SR, 320, 2600) * np.exp(-t / 0.014) * 0.65
    env = np.minimum(1.0, t / 0.002) * np.minimum(1.0, (dur - t) / 0.025)
    stereo = pan_stereo((wood + puff) * env, -0.14 if variant == 1 else 0.14)
    return normalize_stereo_peak(stereo_reverb(stereo, SR, wet=0.22, rt60=0.32, seed=40 + variant), 0.82)


def gen_chip_clink(variant: int) -> np.ndarray:
    rng = np.random.default_rng(500 + variant)
    dur = 0.36 + 0.03 * variant
    n = int(dur * SR)
    t = np.arange(n) / SR

    def single_clink(t_arr: np.ndarray, base_hz: float, decay_scale: float) -> np.ndarray:
        modes = [(1.0, 1.0, 0.055), (1.76, 0.65, 0.040), (2.83, 0.42, 0.028), (4.19, 0.26, 0.018), (5.74, 0.15, 0.012)]
        res = np.zeros_like(t_arr)
        for ratio, amp, tau in modes:
            res += amp * np.sin(2 * np.pi * (base_hz * ratio) * t_arr + rng.uniform(0, 2)) * np.exp(-t_arr / (tau * decay_scale))
        click = fft_bandpass(rng.standard_normal(len(t_arr)), SR, 2600, 9500) * np.exp(-t_arr / 0.003) * 0.55
        return res + click

    base = 1780.0 + 170.0 * variant
    out = pan_stereo(single_clink(t, base, 1.0), -0.25 if variant % 2 == 1 else 0.25)
    bounce_t = 0.038 + 0.009 * variant
    idx = int(bounce_t * SR)
    if idx < n - 20:
        out[:, idx:] += pan_stereo(0.48 * single_clink(t[: n - idx], base * 1.07, 0.82), 0.30 if variant % 2 == 1 else -0.30)

    fade = np.minimum(1.0, (dur - t) / 0.03)
    out *= fade
    return normalize_stereo_peak(stereo_reverb(out, SR, wet=0.24, rt60=0.38, seed=50 + variant), 0.86)


def gen_pond_splash(variant: int) -> np.ndarray:
    rng = np.random.default_rng(600 + variant)
    dur = 0.62 + 0.06 * variant
    n = int(dur * SR)
    t = np.arange(n) / SR

    def bubble(t_arr: np.ndarray, f_start: float, sweep: float, tau: float) -> np.ndarray:
        f_inst = f_start * (1.0 + sweep * (1.0 - np.exp(-t_arr / 0.025)))
        phase = 2.0 * np.pi * np.cumsum(f_inst) / SR
        return np.sin(phase) * np.exp(-t_arr / tau) * np.minimum(1.0, t_arr / 0.002)

    out = pan_stereo(bubble(t, 440.0 + 55.0 * variant, 1.15, 0.055) * 0.75, 0.0)
    for delay_s, f_b, amp, pan in [(0.065, 690.0, 0.45, -0.45), (0.135, 920.0, 0.32, 0.42), (0.21, 1140.0, 0.20, -0.22)]:
        idx = int((delay_s + 0.01 * variant) * SR)
        if idx < n - 10:
            out[:, idx:] += pan_stereo(amp * bubble(t[: n - idx], f_b, 0.85, 0.04), pan)

    spray_l = fft_bandpass(pink_noise(n, rng), SR, 900, 5600) * np.exp(-t / 0.095) * np.minimum(1.0, t / 0.008)
    spray_r = fft_bandpass(pink_noise(n, rng), SR, 950, 5800) * np.exp(-t / 0.095) * np.minimum(1.0, t / 0.008)
    shimmer_l = fft_bandpass(pink_noise(n, rng), SR, 420, 1800) * np.exp(-t / 0.24) * np.minimum(1.0, t / 0.04)
    shimmer_r = fft_bandpass(pink_noise(n, rng), SR, 440, 1850) * np.exp(-t / 0.24) * np.minimum(1.0, t / 0.04)

    out[0] += 0.46 * spray_l + 0.24 * shimmer_l
    out[1] += 0.46 * spray_r + 0.24 * shimmer_r
    out *= np.minimum(1.0, (dur - t) / 0.05)
    return normalize_stereo_peak(stereo_reverb(out, SR, wet=0.32, rt60=0.52, seed=60 + variant), 0.84)


def render_stereo_sequence(events: list[tuple[float, np.ndarray]], total_dur: float, sr: int = SR) -> np.ndarray:
    n = int(total_dur * sr)
    buf = np.zeros((2, n), dtype=np.float64)
    for start_s, clip in events:
        idx = int(start_s * sr)
        if idx >= n:
            continue
        stereo_clip = clip if clip.ndim == 2 else pan_stereo(clip, 0.0)
        copy_n = min(stereo_clip.shape[1], n - idx)
        buf[:, idx : idx + copy_n] += stereo_clip[:, :copy_n]
    return buf


def gen_musical_cues() -> dict[str, np.ndarray]:
    cues: dict[str, np.ndarray] = {}

    dur_click = 0.14
    n_click = int(dur_click * SR)
    t_c = np.arange(n_click) / SR
    rng_c = np.random.default_rng(701)
    click_sig = (
        pan_stereo(0.42 * synth_marimba_note(784.0, dur_click, SR, 0.72)[:n_click], -0.15)
        + pan_stereo(0.38 * synth_marimba_note(1174.7, dur_click, SR, 0.65)[:n_click], 0.18)
        + pan_stereo(0.45 * fft_bandpass(pink_noise(n_click, rng_c), SR, 600, 6200) * np.exp(-t_c / 0.0055), 0.0)
    )
    cues["ui_click"] = normalize_stereo_peak(stereo_reverb(click_sig, SR, wet=0.16, rt60=0.24, seed=71), 0.74)

    trio_evs = [
        (0.00, pan_stereo(synth_marimba_note(midi_to_hz(60), 0.55, SR, 0.65), -0.32)),
        (0.06, synth_vibraphone_stereo(midi_to_hz(64), 0.75, SR, 0.70, -0.14)),
        (0.12, synth_vibraphone_stereo(midi_to_hz(67), 0.82, SR, 0.75, 0.10)),
        (0.18, synth_vibraphone_stereo(midi_to_hz(71), 0.88, SR, 0.75, 0.24)),
        (0.24, pan_stereo(synth_harp_note(midi_to_hz(74), 0.85, SR, 0.68), 0.36)),
    ]
    cues["trio_chime"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(trio_evs, 1.15), SR, wet=0.30, rt60=0.58, seed=72), 0.86)

    cap_evs = [
        (0.00, pan_stereo(synth_warm_brass_note(midi_to_hz(60), 0.22, SR, 0.7), -0.22)),
        (0.08, pan_stereo(synth_warm_brass_note(midi_to_hz(67), 0.24, SR, 0.75), 0.22)),
        (0.18, pan_stereo(synth_warm_brass_note(midi_to_hz(72), 0.85, SR, 0.8), 0.0)),
        (0.18, synth_vibraphone_stereo(midi_to_hz(76), 1.05, SR, 0.75, -0.28)),
        (0.22, pan_stereo(synth_harp_note(midi_to_hz(79), 1.00, SR, 0.65), 0.32)),
    ]
    cues["cap_fanfare"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(cap_evs, 1.35), SR, wet=0.32, rt60=0.62, seed=73), 0.88)

    hook_evs = [
        (0.00, pan_stereo(synth_upright_bass(midi_to_hz(45), 0.55, SR, 0.85), 0.0)),
        (0.03, synth_rhodes_stereo(midi_to_hz(64), 0.72, SR, 0.60, -0.35)),
        (0.06, synth_rhodes_stereo(midi_to_hz(69), 0.72, SR, 0.60, 0.35)),
        (0.09, synth_vibraphone_stereo(midi_to_hz(74), 0.75, SR, 0.72, -0.15)),
        (0.14, pan_stereo(synth_harp_note(midi_to_hz(79), 0.70, SR, 0.55), 0.28)),
    ]
    cues["hook_call"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(hook_evs, 0.95), SR, wet=0.28, rt60=0.52, seed=74), 0.85)

    hwin_evs = [
        (0.00, pan_stereo(synth_upright_bass(midi_to_hz(48), 0.45, SR, 0.75), 0.0)),
        (0.00, pan_stereo(synth_warm_brass_note(midi_to_hz(64), 0.30, SR, 0.65), -0.26)),
        (0.09, pan_stereo(synth_warm_brass_note(midi_to_hz(67), 0.30, SR, 0.72), 0.26)),
        (0.18, pan_stereo(synth_warm_brass_note(midi_to_hz(72), 0.85, SR, 0.80), 0.0)),
        (0.18, synth_vibraphone_stereo(midi_to_hz(76), 1.05, SR, 0.78, -0.30)),
        (0.24, pan_stereo(synth_harp_note(midi_to_hz(83), 0.98, SR, 0.70), 0.28)),
        (0.30, pan_stereo(synth_harp_note(midi_to_hz(84), 0.95, SR, 0.74), 0.38)),
    ]
    cues["hook_win"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(hwin_evs, 1.35), SR, wet=0.32, rt60=0.64, seed=75), 0.88)

    hmiss_evs = [
        (0.00, pan_stereo(synth_warm_brass_note(midi_to_hz(65), 0.25, SR, 0.55), -0.25)),
        (0.00, pan_stereo(synth_marimba_note(midi_to_hz(65), 0.32, SR, 0.65), 0.20)),
        (0.00, synth_rhodes_stereo(midi_to_hz(60), 0.32, SR, 0.45, -0.35)),
        (0.18, pan_stereo(synth_warm_brass_note(midi_to_hz(64), 0.25, SR, 0.52), -0.18)),
        (0.18, pan_stereo(synth_marimba_note(midi_to_hz(64), 0.32, SR, 0.62), 0.24)),
        (0.18, synth_rhodes_stereo(midi_to_hz(59), 0.32, SR, 0.45, 0.32)),
        (0.36, pan_stereo(synth_warm_brass_note(midi_to_hz(62), 0.55, SR, 0.55), 0.0)),
        (0.36, synth_rhodes_stereo(midi_to_hz(65), 0.62, SR, 0.52, -0.32)),
        (0.36, synth_rhodes_stereo(midi_to_hz(69), 0.62, SR, 0.48, 0.32)),
        (0.36, pan_stereo(synth_upright_bass(midi_to_hz(50), 0.60, SR, 0.62), 0.0)),
    ]
    cues["hook_miss"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(hmiss_evs, 1.05), SR, wet=0.28, rt60=0.52, seed=76), 0.84)

    win_evs = [
        (0.00, pan_stereo(synth_upright_bass(midi_to_hz(48), 0.95, SR, 0.8), 0.0)),
        (0.00, synth_rhodes_stereo(midi_to_hz(60), 1.35, SR, 0.60, -0.30)),
        (0.05, pan_stereo(synth_warm_brass_note(midi_to_hz(64), 0.26, SR, 0.68), -0.25)),
        (0.14, pan_stereo(synth_warm_brass_note(midi_to_hz(67), 0.26, SR, 0.72), 0.25)),
        (0.24, pan_stereo(synth_warm_brass_note(midi_to_hz(72), 1.15, SR, 0.78), 0.0)),
        (0.24, synth_vibraphone_stereo(midi_to_hz(76), 1.35, SR, 0.78, -0.32)),
        (0.32, pan_stereo(synth_harp_note(midi_to_hz(79), 1.25, SR, 0.66), 0.32)),
        (0.40, pan_stereo(synth_harp_note(midi_to_hz(83), 1.20, SR, 0.66), -0.20)),
        (0.48, synth_vibraphone_stereo(midi_to_hz(86), 1.15, SR, 0.75, 0.24)),
    ]
    cues["win_ceremony"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(win_evs, 1.70), SR, wet=0.34, rt60=0.72, seed=77), 0.90)

    mochi_evs = [
        (0.00, pan_stereo(synth_marimba_note(midi_to_hz(72), 0.25, SR, 0.78), -0.30)),
        (0.08, pan_stereo(synth_marimba_note(midi_to_hz(76), 0.25, SR, 0.75), -0.10)),
        (0.16, pan_stereo(synth_marimba_note(midi_to_hz(79), 0.28, SR, 0.80), 0.14)),
        (0.25, pan_stereo(synth_harp_note(midi_to_hz(84), 0.55, SR, 0.74), 0.28)),
        (0.32, pan_stereo(synth_harp_note(midi_to_hz(88), 0.52, SR, 0.72), 0.36)),
    ]
    cues["mascot_mochi"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(mochi_evs, 0.95), SR, wet=0.28, rt60=0.48, seed=81), 0.85)

    barnaby_evs = [
        (0.00, pan_stereo(synth_warm_brass_note(midi_to_hz(50), 0.30, SR, 0.80), -0.20)),
        (0.16, pan_stereo(synth_warm_brass_note(midi_to_hz(55), 0.28, SR, 0.78), 0.18)),
        (0.32, pan_stereo(synth_warm_brass_note(midi_to_hz(59), 0.65, SR, 0.84), 0.0)),
        (0.32, pan_stereo(synth_upright_bass(midi_to_hz(43), 0.65, SR, 0.65), -0.12)),
    ]
    cues["mascot_barnaby"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(barnaby_evs, 1.08), SR, wet=0.30, rt60=0.54, seed=82), 0.86)

    vesper_evs = [
        (0.00, pan_stereo(synth_harp_note(midi_to_hz(69), 0.55, SR, 0.72), -0.35)),
        (0.07, pan_stereo(synth_harp_note(midi_to_hz(72), 0.55, SR, 0.72), -0.15)),
        (0.14, pan_stereo(synth_harp_note(midi_to_hz(76), 0.55, SR, 0.74), 0.12)),
        (0.21, synth_vibraphone_stereo(midi_to_hz(80), 0.72, SR, 0.74, 0.28)),
        (0.30, pan_stereo(synth_harp_note(midi_to_hz(83), 0.68, SR, 0.70), 0.38)),
    ]
    cues["mascot_vesper"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(vesper_evs, 1.05), SR, wet=0.32, rt60=0.58, seed=83), 0.84)

    pip_evs = [
        (0.00, pan_stereo(synth_woodwind_note(midi_to_hz(67), 0.24, SR, 0.78), -0.22)),
        (0.18, pan_stereo(synth_woodwind_note(midi_to_hz(64), 0.22, SR, 0.72), 0.22)),
        (0.34, pan_stereo(synth_woodwind_note(midi_to_hz(71), 0.52, SR, 0.80), 0.0)),
        (0.36, synth_vibraphone_stereo(midi_to_hz(83), 0.55, SR, 0.45, 0.30)),
    ]
    cues["mascot_pip"] = normalize_stereo_peak(stereo_reverb(render_stereo_sequence(pip_evs, 0.98), SR, wet=0.28, rt60=0.50, seed=84), 0.84)

    return cues


# ---------------------------------------------------------------------------
# World Ambience Seamless Stereo Loops (44,100 Hz Stereo, 13.0s)
# ---------------------------------------------------------------------------

def gen_ambience_reef() -> np.ndarray:
    dur = 13.0
    pad = 1.2
    n_total = int((dur + pad) * SR)
    n_loop = int(dur * SR)
    rng = np.random.default_rng(901)
    t = np.arange(n_total) / SR

    bed_l = fft_bandpass(brown_noise(n_total, rng), SR, 75, 440, slope=1.5) * (0.65 + 0.35 * np.sin(2 * np.pi * (2.0 / dur) * t)) * 0.40
    bed_r = fft_bandpass(brown_noise(n_total, rng), SR, 80, 460, slope=1.5) * (0.65 + 0.35 * np.cos(2 * np.pi * (2.0 / dur) * t)) * 0.40
    stereo = np.vstack((bed_l, bed_r))

    shimmer = (
        0.045 * np.sin(2 * np.pi * 196.0 * t) * (0.5 + 0.5 * np.sin(2 * np.pi * (1.0 / dur) * t))
        + 0.030 * np.sin(2 * np.pi * 293.66 * t + 1.2) * (0.5 + 0.5 * np.cos(2 * np.pi * (2.0 / dur) * t))
    )
    stereo += pan_sweep(shimmer, -0.4, 0.4)

    for b_t, pan in [(0.9, -0.55), (1.18, -0.35), (2.8, 0.48), (4.5, -0.25), (4.68, 0.15), (6.7, 0.60), (8.4, -0.45), (8.6, -0.20), (10.5, 0.35), (11.8, -0.50)]:
        idx = int(b_t * SR)
        blen = min(int(0.18 * SR), n_total - idx)
        if blen > 20:
            tb = np.arange(blen) / SR
            f0 = rng.uniform(520, 1180)
            phase = 2 * np.pi * np.cumsum(f0 * (1.0 + 0.9 * (1.0 - np.exp(-tb / 0.025)))) / SR
            bub = 0.24 * np.sin(phase) * np.exp(-tb / 0.045) * np.minimum(1.0, tb / 0.003)
            stereo[:, idx : idx + blen] += pan_stereo(bub, pan)

    wet = stereo_reverb(stereo, SR, wet=0.38, rt60=0.85, seed=91)
    return normalize_stereo_peak(make_seamless_stereo_loop(wet, n_loop, int(0.9 * SR)), 0.52)


def gen_ambience_catcafe() -> np.ndarray:
    dur = 13.0
    pad = 1.2
    n_total = int((dur + pad) * SR)
    n_loop = int(dur * SR)
    rng = np.random.default_rng(902)
    t = np.arange(n_total) / SR

    room_l = fft_bandpass(pink_noise(n_total, rng), SR, 120, 1450, slope=1.5) * (0.72 + 0.28 * np.sin(2 * np.pi * (3.0 / dur) * t + 0.5)) * 0.34
    room_r = fft_bandpass(pink_noise(n_total, rng), SR, 125, 1400, slope=1.5) * (0.72 + 0.28 * np.cos(2 * np.pi * (3.0 / dur) * t + 0.2)) * 0.34
    stereo = np.vstack((room_l, room_r))

    purr_carrier = fft_bandpass(pink_noise(n_total, rng), SR, 90, 320)
    purr_pulse = np.maximum(0.0, np.sin(2 * np.pi * 25.0 * t)) * (0.5 + 0.5 * np.sin(2 * np.pi * (5.0 / dur) * t))
    stereo += pan_stereo(purr_carrier * purr_pulse * 0.24, -0.35)

    for c_t, base_hz, pan in [(1.8, 2240.0, 0.45), (5.4, 2580.0, -0.50), (8.9, 2110.0, 0.32), (11.4, 2420.0, 0.55)]:
        idx = int(c_t * SR)
        clen = min(int(0.28 * SR), n_total - idx)
        if clen > 20:
            tc = np.arange(clen) / SR
            c_sig = 0.55 * np.sin(2 * np.pi * base_hz * tc) * np.exp(-tc / 0.045) + 0.32 * np.sin(2 * np.pi * (base_hz * 1.68) * tc) * np.exp(-tc / 0.03)
            stereo[:, idx : idx + clen] += pan_stereo(0.16 * c_sig, pan)

    s_idx = int(3.8 * SR)
    slen = int(0.85 * SR)
    ts = np.arange(slen) / SR
    steam = fft_bandpass(pink_noise(slen, rng), SR, 1800, 5800) * np.sin(np.pi * ts / 0.85) ** 1.5 * 0.09
    stereo[:, s_idx : s_idx + slen] += pan_stereo(steam, 0.52)

    wet = stereo_reverb(stereo, SR, wet=0.30, rt60=0.58, seed=92)
    return normalize_stereo_peak(make_seamless_stereo_loop(wet, n_loop, int(0.9 * SR)), 0.50)


def gen_ambience_conservatory() -> np.ndarray:
    dur = 13.0
    pad = 1.2
    n_total = int((dur + pad) * SR)
    n_loop = int(dur * SR)
    rng = np.random.default_rng(903)
    t = np.arange(n_total) / SR

    breeze_l = fft_bandpass(pink_noise(n_total, rng), SR, 220, 1800, slope=1.6) * (0.55 + 0.45 * np.sin(2 * np.pi * (2.0 / dur) * t + 0.9)) * 0.30
    breeze_r = fft_bandpass(pink_noise(n_total, rng), SR, 230, 1850, slope=1.6) * (0.55 + 0.45 * np.cos(2 * np.pi * (2.0 / dur) * t + 0.4)) * 0.30
    stereo = np.vstack((breeze_l, breeze_r))

    for c_t, pan in [(0.7, -0.58), (2.4, 0.54), (4.3, -0.45), (6.5, 0.62), (8.6, -0.52), (10.8, 0.48)]:
        idx = int(c_t * SR)
        clen = min(int(0.55 * SR), n_total - idx)
        if clen > 20:
            tc = np.arange(clen) / SR
            pulse = np.maximum(0.0, np.sin(2 * np.pi * 16.0 * tc)) ** 2
            env = np.sin(np.pi * tc / 0.55)
            chirp = 0.7 * np.sin(2 * np.pi * 3650.0 * tc) + 0.3 * np.sin(2 * np.pi * 4120.0 * tc)
            stereo[:, idx : idx + clen] += pan_stereo(0.085 * chirp * pulse * env, pan)

    for ch_t, midi_n, pan in [(1.4, 83, -0.35), (1.75, 86, 0.25), (7.2, 88, -0.25), (7.55, 91, 0.38)]:
        idx = int(ch_t * SR)
        clip = synth_harp_note(midi_to_hz(midi_n), 1.4, SR, 0.14)
        clen = min(len(clip), n_total - idx)
        stereo[:, idx : idx + clen] += pan_stereo(clip[:clen], pan)

    wet = stereo_reverb(stereo, SR, wet=0.38, rt60=0.78, seed=93)
    return normalize_stereo_peak(make_seamless_stereo_loop(wet, n_loop, int(0.9 * SR)), 0.50)


def gen_ambience_diner() -> np.ndarray:
    dur = 13.0
    pad = 1.2
    n_total = int((dur + pad) * SR)
    n_loop = int(dur * SR)
    rng = np.random.default_rng(904)
    t = np.arange(n_total) / SR

    hum_l = fft_bandpass(brown_noise(n_total, rng), SR, 75, 680, slope=1.5) * 0.32
    hum_r = fft_bandpass(brown_noise(n_total, rng), SR, 80, 700, slope=1.5) * 0.32
    stereo = np.vstack((hum_l, hum_r))
    tube_warmth = 0.055 * np.sin(2 * np.pi * 120.0 * t) + 0.025 * np.sin(2 * np.pi * 180.0 * t + 0.6)
    stereo += pan_stereo(tube_warmth, 0.0)

    for p_idx in rng.integers(0, n_total - 200, size=75):
        plen = 60
        tp = np.arange(plen) / SR
        amp = rng.uniform(0.05, 0.16)
        pop = amp * fft_bandpass(rng.standard_normal(plen), SR, 1600, 6200) * np.exp(-tp / 0.002)
        stereo[:, p_idx : p_idx + plen] += pan_stereo(pop, float(rng.uniform(-0.65, 0.65)))

    fizz_l = fft_bandpass(pink_noise(n_total, rng), SR, 2400, 7200) * (0.04 + 0.03 * np.sin(2 * np.pi * (3.0 / dur) * t))
    fizz_r = fft_bandpass(pink_noise(n_total, rng), SR, 2500, 7400) * (0.04 + 0.03 * np.cos(2 * np.pi * (3.0 / dur) * t))
    stereo[0] += fizz_l
    stereo[1] += fizz_r

    wet = stereo_reverb(stereo, SR, wet=0.26, rt60=0.48, seed=94)
    return normalize_stereo_peak(make_seamless_stereo_loop(wet, n_loop, int(0.9 * SR)), 0.50)


# ---------------------------------------------------------------------------
# Multi-Section A-B-A'-C Lounge Music (44,100 Hz Stereo, 46-48s Seamless Loops)
# ---------------------------------------------------------------------------

def synth_brush_snare(dur_s: float, sr: int, vel: float, seed: int) -> np.ndarray:
    n = int(dur_s * sr)
    t = np.arange(n) / sr
    rng = np.random.default_rng(seed)
    swish = fft_bandpass(pink_noise(n, rng), sr, 1400, 6500) * np.exp(-t / max(dur_s * 0.4, 0.04))
    body = np.sin(2 * np.pi * 195.0 * t) * np.exp(-t / 0.018) * 0.25
    env = np.minimum(1.0, t / 0.006) * np.maximum(0.0, np.minimum(1.0, (dur_s - t) / 0.03))
    return vel * (0.65 * swish + body) * env


def synth_shaker_tick(sr: int, vel: float, seed: int) -> np.ndarray:
    n = int(0.075 * sr)
    t = np.arange(n) / sr
    rng = np.random.default_rng(seed)
    sig = fft_bandpass(pink_noise(n, rng), sr, 3200, 8800) * np.exp(-t / 0.016) * np.minimum(1.0, t / 0.004)
    return vel * sig * 0.42


def synth_soft_kick(sr: int, vel: float = 0.55) -> np.ndarray:
    n = int(0.16 * sr)
    t = np.arange(n) / sr
    f = 48.0 + 62.0 * np.exp(-t / 0.024)
    phase = 2 * np.pi * np.cumsum(f) / sr
    sig = np.sin(phase) * np.exp(-t / 0.065) * np.minimum(1.0, t / 0.003)
    return vel * sig * 0.55


def render_lounge_track(
    bpm: float,
    beats_per_bar: int,
    chords: list[tuple[int, list[int]]],
    melody: list[tuple[float, int, float, float, str]],
    groove: str,
    seed: int,
) -> np.ndarray:
    """
    Renders a rich 44.1 kHz stereo multi-section A-B-A'-C composition with:
    - Stereo Rhodes EP voicings
    - Plucked Karplus-Strong upright bass
    - Stereo brushed kit (kick center, brush snare left-ish, shaker/ride right-ish)
    - Multi-timbral lead & counter-melodies (vibraphone, nylon guitar, warm muted brass, harp)
    - True stereo hall reverb + exact bar-boundary seamless loop wrap
    """
    beat_s = 60.0 / bpm
    total_beats = len(chords) * beats_per_bar
    loop_dur = total_beats * beat_s
    tail_s = 1.8
    n_loop = int(round(loop_dur * SR))
    n_total = n_loop + int(tail_s * SR)
    buf = np.zeros((2, n_total), dtype=np.float64)

    def add_clip(start_beat: float, clip: np.ndarray, pan: float = 0.0) -> None:
        idx = int(round(start_beat * beat_s * SR))
        if idx < 0 or idx >= n_total:
            return
        stereo_clip = clip if clip.ndim == 2 else pan_stereo(clip, pan)
        copy_n = min(stereo_clip.shape[1], n_total - idx)
        buf[:, idx : idx + copy_n] += stereo_clip[:, :copy_n]

    for bar_idx, (bass_midi, chord_midis) in enumerate(chords):
        bar_b = bar_idx * beats_per_bar
        next_bass = chords[(bar_idx + 1) % len(chords)][0]
        fifth_midi = bass_midi + 7
        approach_midi = next_bass - 1 if (bar_idx % 2 == 0) else next_bass + 2

        if groove == "bossa":
            for c_off, c_dur, vel in [(0.0, 1.35, 0.34), (1.5, 1.35, 0.30), (3.0, 0.95, 0.28)]:
                for k, m in enumerate(chord_midis):
                    add_clip(bar_b + c_off + 0.012 * k, synth_rhodes_stereo(midi_to_hz(m), c_dur, SR, vel, -0.22 + 0.08 * k))
            # Nylon guitar subtle off-beat bossa strum
            add_clip(bar_b + 0.5, synth_nylon_guitar(midi_to_hz(chord_midis[1]), 0.85 * beat_s, SR, 0.28), 0.35)
            add_clip(bar_b + 2.5, synth_nylon_guitar(midi_to_hz(chord_midis[2]), 0.85 * beat_s, SR, 0.26), 0.38)
            add_clip(bar_b + 0.0, synth_upright_bass(midi_to_hz(bass_midi), 1.4 * beat_s, SR, 0.56), -0.05)
            add_clip(bar_b + 1.5, synth_upright_bass(midi_to_hz(fifth_midi), 0.5 * beat_s, SR, 0.44), -0.05)
            add_clip(bar_b + 2.0, synth_upright_bass(midi_to_hz(fifth_midi), 1.4 * beat_s, SR, 0.52), -0.05)
            add_clip(bar_b + 3.5, synth_upright_bass(midi_to_hz(approach_midi), 0.5 * beat_s, SR, 0.45), -0.05)
            for s_step in range(8):
                vel = 0.28 if s_step % 2 == 0 else 0.16
                add_clip(bar_b + s_step * 0.5, synth_shaker_tick(SR, vel, seed + bar_idx * 20 + s_step), 0.32)
            add_clip(bar_b + 0.0, synth_soft_kick(SR, 0.45), 0.0)
            add_clip(bar_b + 1.5, synth_soft_kick(SR, 0.35), 0.0)
            add_clip(bar_b + 2.0, synth_soft_kick(SR, 0.42), 0.0)
            add_clip(bar_b + 1.0, synth_brush_snare(0.14, SR, 0.22, seed + bar_idx * 31 + 1), -0.24)
            add_clip(bar_b + 2.5, synth_brush_snare(0.14, SR, 0.20, seed + bar_idx * 31 + 2), -0.24)

        elif groove == "waltz":
            for k, m in enumerate(chord_midis):
                add_clip(bar_b + 0.0 + 0.014 * k, synth_rhodes_stereo(midi_to_hz(m), 1.15 * beat_s, SR, 0.35, -0.25 + 0.08 * k))
                add_clip(bar_b + 1.0 + 0.010 * k, synth_rhodes_stereo(midi_to_hz(m), 0.75 * beat_s, SR, 0.24, -0.18 + 0.08 * k))
                add_clip(bar_b + 2.0 + 0.010 * k, synth_rhodes_stereo(midi_to_hz(m), 0.75 * beat_s, SR, 0.22, -0.18 + 0.08 * k))
            add_clip(bar_b + 0.0, synth_upright_bass(midi_to_hz(bass_midi), 1.7 * beat_s, SR, 0.58), -0.04)
            add_clip(bar_b + 1.0, synth_upright_bass(midi_to_hz(fifth_midi), 0.9 * beat_s, SR, 0.42), -0.04)
            add_clip(bar_b + 2.0, synth_upright_bass(midi_to_hz(approach_midi), 0.9 * beat_s, SR, 0.44), -0.04)
            add_clip(bar_b + 0.0, synth_soft_kick(SR, 0.42), 0.0)
            add_clip(bar_b + 1.0, synth_brush_snare(0.24, SR, 0.24, seed + bar_idx * 17 + 1), -0.22)
            add_clip(bar_b + 2.0, synth_brush_snare(0.20, SR, 0.20, seed + bar_idx * 17 + 2), 0.22)

        elif groove == "ballad":
            for k, m in enumerate(chord_midis):
                add_clip(bar_b + 0.0 + 0.018 * k, synth_rhodes_stereo(midi_to_hz(m), 3.4 * beat_s, SR, 0.34, -0.28 + 0.12 * k))
            add_clip(bar_b + 2.5, synth_rhodes_stereo(midi_to_hz(chord_midis[1]), 1.3 * beat_s, SR, 0.22, 0.22))
            add_clip(bar_b + 2.5, synth_rhodes_stereo(midi_to_hz(chord_midis[2]), 1.3 * beat_s, SR, 0.22, -0.22))
            add_clip(bar_b + 0.0, synth_upright_bass(midi_to_hz(bass_midi), 2.3 * beat_s, SR, 0.56), -0.05)
            add_clip(bar_b + 2.0, synth_upright_bass(midi_to_hz(fifth_midi), 1.4 * beat_s, SR, 0.46), -0.05)
            add_clip(bar_b + 3.5, synth_upright_bass(midi_to_hz(approach_midi), 0.5 * beat_s, SR, 0.42), -0.05)
            add_clip(bar_b + 0.0, synth_brush_snare(0.45, SR, 0.20, seed + bar_idx * 13 + 1), -0.25)
            add_clip(bar_b + 2.0, synth_brush_snare(0.40, SR, 0.22, seed + bar_idx * 13 + 2), -0.20)
            add_clip(bar_b + 1.0, synth_shaker_tick(SR, 0.16, seed + bar_idx * 13 + 3), 0.34)
            add_clip(bar_b + 3.0, synth_shaker_tick(SR, 0.16, seed + bar_idx * 13 + 4), 0.34)

        else:  # "swing"
            for c_off, c_dur, vel in [(0.0, 1.1, 0.32), (1.66, 0.85, 0.26), (3.0, 0.85, 0.28)]:
                for k, m in enumerate(chord_midis):
                    add_clip(bar_b + c_off + 0.010 * k, synth_rhodes_stereo(midi_to_hz(m), c_dur * beat_s, SR, vel, -0.24 + 0.09 * k))
            walk = [bass_midi, chord_midis[0] - 12 if chord_midis[0] > 55 else bass_midi + 4, fifth_midi, approach_midi]
            for b_step, bm in enumerate(walk):
                add_clip(bar_b + b_step, synth_upright_bass(midi_to_hz(bm), 0.92 * beat_s, SR, 0.54), -0.04)
            add_clip(bar_b + 0.0, synth_soft_kick(SR, 0.40), 0.0)
            add_clip(bar_b + 1.0, synth_brush_snare(0.18, SR, 0.24, seed + bar_idx * 19 + 1), -0.24)
            add_clip(bar_b + 2.66, synth_shaker_tick(SR, 0.22, seed + bar_idx * 19 + 2), 0.30)
            add_clip(bar_b + 3.0, synth_brush_snare(0.18, SR, 0.24, seed + bar_idx * 19 + 3), -0.24)

    for start_b, midi_n, dur_b, vel, voice in melody:
        dur_sec = dur_b * beat_s
        freq = midi_to_hz(midi_n)
        if voice == "guitar":
            add_clip(start_b, synth_nylon_guitar(freq, dur_sec, SR, vel * 0.62), 0.32)
        elif voice == "brass":
            add_clip(start_b, synth_warm_brass_note(freq, dur_sec, SR, vel * 0.52), -0.22)
        elif voice == "harp":
            add_clip(start_b, synth_harp_note(freq, dur_sec, SR, vel * 0.52), 0.36)
        else:
            add_clip(start_b, synth_vibraphone_stereo(freq, dur_sec, SR, vel * 0.56, 0.14))

    wet = stereo_reverb(buf, SR, wet=0.28, rt60=0.72, seed=seed + 500)
    wet = stereo_lowpass(wet, SR, 9200.0, slope=1.2)
    looped = make_seamless_stereo_loop(wet, n_loop, int(1.4 * SR))
    return normalize_stereo_peak(looped, 0.72)


def gen_music_tracks() -> dict[str, np.ndarray]:
    tracks: dict[str, np.ndarray] = {}

    # Track 01: Coral Breeze Bossa — 110 BPM, 4/4, 22 bars = 48.00s (A - B - A' - C)
    chords_01 = [
        # A (0..7)
        (41, [60, 64, 65, 69]), (43, [59, 62, 65, 69]), (43, [58, 62, 65, 69]), (36, [58, 62, 64, 69]),
        (41, [60, 64, 65, 69]), (38, [60, 64, 65, 69]), (43, [58, 62, 65, 69]), (36, [58, 61, 64, 68]),
        # B (8..11) — modulation to IV (Bbmaj7 -> Bbm6 -> Am7 -> D7b9)
        (46, [62, 65, 69, 72]), (46, [61, 65, 67, 70]), (45, [60, 64, 67, 71]), (38, [60, 63, 66, 69]),
        # A' (12..15)
        (41, [60, 64, 65, 69]), (38, [60, 64, 65, 69]), (43, [58, 62, 65, 69]), (36, [58, 62, 64, 67]),
        # C (16..21) — extended turnaround
        (45, [60, 64, 67, 71]), (38, [60, 63, 66, 69]), (43, [58, 62, 65, 69]), (36, [58, 61, 64, 68]),
        (41, [60, 64, 67, 69]), (36, [58, 62, 64, 67]),
    ]
    mel_01 = [
        # A: Vibraphone lead
        (0.5, 76, 1.5, 0.80, "vibe"), (2.0, 74, 1.0, 0.75, "vibe"), (3.0, 72, 1.5, 0.80, "vibe"),
        (5.0, 74, 1.5, 0.80, "vibe"), (6.5, 72, 1.0, 0.72, "vibe"), (7.5, 69, 1.5, 0.75, "vibe"),
        (9.0, 72, 1.0, 0.78, "vibe"), (10.0, 74, 1.0, 0.76, "vibe"), (11.5, 77, 1.5, 0.85, "vibe"),
        (13.5, 76, 1.0, 0.80, "vibe"), (14.5, 74, 1.5, 0.76, "vibe"),
        (16.5, 77, 1.5, 0.82, "vibe"), (18.0, 76, 1.0, 0.78, "vibe"), (19.5, 74, 1.5, 0.75, "vibe"),
        (21.5, 72, 1.5, 0.78, "vibe"), (23.0, 74, 1.0, 0.75, "vibe"), (24.5, 72, 1.5, 0.80, "vibe"),
        (26.5, 70, 1.0, 0.76, "vibe"), (27.5, 69, 1.5, 0.78, "vibe"), (29.5, 67, 1.5, 0.74, "vibe"),
        # B: Nylon Guitar & Warm Brass Bridge
        (32.5, 74, 1.5, 0.82, "guitar"), (34.0, 77, 1.0, 0.80, "guitar"), (35.0, 79, 1.5, 0.84, "guitar"),
        (36.5, 77, 1.5, 0.78, "brass"), (38.0, 73, 1.5, 0.74, "brass"),
        (40.5, 76, 1.5, 0.82, "guitar"), (42.0, 74, 1.0, 0.78, "guitar"), (43.0, 72, 1.5, 0.80, "guitar"),
        (44.5, 74, 1.5, 0.78, "brass"), (46.0, 75, 1.5, 0.76, "brass"),
        # A': Vibraphone + Harp flourishes
        (48.5, 79, 1.5, 0.84, "vibe"), (50.0, 77, 1.0, 0.78, "vibe"), (51.0, 76, 1.5, 0.80, "vibe"),
        (53.0, 74, 1.5, 0.78, "vibe"), (54.5, 72, 1.5, 0.76, "harp"),
        (56.5, 70, 1.5, 0.78, "vibe"), (58.0, 72, 1.0, 0.76, "vibe"), (59.5, 74, 1.5, 0.80, "vibe"),
        (61.5, 72, 1.5, 0.78, "vibe"), (63.0, 69, 1.0, 0.74, "harp"),
        # C: Extended Turnaround
        (64.5, 76, 1.5, 0.84, "vibe"), (66.0, 79, 1.0, 0.82, "vibe"), (67.5, 77, 1.5, 0.80, "vibe"),
        (69.5, 75, 1.5, 0.78, "brass"), (71.5, 74, 1.5, 0.76, "brass"),
        (73.0, 72, 1.0, 0.75, "guitar"), (74.5, 74, 1.5, 0.78, "guitar"), (76.5, 72, 1.5, 0.80, "vibe"),
        (80.5, 76, 2.0, 0.80, "vibe"), (83.0, 74, 1.5, 0.76, "harp"), (85.0, 72, 2.0, 0.78, "vibe"),
    ]
    tracks["track_01"] = render_lounge_track(110.0, 4, chords_01, mel_01, "bossa", 101)

    # Track 02: Mochi's Espresso Waltz — 108 BPM, 3/4, 28 bars = 46.67s (A - B - A' - C)
    chords_02 = [
        # A (0..7)
        (48, [60, 64, 67, 71]), (45, [59, 61, 64, 67]), (38, [60, 64, 65, 69]), (43, [59, 62, 65, 69]),
        (40, [59, 62, 67, 71]), (45, [59, 61, 64, 67]), (38, [60, 64, 65, 69]), (43, [59, 62, 65, 67]),
        # B (8..15)
        (41, [60, 64, 65, 69]), (41, [60, 62, 65, 68]), (40, [59, 62, 67, 71]), (45, [58, 61, 64, 69]),
        (38, [60, 64, 65, 69]), (43, [59, 64, 65, 69]), (48, [60, 64, 67, 74]), (36, [58, 60, 64, 67]),
        # A' (16..23)
        (41, [60, 64, 65, 69]), (42, [60, 63, 66, 69]), (40, [59, 62, 67, 71]), (45, [59, 61, 64, 67]),
        (38, [60, 64, 65, 69]), (43, [59, 62, 65, 69]), (48, [60, 64, 67, 71]), (45, [58, 61, 64, 69]),
        # C (24..27)
        (38, [60, 64, 65, 69]), (43, [59, 64, 65, 69]), (48, [60, 64, 67, 74]), (43, [60, 62, 65, 69]),
    ]
    mel_02 = [
        # A
        (0.0, 76, 2.0, 0.80, "vibe"), (2.0, 79, 1.0, 0.76, "vibe"),
        (3.0, 77, 2.0, 0.80, "vibe"), (5.0, 76, 1.0, 0.74, "vibe"),
        (6.0, 74, 2.0, 0.78, "vibe"), (8.0, 72, 1.0, 0.72, "vibe"), (9.0, 71, 2.5, 0.78, "vibe"),
        (12.0, 79, 2.0, 0.82, "vibe"), (14.0, 76, 1.0, 0.76, "vibe"),
        (15.0, 74, 2.0, 0.78, "vibe"), (17.0, 73, 1.0, 0.74, "vibe"),
        (18.0, 74, 2.0, 0.78, "vibe"), (20.0, 76, 1.0, 0.76, "vibe"), (21.0, 74, 2.5, 0.76, "vibe"),
        # B: Harp & Nylon Guitar
        (24.0, 77, 2.0, 0.82, "harp"), (26.0, 81, 1.0, 0.80, "harp"),
        (27.0, 80, 2.0, 0.80, "harp"), (29.0, 77, 1.0, 0.75, "harp"),
        (30.0, 76, 2.0, 0.80, "guitar"), (32.0, 74, 1.0, 0.75, "guitar"), (33.0, 73, 2.5, 0.76, "guitar"),
        (36.0, 74, 1.5, 0.78, "vibe"), (37.5, 76, 1.5, 0.78, "vibe"),
        (39.0, 77, 2.0, 0.82, "vibe"), (41.0, 79, 1.0, 0.78, "vibe"),
        (42.0, 76, 2.5, 0.80, "vibe"), (45.0, 75, 2.0, 0.76, "brass"),
        # A': Brass + Vibe Dialogue
        (48.0, 76, 2.0, 0.80, "brass"), (50.0, 79, 1.0, 0.78, "brass"),
        (51.0, 78, 2.0, 0.80, "brass"), (53.0, 76, 1.0, 0.76, "brass"),
        (54.0, 79, 2.0, 0.82, "vibe"), (56.0, 83, 1.0, 0.80, "vibe"), (57.0, 81, 2.5, 0.80, "vibe"),
        (60.0, 77, 2.0, 0.80, "vibe"), (62.0, 76, 1.0, 0.76, "vibe"),
        (63.0, 74, 2.0, 0.78, "vibe"), (65.0, 71, 1.0, 0.74, "vibe"),
        (66.0, 72, 2.5, 0.80, "vibe"), (69.0, 73, 2.0, 0.76, "guitar"),
        # C: Coda
        (72.0, 74, 1.5, 0.80, "vibe"), (73.5, 76, 1.5, 0.80, "vibe"),
        (75.0, 79, 2.0, 0.84, "vibe"), (77.0, 77, 1.0, 0.78, "harp"),
        (78.0, 76, 2.5, 0.82, "vibe"), (81.0, 74, 2.5, 0.74, "harp"),
    ]
    tracks["track_02"] = render_lounge_track(108.0, 3, chords_02, mel_02, "waltz", 202)

    # Track 03: Moonlit Conservatory — 80 BPM, 4/4, 16 bars = 48.00s (A - B - A' - C)
    chords_03 = [
        # A (0..3)
        (39, [58, 62, 63, 67]), (36, [58, 62, 63, 67]), (41, [60, 63, 67, 68]), (46, [60, 62, 67, 68]),
        # B (4..7)
        (44, [60, 63, 67, 70]), (37, [59, 63, 65, 69]), (43, [58, 62, 65, 70]), (36, [58, 61, 64, 68]),
        # A' (8..11)
        (41, [60, 63, 67, 68]), (46, [60, 62, 67, 68]), (39, [58, 62, 63, 67]), (36, [58, 61, 64, 68]),
        # C (12..15)
        (44, [60, 63, 67, 70]), (43, [59, 62, 65, 68]), (36, [58, 62, 63, 67]), (46, [60, 63, 65, 68]),
    ]
    mel_03 = [
        # A
        (0.5, 74, 2.0, 0.80, "vibe"), (2.5, 75, 1.5, 0.76, "vibe"),
        (4.5, 79, 2.0, 0.82, "vibe"), (6.5, 77, 1.5, 0.78, "vibe"),
        (8.5, 75, 1.5, 0.78, "vibe"), (10.0, 74, 1.0, 0.74, "vibe"), (11.0, 72, 1.0, 0.72, "vibe"),
        (12.5, 74, 2.5, 0.78, "vibe"),
        # B: Warm French Horn & Harp
        (16.5, 79, 2.0, 0.82, "brass"), (18.5, 82, 1.5, 0.80, "brass"),
        (20.5, 80, 2.0, 0.80, "brass"), (22.5, 77, 1.5, 0.76, "harp"),
        (24.5, 77, 1.5, 0.78, "vibe"), (26.0, 79, 1.5, 0.80, "vibe"),
        (28.5, 76, 1.5, 0.76, "guitar"), (30.0, 75, 1.5, 0.74, "guitar"),
        # A'
        (32.5, 77, 2.0, 0.80, "vibe"), (34.5, 75, 1.5, 0.78, "vibe"),
        (36.5, 74, 2.0, 0.78, "vibe"), (38.5, 72, 1.5, 0.74, "harp"),
        (40.5, 75, 2.0, 0.80, "vibe"), (42.5, 77, 1.5, 0.78, "vibe"),
        (44.5, 76, 2.5, 0.78, "brass"),
        # C
        (48.5, 79, 1.5, 0.82, "harp"), (50.0, 82, 1.5, 0.80, "harp"),
        (52.5, 80, 1.5, 0.78, "vibe"), (54.0, 77, 1.5, 0.76, "vibe"),
        (56.5, 75, 1.5, 0.76, "guitar"), (58.0, 74, 1.5, 0.76, "guitar"),
        (60.5, 75, 2.5, 0.80, "vibe"),
    ]
    tracks["track_03"] = render_lounge_track(80.0, 4, chords_03, mel_03, "ballad", 303)

    # Track 04: Parlor Swing & Velvet — 120 BPM, 4/4, 24 bars = 48.00s (A - B - A' - C)
    chords_04 = [
        # A (0..7)
        (46, [58, 62, 65, 69]), (43, [59, 62, 65, 69]), (36, [58, 62, 63, 67]), (41, [60, 63, 67, 69]),
        (46, [58, 62, 65, 69]), (46, [56, 62, 65, 68]), (39, [58, 62, 63, 67]), (40, [58, 61, 64, 67]),
        # B (8..15)
        (38, [60, 62, 65, 69]), (43, [59, 62, 65, 69]), (36, [58, 62, 63, 67]), (41, [60, 63, 67, 69]),
        (38, [60, 62, 65, 69]), (43, [59, 61, 65, 68]), (36, [58, 62, 63, 67]), (41, [60, 63, 66, 68]),
        # A' (16..19)
        (46, [58, 62, 65, 69]), (43, [59, 61, 65, 68]), (36, [58, 62, 63, 67]), (41, [60, 63, 67, 69]),
        # C (20..23)
        (46, [58, 62, 65, 69]), (37, [59, 61, 65, 68]), (36, [58, 62, 63, 67]), (41, [60, 63, 67, 69]),
    ]
    mel_04 = [
        # A
        (0.0, 74, 1.0, 0.80, "vibe"), (1.66, 77, 1.0, 0.78, "vibe"), (3.0, 79, 1.2, 0.82, "vibe"),
        (4.66, 77, 1.0, 0.78, "vibe"), (6.0, 74, 1.5, 0.78, "vibe"),
        (8.0, 75, 1.0, 0.76, "vibe"), (9.66, 74, 1.0, 0.76, "vibe"), (11.0, 72, 1.2, 0.78, "vibe"),
        (12.66, 70, 1.5, 0.76, "vibe"), (14.5, 72, 1.2, 0.75, "vibe"),
        (16.0, 74, 1.0, 0.80, "vibe"), (17.66, 77, 1.0, 0.80, "vibe"), (19.0, 81, 1.5, 0.84, "vibe"),
        (20.66, 79, 1.2, 0.80, "vibe"), (22.0, 77, 1.5, 0.78, "vibe"),
        (24.0, 79, 1.0, 0.82, "vibe"), (25.66, 82, 1.0, 0.82, "vibe"), (27.0, 79, 1.5, 0.80, "vibe"),
        (28.66, 76, 1.2, 0.78, "vibe"), (30.0, 75, 1.5, 0.76, "vibe"),
        # B: Muted Brass & Nylon Guitar Bridge
        (32.0, 77, 1.2, 0.80, "brass"), (33.66, 79, 1.0, 0.80, "brass"), (35.0, 81, 1.4, 0.82, "brass"),
        (36.66, 79, 1.2, 0.78, "brass"), (38.0, 77, 1.5, 0.78, "brass"),
        (40.0, 75, 1.0, 0.78, "guitar"), (41.66, 74, 1.0, 0.76, "guitar"), (43.0, 72, 1.2, 0.78, "guitar"),
        (44.66, 74, 1.5, 0.78, "guitar"), (46.5, 75, 1.2, 0.76, "guitar"),
        (48.0, 77, 1.2, 0.80, "brass"), (49.66, 81, 1.2, 0.82, "brass"), (51.0, 84, 1.5, 0.84, "vibe"),
        (52.66, 83, 1.2, 0.80, "brass"), (54.0, 80, 1.5, 0.78, "brass"),
        (56.0, 79, 1.2, 0.80, "vibe"), (57.66, 77, 1.0, 0.78, "vibe"), (59.0, 75, 1.4, 0.78, "vibe"),
        (60.66, 74, 1.2, 0.76, "guitar"), (62.0, 72, 1.5, 0.76, "guitar"),
        # A'
        (64.0, 74, 1.0, 0.80, "vibe"), (65.66, 77, 1.0, 0.80, "vibe"), (67.0, 79, 1.4, 0.82, "vibe"),
        (68.66, 76, 1.2, 0.78, "vibe"), (70.0, 74, 1.4, 0.76, "vibe"),
        (72.0, 75, 1.2, 0.78, "vibe"), (73.66, 77, 1.0, 0.78, "vibe"), (75.0, 79, 1.4, 0.80, "vibe"),
        (76.66, 77, 1.2, 0.78, "vibe"), (78.0, 75, 1.5, 0.78, "vibe"),
        # C
        (80.0, 74, 1.2, 0.80, "vibe"), (81.66, 77, 1.2, 0.80, "vibe"), (83.0, 82, 1.4, 0.84, "vibe"),
        (84.66, 80, 1.2, 0.80, "brass"), (86.0, 77, 1.4, 0.78, "brass"),
        (88.0, 75, 1.2, 0.78, "vibe"), (89.66, 74, 1.2, 0.78, "vibe"), (91.0, 72, 1.4, 0.78, "vibe"),
        (92.66, 74, 2.0, 0.80, "vibe"),
    ]
    tracks["track_04"] = render_lounge_track(120.0, 4, chords_04, mel_04, "swing", 404)

    return tracks


def main() -> None:
    ensure_dirs()
    generated: list[tuple[str, int, float]] = []

    sfx_generators = {
        "card_slide_01": lambda: gen_card_slide(1),
        "card_slide_02": lambda: gen_card_slide(2),
        "card_slide_03": lambda: gen_card_slide(3),
        "card_snap_01": lambda: gen_card_snap(1),
        "card_snap_02": lambda: gen_card_snap(2),
        "card_snap_03": lambda: gen_card_snap(3),
        "card_riffle_01": lambda: gen_card_riffle(1),
        "card_riffle_02": lambda: gen_card_riffle(2),
        "felt_tap_01": lambda: gen_felt_tap(1),
        "felt_tap_02": lambda: gen_felt_tap(2),
        "chip_clink_01": lambda: gen_chip_clink(1),
        "chip_clink_02": lambda: gen_chip_clink(2),
        "chip_clink_03": lambda: gen_chip_clink(3),
        "pond_splash_01": lambda: gen_pond_splash(1),
        "pond_splash_02": lambda: gen_pond_splash(2),
    }

    for name, fn in sfx_generators.items():
        data = fn()
        out_path = SFX_DIR / f"{name}.wav"
        write_wav_stereo(out_path, data, SR)
        generated.append((f"sfx/{name}.wav", out_path.stat().st_size, data.shape[1] / SR))

    for name, data in gen_musical_cues().items():
        out_path = SFX_DIR / f"{name}.wav"
        write_wav_stereo(out_path, data, SR)
        generated.append((f"sfx/{name}.wav", out_path.stat().st_size, data.shape[1] / SR))

    ambience_generators = {
        "reef": gen_ambience_reef,
        "catcafe": gen_ambience_catcafe,
        "conservatory": gen_ambience_conservatory,
        "diner": gen_ambience_diner,
    }
    for name, fn in ambience_generators.items():
        data = fn()
        out_path = AMBIENCE_DIR / f"{name}.wav"
        write_wav_stereo(out_path, data, SR)
        generated.append((f"ambience/{name}.wav", out_path.stat().st_size, data.shape[1] / SR))

    for name, data in gen_music_tracks().items():
        out_path = MUSIC_DIR / f"{name}.wav"
        write_wav_stereo(out_path, data, SR)
        generated.append((f"music/{name}.wav", out_path.stat().st_size, data.shape[1] / SR))

    total_bytes = sum(size for _, size, _ in generated)
    print(f"Generated {len(generated)} Stereo 44.1kHz WAV files | Total footprint: {total_bytes / (1024 * 1024):.2f} MB")
    for rel, size, dur in generated:
        print(f"  - {rel:<28} {dur:5.2f}s  {size / 1024:7.1f} KB")


if __name__ == "__main__":
    main()
