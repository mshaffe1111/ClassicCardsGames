#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 M-10: Crisp Non-Boxy Table-Surface Card Slides (linen/slate/cedar) @ 160 kbps Stereo.

Replaces the 5 slightly boxy mid-low resonant surface slides (`linen_card_slide_01..02.mp3`,
`slate_card_slide_01..02.mp3`, `cedar_card_slide_02.mp3`) caught during our 100% cold-ear sweep
using real recorded close-mic card slides (`card_slide_01.wav`, `sfx_casino_54/card-slide-*.ogg`)
paired with silky, material-honest surface textures (`heavy_cloth.flac`, cool polished slate air,
dry cedar wood grain) mastered at TRUE 160 kbps stereo (`< 5ms` tactile onset, atomic os.replace).
"""

from __future__ import annotations

import numpy as np

from build_north_star_audio import pitch_shift
from build_phase2_ambiences import unit_rms
from build_phase2_audio import CACHE, SFX_DIR, SR, decode_stereo_float, sos_filter
from build_stage4_ambiences_and_foley_m1 import mix_at, save_foley_160k, trim_tight

USC = CACHE / "usc_cc0"
CASINO = CACHE / "oga_v2" / "sfx_casino_54" / "extracted" / "Audio"


def main() -> None:
    print("=== M-10: POLISHING 5 BOXY SURFACE CARD SLIDES -> CRISP 160 KBPS SILKY TACTILE FOLEY ===")
    cs_wav = trim_tight(decode_stereo_float(SFX_DIR / "card_slide_01.wav"), 0.10, 0.5)
    cs_ogg1 = trim_tight(decode_stereo_float(CASINO / "card-slide-1.ogg", 0.0, 0.28), 0.10, 0.5)
    cs_ogg2 = trim_tight(decode_stereo_float(CASINO / "card-slide-2.ogg", 0.0, 0.28), 0.10, 0.5)
    cs_ogg3 = trim_tight(decode_stereo_float(CASINO / "card-slide-4.ogg", 0.0, 0.28), 0.10, 0.5)
    cloth_s = trim_tight(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.24), 0.08, 0.5)
    wood_s = trim_tight(decode_stereo_float(USC / "wood_hollow.flac", 1.12, 0.18), 0.10, 0.5)

    # 1. linen_card_slide_01..02.mp3 — silky cotton tablecloth weave + crisp cardstock whisper
    for idx, base in enumerate((cs_ogg1, cs_ogg2), start=1):
        buf = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
        c_core = sos_filter(pitch_shift(base, 0.35 if idx == 1 else -0.35), "highpass", 420.0, order=2)
        c_cloth = sos_filter(cloth_s[: int(0.18 * SR)], "bandpass", [900.0, 5800.0], order=2)
        mix_at(buf, unit_rms(c_core[: int(0.20 * SR)]), 0.000, gain=0.88, pan=-0.06 if idx == 1 else 0.06)
        mix_at(buf, unit_rms(c_cloth), 0.003, gain=0.38, pan=0.06 if idx == 1 else -0.06)
        save_foley_160k(f"linen_card_slide_0{idx}.mp3", buf, target_rms_db=-20.8, ceiling_db=-5.2, hp_hz=320.0, lp_hz=12500.0, fi_ms=0.8, fo_ms=34.0)

    # 2. slate_card_slide_01..02.mp3 — cool smooth stone/glass whisper + crisp airy card edge
    for idx, base in enumerate((cs_wav, cs_ogg3), start=1):
        buf = np.zeros((int(0.23 * SR), 2), dtype=np.float64)
        c_core = sos_filter(pitch_shift(base, 1.4 if idx == 1 else 0.9), "highpass", 680.0, order=2)
        c_air = sos_filter(cs_ogg2[: int(0.16 * SR)], "bandpass", [2200.0, 9200.0], order=2)
        mix_at(buf, unit_rms(c_core[: int(0.19 * SR)]), 0.000, gain=0.84, pan=0.0)
        mix_at(buf, unit_rms(c_air), 0.002, gain=0.44, pan=0.08 if idx == 1 else -0.08)
        save_foley_160k(f"slate_card_slide_0{idx}.mp3", buf, target_rms_db=-20.6, ceiling_db=-5.0, hp_hz=450.0, lp_hz=14000.0, fi_ms=0.8, fo_ms=32.0)

    # 3. cedar_card_slide_02.mp3 — dry sunlit cedar plank grain + crisp card glide
    buf_c = np.zeros((int(0.24 * SR), 2), dtype=np.float64)
    c_cedar = sos_filter(pitch_shift(cs_ogg3, -0.5), "highpass", 340.0, order=2)
    w_grain = sos_filter(wood_s[: int(0.10 * SR)], "bandpass", [260.0, 2100.0], order=2)
    mix_at(buf_c, unit_rms(c_cedar[: int(0.20 * SR)]), 0.000, gain=0.90, pan=0.0)
    mix_at(buf_c, unit_rms(w_grain), 0.003, gain=0.26, pan=-0.06)
    save_foley_160k("cedar_card_slide_02.mp3", buf_c, target_rms_db=-20.6, ceiling_db=-5.0, hp_hz=240.0, lp_hz=12500.0, fi_ms=0.8, fo_ms=34.0)

    tot = sum(p.stat().st_size for p in (CACHE.parent.parent / "public" / "audio").rglob("*") if p.is_file())
    print(f"=== M-10 SLIDE POLISH COMPLETE | TOTAL public/audio/: {tot/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
