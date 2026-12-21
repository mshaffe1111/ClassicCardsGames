"""
STAGE 4 C7 CREATIVE AUDIO ELEVATION SCRIPT (RUN ONLY AFTER C6 CUTS!)
1. crowd_studio_murmur.mp3 (160k): Replace airy wind-vent rush caught in our C6 cold-ear sweep
   with authentic hushed velvet-rope Wimbledon/WSOP live-gallery settling atmosphere
   (soft linen/wool jacket rustle + quiet mahogany chair settle + plush gallery stillness, 0% vocals!).
2. win_ceremony_02.mp3 (160k): Replace 2nd brass fanfare with a soaring NON-JAZZ Classic-Rock &
   Chamber-Orchestra Championship Victory Anthem (320k CC0 electric classic-rock major chord +
   Mozart symphony strings & sparkling harp sweep + concert timpani swell + cascading 14g clay chips)
   so alternating hand wins & Showtime/Grand-Slam broadcasts carry unmistakable multi-genre contrast!
Atomic write via C: temp -> os.replace().
"""
import math, os, sys
from pathlib import Path
import numpy as np

REPO = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
sys.path.insert(0, str(REPO / "scripts"))
from build_stage4_c6_master_elevation import (
    SR, CACHE, USC, decode_stereo_float, sos_filter, unit_rms, pan_stereo,
    widen_natural_stereo, fade_edges, trim_tight, pitch_shift, mix_at,
    master_and_save_hifi, save_foley_160k,
)

ECLECTIC = CACHE / "stage4_eclectic"
V2 = CACHE / "v2_music"

def rebuild_crowd_murmur_gallery() -> None:
    print("\n=== C7-1: REBUILDING crowd_studio_murmur.mp3 (HUSHED VELVET-ROPE GALLERY SETTLE, ZERO VENT RUSH!) ===")
    dur = 3.2
    n = int(dur * SR)
    rng = np.random.default_rng(7709)
    # Silky hushed concert-hall stillness (warm 180-1150Hz room air, zero airy HVAC rush!)
    hall_air = sos_filter(sos_filter(rng.standard_normal((n, 2)), "lowpass", 1150.0, order=2), "highpass", 180.0, order=2)
    t_env = np.sin(np.linspace(0.0, math.pi, n)) ** 0.75
    buf = widen_natural_stereo(unit_rms(hall_air) * 0.24 * t_env[:, None], target_side_mid=0.38)

    # Organic seated gallery settles: muted wool/linen shifts + tiny quiet mahogany chair creak + soft felt rustle
    cloth1 = fade_edges(sos_filter(decode_stereo_float(USC / "heavy_cloth.flac", 0.52, 0.58), "bandpass", [280.0, 2100.0], order=2), 90.0, 180.0)
    cloth2 = fade_edges(sos_filter(decode_stereo_float(USC / "heavy_cloth.flac", 2.15, 0.62), "bandpass", [240.0, 1850.0], order=2), 110.0, 200.0)
    wood_settle = fade_edges(sos_filter(decode_stereo_float(USC / "wood_creaks.flac", 3.12, 0.34), "bandpass", [180.0, 1400.0], order=2), 35.0, 120.0)
    mix_at(buf, unit_rms(cloth1), 0.22, gain=0.42, pan=-0.38)
    mix_at(buf, unit_rms(wood_settle), 0.96, gain=0.26, pan=0.34)
    mix_at(buf, unit_rms(cloth2), 1.48, gain=0.40, pan=0.28)
    mix_at(buf, unit_rms(pitch_shift(cloth1, -2.0)), 2.24, gain=0.32, pan=-0.26)

    save_foley_160k("crowd_studio_murmur.mp3", buf, target_rms_db=-24.5, ceiling_db=-8.5, hp_hz=150.0, lp_hz=6800.0, fo_ms=260.0)

def rebuild_win_ceremony_02_anthem() -> None:
    print("\n=== C7-2: REBUILDING win_ceremony_02.mp3 (HARMONICALLY PURE MOZART ORCHESTRA + HARP + TIMPANI + CLAY CHIPS!) ===")
    dur = 2.65
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)

    # Pure single-key C-major Mozart Symphony Orchestra tutti opening (0.42s) + sparkling harp/strings — ZERO key clash, ZERO brass jazz clone!
    moz_tutti = fade_edges(
        sos_filter(decode_stereo_float(V2 / "kitchen_mozart_flute_harp_1.ogg", 0.42, 2.50), "bandpass", [65.0, 14200.0], order=2),
        14.0, 480.0,
    )
    timp1 = fade_edges(decode_stereo_float(CACHE / "timpani_1.wav", 0.0, 0.90), 2.0, 220.0)
    timp2 = fade_edges(pitch_shift(decode_stereo_float(CACHE / "timpani_4.wav", 0.0, 0.72), 5.0), 2.0, 180.0)
    chips_sweep = decode_stereo_float(REPO / "public" / "audio" / "sfx" / "chip_pot_sweep.mp3")
    chips_splash = decode_stereo_float(REPO / "public" / "audio" / "sfx" / "chip_splash.mp3")

    mix_at(buf, unit_rms(timp1), 0.000, gain=0.62, pan=-0.08)
    mix_at(buf, unit_rms(moz_tutti), 0.006, gain=0.92, pan=0.0)
    mix_at(buf, unit_rms(timp2), 0.280, gain=0.42, pan=0.10)
    mix_at(buf, unit_rms(chips_splash), 0.160, gain=0.34, pan=-0.20)
    mix_at(buf, unit_rms(chips_sweep), 0.460, gain=0.36, pan=0.20)

    master_and_save_hifi(
        buf, "win_ceremony_02.mp3",
        target_rms_db=-17.2, peak_ceiling_db=-3.4, fade_in_ms=2.0, fade_out_ms=420.0, hp_hz=48.0, lp_hz=14500.0, trim_lead=False,
    )

if __name__ == "__main__":
    rebuild_crowd_murmur_gallery()
    rebuild_win_ceremony_02_anthem()
