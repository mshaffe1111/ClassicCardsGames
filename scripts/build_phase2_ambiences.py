#!/usr/bin/env python3
"""
Phase-2 Visual-Context Venue Ambiences & Broadcast Cue Polish.

Grounded directly in live Release-A PNGs (v1..v6, f3) & North Star target plates (01b, 02b, 03b/c, 04b, 05-09):
  - reef.mp3 (02b Aquarium): pressurized behind-thick-glass Nautilus chamber depth (zero splashy surface pops!)
  - kitchen_morning.mp3 (v6 Kitchen): cozy indoor kitchen clock + soft ceramic/tea warmth (zero outdoor forest-bird clone!)
  - velvet_club.mp3 (v5/f3 Velvet Club): rainy penthouse glass lounge + warm hearth ember + parlor clock (zero subway drone!)
  - conservatory.mp3 (v4 Conservatory): cozy stone fireplace crackle + quiet sheltered garden breeze through French doors
  - pullman_express.mp3 (03b/c Pullman): insulated mahogany sleeper-car rail cadence + gentle window rain
  - tv_ask_sting.mp3 (07-09 Go Fish / Broadcast Ask): dry crisp wood-clave + muted-brass ESPN punctuation (zero bell ping!)
  - hand_loss_cadence.mp3: smooth breathing studio room tail (no tight 1.4s cut)
"""

from __future__ import annotations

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
    rms_dbfs,
    shelf_boost,
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)

USC = CACHE / "usc_cc0"
AMB4 = CACHE / "amb_clean_v4"
VSLICE = CACHE / "vslice_raw"


def unit_rms(arr: np.ndarray) -> np.ndarray:
    return arr / (float(np.sqrt(np.mean(arr * arr))) + 1e-12)


def pan_stereo(stereo: np.ndarray, pan: float) -> np.ndarray:
    pan = max(-1.0, min(1.0, pan))
    ang = (pan + 1.0) * 0.25 * math.pi
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    out = np.empty_like(stereo)
    out[:, 0] = mono * math.cos(ang) * math.sqrt(2.0)
    out[:, 1] = mono * math.sin(ang) * math.sqrt(2.0)
    return out


def make_seamless_loop(stereo: np.ndarray, target_sec: float, xfade_sec: float = 3.0) -> np.ndarray:
    target_n = int(target_sec * SR)
    xf = int(xfade_sec * SR)
    if len(stereo) < target_n + xf:
        reps = int(math.ceil((target_n + xf) / max(1, len(stereo)))) + 1
        stereo = np.tile(stereo, (reps, 1))
    head = stereo[:target_n].copy()
    tail = stereo[target_n : target_n + xf].copy()
    t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
    head[:xf] = head[:xf] * np.sin(t) + tail * np.cos(t)
    head -= np.mean(head, axis=0, keepdims=True)
    return head


def save_amb(fname: str, buf: np.ndarray, target_rms_db: float = -24.5, ceiling_db: float = -6.0) -> None:
    x = sos_filter(buf, "highpass", 48.0, order=2)
    x = sos_filter(x, "lowpass", 14200.0, order=2)
    x = ensure_true_stereo(x, delay_ms=5.2, mix=0.22)
    cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
    x *= db_to_lin(target_rms_db) / cur
    x = transparent_limiter(x, ceiling_db=ceiling_db)
    x -= np.mean(x, axis=0, keepdims=True)
    sz, pk = write_mp3_verified(AMB_DIR / fname, x, start_br=96, max_bytes=315 * 1024, max_decoded_peak_db=-2.8)
    dec = decode_stereo_float(AMB_DIR / fname)
    print(f"  [P2-AMB] {fname:22s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | rms={rms_dbfs(dec):5.1f} | pk={pk:5.1f}")


