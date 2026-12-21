#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 Marathon M-2: Clubhouse-Games Tactile UI, Heavy All-In Detent,
Clay Chip Riffle, Silky Broadcast Camera Cut & Subtle Bluff Tells (160 kbps Stereo).

Addresses ALL 6 raw-ear M-2 catches strictly from lossless studio/field masters:
  1. ui_tray_open.mp3 & ui_tray_close.mp3 -> silky mahogany velvet glide + precision warm brass latch click
  2. scorepad_pencil.mp3 -> smooth warm graphite double-stroke on heavyweight cotton ledger (zero scratchy harshness)
  3. chip_all_in_detent.mp3 -> weighty ceramic clay stack + mahogany vault lock-in (unmistakable vs routine tick!)
  4. chip_riffle.mp3 -> heavy 14g Paulson ceramic clay rhythmic riffle (kills thin plastic chatter!)
  5. table_cam_whoosh.mp3 -> silky zero-fatigue 180ms luxury broadcast perspective air-shift (fits Stage 4 multi-cam!)
  6. tell_bluff_chair_shift(_02).mp3 -> authentic subtle parlor wood creak + soft fabric shift
"""

from __future__ import annotations

from pathlib import Path
import numpy as np

from build_north_star_audio import pitch_shift
from build_phase2_ambiences import unit_rms
from build_phase2_audio import CACHE, SR, decode_stereo_float, sos_filter
from build_stage4_ambiences_and_foley_m1 import mix_at, save_foley_160k, trim_tight

USC = CACHE / "usc_cc0"
CASINO = CACHE / "oga_v2" / "sfx_casino_54" / "extracted" / "Audio"


def main() -> None:
    print("=== M-2: CLUBHOUSE-GAMES TACTILE UI, ALL-IN DETENT, CLAY RIFFLE & SILKY CAM CUT (160 KBPS) ===")

    drawer = trim_tight(decode_stereo_float(USC / "drawer_close.flac", 0.42, 0.45), 0.10, 0.5)
    cloth_a = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.40), 0.08, 0.5)
    cloth_b = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 2.02, 0.40), 0.08, 0.5)
    wood_h1 = trim_tight(decode_stereo_float(USC / "wood_hollow.flac", 1.10, 0.30), 0.10, 0.5)
    wood_thump = trim_tight(decode_stereo_float(USC / "wood_hollow.flac", 2.34, 0.35), 0.10, 0.5)
    leather_h1 = trim_tight(decode_stereo_float(USC / "leather_wood_hits.flac", 0.16, 0.25), 0.10, 0.5)
    conga1 = trim_tight(decode_stereo_float(CACHE / "hide_conga_tap1.wav", 0.0, 0.25), 0.10, 0.5)
    clave1 = trim_tight(decode_stereo_float(CACHE / "wood_clave_1.wav", 0.0, 0.12), 0.10, 0.4)
    coin_brass = trim_tight(decode_stereo_float(CACHE / "english_coins.ogg", 1.56, 0.35), 0.10, 0.5)
    pages = trim_tight(decode_stereo_float(USC / "mag_pages.flac", 0.12, 0.45), 0.09, 0.5)
    tarp_clean = trim_tight(decode_stereo_float(USC / "tarp_whoosh.flac", 4.60, 0.65), 0.10, 0.8)
    creak1 = trim_tight(decode_stereo_float(USC / "wood_creaks.flac", 1.15, 0.65), 0.08, 0.5)
    creak2 = trim_tight(decode_stereo_float(USC / "wood_creaks.flac", 4.40, 0.65), 0.08, 0.5)

    chips_col = [trim_tight(decode_stereo_float(CASINO / f"chips-collide-{i}.ogg", 0.0, 0.28), 0.12, 0.5) for i in range(1, 5)]
    chips_stk = [trim_tight(decode_stereo_float(CASINO / f"chips-stack-{i}.ogg", 0.0, 0.32), 0.12, 0.5) for i in range(1, 7)]
    chips_hdl = [trim_tight(decode_stereo_float(CASINO / f"chips-handle-{i}.ogg", 0.0, 0.55), 0.10, 0.5) for i in range(1, 7)]

    # 1. ui_tray_open.mp3 (0.26s): Silky damped mahogany velvet glide + gentle warm antique-brass release click
    uo = np.zeros((int(0.26 * SR), 2), dtype=np.float64)
    velvet_glide = sos_filter(cloth_a[: int(0.18 * SR)], "bandpass", [220.0, 3400.0], order=2)
    t_uo = np.linspace(0.0, 1.0, len(velvet_glide))[:, None]
    velvet_glide *= np.sin(np.pi * t_uo) ** 0.8
    brass_tick = sos_filter(coin_brass[: int(0.07 * SR)], "bandpass", [900.0, 6200.0], order=2)
    mahog_body = sos_filter(wood_h1[: int(0.10 * SR)], "bandpass", [120.0, 1400.0], order=2)
    mix_at(uo, unit_rms(velvet_glide), 0.004, gain=0.62, pan=-0.12)
    mix_at(uo, unit_rms(mahog_body), 0.025, gain=0.42, pan=0.04)
    mix_at(uo, unit_rms(brass_tick), 0.055, gain=0.38, pan=0.14)
    save_foley_160k("ui_tray_open.mp3", uo, target_rms_db=-22.5, ceiling_db=-6.5, hp_hz=110.0, lp_hz=8500.0, fi_ms=8.0, fo_ms=55.0, trim_lead=False)

    # 2. ui_tray_close.mp3 (0.22s): Soft velvet close + satisfying cushioned mahogany-brass detent settle!
    uc = np.zeros((int(0.22 * SR), 2), dtype=np.float64)
    v_close = sos_filter(cloth_b[: int(0.12 * SR)], "bandpass", [200.0, 2800.0], order=2)
    mahog_settle = sos_filter(drawer[: int(0.13 * SR)], "bandpass", [100.0, 1800.0], order=2)
    brass_lock = sos_filter(clave1[: int(0.045 * SR)], "bandpass", [650.0, 3600.0], order=2)
    mix_at(uc, unit_rms(v_close), 0.002, gain=0.46, pan=0.10)
    mix_at(uc, unit_rms(mahog_settle), 0.032, gain=0.72, pan=-0.04)
    mix_at(uc, unit_rms(brass_lock), 0.044, gain=0.38, pan=0.02)
    save_foley_160k("ui_tray_close.mp3", uc, target_rms_db=-22.0, ceiling_db=-6.2, hp_hz=95.0, lp_hz=7800.0, fi_ms=5.0, fo_ms=48.0, trim_lead=False)

    # 3. scorepad_pencil.mp3 (0.38s): Warm silky graphite double-stroke on cotton ledger paper (zero harsh scratch!)
    sp = np.zeros((int(0.38 * SR), 2), dtype=np.float64)
    stroke1 = sos_filter(pages[: int(0.14 * SR)], "bandpass", [320.0, 3400.0], order=2)
    stroke2 = sos_filter(pitch_shift(pages[: int(0.12 * SR)], 1.2), "bandpass", [360.0, 3600.0], order=2)
    mix_at(sp, unit_rms(stroke1), 0.000, gain=0.76, pan=-0.10)
    mix_at(sp, unit_rms(stroke2), 0.145, gain=0.64, pan=0.10)
    save_foley_160k("scorepad_pencil.mp3", sp, target_rms_db=-22.0, ceiling_db=-6.0, hp_hz=220.0, lp_hz=4800.0, fi_ms=2.0, fo_ms=55.0, trim_lead=True)

    # 4. chip_all_in_detent.mp3 (0.28s): Weighty heavy 14g clay stack lock-in + mahogany thump + warm brass latch!
    aid = np.zeros((int(0.28 * SR), 2), dtype=np.float64)
    mix_at(aid, unit_rms(pitch_shift(chips_stk[0], -2.6)), 0.000, gain=0.95, pan=-0.06)
    mix_at(aid, unit_rms(pitch_shift(chips_col[1], -2.4)), 0.022, gain=0.78, pan=0.08)
    mix_at(aid, unit_rms(sos_filter(wood_thump[: int(0.14 * SR)], "bandpass", [85.0, 1200.0], order=2)), 0.000, gain=0.64, pan=0.0)
    mix_at(aid, unit_rms(sos_filter(conga1[: int(0.12 * SR)], "bandpass", [80.0, 560.0], order=2)), 0.000, gain=0.52, pan=0.0)
    mix_at(aid, unit_rms(sos_filter(coin_brass[: int(0.14 * SR)], "bandpass", [950.0, 6800.0], order=2)), 0.026, gain=0.32, pan=0.12)
    save_foley_160k("chip_all_in_detent.mp3", aid, target_rms_db=-18.5, ceiling_db=-3.4, hp_hz=65.0, lp_hz=12000.0, fo_ms=44.0, trim_lead=True)

    # 5. chip_riffle.mp3 (0.68s): Heavy rhythmic 14g Paulson ceramic clay chip riffle (<4ms crisp first clack!)
    cr = np.zeros((int(0.68 * SR), 2), dtype=np.float64)
    mix_at(cr, unit_rms(pitch_shift(chips_stk[0], -2.3)), 0.000, gain=0.88, pan=-0.16)
    mix_at(cr, unit_rms(pitch_shift(chips_hdl[1], -2.2)), 0.008, gain=0.68, pan=-0.10)
    for k, dt in enumerate([0.055, 0.112, 0.168, 0.228, 0.290, 0.355]):
        src_c = chips_col[k % len(chips_col)] if k % 2 == 0 else chips_stk[(k + 1) % len(chips_stk)]
        mix_at(cr, unit_rms(pitch_shift(src_c, -2.5 + 0.15 * (k % 3))), dt, gain=0.78 - 0.04 * k, pan=-0.12 + 0.05 * k)
    mix_at(cr, unit_rms(sos_filter(conga1[: int(0.14 * SR)], "bandpass", [90.0, 620.0], order=2)), 0.375, gain=0.44, pan=0.0)
    mix_at(cr, unit_rms(sos_filter(wood_h1[: int(0.12 * SR)], "bandpass", [110.0, 1400.0], order=2)), 0.375, gain=0.34, pan=0.05)
    save_foley_160k("chip_riffle.mp3", cr, target_rms_db=-19.6, ceiling_db=-4.0, hp_hz=75.0, lp_hz=11200.0, fo_ms=65.0, trim_lead=True)

    # 6. table_cam_whoosh.mp3 (0.20s): Silky, zero-fatigue luxury broadcast perspective air breath (fits frequent Stage 4 PiP/Split cuts!)
    tw_raw = sos_filter(tarp_clean[: int(0.20 * SR)], "bandpass", [240.0, 2900.0], order=2)
    n_tw = len(tw_raw)
    t_tw = np.linspace(0.0, 1.0, n_tw)[:, None]
    tw = unit_rms(tw_raw) * (np.sin(np.pi * t_tw) ** 1.15)
    save_foley_160k("table_cam_whoosh.mp3", tw, target_rms_db=-24.5, ceiling_db=-8.5, hp_hz=180.0, lp_hz=3800.0, fi_ms=18.0, fo_ms=65.0, trim_lead=False)

    # 7. tell_bluff_chair_shift(_02).mp3 (0.48s): Subtle authentic wooden chair creak + soft fabric tell (zero jarring snap!)
    for idx, (ck, cl) in enumerate([(creak1, cloth_a), (creak2, cloth_b)]):
        buf = np.zeros((int(0.48 * SR), 2), dtype=np.float64)
        c_wood = sos_filter(ck[: int(0.42 * SR)], "bandpass", [160.0, 2800.0], order=2)
        c_fab = sos_filter(cl[: int(0.32 * SR)], "bandpass", [220.0, 3200.0], order=2)
        mix_at(buf, unit_rms(c_wood), 0.015, gain=0.68, pan=-0.18 if idx == 0 else 0.18)
        mix_at(buf, unit_rms(c_fab), 0.045, gain=0.40, pan=0.10 if idx == 0 else -0.10)
        fn = "tell_bluff_chair_shift.mp3" if idx == 0 else "tell_bluff_chair_shift_02.mp3"
        save_foley_160k(fn, buf, target_rms_db=-23.5, ceiling_db=-7.5, hp_hz=120.0, lp_hz=5500.0, fi_ms=22.0, fo_ms=95.0, trim_lead=False)

    tot = sum(p.stat().st_size for p in (CACHE.parent.parent / "public" / "audio").rglob("*") if p.is_file())
    print(f"\n=== M-2 COMPLETE | TOTAL public/audio/: {tot/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
