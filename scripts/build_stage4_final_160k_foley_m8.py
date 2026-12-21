#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 Marathon M-8: Final 100% True 160 kbps Stereo Lossless Foley Upgrade.
Upgrades the final 11 legacy 102-144 kbps SFX MP3s strictly from their lossless studio/field masters
(usc_cc0, sfx_playing_cards, sfx_casino_54) -> TRUE 160 kbps stereo (-q 0, 18.5 kHz air,
atomic os.replace(), <= 15.35 MB total) so 119/119 SFX MP3s + 14/14 Music MP3s = 100% 160 kbps!
"""

from __future__ import annotations

import numpy as np

from build_north_star_audio import pitch_shift
from build_phase2_ambiences import unit_rms
from build_phase2_audio import CACHE, SR, decode_stereo_float, sos_filter
from build_stage4_ambiences_and_foley_m1 import build_ambiences, mix_at, save_foley_160k, trim_tight

USC = CACHE / "usc_cc0"
CASINO = CACHE / "oga_v2" / "sfx_casino_54" / "extracted" / "Audio"
CARDS = CACHE / "oga_v2" / "sfx_playing_cards"


def main() -> None:
    print("=== M-7 FIX: Rebuilding conservatory.mp3 (-20.0 -> -24.4 LUFS headphone parity) ===")
    build_ambiences()

    print("\n=== M-8: UPGRADING FINAL 11 FOLEY SFX -> 100% TRUE 160 KBPS STEREO FROM LOSSLESS MASTERS ===")
    c_places = [trim_tight(decode_stereo_float(CASINO / f"card-place-{i}.ogg", 0.0, 0.30), 0.12, 0.5) for i in range(1, 5)]
    c_slides = [trim_tight(decode_stereo_float(CASINO / f"card-slide-{i}.ogg", 0.0, 0.35), 0.10, 0.5) for i in range(1, 6)]
    chip_lays = [trim_tight(decode_stereo_float(CASINO / f"chip-lay-{i}.ogg", 0.0, 0.30), 0.14, 0.5) for i in range(1, 4)]
    chips_col = [trim_tight(decode_stereo_float(CASINO / f"chips-collide-{i}.ogg", 0.0, 0.30), 0.12, 0.5) for i in range(1, 5)]
    chips_stk = [trim_tight(decode_stereo_float(CASINO / f"chips-stack-{i}.ogg", 0.0, 0.34), 0.12, 0.5) for i in range(1, 7)]
    chips_hdl = [trim_tight(decode_stereo_float(CASINO / f"chips-handle-{i}.ogg", 0.0, 0.55), 0.10, 0.5) for i in range(1, 7)]

    cloth_a = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.55), 0.08, 0.5)
    cloth_b = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 2.02, 0.55), 0.08, 0.5)
    wood_h2 = trim_tight(decode_stereo_float(USC / "wood_hollow.flac", 4.18, 0.35), 0.10, 0.5)
    wood_thump = trim_tight(decode_stereo_float(USC / "wood_hollow.flac", 2.34, 0.42), 0.10, 0.5)
    leather_h1 = trim_tight(decode_stereo_float(USC / "leather_wood_hits.flac", 0.16, 0.35), 0.10, 0.5)
    leather_h2 = trim_tight(decode_stereo_float(USC / "leather_wood_hits.flac", 2.36, 0.35), 0.10, 0.5)
    slate_h2 = trim_tight(decode_stereo_float(USC / "cup_table.flac", 10.04, 0.35), 0.10, 0.5)
    drawer = trim_tight(decode_stereo_float(USC / "drawer_close.flac", 0.45, 0.40), 0.10, 0.5)
    coin_brass = trim_tight(decode_stereo_float(CACHE / "english_coins.ogg", 1.56, 0.45), 0.10, 0.5)
    poker_money = decode_stereo_float(USC / "poker_money.flac", 1.2, 2.0)

    baize_drag1 = sos_filter(cloth_a, "bandpass", [140.0, 9500.0], order=2)
    baize_drag2 = sos_filter(cloth_b, "bandpass", [140.0, 9500.0], order=2)

    # 1-3. card_riffle_01..03.mp3 (160 kbps stereo crisp Bee cardstock riffles, gentle 2.8-4.4 kHz phone smoothing!)
    rif1 = trim_tight(decode_stereo_float(CARDS / "shuffleandbridge.wav", 0.10, 0.90), 0.09, 0.5)[: int(0.88 * SR)]
    rif2 = trim_tight(decode_stereo_float(CASINO / "card-shuffle.ogg", 0.0, 0.85), 0.09, 0.5)[: int(0.80 * SR)]
    rif3 = trim_tight(decode_stereo_float(CARDS / "shuffle.wav", 0.0, 0.78), 0.09, 0.5)[: int(0.74 * SR)]
    save_foley_160k("card_riffle_01.mp3", rif1, target_rms_db=-20.2, ceiling_db=-4.2, hp_hz=120.0, lp_hz=13800.0, fo_ms=55.0)
    save_foley_160k("card_riffle_02.mp3", rif2, target_rms_db=-20.0, ceiling_db=-4.0, hp_hz=120.0, lp_hz=14500.0, fo_ms=55.0)
    save_foley_160k("card_riffle_03.mp3", rif3, target_rms_db=-20.0, ceiling_db=-4.0, hp_hz=120.0, lp_hz=14500.0, fo_ms=55.0)

    # 4. chip_stack_push.mp3 (160 kbps weighty Paulson Monte Carlo stack shove!)
    sp = np.zeros((int(0.56 * SR), 2), dtype=np.float64)
    mix_at(sp, baize_drag1[: int(0.24 * SR)], 0.000, gain=0.52, pan=-0.18)
    mix_at(sp, pitch_shift(chips_hdl[0], -1.6), 0.000, gain=0.88, pan=-0.12)
    for k, dt in enumerate([0.070, 0.124, 0.180, 0.240]):
        mix_at(sp, pitch_shift(chips_stk[k % len(chips_stk)], -1.7 - 0.18 * k), dt, gain=0.80 - 0.04 * k, pan=-0.12 + 0.08 * k)
    mix_at(sp, pitch_shift(chip_lays[2], -1.8), 0.275, gain=0.66, pan=0.10)
    mix_at(sp, sos_filter(wood_h2, "bandpass", [85.0, 1200.0], order=2), 0.250, gain=0.36, pan=0.0)
    save_foley_160k("chip_stack_push.mp3", sp, target_rms_db=-18.8, ceiling_db=-3.4, hp_hz=75.0, lp_hz=14000.0, fo_ms=42.0)

    # 5. chip_all_in_shove.mp3 (160 kbps WSOP Heavy Ceramic Clay Avalanche!)
    ai = np.zeros((int(0.96 * SR), 2), dtype=np.float64)
    mix_at(ai, baize_drag1[: int(0.34 * SR)], 0.000, gain=0.58, pan=-0.26)
    mix_at(ai, baize_drag2[: int(0.32 * SR)], 0.065, gain=0.50, pan=0.22)
    mix_at(ai, sos_filter(leather_h1, "bandpass", [85.0, 2400.0], order=2), 0.002, gain=0.44, pan=-0.12)
    mix_at(ai, pitch_shift(chips_hdl[4], -1.4), 0.004, gain=0.92, pan=-0.10)
    mix_at(ai, pitch_shift(chips_hdl[2], -1.8), 0.180, gain=0.88, pan=0.16)
    for k, dt in enumerate([0.055, 0.112, 0.168, 0.232, 0.295, 0.365, 0.435, 0.515]):
        src_c = chips_stk[k % len(chips_stk)] if k % 2 == 0 else chips_col[k % len(chips_col)]
        mix_at(ai, pitch_shift(src_c, -2.0 + 0.18 * (k % 5)), dt, gain=0.82 - 0.04 * k, pan=-0.34 + 0.10 * (k % 7))
    mix_at(ai, sos_filter(wood_thump, "bandpass", [75.0, 1100.0], order=2), 0.265, gain=0.44, pan=0.0)
    mix_at(ai, pitch_shift(chip_lays[2], -1.8), 0.615, gain=0.58, pan=0.14)
    save_foley_160k("chip_all_in_shove.mp3", ai, target_rms_db=-18.6, ceiling_db=-3.4, hp_hz=70.0, lp_hz=14500.0, fo_ms=60.0)

    # 6. chip_pot_sweep.mp3 (160 kbps Winning Ceramic Pot Rake!)
    ps = np.zeros((int(0.88 * SR), 2), dtype=np.float64)
    mix_at(ps, baize_drag1[: int(0.34 * SR)], 0.000, gain=0.56, pan=0.26)
    mix_at(ps, baize_drag2[: int(0.34 * SR)], 0.140, gain=0.50, pan=-0.16)
    mix_at(ps, c_slides[2], 0.015, gain=0.36, pan=0.18)
    mix_at(ps, pitch_shift(chips_hdl[1], -1.6), 0.004, gain=0.88, pan=0.20)
    mix_at(ps, pitch_shift(chips_hdl[3], -1.8), 0.215, gain=0.86, pan=-0.04)
    for k, dt in enumerate([0.085, 0.165, 0.255, 0.345, 0.435, 0.520]):
        mix_at(ps, pitch_shift(chips_col[k % 4], -1.8 + 0.18 * k), dt, gain=0.76 - 0.03 * k, pan=0.28 - 0.11 * k)
    mix_at(ps, sos_filter(coin_brass, "bandpass", [480.0, 11000.0], order=2), 0.280, gain=0.20, pan=-0.08)
    mix_at(ps, sos_filter(wood_thump, "bandpass", [80.0, 1200.0], order=2), 0.545, gain=0.40, pan=-0.10)
    mix_at(ps, pitch_shift(chips_stk[4], -1.8), 0.555, gain=0.70, pan=-0.06)
    save_foley_160k("chip_pot_sweep.mp3", ps, target_rms_db=-18.8, ceiling_db=-3.4, hp_hz=75.0, lp_hz=14500.0, fo_ms=55.0)

    # 7-9. cedar_card_slap_02.mp3, slate_card_slap_02.mp3, leather_box_open.mp3 (160 kbps!)
    ced2 = np.zeros((int(0.20 * SR), 2), dtype=np.float64)
    mix_at(ced2, unit_rms(sos_filter(wood_h2, "bandpass", [75.0, 11500.0], order=2)), 0.0, gain=0.74)
    mix_at(ced2, unit_rms(c_places[2]), 0.0, gain=0.64)
    save_foley_160k("cedar_card_slap_02.mp3", ced2, target_rms_db=-19.6, ceiling_db=-3.8, hp_hz=70.0, lp_hz=14500.0, fo_ms=28.0)

    sla2 = np.zeros((int(0.18 * SR), 2), dtype=np.float64)
    mix_at(sla2, unit_rms(sos_filter(slate_h2, "bandpass", [110.0, 13500.0], order=2)), 0.0, gain=0.68)
    mix_at(sla2, unit_rms(c_places[3]), 0.0, gain=0.66)
    save_foley_160k("slate_card_slap_02.mp3", sla2, target_rms_db=-19.8, ceiling_db=-3.8, hp_hz=90.0, lp_hz=14500.0, fo_ms=28.0)

    lbo = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
    mix_at(lbo, unit_rms(sos_filter(drawer[: int(0.16 * SR)], "bandpass", [120.0, 4200.0], order=2)), 0.0, gain=0.72, pan=-0.08)
    mix_at(lbo, unit_rms(sos_filter(cloth_a[: int(0.18 * SR)], "bandpass", [220.0, 3800.0], order=2)), 0.015, gain=0.45, pan=0.08)
    save_foley_160k("leather_box_open.mp3", lbo, target_rms_db=-21.8, ceiling_db=-5.8, hp_hz=95.0, lp_hz=8500.0, fo_ms=42.0)

    # 10-11. tell_monster_calm_breath(_02).mp3 (160 kbps pure non-vocal ceramic chip/wood rail settle + linen brush!)
    t1 = np.zeros((int(0.72 * SR), 2), dtype=np.float64)
    mix_at(t1, unit_rms(sos_filter(cloth_a[: int(0.45 * SR)], "bandpass", [220.0, 3400.0], order=2)), 0.02, gain=0.65, pan=-0.12)
    mix_at(t1, unit_rms(sos_filter(poker_money[: int(0.32 * SR)], "bandpass", [300.0, 4800.0], order=2)), 0.16, gain=0.52, pan=0.12)
    save_foley_160k("tell_monster_calm_breath.mp3", t1, target_rms_db=-24.0, ceiling_db=-8.0, hp_hz=150.0, lp_hz=6200.0, fi_ms=35.0, fo_ms=140.0, trim_lead=False)

    t2 = np.zeros((int(0.70 * SR), 2), dtype=np.float64)
    mix_at(t2, unit_rms(sos_filter(cloth_b[: int(0.44 * SR)], "bandpass", [220.0, 3200.0], order=2)), 0.02, gain=0.62, pan=0.12)
    mix_at(t2, unit_rms(sos_filter(leather_h2[: int(0.24 * SR)], "bandpass", [140.0, 2600.0], order=2)), 0.14, gain=0.48, pan=-0.10)
    save_foley_160k("tell_monster_calm_breath_02.mp3", t2, target_rms_db=-24.0, ceiling_db=-8.0, hp_hz=140.0, lp_hz=5800.0, fi_ms=35.0, fo_ms=140.0, trim_lead=False)

    tot = sum(p.stat().st_size for p in (CACHE.parent.parent / "public" / "audio").rglob("*") if p.is_file())
    print(f"\n=== M-8 COMPLETE | TOTAL public/audio/: {tot/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
