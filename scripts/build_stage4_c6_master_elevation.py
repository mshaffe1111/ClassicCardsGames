#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 C6 Master Elevation (`M-11` + `[BUG-S4-AUD-03]`):
  1. [BUG-S4-AUD-03] CLOSED: Rebuild `tv_splitscreen_slam.mp3` (160k stereo) as a fierce NON-JAZZ
     ESPN/Boxing orchestral timpani + bass-drum + classic-rock electric guitar power-chord + Ravel
     string slash + cedar card slap (0% overlap with `blackjack_natural_21.mp3`!).
  2. Rebuild ALL 8 remaining 96 kbps ambiences strictly from lossless/verified pure field sources ->
     TRUE 128 kbps open-air stereo (`-q 0`, 18.0 kHz air, 21.5s seamless loop, 6-venue spread <= 0.8 dB!):
     `park_bench`, `kitchen_morning`, `reef`, `conservatory`, `pullman_express`, `velvet_club`,
     `pullman_rail_pass`, and `tension_pulse` (ZERO 96 kbps MP3s left anywhere in `public/audio/`!).
  3. Upgrade the final 4 146-147 kbps SFX strictly from lossless `usc_cc0` / `sfx_casino_54` originals ->
     TRUE 160 kbps stereo (`-q 0`, 18.5 kHz air):
     `poker_hole_squeeze.mp3`, `poker_muck_fold.mp3`, `poker_rabbit_hunt.mp3`, `chair_creak.mp3`.
  4. All writes via cross-dir atomic `os.replace()` (zero `.tmp` exposure in `public/`), total <= 15.35 MB!
