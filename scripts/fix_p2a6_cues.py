#!/usr/bin/env python3
"""
P2-A6 Cold-Ear Self-Catch Fixes:
  1. ambience/tension_pulse.mp3: Kills 1.0s mechanical saw-pulse -> true continuous 14s seamless Keith-Strachan
     dark cello/viola/double-bass shimmer bed over velvety bass-drum sub-roll (zero 1s pulsing saw!).
  2. sfx/crowd_studio_gasp.mp3: Kills nasal metallic screech -> warm restrained gallery breath-in hush (<= 3.2 kHz).
  3. sfx/crowd_studio_murmur.mp3: Tames tiny 0:01.0 high squeak -> plush low-passed velvet-gallery murmur (<= 2.2 kHz).
"""

from __future__ import annotations

import math
import numpy as np

from build_phase2_audio import (
    AMB_DIR,
    CACHE,
    SFX_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    ensure_true_stereo,
    fade_edges,
    rms_dbfs,
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)
from build_phase2_ambiences import make_seamless_loop, pan_stereo, unit_rms


def palindrome_bed(src_path, start_s: float, dur_s: float, target_s: float) -> np.ndarray:
    raw = decode_stereo_float(src_path, start_sec=start_s, duration_sec=dur_s)
    # Trim edges and build seamless palindrome so ZERO bow-change seam clicks exist!
    n = len(raw)
    xf = min(n // 3, int(0.45 * SR))
    fwd = raw.copy()
    rev = raw[::-1].copy()
    t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
    join = fwd[-xf:] * np.cos(t) + rev[:xf] * np.sin(t)
    unit = np.concatenate([fwd[:-xf], join, rev[xf:]], axis=0)
    # Tile with long 1.2s crossfade
    target_n = int((target_s + 3.5) * SR)
    out = unit.copy()
    xf2 = min(len(unit) // 3, int(0.9 * SR))
    t2 = np.linspace(0.0, 0.5 * math.pi, xf2)[:, None]
    while len(out) < target_n:
        bl = out[-xf2:] * np.cos(t2) + unit[:xf2] * np.sin(t2)
        out = np.concatenate([out[:-xf2], bl, unit[xf2:]], axis=0)
    return make_seamless_loop(out, target_sec=target_s, xfade_sec=3.0)


def main() -> None:
    # 1. ambience/tension_pulse.mp3 — 14.0s seamless Keith-Strachan continuous chamber dark string bed (ZERO 1s saw!)
    dur = 14.0
    n = int(dur * SR)
    cello = palindrome_bed(CACHE / "cello_arco_A2.wav", 0.35, 2.2, dur)[:n]
    cello = sos_filter(cello, "bandpass", [55.0, 1800.0], order=2)
    viola = palindrome_bed(CACHE / "viola_arco_A3.wav", 0.35, 2.1, dur)[:n]
    viola = pan_stereo(sos_filter(viola, "bandpass", [180.0, 3200.0], order=2), 0.25)
    bdrum = palindrome_bed(CACHE / "bdrum_rub2.wav", 0.4, 3.0, dur)[:n]
    bdrum = pan_stereo(sos_filter(bdrum, "bandpass", [45.0, 420.0], order=2), -0.18)

    # Slow organic 7s breathing swell (1 cycle per 7s — musical, NEVER a 1s mechanical saw!)
    t_arr = np.linspace(0.0, dur, n, endpoint=False)
    swell = (0.82 + 0.18 * np.sin(2.0 * math.pi * t_arr / 7.0 - 0.5 * math.pi))[:, None]
    viola_swell = (0.68 + 0.32 * np.sin(2.0 * math.pi * t_arr / 14.0))[:, None]
    tp = (0.72 * unit_rms(cello) * swell) + (0.28 * unit_rms(viola) * viola_swell) + (0.48 * unit_rms(bdrum))
    tp = ensure_true_stereo(tp, delay_ms=8.5, mix=0.32)
    tp = sos_filter(tp, "highpass", 45.0, order=2)
    tp *= db_to_lin(-23.5) / (float(np.sqrt(np.mean(tp * tp))) + 1e-12)
    tp = transparent_limiter(tp, ceiling_db=-5.0)
    sz_tp, pk_tp = write_mp3_verified(AMB_DIR / "tension_pulse.mp3", tp, start_br=96, max_bytes=220 * 1024, max_decoded_peak_db=-2.8)
    print(f"[P2-A6] tension_pulse.mp3       : {dur:4.1f}s | {sz_tp/1024:5.1f}KB | rms={rms_dbfs(tp):5.1f} | pk={pk_tp:5.1f}")

    # 2. sfx/crowd_studio_gasp.mp3 — warm restrained velvet-gallery breath-in hush (ZERO rowdy stadium shouts, ZERO screech!)
    #    Low-passed soft breath inhale (<= 2.1 kHz, zero nasal spike!) layered over hushed concert hall air
    raw_br = decode_stereo_float(CACHE / "crowd_cc0" / "oga_gasp_ghost-breath.mp3", start_sec=0.0, duration_sec=1.2)
    g_n = min(len(raw_br), int(1.05 * SR))
    g = raw_br[:g_n].copy()
    g = sos_filter(g, "bandpass", [180.0, 2000.0], order=3)
    t_g = np.linspace(0.0, 1.0, g_n)
    env = np.where(
        t_g < 0.22,
        np.maximum(0.0, np.sin(0.5 * math.pi * np.clip(t_g / 0.22, 0.0, 1.0))) ** 1.3,
        np.maximum(0.0, np.cos(0.5 * math.pi * np.clip((t_g - 0.22) / 0.78, 0.0, 1.0))) ** 1.7,
    )
    g *= env[:, None]
    g = ensure_true_stereo(g, delay_ms=8.5, mix=0.34)
    g = fade_edges(g, fi_ms=30.0, fo_ms=240.0)
    g *= db_to_lin(-21.5) / (float(np.sqrt(np.mean(g * g))) + 1e-12)
    g = transparent_limiter(g, ceiling_db=-5.0)
    sz_g, pk_g = write_mp3_verified(SFX_DIR / "crowd_studio_gasp.mp3", g, start_br=96, max_bytes=30 * 1024, max_decoded_peak_db=-2.4)
    print(f"[P2-A6] crowd_studio_gasp.mp3   : {len(g)/SR:4.2f}s | {sz_g/1024:5.1f}KB | rms={rms_dbfs(g):5.1f} | pk={pk_g:5.1f}")

    # 3. sfx/crowd_studio_murmur.mp3 — plush quiet concert-hall gallery settling hush (from wm_applause_0.ogg quiet opening / applause tail — ZERO shouts!)
    raw_m = decode_stereo_float(CACHE / "crowd_cc0" / "oga_applause_cc0.ogg", start_sec=9.5, duration_sec=3.0)
    if len(raw_m) < int(2.2 * SR):
        raw_m = decode_stereo_float(CACHE / "crowd_cc0" / "wm_applause_0.ogg", start_sec=0.0, duration_sec=2.8)
    m = sos_filter(raw_m, "bandpass", [110.0, 1650.0], order=3)
    m = ensure_true_stereo(m, delay_ms=10.5, mix=0.34)
    m = fade_edges(m, fi_ms=260.0, fo_ms=520.0)
    m *= db_to_lin(-24.0) / (float(np.sqrt(np.mean(m * m))) + 1e-12)
    m = transparent_limiter(m, ceiling_db=-6.0)
    sz_m, pk_m = write_mp3_verified(SFX_DIR / "crowd_studio_murmur.mp3", m, start_br=80, max_bytes=38 * 1024, max_decoded_peak_db=-2.4)
    print(f"[P2-A6] crowd_studio_murmur.mp3 : {len(m)/SR:4.2f}s | {sz_m/1024:5.1f}KB | rms={rms_dbfs(m):5.1f} | pk={pk_m:5.1f}")


if __name__ == "__main__":
    main()
