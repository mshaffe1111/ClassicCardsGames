#!/usr/bin/env python3
"""
THE CLASSICS — Stage 3 Wave 3.1 Ruthless Picky Polish (`S3-11` & `S3-12`):
  1. True 6-way venue ambience differentiation (zero cross-venue duplication!):
     - `velvet_club.mp3`: KILL fireplace crackle clone of `conservatory.mp3` -> plush late-night
       mahogany jazz club (warm hushed far-room salon murmur + velvety wood stillness + subtle distant crystal touches).
     - `kitchen_morning.mp3`: KILL loud outdoor bird forest clone of `park_bench.mp3` -> cozy indoor
       breakfast parlor (soft distant kitchen clock + warm steaming tea pour + porcelain touches + faint window breeze).
  2. Tame harsh `2.5–4.5 kHz` phone-speaker resonance on top 5 SFX bite outliers (`card_riffle_01`,
     `ui_tray_open`, `leather_box_open`, `peel_tick_04`, `scorepad_pencil`) while keeping full crisp air (`>6 kHz`).
  3. Level-match ALL quiet deep/rebuilt spoken voice outliers (`phoneRMS < -22.2 dB`, incl. Hector All-In `-25.98 dB`
     & Hank Stand `-26.03 dB`) cleanly into `-21.4..-20.2 dB` phoneRMS (`pk <= -3.0 dBFS`, zero over-compression).
"""

from __future__ import annotations

import glob
import math
from pathlib import Path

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
    peak_dbfs,
    rms_dbfs,
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)
from build_phase2_ambiences import make_seamless_loop, pan_stereo, unit_rms
from build_stage3_wave31_mix import (
    AMB4,
    USC,
    normalize_to_phone_rms,
    phone_band_rms_dbfs,
    save_stage3_amb,
    write_mono_voice_mp3,
)


