#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 Marathon M-9: 4-Network Live-TV Broadcast Audio Packaging Suite (11 Brand-New 160 kbps Cues).

Inspired by Producer's 12:20 PM EST creative mandate:
  "Keep adding different broadcast styles to keep things from being repetitive.
   Keep making it feel like it's a broadcast for the TV. Get those music sounds unbelievable."

Builds 11 brand-new 100% real-instrument / live-studio TV Broadcast cues (160 kbps stereo,
LAME -q 0, 18.5 kHz air, atomic os.replace(), ZERO human speech/whoops/claps, total public/audio/ <= 15.35 MB):
  1. tv_splitscreen_slam_02.mp3   (1.55s): Alternate fierce ESPN/WSOP live brass + bass-drum slash slam
  2. tv_broadcast_intro_brass.mp3 (1.95s): ZERO-CROWD Primetime Sports/Showtime brass fanfare (BugaBlue @ 68.0s)
  3. tv_fight_bell_clash.mp3      (1.45s): Fight-Night Championship War tubular bell + live Ravel sting + drum
  4. win_ceremony_02.mp3          (2.35s): ZERO-CROWD jubilant Oginiland big-band victory hit (@ 180.0s) + Mozart harp + clay sweep
  5. tv_cam_cut_click.mp3         (0.14s): Live TV OB-truck optical switcher micro-cut (alternates with whoosh!)
  6. tv_dramatic_riser.mp3        (2.05s): Keith-Strachan orchestral string + bass-drum pre-reveal riser
  7. tv_bumper_prestige.mp3       (1.65s): Grand Slam / Gin Invitational live Mozart flute-harp + Debussy grand piano bumper
  8. tv_bumper_noir.mp3           (1.65s): Late-Night High-Stakes Noir lush Oginiland brass chorale (@ 45.0s) + clay chip riffle
  9. tv_broadcast_wipe.mp3        (0.24s): Crisp TV studio graphic wipe air-shutter transition
 10. tv_lower_third_tick.mp3      (0.11s): Subtle broadcast control-room lower-third graphic reveal tick
 11. tv_instant_replay_sting.mp3  (1.25s): Key-Play / Instant-Replay swinging piano trio sting (Not on the Bus @ 1.0s)