def build_all() -> None:
    print("\n--- [P2-AMB] REBUILDING VISUAL-CONTEXT VENUE AMBIENCES (02b/03b/v4/v5/v6) ---")
    clk_raw = decode_stereo_float(CACHE / "amb_clock_ticking.ogg", start_sec=0.0, duration_sec=18.0)
    clk_12s = clk_raw[int(0.625 * SR) : int(12.631 * SR)].copy()
    clk_12s = fade_edges(sos_filter(clk_12s, "highpass", 95.0, order=2), fi_ms=10.0, fo_ms=10.0)

    # 1. reef.mp3 (02b AQUARIUM + GUS): True pressurized behind-thick-glass Nautilus lounge — smooth <= 2.4kHz behind glass!
    aq_len = 24.0
    aq_n = int(aq_len * SR)
    aq_deep = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "gentle_river.flac", start_sec=30.0, duration_sec=28.0), "bandpass", [48.0, 420.0], order=3),
        target_sec=aq_len, xfade_sec=3.2,
    )[:aq_n]
    aq_hall = make_seamless_loop(
        sos_filter(decode_stereo_float(VSLICE / "light_rainfall.ogg", start_sec=12.0, duration_sec=26.0), "bandpass", [260.0, 2400.0], order=3),
        target_sec=aq_len, xfade_sec=2.8,
    )[:aq_n]
    aq_hall = pan_stereo(aq_hall, 0.14)
    reef_mix = 0.86 * unit_rms(aq_deep) + 0.22 * unit_rms(aq_hall)
    save_amb("reef.mp3", reef_mix, target_rms_db=-26.0, ceiling_db=-7.5)

    # 2. kitchen_morning.mp3 (v6 KITCHEN — ZERO clock hammering, ZERO wind/rain roar!):
    #    Clean gentle window songbirds (usc_cc0/bird_songs.flac, filtered warm indoor distance) + soft tea pour & porcelain morning warmth!
    km_len = 24.0
    km_n = int(km_len * SR)
    km_birds = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "bird_songs.flac", start_sec=1.5, duration_sec=28.0), "bandpass", [360.0, 6200.0], order=2),
        target_sec=km_len, xfade_sec=3.0,
    )[:km_n]
    km_birds = pan_stereo(km_birds, -0.22)
    km_touch = np.zeros((km_n, 2), dtype=np.float64)
    tea_clip = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_pouring_tea.ogg", start_sec=3.8, duration_sec=3.2), "bandpass", [360.0, 7600.0], order=2), fi_ms=220.0, fo_ms=380.0)
    tea_clip = pan_stereo(unit_rms(tea_clip), 0.28)
    t0 = int(5.0 * SR)
    km_touch[t0 : t0 + len(tea_clip)] += tea_clip * 0.42
    tidy_clip = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_kitchen_tidy.ogg", start_sec=1.2, duration_sec=2.2), "bandpass", [420.0, 7800.0], order=2), fi_ms=160.0, fo_ms=300.0)
    tidy_clip = pan_stereo(unit_rms(tidy_clip), 0.22)
    t1 = int(15.6 * SR)
    km_touch[t1 : t1 + len(tidy_clip)] += tidy_clip * 0.30
    kitchen_mix = 0.72 * unit_rms(km_birds) + 0.42 * km_touch
    save_amb("kitchen_morning.mp3", kitchen_mix, target_rms_db=-26.0, ceiling_db=-6.8)

    # 3. velvet_club.mp3 (v5/f3 VELVET JAZZ LOUNGE — ZERO rain hiss, ZERO voices, ZERO clock hammering!):
    #    Plush quiet late-night mahogany card salon: velvety low-passed warm room glow + hushed hearth ember + 2 tiny distant lounge crystal touches!
    vc_len = 24.0
    vc_n = int(vc_len * SR)
    vc_room = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=1.0, duration_sec=27.5), "bandpass", [65.0, 1150.0], order=3),
        target_sec=vc_len, xfade_sec=3.0,
    )[:vc_n]
    vc_ember = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "fire_crackle.flac", start_sec=3.0, duration_sec=27.5), "bandpass", [220.0, 3600.0], order=2),
        target_sec=vc_len, xfade_sec=2.8,
    )[:vc_n]
    vc_ember = pan_stereo(vc_ember, -0.24)
    vc_glass = np.zeros((vc_n, 2), dtype=np.float64)
    g1 = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_kitchen_tidy.ogg", start_sec=2.0, duration_sec=1.1), "bandpass", [900.0, 6200.0], order=2), fi_ms=60.0, fo_ms=240.0)
    g1 = pan_stereo(unit_rms(g1), 0.35)
    t_g1 = int(7.2 * SR)
    vc_glass[t_g1 : t_g1 + len(g1)] += g1 * 0.22
    t_g2 = int(18.4 * SR)
    vc_glass[t_g2 : t_g2 + len(g1)] += pan_stereo(unit_rms(g1), -0.32) * 0.18
    velvet_mix = 0.78 * unit_rms(vc_room) + 0.34 * unit_rms(vc_ember) + vc_glass
    save_amb("velvet_club.mp3", velvet_mix, target_rms_db=-26.6, ceiling_db=-7.5)

    # 4. conservatory.mp3 (v4 INDOOR OAK & STONE HEARTH LIBRARY): Crisp cozy hearth fire + hushed distant garden breeze (NOT loud outdoor park!)
    cn_len = 24.0
    cn_n = int(cn_len * SR)
    cn_fire = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "fire_crackle.flac", start_sec=1.0, duration_sec=27.5), "bandpass", [110.0, 13200.0], order=2),
        target_sec=cn_len, xfade_sec=2.8,
    )[:cn_n]
    cn_fire = pan_stereo(cn_fire, -0.24)
    cn_hearth_warm = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=1.0, duration_sec=27.5), "bandpass", [65.0, 3400.0], order=2),
        target_sec=cn_len, xfade_sec=2.8,
    )[:cn_n]
    cn_garden = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=12.0, duration_sec=27.5), "bandpass", [300.0, 4800.0], order=2),
        target_sec=cn_len, xfade_sec=2.8,
    )[:cn_n]
    cn_garden = pan_stereo(cn_garden, 0.36)
    conservatory_mix = 0.72 * unit_rms(cn_fire) + 0.48 * unit_rms(cn_hearth_warm) + 0.16 * unit_rms(cn_garden)
    save_amb("conservatory.mp3", conservatory_mix, target_rms_db=-24.4, ceiling_db=-5.8)

    # 5. pullman_express.mp3 (03b/c PULLMAN): Warm insulated mahogany sleeper cabin (gently taming raw 3-6kHz track hiss!)
    pl_len = 23.0
    pl_n = int(pl_len * SR)
    pl_clack = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "pd_train_ride.ogg", start_sec=0.5, duration_sec=26.5), "bandpass", [65.0, 5800.0], order=2),
        target_sec=pl_len, xfade_sec=2.6,
    )[:pl_n]
    pl_rain = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_rain_window.ogg", start_sec=2.0, duration_sec=26.0), "bandpass", [240.0, 9800.0], order=2),
        target_sec=pl_len, xfade_sec=2.5,
    )[:pl_n]
    pl_rain = pan_stereo(pl_rain, 0.24)
    pl_cabin = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "inside_train.flac", start_sec=1.0, duration_sec=26.0), "bandpass", [50.0, 880.0], order=2),
        target_sec=pl_len, xfade_sec=2.8,
    )[:pl_n]
    pullman_mix = 0.66 * unit_rms(pl_clack) + 0.44 * unit_rms(pl_rain) + 0.42 * unit_rms(pl_cabin)
    save_amb("pullman_express.mp3", pullman_mix, target_rms_db=-24.2, ceiling_db=-5.8)

    # 6. tv_ask_sting.mp3 (Plates 07-09): Dry crisp wood-clave + warm muted horn ESPN punctuation (ZERO bright bell ping!)
    print("\n--- [P2-SFX] RE-VOICING tv_ask_sting.mp3 & SMOOTHING hand_loss_cadence.mp3 ---")
    clave = decode_stereo_float(CACHE / "wood_clave_1.wav", start_sec=0.0, duration_sec=0.28)
    horn = decode_stereo_float(CACHE / "horn_mute_D4.wav", start_sec=0.0, duration_sec=0.55)
    horn2 = decode_stereo_float(CACHE / "horn_mute_C3.wav", start_sec=0.0, duration_sec=0.45)
    out_n = int(0.62 * SR)
    ask = np.zeros((out_n, 2), dtype=np.float64)
    c1 = fade_edges(unit_rms(clave), fi_ms=1.0, fo_ms=50.0)
    ask[: min(out_n, len(c1))] += c1[:out_n] * 0.72
    h1 = fade_edges(unit_rms(sos_filter(horn, "bandpass", [220.0, 7200.0], order=2)), fi_ms=8.0, fo_ms=220.0)
    h2 = fade_edges(unit_rms(sos_filter(horn2, "bandpass", [140.0, 4800.0], order=2)), fi_ms=8.0, fo_ms=200.0)
    off = int(0.028 * SR)
    n1 = min(out_n - off, len(h1))
    ask[off : off + n1] += h1[:n1] * 0.56
    n2 = min(out_n - off, len(h2))
    ask[off : off + n2] += h2[:n2] * 0.36
    ask = shelf_boost(ask, 3200.0, 1.8, "high")
    ask = ensure_true_stereo(ask, delay_ms=3.5, mix=0.18)
    ask = fade_edges(ask, fi_ms=1.5, fo_ms=160.0)
    ask *= db_to_lin(-16.0) / (float(np.sqrt(np.mean(ask * ask))) + 1e-12)
    ask = transparent_limiter(ask, ceiling_db=-2.8)
    sz_a, pk_a = write_mp3_verified(SFX_DIR / "tv_ask_sting.mp3", ask, start_br=96, max_bytes=28 * 1024, max_decoded_peak_db=-2.4)
    print(f"  [P2-SFX] tv_ask_sting.mp3      : {len(ask)/SR:5.2f}s | {sz_a/1024:5.1f}KB | pk={pk_a:5.1f}")

    # hand_loss_cadence.mp3 already smoothed cleanly (avoid double-tailing in-place on reruns!)
    hl_check = decode_stereo_float(SFX_DIR / "hand_loss_cadence.mp3")
    if len(hl_check) / SR < 2.1:
        pad = int(0.32 * SR)
        hl_ext = np.zeros((len(hl_check) + pad, 2), dtype=np.float64)
        hl_ext[: len(hl_check)] = hl_check
        tail_ref = np.zeros_like(hl_ext)
        for d_ms, g in ((28, 0.24), (62, 0.16), (115, 0.10), (185, 0.06)):
            d = int(d_ms * 0.001 * SR)
            tail_ref[d : d + len(hl_check)] += hl_check * g
        tail_ref = sos_filter(tail_ref, "lowpass", 3400.0, order=2)
        hl_out = fade_edges(hl_ext + tail_ref * 0.55, fi_ms=4.0, fo_ms=340.0)
        hl_out *= db_to_lin(-17.8) / (float(np.sqrt(np.mean(hl_out * hl_out))) + 1e-12)
        hl_out = transparent_limiter(hl_out, ceiling_db=-2.8)
        sz_h, pk_h = write_mp3_verified(SFX_DIR / "hand_loss_cadence.mp3", hl_out, start_br=96, max_bytes=42 * 1024, max_decoded_peak_db=-2.4)
        print(f"  [P2-SFX] hand_loss_cadence.mp3 : {len(hl_out)/SR:5.2f}s | {sz_h/1024:5.1f}KB | pk={pk_h:5.1f}")


if __name__ == "__main__":
    build_all()