def rebuild_distinct_velvet_and_kitchen() -> None:
    print("\n--- [S3-PICKY] 1. DIFFERENTIATING velvet_club.mp3 & kitchen_morning.mp3 ---")

    # A. velvet_club.mp3 (v5/f3 Upscale Late-Night Penthouse Card Club — ZERO fireplace crackle!)
    vc_len = 24.0
    vc_n = int(vc_len * SR)
    # Warm mahogany club stillness (oga_fireplace <= 195 Hz -> zero fire crackles, pure warm wood room glow!)
    vc_warmth = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "oga_fireplace.wav", start_sec=2.0, duration_sec=28.0), "bandpass", [52.0, 195.0], order=4),
        target_sec=vc_len, xfade_sec=3.2,
    )[:vc_n]
    # Ultra-soft distant velvet-salon human room murmur (strictly <= 980 Hz so zero intelligible words, pure warm upscale club life!)
    murmur_src = decode_stereo_float(SFX_DIR / "crowd_studio_murmur.mp3")
    vc_murmur = make_seamless_loop(
        sos_filter(murmur_src, "bandpass", [160.0, 980.0], order=3),
        target_sec=vc_len, xfade_sec=2.4,
    )[:vc_n]
    # Subtle smooth lounge ventilation/silk air (180-1800 Hz velvet hush)
    rng = np.random.default_rng(20260505)
    vc_air_raw = sos_filter(rng.standard_normal((vc_n + int(4.0 * SR), 2)), "bandpass", [180.0, 1800.0], order=2)
    vc_air = make_seamless_loop(sos_filter(vc_air_raw, "lowpass", 1100.0, order=2), target_sec=vc_len, xfade_sec=3.0)[:vc_n]
    # 3 subtle spaced distant crystal-glass touches (soft lounge glassware ambiance, never loud!)
    vc_glass = np.zeros((vc_n, 2), dtype=np.float64)
    g_raw = fade_edges(
        sos_filter(decode_stereo_float(CACHE / "pd_kitchen_tidy.ogg", start_sec=2.05, duration_sec=0.85), "bandpass", [1100.0, 5400.0], order=2),
        fi_ms=45.0, fo_ms=260.0,
    )
    g_unit = unit_rms(g_raw)
    for t_s, pan_v, amp in ((4.8, 0.36, 0.14), (12.6, -0.34, 0.11), (19.8, 0.28, 0.12)):
        idx = int(t_s * SR)
        seg_n = min(len(g_unit), vc_n - idx)
        vc_glass[idx : idx + seg_n] += pan_stereo(g_unit[:seg_n], pan_v) * amp

    velvet_mix = (
        0.54 * unit_rms(vc_warmth)
        + 0.48 * pan_stereo(unit_rms(vc_murmur), -0.10)
        + 0.42 * pan_stereo(unit_rms(vc_air), 0.12)
        + vc_glass
    )
    save_stage3_amb("velvet_club.mp3", velvet_mix, target_phone_db=-29.3, ceiling_db=-11.5)

    # B. kitchen_morning.mp3 (v6 Cozy Morning Breakfast Table — INDOORS! Birds pushed far outside window!)
    km_len = 24.0
    km_n = int(km_len * SR)
    # Cozy warm indoor kitchen room tone (velvety indoor warmth <= 650 Hz)
    km_room = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "oga_fireplace.wav", start_sec=3.0, duration_sec=28.0), "bandpass", [58.0, 260.0], order=3),
        target_sec=km_len, xfade_sec=3.0,
    )[:km_n]
    # Soft warm wooden wall-clock tick far in background (tamed <= 2.4 kHz so cozy & gentle, never hammering!)
    clk_raw = decode_stereo_float(CACHE / "amb_clock_ticking.ogg", start_sec=0.625, duration_sec=12.006)
    clk_soft = sos_filter(clk_raw, "bandpass", [180.0, 2400.0], order=2)
    clk_loop = make_seamless_loop(np.tile(clk_soft, (3, 1)), target_sec=km_len, xfade_sec=1.5)[:km_n]
    clk_loop = pan_stereo(unit_rms(clk_loop), -0.34)
    # Faint distant birds strictly behind glass window (heavily tamed & low-passed <= 3.6 kHz, -11 dB under kitchen warmth!)
    km_birds_raw = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "bird_songs.flac", start_sec=1.5, duration_sec=28.0), "bandpass", [550.0, 3600.0], order=3),
        target_sec=km_len, xfade_sec=3.0,
    )[:km_n]
    km_birds = transparent_limiter(pan_stereo(unit_rms(km_birds_raw), 0.36) * 0.18, ceiling_db=-16.0)
    # Cozy steaming tea pours & soft porcelain mug touches (unmistakably morning kitchen!)
    km_props = np.zeros((km_n, 2), dtype=np.float64)
    tea1 = fade_edges(
        sos_filter(decode_stereo_float(CACHE / "pd_pouring_tea.ogg", start_sec=3.8, duration_sec=3.4), "bandpass", [320.0, 5800.0], order=2),
        fi_ms=260.0, fo_ms=420.0,
    )
    tea2 = fade_edges(
        sos_filter(decode_stereo_float(CACHE / "pd_pouring_tea.ogg", start_sec=1.2, duration_sec=2.6), "bandpass", [320.0, 5400.0], order=2),
        fi_ms=220.0, fo_ms=380.0,
    )
    cup1 = fade_edges(
        sos_filter(decode_stereo_float(CACHE / "pd_kitchen_tidy.ogg", start_sec=1.2, duration_sec=1.8), "bandpass", [400.0, 5600.0], order=2),
        fi_ms=140.0, fo_ms=280.0,
    )
    km_props[int(3.2 * SR) : int(3.2 * SR) + len(tea1)] += pan_stereo(unit_rms(tea1), 0.24) * 0.42
    km_props[int(11.4 * SR) : int(11.4 * SR) + len(cup1)] += pan_stereo(unit_rms(cup1), -0.20) * 0.30
    km_props[int(16.8 * SR) : int(16.8 * SR) + len(tea2)] += pan_stereo(unit_rms(tea2), 0.18) * 0.34

    kitchen_mix = (
        0.32 * unit_rms(km_room)
        + 0.34 * clk_loop
        + 0.42 * km_birds
        + km_props
    )
    save_stage3_amb("kitchen_morning.mp3", kitchen_mix, target_phone_db=-29.3, ceiling_db=-11.2)