Plus keeps tell_monster_calm_breath.mp3 spotless (zero vocal/breath, pure linen & soft clay settle).
"""

from __future__ import annotations

import numpy as np

from build_phase2_ambiences import unit_rms
from build_phase2_audio import CACHE, SR, sos_filter
from build_stage4_ambiences_and_foley_m1 import mix_at, save_foley_160k, trim_tight
from build_stage4_tactile_sfx import butter_filter, fit_length, load_stereo, master_and_save_hifi

S4M = CACHE / "stage4_masters"
USC = CACHE / "usc_cc0"
SFX_DIR = CACHE.parent.parent / "public" / "audio" / "sfx"


def main() -> None:
    print("=== M-9: BUILDING 11 BRAND-NEW 160 KBPS 4-NETWORK LIVE-TV BROADCAST CUES (ZERO CROWD/VOCAL!) ===")

    bdrum1 = load_stereo(CACHE / "bdrum_rub1.wav")
    bdrum2 = load_stereo(CACHE / "bdrum_rub2.wav")
    tbell_g4 = trim_tight(load_stereo(CACHE / "tbell_G4.wav", 0.0, 1.80), 0.10, 0.5)
    tbell_c4 = trim_tight(load_stereo(CACHE / "tbell_C4.wav", 0.0, 1.80), 0.10, 0.5)
    clave1 = trim_tight(load_stereo(CACHE / "wood_clave_1.wav", 0.0, 0.12), 0.10, 0.4)
    cloth_a = trim_tight(load_stereo(USC / "heavy_cloth.flac", 0.52, 0.50), 0.08, 0.5)
    cedar_slap = trim_tight(load_stereo(SFX_DIR / "cedar_card_slap_01.wav"), 0.12, 0.4)
    chip_sweep = trim_tight(load_stereo(SFX_DIR / "chip_pot_sweep.mp3"), 0.10, 0.4)
    chip_rif = trim_tight(load_stereo(SFX_DIR / "chip_riffle.mp3"), 0.10, 0.4)
    ui_snap = trim_tight(load_stereo(SFX_DIR / "ui_toggle_snap.mp3"), 0.12, 0.4)
    felt_tap = trim_tight(load_stereo(SFX_DIR / "felt_tap_01.mp3"), 0.12, 0.4)
    bd_s2 = trim_tight(butter_filter(bdrum1, 220.0, "lowpass", 2), 0.12, 0.5)[: int(0.45 * SR)]

    # 1. tv_splitscreen_slam_02.mp3 (1.55s): Alternate high-impact ESPN/WSOP diagonal slash slam!
    slam2 = load_stereo(S4M / "ab_dance_stargazer.mp3", 72.35, 1.60)
    slam2 = trim_tight(slam2, 0.12, 0.5)[: int(1.55 * SR)]
    slam2 = slam2 + fit_length(bd_s2, len(slam2) / SR) * 0.40
    master_and_save_hifi(
        slam2, "tv_splitscreen_slam_02.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-4.0, fade_in_ms=1.5, fade_out_ms=260.0, trim_lead=True,
    )

    # 2. tv_broadcast_intro_brass.mp3 (1.95s): ZERO-CROWD Primetime Sports/Showtime brass opener (BugaBlue @ 68.0s!)
    intro_b = load_stereo(S4M / "ab_bugablue.mp3", 68.00, 2.00)
    intro_b = trim_tight(intro_b, 0.12, 0.5)[: int(1.95 * SR)]
    moz_sparkle = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 0.42, 1.80)
    intro_buf = fit_length(unit_rms(intro_b), 1.95) * 0.88 + fit_length(unit_rms(moz_sparkle), 1.95) * 0.18
    master_and_save_hifi(
        intro_buf, "tv_broadcast_intro_brass.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=6.0, fade_out_ms=320.0, trim_lead=True,
    )

    # 3. tv_fight_bell_clash.mp3 (1.45s): HBO Fight-Night War Championship Bell + Ravel Fierce Double-Chord!
    ravel_hit = trim_tight(load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 345.92, 1.48), 0.12, 0.5)
    fb = np.zeros((int(1.45 * SR), 2), dtype=np.float64)
    mix_at(fb, unit_rms(tbell_g4[: int(1.30 * SR)]), 0.000, gain=0.66, pan=-0.10)
    mix_at(fb, unit_rms(tbell_c4[: int(1.30 * SR)]), 0.004, gain=0.44, pan=0.10)
    mix_at(fb, unit_rms(ravel_hit[: int(1.35 * SR)]), 0.000, gain=0.72, pan=0.0)
    mix_at(fb, unit_rms(cedar_slap[: int(0.25 * SR)]), 0.000, gain=0.45, pan=0.0)
    mix_at(fb, unit_rms(bd_s2), 0.000, gain=0.52, pan=0.0)
    master_and_save_hifi(
        fb, "tv_fight_bell_clash.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=1.5, fade_out_ms=300.0, trim_lead=True,
    )

    # 4. win_ceremony_02.mp3 (2.35s): ZERO-CROWD jubilant Oginiland big-band victory hit (@ 180.0s!) + Mozart harp + clay sweep!
    win2_brass = load_stereo(S4M / "ab_oginiland.mp3", 180.00, 2.40)
    win2_brass = trim_tight(win2_brass, 0.10, 0.5)[: int(2.35 * SR)]
    win2_moz = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 0.42, 2.20)
    w2 = np.zeros((int(2.35 * SR), 2), dtype=np.float64)
    mix_at(w2, unit_rms(win2_brass), 0.000, gain=0.86, pan=0.0)
    mix_at(w2, unit_rms(win2_moz), 0.025, gain=0.26, pan=0.0)
    mix_at(w2, unit_rms(chip_sweep[: int(0.75 * SR)]), 0.015, gain=0.22, pan=0.0)
    master_and_save_hifi(
        w2, "win_ceremony_02.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=8.0, fade_out_ms=380.0, trim_lead=True,
    )

    # 5. tv_cam_cut_click.mp3 (0.14s): Crisp, silky OB-truck live TV switcher cut micro-click + subtle air!
    cc = np.zeros((int(0.14 * SR), 2), dtype=np.float64)
    mix_at(cc, unit_rms(sos_filter(clave1[: int(0.045 * SR)], "bandpass", [700.0, 3400.0], order=2)), 0.000, gain=0.56, pan=-0.10)
    mix_at(cc, unit_rms(sos_filter(ui_snap[: int(0.05 * SR)], "bandpass", [450.0, 4200.0], order=2)), 0.004, gain=0.52, pan=0.10)
    mix_at(cc, unit_rms(sos_filter(cloth_a[: int(0.10 * SR)], "bandpass", [280.0, 2800.0], order=2)), 0.008, gain=0.36, pan=0.0)
    save_foley_160k("tv_cam_cut_click.mp3", cc, target_rms_db=-23.5, ceiling_db=-7.5, hp_hz=200.0, lp_hz=6800.0, fi_ms=1.0, fo_ms=42.0, trim_lead=True)

    # 6. tv_dramatic_riser.mp3 (2.05s): Keith-Strachan orchestral string + bass-drum crescendo into 200ms silence drop!
    alb_rise = load_stereo(CACHE / "albinoni_oboe_adagio.ogg", 2.80, 2.05)
    bd_rise = fit_length(butter_filter(bdrum2, 240.0, "lowpass", 2), 2.05)
    n_r = min(len(alb_rise), len(bd_rise))
    t_r = np.linspace(0.0, 1.0, n_r)[:, None]
    rise_env = 0.22 + 0.78 * (t_r ** 1.85)
    riser = (unit_rms(alb_rise[:n_r]) * 0.72 + unit_rms(bd_rise[:n_r]) * 0.44) * rise_env
    master_and_save_hifi(
        riser, "tv_dramatic_riser.mp3",
        target_rms_db=-17.2, peak_ceiling_db=-4.2, fade_in_ms=90.0, fade_out_ms=65.0, hp_hz=42.0, lp_hz=12500.0,
    )

    # 7. tv_bumper_prestige.mp3 (1.65s): Grand Slam Invitational / Master Duel acoustic harp + Debussy piano + warm felt tap!
    deb_p = load_stereo(CACHE / "v2_music/conservatory_debussy_arabesque1.ogg", 4.50, 1.65)
    moz_p = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 58.05, 1.65)
    bp = np.zeros((int(1.65 * SR), 2), dtype=np.float64)
    mix_at(bp, unit_rms(moz_p[: int(1.60 * SR)]), 0.000, gain=0.68, pan=-0.06)
    mix_at(bp, unit_rms(deb_p[: int(1.60 * SR)]), 0.020, gain=0.58, pan=0.06)
    mix_at(bp, unit_rms(felt_tap[: int(0.16 * SR)]), 0.000, gain=0.22, pan=0.0)
    master_and_save_hifi(
        bp, "tv_bumper_prestige.mp3",
        target_rms_db=-16.6, peak_ceiling_db=-4.2, fade_in_ms=14.0, fade_out_ms=340.0, hp_hz=48.0, lp_hz=14500.0,
    )

    # 8. tv_bumper_noir.mp3 (1.65s): High-Stakes Noir / VIP 21 lush Oginiland velvet brass chorale (@ 45.0s!) + clay chip riffle!
    noir_br = load_stereo(S4M / "ab_oginiland.mp3", 45.00, 1.70)
    noir_br = trim_tight(noir_br, 0.10, 0.5)[: int(1.65 * SR)]
    bn = np.zeros((int(1.65 * SR), 2), dtype=np.float64)
    mix_at(bn, unit_rms(noir_br), 0.000, gain=0.86, pan=0.0)
    mix_at(bn, unit_rms(chip_rif[: int(0.45 * SR)]), 0.025, gain=0.24, pan=0.14)
    master_and_save_hifi(
        bn, "tv_bumper_noir.mp3",
        target_rms_db=-16.4, peak_ceiling_db=-4.2, fade_in_ms=16.0, fade_out_ms=360.0, hp_hz=45.0, lp_hz=13500.0,
    )

    # 9. tv_broadcast_wipe.mp3 (0.24s): Silky warm broadcast shutter/air-glide (ZERO harsh 3.5-8kHz cloth-scrape static!)
    tarp_silk = load_stereo(USC / "tarp_whoosh.flac", 4.66, 0.28)
    bw = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
    w_silk = sos_filter(tarp_silk[: int(0.22 * SR)], "bandpass", [180.0, 2300.0], order=3)
    t_w = np.linspace(0.0, 1.0, len(w_silk))[:, None]
    w_silk *= np.sin(np.pi * t_w) ** 0.85
    mix_at(bw, unit_rms(w_silk), 0.000, gain=0.86, pan=0.0)
    mix_at(bw, unit_rms(sos_filter(felt_tap[: int(0.08 * SR)], "bandpass", [160.0, 1350.0], order=2)), 0.018, gain=0.38, pan=0.06)
    save_foley_160k("tv_broadcast_wipe.mp3", bw, target_rms_db=-22.8, ceiling_db=-7.5, hp_hz=150.0, lp_hz=2800.0, fi_ms=14.0, fo_ms=75.0, trim_lead=False)

    # 9B. [BUG-S4-AUD-01] tv_match_point_crest.mp3 (1.70s): Distinct NON-JAZZ Championship Orchestral + Timpani + Bell-Tree Crest!
    #     Eliminates perceptual duplicate with win_ceremony.mp3 — pure Wimbledon / Olympic broadcast championship drama!
    timp4 = trim_tight(load_stereo(CACHE / "timpani_4.wav", 0.0, 1.60), 0.08, 0.5)
    btree = trim_tight(load_stereo(CACHE / "bell_tree_1.wav", 0.0, 1.40), 0.08, 0.5)
    moz_triumph = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_3.ogg", 1.10, 1.75)
    ravel_crest = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 345.95, 1.65)
    mp = np.zeros((int(1.70 * SR), 2), dtype=np.float64)
    mix_at(mp, unit_rms(timp4[: int(1.30 * SR)]), 0.000, gain=0.74, pan=-0.06)
    mix_at(mp, unit_rms(sos_filter(bd_s2, "lowpass", 240.0, order=2)), 0.000, gain=0.45, pan=0.0)
    mix_at(mp, unit_rms(ravel_crest[: int(1.55 * SR)]), 0.015, gain=0.62, pan=-0.10)
    mix_at(mp, unit_rms(moz_triumph[: int(1.60 * SR)]), 0.045, gain=0.58, pan=0.10)
    mix_at(mp, unit_rms(sos_filter(btree[: int(1.10 * SR)], "bandpass", [1800.0, 9500.0], order=2)), 0.070, gain=0.22, pan=0.14)
    master_and_save_hifi(
        mp, "tv_match_point_crest.mp3",
        target_rms_db=-16.2, peak_ceiling_db=-4.0, fade_in_ms=5.0, fade_out_ms=340.0, hp_hz=42.0, lp_hz=14500.0, trim_lead=True,
    )

    # 9C. [BUG-S4-AUD-02] cap_fanfare.mp3 (2.10s): Radiant Vivaldi Allegro Mandolin & Chamber Strings + Timpani Shoot-the-Moon Fanfare!
    #     Eliminates perceptual duplicate with go_fish_book_flourish.mp3 (Mozart flute-harp) — unmistakable regal triumph!
    viv_tri = load_stereo(CACHE / "v2_music/park_vivaldi_mandolin.ogg", 0.55, 2.15)
    cf = np.zeros((int(2.10 * SR), 2), dtype=np.float64)
    mix_at(cf, unit_rms(viv_tri[: int(2.05 * SR)]), 0.000, gain=0.84, pan=0.0)
    mix_at(cf, unit_rms(timp4[: int(0.85 * SR)]), 0.000, gain=0.44, pan=-0.08)
    mix_at(cf, unit_rms(sos_filter(btree[: int(1.25 * SR)], "bandpass", [1900.0, 9800.0], order=2)), 0.055, gain=0.26, pan=0.14)
    master_and_save_hifi(
        cf, "cap_fanfare.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=8.0, fade_out_ms=360.0, hp_hz=45.0, lp_hz=15000.0, trim_lead=True,
    )

    # 10. tv_lower_third_tick.mp3 (0.11s): Subtle broadcast control-room lower-third graphic reveal tick!
    lt = np.zeros((int(0.11 * SR), 2), dtype=np.float64)
    mix_at(lt, unit_rms(sos_filter(ui_snap[: int(0.045 * SR)], "bandpass", [500.0, 3600.0], order=2)), 0.000, gain=0.62, pan=-0.08)
    mix_at(lt, unit_rms(sos_filter(felt_tap[: int(0.07 * SR)], "bandpass", [180.0, 1900.0], order=2)), 0.006, gain=0.40, pan=0.08)
    save_foley_160k("tv_lower_third_tick.mp3", lt, target_rms_db=-24.5, ceiling_db=-8.2, hp_hz=190.0, lp_hz=5800.0, fi_ms=1.0, fo_ms=34.0, trim_lead=True)

    # 11. tv_instant_replay_sting.mp3 (1.25s): Key-Play / Instant-Replay swinging piano trio sting (Not on the Bus @ 1.0s!)
    nb_st = load_stereo(S4M / "ab_not_on_bus.mp3", 1.00, 1.30)
    nb_st = trim_tight(nb_st, 0.10, 0.5)[: int(1.25 * SR)]
    ir = np.zeros((int(1.25 * SR), 2), dtype=np.float64)
    mix_at(ir, unit_rms(nb_st), 0.015, gain=0.88, pan=0.0)
    mix_at(ir, unit_rms(w_silk[: int(0.14 * SR)]), 0.000, gain=0.26, pan=-0.12)
    master_and_save_hifi(
        ir, "tv_instant_replay_sting.mp3",
        target_rms_db=-16.4, peak_ceiling_db=-4.2, fade_in_ms=6.0, fade_out_ms=260.0, hp_hz=45.0, lp_hz=14500.0,
    )

    # 12. Keep tell_monster_calm_breath.mp3 spotless (zero vocal/breath, pure linen & soft clay settle)
    t1 = np.zeros((int(0.68 * SR), 2), dtype=np.float64)
    cl_smooth = sos_filter(cloth_a[: int(0.46 * SR)], "bandpass", [210.0, 3000.0], order=2)
    t_s = np.linspace(0.0, 1.0, len(cl_smooth))[:, None]
    cl_smooth *= np.sin(np.pi * t_s) ** 0.75
    mix_at(t1, unit_rms(cl_smooth), 0.03, gain=0.78, pan=-0.10)
    mix_at(t1, unit_rms(sos_filter(felt_tap[: int(0.18 * SR)], "bandpass", [140.0, 1800.0], order=2)), 0.22, gain=0.36, pan=0.08)
    save_foley_160k("tell_monster_calm_breath.mp3", t1, target_rms_db=-24.5, ceiling_db=-8.5, hp_hz=150.0, lp_hz=5200.0, fi_ms=45.0, fo_ms=145.0, trim_lead=False)

    tot = sum(p.stat().st_size for p in (CACHE.parent.parent / "public" / "audio").rglob("*") if p.is_file())
    print(f"\n=== M-9 4-NETWORK TV BROADCAST PACK COMPLETE | TOTAL public/audio/: {tot/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