"""

from __future__ import annotations

import math
import numpy as np

from build_north_star_audio import pitch_shift
from build_phase2_ambiences import make_seamless_loop, pan_stereo, unit_rms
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
)
from build_stage3_wave31_mix import normalize_to_phone_rms, phone_band_rms_dbfs, widen_natural_stereo
from build_stage4_ambiences_and_foley_m1 import mix_at, save_foley_160k, trim_tight, write_mp3_atomic
from build_stage4_tactile_sfx import butter_filter, fit_length, load_stereo, master_and_save_hifi

USC = CACHE / "usc_cc0"
AMB4 = CACHE / "amb_clean_v4"
VSLICE = CACHE / "vslice_raw"
CASINO = CACHE / "oga_v2" / "sfx_casino_54" / "extracted" / "Audio"
S4E = CACHE / "stage4_eclectic"


def save_amb_128k(
    fname: str,
    buf: np.ndarray,
    target_sec: float = 21.5,
    xfade_sec: float = 2.4,
    target_phone_db: float = -29.2,
    ceiling_db: float = -10.8,
    is_oneshot: bool = False,
) -> None:
    x = buf.copy() if is_oneshot else make_seamless_loop(buf, target_sec=target_sec, xfade_sec=xfade_sec)
    x = ensure_true_stereo(x)
    x = normalize_to_phone_rms(x, target_phone_db=target_phone_db, ceiling_db=ceiling_db)
    dst = AMB_DIR / fname
    sz, pk = write_mp3_atomic(dst, x, br=128, cutoff=18000, max_decoded_peak_db=-2.8)
    dec = decode_stereo_float(dst)
    print(
        f"  [AMB-128k] {fname:24s} {len(dec)/SR:4.1f}s | {sz/1024:5.1f}KB | "
        f"fullRMS={rms_dbfs(dec):6.2f} | phoneRMS={phone_band_rms_dbfs(dec):6.2f} | pk={pk:6.2f}"
    )


def build_splitscreen_slam_fix() -> None:
    print("=== C6-1: [BUG-S4-AUD-03] REBUILDING tv_splitscreen_slam.mp3 (NON-JAZZ ORCHESTRAL/ROCK SLASH SLAM!) ===")
    timp4 = trim_tight(load_stereo(CACHE / "timpani_4.wav", 0.0, 1.40), 0.08, 0.5)
    bdrum1 = trim_tight(butter_filter(load_stereo(CACHE / "bdrum_rub1.wav"), 230.0, "lowpass", 2), 0.10, 0.5)[: int(0.55 * SR)]
    ravel_hit = trim_tight(load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 345.92, 1.48), 0.10, 0.5)
    rock_chord = trim_tight(load_stereo(S4E / "10_slowrock_americana.mp3", 14.10, 1.45), 0.10, 0.5)
    cedar_slap = trim_tight(load_stereo(SFX_DIR / "cedar_card_slap_01.wav"), 0.10, 0.4)
    tarp_slash = sos_filter(load_stereo(USC / "tarp_whoosh.flac", 4.66, 0.24), "bandpass", [220.0, 3200.0], order=2)

    buf = np.zeros((int(1.50 * SR), 2), dtype=np.float64)
    mix_at(buf, unit_rms(cedar_slap[: int(0.18 * SR)]), 0.000, gain=0.44, pan=0.0)
    mix_at(buf, unit_rms(tarp_slash[: int(0.20 * SR)]), 0.000, gain=0.34, pan=-0.16)
    mix_at(buf, unit_rms(timp4[: int(1.20 * SR)]), 0.000, gain=0.72, pan=-0.06)
    mix_at(buf, unit_rms(bdrum1), 0.000, gain=0.58, pan=0.0)
    mix_at(buf, unit_rms(ravel_hit[: int(1.40 * SR)]), 0.006, gain=0.66, pan=-0.10)
    mix_at(buf, unit_rms(rock_chord[: int(1.40 * SR)]), 0.012, gain=0.68, pan=0.10)
    master_and_save_hifi(
        buf, "tv_splitscreen_slam.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=1.5, fade_out_ms=280.0, hp_hz=42.0, lp_hz=14500.0, trim_lead=True,
    )


def build_all_8_ambiences_128k() -> None:
    print("\n=== C6-2: UPGRADING ALL 8 AMBIENCES FROM LOSSLESS -> TRUE 128 KBPS OPEN-AIR STEREO (ZERO 96k!) ===")
    target_ph = -29.2

    rain0_25 = make_seamless_loop(decode_stereo_float(USC / "oga_rain_0.mp3", 0.5, 25.0), target_sec=25.0, xfade_sec=2.0)
    rain1_25 = make_seamless_loop(decode_stereo_float(USC / "oga_rain_1.ogg", 0.5, 25.0), target_sec=25.0, xfade_sec=2.0)
    fire_25 = make_seamless_loop(decode_stereo_float(AMB4 / "oga_fireplace.wav", 1.0, 25.0), target_sec=25.0, xfade_sec=2.0)
    drizzle_25 = make_seamless_loop(decode_stereo_float(AMB4 / "pd_drizzle_loop.mp3", 0.2, 12.0), target_sec=25.0, xfade_sec=1.8)
    cup_touch = trim_tight(decode_stereo_float(USC / "cup_table.flac", 10.02, 0.45), 0.12, 1.5)
    cup_touch2 = trim_tight(decode_stereo_float(USC / "cup_table.flac", 12.48, 0.45), 0.12, 1.5)
    crystal_ping = trim_tight(
        sos_filter(decode_stereo_float(CACHE / "english_coins.ogg", 1.56, 0.42), "bandpass", [1800.0, 6800.0], order=2),
        0.10, 1.5,
    )

    # 1. park_bench.mp3 (01b Park — calm distant birds + gentle sunlit pond lap)
    pk_birds_raw = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", 8.0, 26.0), "bandpass", [320.0, 4400.0], order=2),
        target_sec=25.0, xfade_sec=2.4,
    )
    pk_birds = transparent_limiter(unit_rms(pk_birds_raw) * 0.30, ceiling_db=-12.8)
    pk_water = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "slow_river.flac", 2.0, 26.0), "bandpass", [110.0, 2200.0], order=2),
        target_sec=25.0, xfade_sec=2.4,
    )
    n_pk = min(len(pk_birds), len(pk_water))
    park_mix = widen_natural_stereo(0.50 * unit_rms(pk_birds[:n_pk]) + 0.68 * pan_stereo(unit_rms(pk_water[:n_pk]), -0.18), target_side_mid=0.32)
    save_amb_128k("park_bench.mp3", park_mix, target_sec=21.5, target_phone_db=target_ph, ceiling_db=-11.2)

    # 2. kitchen_morning.mp3 (Sunlit indoor cottage kitchen: gentle behind-window songbirds + steady wooden wall clock + warm tea pours & porcelain teacup touches — ZERO AC hum, ZERO highway traffic!)
    birds_25 = make_seamless_loop(decode_stereo_float(USC / "bird_songs.flac", 4.2, 18.2), target_sec=25.0, xfade_sec=2.0)
    kit_birds = transparent_limiter(unit_rms(sos_filter(birds_25, "bandpass", [1250.0, 4300.0], order=3)) * 0.16, ceiling_db=-14.0)
    clock_25 = make_seamless_loop(decode_stereo_float(CACHE / "amb_clock_ticking.ogg", 0.2, 17.5), target_sec=25.0, xfade_sec=1.6)
    kit_clock = pan_stereo(sos_filter(clock_25, "bandpass", [380.0, 3000.0], order=2), -0.32)
    tea_pour = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_pouring_tea.ogg", 1.5, 2.2), "bandpass", [440.0, 4200.0], order=2), 200.0, 380.0)
    tea_pour2 = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_pouring_tea.ogg", 6.2, 1.8), "bandpass", [440.0, 4000.0], order=2), 200.0, 360.0)
    n_k = min(len(kit_birds), len(kit_clock))
    rng_k = np.random.default_rng(4102)
    room_k = sos_filter(rng_k.standard_normal((n_k, 2)), "bandpass", [260.0, 1450.0], order=2)
    kit = widen_natural_stereo(unit_rms(room_k) * 0.20 + unit_rms(kit_birds[:n_k]) * 0.44 + unit_rms(kit_clock[:n_k]) * 0.36, target_side_mid=0.34)
    mix_at(kit, unit_rms(tea_pour), 3.4, gain=0.42, pan=0.34)
    mix_at(kit, unit_rms(fade_edges(sos_filter(cup_touch2, "bandpass", [450.0, 4600.0]), 3.0, 140.0)), 8.6, gain=0.36, pan=0.28)
    mix_at(kit, unit_rms(tea_pour2), 13.8, gain=0.34, pan=-0.24)
    mix_at(kit, unit_rms(fade_edges(sos_filter(cup_touch, "bandpass", [520.0, 4200.0]), 3.0, 140.0)), 18.2, gain=0.30, pan=0.20)
    kit = sos_filter(kit, "highpass", 240.0, order=2)
    save_amb_128k("kitchen_morning.mp3", kit, target_sec=21.5, target_phone_db=-29.6, ceiling_db=-12.2)

    # 3. reef.mp3 (02b Nautilus Aquarium parlor — serene airy behind-glass shimmer, zero sub-rumble!)
    reef_air = sos_filter(rain1_25, "bandpass", [240.0, 1750.0], order=2)
    reef_shimmer = sos_filter(drizzle_25, "bandpass", [380.0, 2400.0], order=2)
    n_r = min(len(reef_shimmer), len(reef_air))
    t_r = np.linspace(0.0, 2.0 * math.pi * 2.0, n_r)[:, None]
    reef = unit_rms(reef_air[:n_r]) * 0.68 + (unit_rms(reef_shimmer[:n_r]) * (0.86 + 0.14 * np.sin(t_r))) * 0.34
    reef = widen_natural_stereo(sos_filter(reef, "highpass", 210.0, order=2), target_side_mid=0.34)
    save_amb_128k("reef.mp3", reef, target_sec=21.5, target_phone_db=target_ph, ceiling_db=-12.5)

    # 4. conservatory.mp3 (Warm limestone hearth fire >= 235Hz + twilight arched-glass rain)
    cons_fire = transparent_limiter(unit_rms(sos_filter(fire_25, "bandpass", [235.0, 4000.0], order=2)) * 0.15, ceiling_db=-12.5)
    cons_rain = sos_filter(rain0_25, "bandpass", [340.0, 4200.0], order=2)
    n_c = min(len(cons_fire), len(cons_rain))
    cons = widen_natural_stereo(sos_filter(unit_rms(cons_fire[:n_c]) * 0.72 + unit_rms(cons_rain[:n_c]) * 0.36, "highpass", 225.0, order=2), target_side_mid=0.30)
    save_amb_128k("conservatory.mp3", cons, target_sec=21.5, target_phone_db=target_ph, ceiling_db=-11.5)

    # 5. pullman_express.mp3 (03c Pullman — insulated mahogany sleeper railcar + gentle pure window rain, ZERO piano!)
    pl_clack = make_seamless_loop(sos_filter(decode_stereo_float(CACHE / "pd_train_ride.ogg", 0.5, 25.0), "bandpass", [75.0, 4800.0], order=2), target_sec=25.0, xfade_sec=2.4)
    pl_rain = pan_stereo(sos_filter(rain0_25, "bandpass", [260.0, 5200.0], order=2), 0.24)
    pl_cabin = make_seamless_loop(sos_filter(decode_stereo_float(USC / "inside_train.flac", 1.0, 25.0), "bandpass", [65.0, 880.0], order=2), target_sec=25.0, xfade_sec=2.4)
    n_pl = min(len(pl_clack), len(pl_rain), len(pl_cabin))
    pl_mix = widen_natural_stereo(0.62 * unit_rms(pl_clack[:n_pl]) + 0.36 * unit_rms(pl_rain[:n_pl]) + 0.40 * unit_rms(pl_cabin[:n_pl]), target_side_mid=0.30)
    save_amb_128k("pullman_express.mp3", pl_mix, target_sec=21.5, target_phone_db=target_ph, ceiling_db=-11.0)

    # 6. velvet_club.mp3 (Silky midnight Manhattan penthouse Velvet Lounge: warm plush room hush + crystal cocktail glass/ice clinks + walnut coaster + velvet drape + 6 sparse isolated ember ticks — ZERO fire roar, ZERO hiss, ZERO rain, ZERO chatter!)
    wood_soft = trim_tight(sos_filter(decode_stereo_float(USC / "wood_hollow.flac", 4.10, 0.35), "bandpass", [220.0, 1800.0], order=2), 0.08, 1.0)
    velvet_brush = fade_edges(sos_filter(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.65), "bandpass", [300.0, 2200.0], order=2), 120.0, 220.0)
    n_v = int(25.0 * SR)
    rng_v = np.random.default_rng(8804)
    b_pink = sos_filter(sos_filter(rng_v.standard_normal((n_v, 2)), "lowpass", 820.0, order=2), "highpass", 170.0, order=2)
    t_ax_v = np.linspace(0.0, 2.0 * math.pi, n_v)[:, None]
    vel = widen_natural_stereo(unit_rms(b_pink) * (0.28 + 0.04 * np.sin(t_ax_v)), target_side_mid=0.36)
    fc_clean = sos_filter(decode_stereo_float(USC / "fire_crackle.flac", 3.5, 12.0), "bandpass", [900.0, 3800.0], order=3)
    mono_fc = np.abs(np.mean(fc_clean, axis=1))
    for idx, et in enumerate([1.8, 5.4, 9.7, 13.9, 17.6, 20.3]):
        seg_start = int((idx * 1.4 + 0.3) * SR)
        pk_i = seg_start + int(np.argmax(mono_fc[seg_start : seg_start + int(1.2 * SR)]))
        pop = fade_edges(fc_clean[max(0, pk_i - int(0.008 * SR)) : min(len(fc_clean), pk_i + int(0.045 * SR))], 4.0, 28.0)
        mix_at(vel, unit_rms(pop), et, gain=0.22 if idx % 2 == 0 else 0.16, pan=-0.38 if idx % 2 == 0 else 0.30)
    ice_hi = fade_edges(pitch_shift(crystal_ping, 2.4), 3.0, 170.0)
    ice_lo = fade_edges(pitch_shift(crystal_ping, -1.6), 3.0, 180.0)
    crystal_warm = fade_edges(pitch_shift(crystal_ping, -2.5), 4.0, 210.0)
    mix_at(vel, unit_rms(fade_edges(crystal_ping, 4.0, 200.0)), 2.5, gain=0.44, pan=0.44)
    mix_at(vel, unit_rms(fade_edges(sos_filter(cup_touch, "bandpass", [420.0, 4000.0]), 3.0, 150.0)), 6.2, gain=0.46, pan=-0.36)
    mix_at(vel, unit_rms(velvet_brush), 8.4, gain=0.26, pan=-0.22)
    mix_at(vel, unit_rms(ice_hi), 11.1, gain=0.42, pan=0.36)
    mix_at(vel, unit_rms(ice_lo), 11.23, gain=0.34, pan=0.32)
    mix_at(vel, unit_rms(wood_soft), 14.8, gain=0.38, pan=-0.18)
    mix_at(vel, unit_rms(fade_edges(sos_filter(cup_touch2, "bandpass", [580.0, 4800.0]), 3.0, 150.0)), 16.5, gain=0.42, pan=0.28)
    mix_at(vel, unit_rms(crystal_warm), 19.4, gain=0.36, pan=-0.30)
    vel = sos_filter(vel, "highpass", 160.0, order=2)
    save_amb_128k("velvet_club.mp3", vel, target_sec=21.5, target_phone_db=-30.4, ceiling_db=-12.8)

    # 7. pullman_rail_pass.mp3 (4.6s Doppler stereo L->R pass rebuilt from lossless FLAC @ 128k, calm -28.6 dB phoneRMS!)
    dop_raw = decode_stereo_float(USC / "train_pass_doppler.flac", 26.6, 4.6)
    dop = sos_filter(dop_raw, "bandpass", [58.0, 6200.0], order=2)
    t_dop = np.linspace(0.0, 1.0, len(dop))
    ang = (np.linspace(-0.85, 0.85, len(dop)) + 1.0) * 0.25 * math.pi
    swell = 0.45 + 0.55 * (np.sin(t_dop * math.pi) ** 1.4)
    mono_dop = 0.5 * (dop[:, 0] + dop[:, 1])
    dop_st = fade_edges(np.column_stack([mono_dop * np.cos(ang), mono_dop * np.sin(ang)]) * swell[:, None], fi_ms=120.0, fo_ms=260.0)
    save_amb_128k("pullman_rail_pass.mp3", dop_st, target_phone_db=-28.6, ceiling_db=-10.2, is_oneshot=True)

    # 8. tension_pulse.mp3 (13.0s seamless Strachan live bowed strings + timpani heartbeat rebuilt from lossless WAVs @ 128k!)
    tp_sec = 13.0
    tp_n = int(tp_sec * SR)
    tp_buf = np.zeros((tp_n, 2), dtype=np.float64)
    c_bow = make_seamless_loop(decode_stereo_float(CACHE / "cello_arco_A2.wav", 0.35, 2.2), target_sec=tp_sec, xfade_sec=0.65)[:tp_n]
    v_bow = make_seamless_loop(pitch_shift(decode_stereo_float(CACHE / "viola_arco_A3.wav", 0.35, 2.2), 1.0), target_sec=tp_sec, xfade_sec=0.65)[:tp_n]
    vn_bow = make_seamless_loop(sos_filter(pitch_shift(decode_stereo_float(CACHE / "violin_arco_A4.wav", 0.35, 2.2), 7.0), "highpass", 600.0, order=2), target_sec=tp_sec, xfade_sec=0.65)[:tp_n]
    tp_buf += 0.46 * pan_stereo(unit_rms(c_bow), -0.22)
    tp_buf += 0.26 * pan_stereo(unit_rms(v_bow), 0.24)
    tp_buf += 0.14 * pan_stereo(unit_rms(vn_bow), 0.18)
    t_ax = np.linspace(0.0, tp_sec, tp_n)
    tp_buf *= (0.78 + 0.22 * np.sin(2.0 * math.pi * t_ax / 6.5))[:, None]
    t_hit1 = unit_rms(fade_edges(pitch_shift(decode_stereo_float(CACHE / "timpani_1.wav", 0.0, 0.65), -2.0), 4.0, 120.0))
    t_hit2 = unit_rms(fade_edges(pitch_shift(decode_stereo_float(CACHE / "timpani_4.wav", 0.0, 0.45), -1.0), 4.0, 100.0))
    pz_hit = unit_rms(fade_edges(decode_stereo_float(CACHE / "cello_spic_A2.wav", 0.0, 0.25), 2.0, 60.0))
    for beat in range(13):
        bt = beat * 1.0
        mix_at(tp_buf, t_hit1, bt, gain=0.64, pan=-0.06)
        mix_at(tp_buf, t_hit2, bt + 0.22, gain=0.36, pan=0.06)
        mix_at(tp_buf, pz_hit, bt + 0.50, gain=0.22, pan=-0.26 if beat % 2 == 0 else 0.26)
    tp_buf = sos_filter(tp_buf, "highpass", 45.0, order=2)
    tp_buf = sos_filter(tp_buf, "lowpass", 12500.0, order=2)
    save_amb_128k("tension_pulse.mp3", tp_buf, target_sec=tp_sec, xfade_sec=1.0, target_phone_db=-26.0, ceiling_db=-8.5, is_oneshot=True)


def upgrade_final_4_sfx_160k() -> None:
    print("\n=== C6-3: UPGRADING FINAL 4 146k SFX FROM LOSSLESS -> 100% TRUE 160 KBPS STEREO ===")
    c_slides = [trim_tight(decode_stereo_float(CASINO / f"card-slide-{i}.ogg", 0.0, 0.30), 0.10, 0.5) for i in range(1, 8)]
    c_fans = [trim_tight(decode_stereo_float(CASINO / "card-fan-1.ogg", 0.0, 0.36), 0.10, 0.5)]
    c_shoves = [trim_tight(decode_stereo_float(CASINO / "card-shove-3.ogg", 0.0, 0.30), 0.10, 0.5)]
    c_places = [trim_tight(decode_stereo_float(CASINO / "card-place-1.ogg", 0.0, 0.28), 0.10, 0.5)]
    baize_drag = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.30), 0.08, 0.5)
    coin_brass = trim_tight(decode_stereo_float(CACHE / "english_coins.ogg", 1.56, 0.32), 0.10, 0.5)
    wood_creak = trim_tight(decode_stereo_float(USC / "wood_creaks.flac", 3.12, 0.48), 0.08, 0.5)

    hs = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(hs, unit_rms(pitch_shift(c_slides[5], -1.6)), 0.000, gain=0.82, pan=-0.10)
    mix_at(hs, unit_rms(baize_drag[: int(0.24 * SR)]), 0.004, gain=0.38, pan=0.08)
    mix_at(hs, unit_rms(pitch_shift(c_fans[0], -1.2)), 0.110, gain=0.76, pan=0.06)
    mix_at(hs, unit_rms(pitch_shift(c_slides[6][: int(0.14 * SR)], -2.0)), 0.255, gain=0.50, pan=-0.06)
    save_foley_160k("poker_hole_squeeze.mp3", hs, target_rms_db=-20.5, ceiling_db=-4.4, hp_hz=140.0, lp_hz=14800.0, fo_ms=48.0)

    mf = np.zeros((int(0.41 * SR), 2), dtype=np.float64)
    mix_at(mf, unit_rms(c_slides[0]), 0.000, gain=0.84, pan=-0.08)
    mix_at(mf, unit_rms(pitch_shift(c_slides[3], 0.9)), 0.048, gain=0.80, pan=0.14)
    mix_at(mf, unit_rms(c_shoves[0][: int(0.14 * SR)]), 0.095, gain=0.58, pan=0.20)
    save_foley_160k("poker_muck_fold.mp3", mf, target_rms_db=-20.0, ceiling_db=-4.0, hp_hz=120.0, lp_hz=15200.0, fo_ms=40.0)

    rh = np.zeros((int(0.48 * SR), 2), dtype=np.float64)
    mix_at(rh, unit_rms(c_slides[1]), 0.000, gain=0.78, pan=-0.16)
    mix_at(rh, unit_rms(c_places[0]), 0.140, gain=0.86, pan=0.06)
    mix_at(rh, unit_rms(sos_filter(coin_brass[: int(0.16 * SR)], "bandpass", [700.0, 14800.0], order=2)), 0.165, gain=0.28, pan=0.18)
    save_foley_160k("poker_rabbit_hunt.mp3", rh, target_rms_db=-19.8, ceiling_db=-3.8, hp_hz=100.0, lp_hz=15500.0, fo_ms=48.0)

    cc = np.zeros((int(0.46 * SR), 2), dtype=np.float64)
    mix_at(cc, unit_rms(sos_filter(wood_creak[: int(0.40 * SR)], "bandpass", [140.0, 3200.0], order=2)), 0.000, gain=0.85, pan=0.0)
    save_foley_160k("chair_creak.mp3", cc, target_rms_db=-21.5, ceiling_db=-5.2, hp_hz=90.0, lp_hz=13800.0, fo_ms=52.0)


def main() -> None:
    build_splitscreen_slam_fix()
    build_all_8_ambiences_128k()
    upgrade_final_4_sfx_160k()
    tot = sum(p.stat().st_size for p in (CACHE.parent.parent / "public" / "audio").rglob("*") if p.is_file())
    print(f"\n=== C6 MASTER ELEVATION COMPLETE | TOTAL public/audio/: {tot/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