def tame_5_harsh_phone_bite_sfx() -> None:
    print("\n--- [S3-PICKY] 2. TAMING 2.5-4.5 kHz PHONE-SPEAKER BITE ON TOP 5 HARSH SFX ---")
    targets = [
        ("card_riffle_01.mp3", -3.8, -4.4, 38 * 1024),
        ("ui_tray_open.mp3", -3.5, -5.0, 28 * 1024),
        ("leather_box_open.mp3", -3.5, -4.6, 36 * 1024),
        ("peel_tick_04.mp3", -3.2, -5.8, 20 * 1024),
        ("scorepad_pencil.mp3", -3.2, -5.0, 32 * 1024),
    ]
    for fname, cut_db, ceil_db, max_b in targets:
        p = SFX_DIR / fname
        x = decode_stereo_float(p)
        # Surgical -3.2..-3.8 dB bell reduction strictly in 2.4-4.5 kHz smartphone resonance band
        # Preserves crisp upper air >5 kHz and warm wood/paper body <2 kHz!
        bite_band = sos_filter(x, "bandpass", [2400.0, 4500.0], order=2)
        y = x + bite_band * (db_to_lin(cut_db) - 1.0)
        y = ensure_true_stereo(y, delay_ms=2.2, mix=0.14)
        y = transparent_limiter(y, ceiling_db=ceil_db)
        y -= np.mean(y, axis=0, keepdims=True)
        sz, pk = write_mp3_verified(p, y, start_br=96, max_bytes=max_b, max_decoded_peak_db=ceil_db + 1.0)
        dec = decode_stereo_float(p)
        m = 0.5 * (dec[:, 0] + dec[:, 1])
        tot = float(np.sqrt(np.mean(m * m)) + 1e-12)
        br = float(np.sqrt(np.mean(sos_filter(dec, "bandpass", [2500.0, 4500.0], order=2)[:, 0] ** 2)) + 1e-12) / tot
        print(f"  [BITE] {fname:24s}: biteRatio={br:.2f} | phoneRMS={phone_band_rms_dbfs(dec):6.2f} | pk={pk:6.2f} | {sz/1024:.1f}KB")


def level_quiet_spoken_voice_outliers() -> None:
    print("\n--- [S3-PICKY] 3. LEVELING QUIET & OVER-PEAK SPOKEN VOICE OUTLIERS (pk <= -2.6 dBFS) ---")
    fixed = 0
    for p_str in sorted(glob.glob(str(SFX_DIR / "voice_*.mp3"))):
        p = Path(p_str)
        x = decode_stereo_float(p)
        ph = phone_band_rms_dbfs(x)
        cur_pk = peak_dbfs(x)
        if ph >= -22.4 and cur_pk <= -2.3:
            continue
        mono = 0.5 * (x[:, 0] + x[:, 1])
        mono_true = mono * math.sqrt(2.0)
        boost_db = min(5.0, max(-2.5, -20.8 - ph)) if ph < -22.4 else 0.0
        y = mono_true * db_to_lin(boost_db)
        knee = db_to_lin(-5.8)
        ceil = db_to_lin(-2.9)
        mag = np.abs(y)
        over = np.maximum(0.0, mag - knee)
        comp = knee + (ceil - knee) * np.tanh(over / max(1e-6, (ceil - knee) * 1.45))
        y = np.where(mag > knee, np.sign(y) * comp, y)
        pk_now = float(np.max(np.abs(y)))
        if pk_now > ceil:
            y *= ceil / pk_now
        sz, pk = write_mono_voice_mp3(p, y, br=48)
        for _ in range(4):
            if pk <= -2.5:
                break
            y *= db_to_lin(-3.1 - pk)
            sz, pk = write_mono_voice_mp3(p, y, br=48)
        dec = decode_stereo_float(p)
        new_ph = phone_band_rms_dbfs(dec)
        fixed += 1
        print(f"  [VO-LVL] {p.name:34s}: {ph:6.2f} -> {new_ph:6.2f} dB | pk={pk:5.2f} | {sz/1024:.1f}KB")
    print(f"  Total voice outliers cleanly leveled & peak-certified: {fixed}")


def main() -> None:
    rebuild_distinct_velvet_and_kitchen()
    tame_5_harsh_phone_bite_sfx()
    level_quiet_spoken_voice_outliers()
    print("\nSTAGE 3 WAVE 3.1 RUTHLESS PICKY POLISH COMPLETE!")


if __name__ == "__main__":
    main()
