#!/usr/bin/env python3
"""
THE CLASSICS — North Star Batch 4:
Full-Bandwidth ESPN/WSOP Brass Broadcast Stingers, Universal Win/Loss/Push Ceremonies,
Keith-Strachan Layered Orchestral Tension Beds, Emotional Micro-Wins, and
Restrained Wimbledon/WSOP Studio Audience Reactions (`48 Hz - 15.5 kHz`, ZERO telephone filter!).
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import numpy as np
from scipy import signal

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_north_star_audio import (  # noqa: E402
    AMB_DIR,
    CACHE,
    CASINO,
    SFX_DIR,
    SR,
    USC,
    VCACHE,
    db_to_lin,
    decode_stereo_float,
    ensure_true_stereo,
    fade_edges,
    high_shelf_air,
    low_shelf_warmth,
    make_seamless_loop,
    mix_at,
    pan_stereo,
    pitch_shift,
    rms_dbfs,
    sos_filter,
    spectral_summary,
    transparent_limiter,
    trim_tight_onset,
    write_mp3_verified,
)


def add_parlor_hall(stereo: np.ndarray, wet: float = 0.22, decay_s: float = 0.55) -> np.ndarray:
    """Clean, natural early-reflection + lush short parlor hall bloom (no metallic comb ring)."""
    out = stereo.copy()
    # 6 prime-spaced early reflections for warm wood-paneled studio width
    taps = [
        (0.017, 0.24, -0.35),
        (0.029, 0.20, 0.42),
        (0.043, 0.16, -0.48),
        (0.067, 0.13, 0.36),
        (0.097, 0.10, -0.25),
        (0.139, 0.08, 0.28),
    ]
    tail_pad = int((decay_s + 0.18) * SR)
    padded = np.zeros((len(stereo) + tail_pad, 2), dtype=np.float64)
    padded[: len(stereo)] = out
    wet_buf = np.zeros_like(padded)
    # Warm damped reflections (180 Hz - 6.8 kHz natural room absorption)
    src_warm = sos_filter(stereo, "bandpass", [140.0, 6800.0], order=2)
    for dt, g, pan_t in taps:
        d = int(dt * SR)
        ang = (pan_t + 1.0) * 0.25 * math.pi
        wet_buf[d : d + len(src_warm), 0] += src_warm[:, 0] * g * math.cos(ang) * math.sqrt(2.0)
        wet_buf[d : d + len(src_warm), 1] += src_warm[:, 1] * g * math.sin(ang) * math.sqrt(2.0)
    # Gentle diffuse exponential tail via smooth cross-fed filtered noise-free taps
    for k in range(1, 7):
        dt = 0.16 + k * (decay_s / 7.5)
        g = 0.075 * math.exp(-k * 0.45)
        d = int(dt * SR)
        if d + len(src_warm) < len(wet_buf):
            wet_buf[d : d + len(src_warm), 0] += src_warm[:, 1] * g
            wet_buf[d : d + len(src_warm), 1] += src_warm[:, 0] * g
    return padded + wet * wet_buf


def build_batch4_all() -> None:
    print("=" * 78)
    print("  NORTH STAR BATCH 4: ESPN/WSOP BRASS STINGERS, TENSION BEDS & STUDIO CROWD")
    print("=" * 78)

    inst_cache: dict[str, np.ndarray] = {}

    def inst(name: str, semi: float = 0.0, max_s: float = 2.4, trim_thresh: float = 0.03) -> np.ndarray:
        if name not in inst_cache:
            raw = decode_stereo_float(CACHE / name, 0.0, 4.0)
            inst_cache[name] = trim_tight_onset(
                raw, pre_roll_ms=1.5, thresh_frac=trim_thresh, min_sec=0.12, max_sec=3.2, tail_pad_ms=140.0
            )
        x = pitch_shift(inst_cache[name], semi)
        if len(x) > int(max_s * SR):
            x = fade_edges(x[: int(max_s * SR)].copy(), fi_ms=1.0, fo_ms=min(140.0, max_s * 180.0))
        return x

    def inst_raw(name: str, start_s: float = 0.0, dur_s: float = 3.0, semi: float = 0.0) -> np.ndarray:
        key = f"raw:{name}:{start_s:.2f}:{dur_s:.2f}"
        if key not in inst_cache:
            inst_cache[key] = decode_stereo_float(CACHE / name, start_s, dur_s)
        x = inst_cache[key]
        return pitch_shift(x, semi) if abs(semi) > 0.01 else x.copy()

    def save_cue(
        dest_dir: Path,
        fname: str,
        buf: np.ndarray,
        target_rms_db: float = -18.0,
        ceiling_db: float = -2.9,
        hp_hz: float = 48.0,
        lp_hz: float = 15500.0,
        air_db: float = 1.8,
        warm_db: float = 0.8,
        hall_wet: float = 0.22,
        fi_ms: float = 2.0,
        fo_ms: float = 160.0,
        bitrate: int = 112,
        max_bytes: int = 64 * 1024,
        is_loop: bool = False,
    ) -> None:
        x = add_parlor_hall(buf, wet=hall_wet, decay_s=0.45) if hall_wet > 0.01 and not is_loop else buf.copy()
        x = sos_filter(x, "highpass", hp_hz, order=2)
        x = sos_filter(x, "lowpass", lp_hz, order=2)
        if abs(warm_db) > 0.05:
            x = low_shelf_warmth(x, 190.0, warm_db)
        if abs(air_db) > 0.05:
            x = high_shelf_air(x, 3600.0, air_db)
        x = ensure_true_stereo(x, delay_ms=4.8, mix=0.22)
        if not is_loop:
            x = fade_edges(x, fi_ms=fi_ms, fo_ms=fo_ms)
            # Trim excess silent tail past -58 dB
            abs_m = np.max(np.abs(x), axis=1)
            pk = float(np.max(abs_m)) + 1e-12
            nz = np.where(abs_m >= pk * 0.0025)[0]
            if len(nz) > 0:
                end_i = min(len(x), int(nz[-1]) + int(0.09 * SR))
                x = fade_edges(x[:end_i].copy(), fi_ms=fi_ms, fo_ms=min(fo_ms, 95.0))
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(target_rms_db) / cur
        x = transparent_limiter(x, ceiling_db=ceiling_db)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, dec_pk = write_mp3_verified(dest_dir / fname, x, start_br=bitrate, max_bytes=max_bytes, max_decoded_peak_db=-2.4)
        dec = decode_stereo_float(dest_dir / fname)
        r95, h3, h6 = spectral_summary(dec)
        print(
            f"  [NS-B4] {fname:32s}: {len(dec)/SR:5.2f}s | {sz/1024:5.1f}KB | "
            f"rms={rms_dbfs(dec):5.1f} | pk={dec_pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}%"
        )

    def render_layers(dur_s: float, layers: list[tuple[str, float, float, float, float, float]]) -> np.ndarray:
        """Each layer: (wav_name, semitones, start_sec, max_dur_sec, gain, pan)."""
        buf = np.zeros((int(dur_s * SR), 2), dtype=np.float64)
        for nm, semi, t0, md, g, pn in layers:
            mix_at(buf, inst(nm, semi, max_s=md), t0, gain=g, pan=pn)
        return buf

    # Load a few crisp physical sweeteners (chip collide, card snap, coin)
    chip_col = trim_tight_onset(decode_stereo_float(CASINO / "chips-collide-1.ogg", 0.0, 0.25), 0.8, 0.10, 0.05, 0.16, 25.0)
    chip_stk = trim_tight_onset(decode_stereo_float(CASINO / "chips-stack-2.ogg", 0.0, 0.30), 0.8, 0.10, 0.05, 0.20, 25.0)
    card_plc = trim_tight_onset(decode_stereo_float(CASINO / "card-place-1.ogg", 0.0, 0.25), 0.6, 0.14, 0.04, 0.14, 22.0)
    coin_ring = trim_tight_onset(decode_stereo_float(CACHE / "english_coins.ogg", 1.56, 0.45), 1.0, 0.08, 0.08, 0.28, 35.0)

    # =========================================================================
    # 1. ESPN / WSOP BROADCAST PUNCTUATION STINGERS (Q6 — 3 NEW HERO ASSETS!)
    # =========================================================================
    print("\n--- [1/5] ESPN / WSOP BROADCAST PUNCTUATION STINGERS (Q6) ---")
    # tv_splitscreen_slam.mp3 (05 All-In Showdown Slam! <3ms timpani + brass fifth + chip burst!)
    slam = render_layers(1.65, [
        ("timpani_1.wav", 0.0, 0.000, 1.30, 1.00, 0.00),
        ("timpani_3.wav", -2.0, 0.002, 1.10, 0.72, -0.18),
        ("horn_mute_F2.wav", 2.0, 0.000, 1.35, 0.90, -0.22),    # G2 massive low brass weight
        ("horn_mute_C3.wav", 2.0, 0.004, 1.35, 0.86, 0.20),     # D3 fifth
        ("tpt_straight_G3.wav", 0.0, 0.004, 1.25, 0.82, -0.16), # G3 heroic ESPN lead
        ("tpt_straight_D4.wav", 0.0, 0.008, 1.25, 0.76, 0.18),  # D4 open fifth gleam
        ("cello_spic_A2.wav", -2.0, 0.000, 0.45, 0.65, -0.10),  # sharp bowed grit on hit!
        ("tpt_straight_D4.wav", 5.0, 0.145, 1.15, 0.62, 0.24),  # G4 dramatic upper brass punch!
        ("timpani_2.wav", 0.0, 0.142, 0.95, 0.68, 0.14),
        ("bell_tree_1.wav", 0.0, 0.080, 1.10, 0.28, -0.28),     # broadcast sheen
    ])
    mix_at(slam, chip_stk, 0.012, gain=0.45, pan=0.22)
    mix_at(slam, chip_col, 0.155, gain=0.36, pan=-0.24)
    save_cue(SFX_DIR, "tv_splitscreen_slam.mp3", slam, target_rms_db=-16.8, ceiling_db=-2.7, air_db=2.2, warm_db=1.6, hall_wet=0.26, max_bytes=42 * 1024)

    # tv_match_point_crest.mp3 (06 Old Maid Final-2 & Match Point!)
    crest = render_layers(1.85, [
        ("timpani_3.wav", 0.0, 0.000, 0.45, 0.72, -0.15),
        ("timpani_2.wav", 0.0, 0.135, 0.50, 0.84, 0.15),
        ("timpani_1.wav", 0.0, 0.265, 1.35, 1.00, 0.00),
        ("horn_mute_D3.wav", 0.0, 0.265, 1.35, 0.88, -0.20),
        ("tpt_straight_G3.wav", 2.0, 0.268, 1.30, 0.80, 0.18),  # A3
        ("tpt_straight_D4.wav", 0.0, 0.272, 1.30, 0.82, -0.14), # D4
        ("violin_arco_A4.wav", 0.0, 0.265, 1.35, 0.62, 0.26),   # gleaming sports strings
        ("tbell_G4.wav", -5.0, 0.275, 1.35, 0.46, 0.08),        # D4 championship bell!
        ("bell_tree_1.wav", 2.0, 0.320, 1.10, 0.26, -0.24),
    ])
    save_cue(SFX_DIR, "tv_match_point_crest.mp3", crest, target_rms_db=-17.0, ceiling_db=-2.8, air_db=2.2, warm_db=1.4, hall_wet=0.28, max_bytes=46 * 1024)

    # tv_ask_sting.mp3 (07 Go Fish "DO YOU HAVE ANY 8s?" snappy broadcast stab!)
    ask = render_layers(0.62, [
        ("cello_pizz_C3.wav", 2.0, 0.000, 0.35, 0.80, -0.16),
        ("tpt_harmon_D4.wav", 0.0, 0.006, 0.24, 0.72, 0.14),
        ("marimba_G4.wav", 0.0, 0.085, 0.38, 0.80, -0.10),
        ("tpt_harmon_F4.wav", 2.0, 0.095, 0.42, 0.78, 0.18),    # cheeky rising G4 question stab!
        ("glock_G5.wav", 0.0, 0.100, 0.38, 0.38, 0.22),
    ])
    mix_at(ask, card_plc, 0.000, gain=0.52, pan=-0.12)
    save_cue(SFX_DIR, "tv_ask_sting.mp3", ask, target_rms_db=-18.0, ceiling_db=-3.0, air_db=2.2, hall_wet=0.18, max_bytes=20 * 1024)

    # =========================================================================
    # 2. UNIVERSAL UNMISTAKABLE WIN / LOSS / PUSH & BIG FANFARES (ALL 8 GAMES!)
    # =========================================================================
    print("\n--- [2/5] UNIVERSAL WIN / LOSS / PUSH & BIG FANFARES ---")
    # win_ceremony.mp3 (Warm triumphant full-orchestra concert cadence — unmistakable WIN!)
    win_c = render_layers(2.55, [
        ("timpani_3.wav", 0.0, 0.000, 0.55, 0.76, -0.12),
        ("harp_D4.wav", -2.0, 0.000, 1.00, 0.65, -0.28),       # C4
        ("harp_F4.wav", 2.0, 0.055, 1.00, 0.68, -0.12),        # G4
        ("harp_C5.wav", 0.0, 0.110, 1.20, 0.72, 0.12),         # C5
        ("harp_E5.wav", 0.0, 0.165, 1.40, 0.78, 0.28),         # E5
        ("timpani_1.wav", 0.0, 0.200, 1.40, 0.90, 0.00),
        ("upiano_016.wav", 0.0, 0.200, 1.90, 0.74, -0.14),
        ("upiano_028.wav", 0.0, 0.210, 1.90, 0.78, 0.14),
        ("horn_mute_C3.wav", 0.0, 0.205, 1.75, 0.82, -0.20),
        ("tpt_straight_G3.wav", 0.0, 0.210, 1.65, 0.76, 0.18),
        ("tpt_straight_D4.wav", -2.0, 0.215, 1.75, 0.80, -0.10), # C4 bright lead!
        ("tpt_straight_D4.wav", 2.0, 0.440, 1.70, 0.82, 0.12),   # E4 triumphant top cadence!
        ("violin_arco_A4.wav", 3.0, 0.435, 1.75, 0.68, 0.25),    # C5 glowing strings!
        ("tbell_C4.wav", 0.0, 0.440, 1.85, 0.50, -0.08),
        ("bell_tree_1.wav", 0.0, 0.420, 1.50, 0.34, 0.24),
    ])
    save_cue(SFX_DIR, "win_ceremony.mp3", win_c, target_rms_db=-17.2, ceiling_db=-2.8, air_db=2.2, warm_db=1.4, hall_wet=0.30, max_bytes=62 * 1024)

    # hand_loss_cadence.mp3 (Dramatic, sympathetic, unmistakable descending minor LOSS!)
    loss_c = render_layers(1.75, [
        ("cello_arco_B3.wav", -4.0, 0.000, 0.65, 0.84, -0.18),   # G3
        ("horn_mute_D4.wav", -7.0, 0.010, 0.60, 0.72, 0.18),     # G3 muted horn
        ("upiano_024.wav", -2.0, 0.005, 0.70, 0.66, -0.10),
        ("cello_arco_B3.wav", -6.0, 0.320, 0.65, 0.84, -0.16),   # F3
        ("horn_mute_D3.wav", 3.0, 0.330, 0.62, 0.74, 0.16),      # F3
        ("cello_arco_B3.wav", -8.0, 0.640, 0.95, 0.92, -0.14),   # Eb3 minor third heartbreak!
        ("cello_arco_A2.wav", 3.0, 0.640, 1.05, 0.88, 0.12),     # C3 deep bass anchor
        ("horn_mute_C3.wav", 0.0, 0.650, 1.00, 0.78, 0.20),      # C3 dark velvet resolve
        ("upiano_012.wav", 0.0, 0.645, 1.05, 0.72, -0.08),       # deep low piano chord
        ("timpani_4.wav", -2.0, 0.645, 0.85, 0.66, 0.00),        # solemn final thud
    ])
    save_cue(SFX_DIR, "hand_loss_cadence.mp3", loss_c, target_rms_db=-18.0, ceiling_db=-3.0, air_db=1.4, warm_db=1.8, hall_wet=0.28, max_bytes=44 * 1024)

    # hand_push_cadence.mp3 (NEW — Poised neutral open-fifth split/tie cadence! Clearly != WIN and != LOSS)
    push_c = render_layers(1.15, [
        ("cello_pizz_C3.wav", 2.0, 0.000, 0.55, 0.74, -0.18),    # D3
        ("upiano_024.wav", 0.0, 0.000, 0.70, 0.74, 0.10),
        ("marimba_G4.wav", 2.0, 0.140, 0.65, 0.72, -0.14),       # A4 neutral fifth
        ("horn_mute_D3.wav", 0.0, 0.145, 0.85, 0.68, 0.18),      # warm poised open fifth
        ("harp_A4.wav", 0.0, 0.150, 0.88, 0.64, -0.08),
    ])
    save_cue(SFX_DIR, "hand_push_cadence.mp3", push_c, target_rms_db=-18.4, ceiling_db=-3.2, air_db=1.8, hall_wet=0.24, max_bytes=30 * 1024)

    # blackjack_natural_21.mp3 (VIP Monte Carlo 21 Jackpot Fanfare!)
    bj21 = render_layers(2.25, [
        ("harp_F4.wav", 2.0, 0.000, 0.90, 0.72, -0.28),          # G4
        ("harp_B5.wav", -12.0, 0.050, 0.95, 0.74, -0.10),        # B4
        ("harp_D6.wav", -12.0, 0.100, 1.05, 0.76, 0.14),         # D5
        ("harp_A6.wav", -14.0, 0.150, 1.25, 0.80, 0.28),         # G5
        ("timpani_1.wav", 2.0, 0.150, 1.25, 0.84, 0.00),
        ("tpt_straight_G3.wav", 0.0, 0.155, 1.55, 0.84, -0.18),
        ("tpt_straight_D4.wav", 0.0, 0.160, 1.55, 0.84, 0.16),
        ("tpt_straight_D4.wav", 5.0, 0.340, 1.50, 0.88, 0.08),   # blazing G4 high trumpet!
        ("glock_G5.wav", 0.0, 0.340, 1.40, 0.62, 0.26),
        ("bell_tree_1.wav", 2.0, 0.120, 1.45, 0.44, -0.22),
        ("tbell_G4.wav", 0.0, 0.345, 1.65, 0.56, -0.10),
    ])
    mix_at(bj21, chip_stk, 0.160, gain=0.42, pan=-0.25)
    mix_at(bj21, coin_ring, 0.360, gain=0.34, pan=0.25)
    save_cue(SFX_DIR, "blackjack_natural_21.mp3", bj21, target_rms_db=-16.8, ceiling_db=-2.8, air_db=2.4, warm_db=1.2, hall_wet=0.28, max_bytes=56 * 1024)

    # blackjack_dealer_bust.mp3 (Upbeat joyful parlor brass & marimba bounce!)
    bjb = render_layers(1.45, [
        ("marimba_C4.wav", 7.0, 0.000, 0.45, 0.78, -0.20),
        ("marimba_B4.wav", 0.0, 0.090, 0.55, 0.82, 0.12),
        ("tpt_harmon_D4.wav", 0.0, 0.180, 0.95, 0.80, -0.14),
        ("horn_mute_D3.wav", 5.0, 0.185, 0.95, 0.76, 0.18),
        ("harp_E5.wav", 3.0, 0.195, 1.05, 0.72, 0.24),
        ("glock_G5.wav", 0.0, 0.205, 0.95, 0.52, -0.18),
    ])
    mix_at(bjb, chip_col, 0.015, gain=0.45, pan=0.22)
    save_cue(SFX_DIR, "blackjack_dealer_bust.mp3", bjb, target_rms_db=-17.6, ceiling_db=-2.9, air_db=2.2, hall_wet=0.24, max_bytes=38 * 1024)

    # gin_win_fanfare.mp3 (Kills the wimpy 1s calendar chime! Lush chamber brass + harp + piano triumph!)
    gin_w = render_layers(2.05, [
        ("harp_D4.wav", 0.0, 0.000, 0.95, 0.70, -0.25),
        ("harp_A4.wav", 0.0, 0.055, 1.05, 0.74, -0.05),
        ("harp_E5.wav", -2.0, 0.110, 1.15, 0.78, 0.16),         # D5
        ("upiano_024.wav", 2.0, 0.165, 1.50, 0.76, -0.12),
        ("tpt_straight_D4.wav", 0.0, 0.170, 1.45, 0.82, 0.14),
        ("horn_mute_D3.wav", 0.0, 0.170, 1.50, 0.80, -0.18),
        ("violin_arco_A4.wav", 5.0, 0.340, 1.45, 0.68, 0.22),   # D5 strings soar!
        ("glock_G5.wav", -5.0, 0.345, 1.35, 0.56, -0.20),
        ("bell_tree_1.wav", 0.0, 0.300, 1.25, 0.34, 0.26),
    ])
    save_cue(SFX_DIR, "gin_win_fanfare.mp3", gin_w, target_rms_db=-17.4, ceiling_db=-2.8, air_db=2.2, warm_db=1.2, hall_wet=0.28, max_bytes=52 * 1024)

    # cap_fanfare.mp3 (Grand tournament championship sweep!)
    cap_f = render_layers(1.95, [
        ("timpani_2.wav", 0.0, 0.000, 0.45, 0.76, -0.16),
        ("timpani_1.wav", 0.0, 0.150, 1.35, 0.92, 0.00),
        ("horn_mute_C3.wav", 0.0, 0.155, 1.45, 0.84, -0.20),
        ("tpt_straight_G3.wav", 0.0, 0.160, 1.40, 0.82, 0.18),
        ("tpt_straight_D4.wav", -2.0, 0.165, 1.45, 0.84, -0.12),
        ("tpt_straight_D4.wav", 5.0, 0.380, 1.35, 0.84, 0.16),
        ("tbell_C4.wav", 0.0, 0.385, 1.45, 0.54, 0.00),
        ("bell_tree_1.wav", 0.0, 0.350, 1.20, 0.36, -0.24),
    ])
    save_cue(SFX_DIR, "cap_fanfare.mp3", cap_f, target_rms_db=-17.2, ceiling_db=-2.8, air_db=2.2, warm_db=1.2, hall_wet=0.28, max_bytes=50 * 1024)

    # hook_win.mp3 / hook_call.mp3 / hook_miss.mp3
    hwin = render_layers(1.25, [
        ("harp_F4.wav", 0.0, 0.000, 0.85, 0.72, -0.20),
        ("harp_C5.wav", 0.0, 0.075, 0.95, 0.78, 0.18),
        ("horn_mute_D4.wav", -2.0, 0.140, 0.88, 0.72, -0.10),
        ("glock_C5.wav", 5.0, 0.150, 0.90, 0.56, 0.22),
    ])
    save_cue(SFX_DIR, "hook_win.mp3", hwin, target_rms_db=-18.0, ceiling_db=-3.0, air_db=2.0, hall_wet=0.24, max_bytes=32 * 1024)

    hcall = render_layers(0.68, [
        ("harp_A4.wav", 0.0, 0.000, 0.55, 0.76, -0.16),
        ("upiano_028.wav", 0.0, 0.070, 0.55, 0.72, 0.16),
    ])
    save_cue(SFX_DIR, "hook_call.mp3", hcall, target_rms_db=-18.8, ceiling_db=-3.4, air_db=1.8, hall_wet=0.20, max_bytes=20 * 1024)

    hmiss = trim_tight_onset(render_layers(0.74, [
        ("cello_pizz_B3.wav", -4.0, 0.000, 0.40, 0.80, -0.14),
        ("bsn_stac_C3.wav", -3.0, 0.120, 0.45, 0.78, 0.14),
        ("cello_pizz_A2.wav", 0.0, 0.210, 0.45, 0.74, -0.06),
    ]), pre_roll_ms=1.0, thresh_frac=0.15, min_sec=0.35, max_sec=0.74, tail_pad_ms=80.0)
    save_cue(SFX_DIR, "hook_miss.mp3", hmiss, target_rms_db=-18.6, ceiling_db=-3.4, air_db=1.4, hall_wet=0.20, max_bytes=22 * 1024)

    # =========================================================================
    # 3. KEITH STRACHAN LAYERED VERTICAL TENSION BEDS & HEARTBEAT (Q5 — KILLS BUG-NS-AUDIO-R2!)
    # =========================================================================
    print("\n--- [3/5] LAYERED ORCHESTRAL TENSION BEDS & BIOMETRIC HEARTBEAT (Q5) ---")
    # Build smooth looping dark bowed string tension drone (cello A2 + viola A3 + high violin shimmer)
    c_bow = inst_raw("cello_arco_A2.wav", 0.35, 2.2)
    v_bow = inst_raw("viola_arco_A3.wav", 0.35, 2.2)
    vn_bow = inst_raw("violin_arco_A4.wav", 0.35, 2.2)
    hn_low = inst_raw("horn_mute_F2.wav", 0.25, 1.9)
    tp_hm = inst_raw("tpt_harmon_C3.wav", 0.20, 1.8)

    def pad_loop(src: np.ndarray, sec: float) -> np.ndarray:
        return make_seamless_loop(src, target_sec=sec, xfade_sec=0.65)[: int(sec * SR)]

    # 3a. tension_pulse.mp3 (14.0s seamless Strachan-inspired orchestral suspense bed!)
    tp_sec = 14.0
    tp_n = int(tp_sec * SR)
    tp_buf = np.zeros((tp_n, 2), dtype=np.float64)
    # Taut dark orchestral string pedal (A2 cello + minor-2nd Bb3 tension viola + glassy E5 violin harmonic!)
    tp_buf += 0.46 * pan_stereo(pad_loop(c_bow, tp_sec), -0.22)
    tp_buf += 0.28 * pan_stereo(pad_loop(pitch_shift(v_bow, 1.0), tp_sec), 0.24)  # spine-tingling A/Bb tension!
    tp_buf += 0.16 * pan_stereo(sos_filter(pad_loop(pitch_shift(vn_bow, 7.0), tp_sec), "highpass", 600.0), 0.18)
    # Slow breathing intensity swell across 14s
    t_ax = np.linspace(0.0, tp_sec, tp_n)
    tp_buf *= (0.78 + 0.22 * np.sin(2.0 * math.pi * t_ax / 7.0))[:, None]
    # Rhythmic heartbeat timpani + nervous pizzicato pulse at 60 BPM (1.0s beat, 14 exact beats!)
    t_hit1 = inst("timpani_1.wav", -2.0, max_s=0.65)
    t_hit2 = inst("timpani_4.wav", -1.0, max_s=0.45)
    pz_hit = inst("cello_spic_A2.wav", 0.0, max_s=0.25)
    clk_tk = inst("wood_clave_1.wav", -2.0, max_s=0.07)
    for beat in range(14):
        bt = beat * 1.0
        mix_at(tp_buf, t_hit1, bt, gain=0.68, pan=-0.06)
        mix_at(tp_buf, t_hit2, bt + 0.22, gain=0.38, pan=0.06)
        mix_at(tp_buf, pz_hit, bt + 0.50, gain=0.26, pan=-0.26 if beat % 2 == 0 else 0.26)
        mix_at(tp_buf, clk_tk, bt + 0.50, gain=0.14, pan=0.32 if beat % 2 == 0 else -0.32)
        if beat % 4 == 0:
            mix_at(tp_buf, inst("horn_mute_C3.wav", -3.0, max_s=1.8), bt, gain=0.34, pan=0.18)
    save_cue(AMB_DIR, "tension_pulse.mp3", tp_buf, target_rms_db=-20.5, ceiling_db=-3.8, hp_hz=45.0, lp_hz=12500.0, air_db=1.8, warm_db=1.2, hall_wet=0.0, bitrate=96, max_bytes=185 * 1024, is_loop=True)

    def palindrome_drone(name: str, start_s: float, core_s: float, semi: float, target_sec: float) -> np.ndarray:
        """Creates a silky, truly continuous bowed-string/horn drone with ZERO periodic bow-attack thumps
        by palindrome-blending only the steady-state sustain core with equal-power overlap."""
        raw = inst_raw(name, start_s, core_s, semi=semi)
        # Level-stabilize the sustain core gently so there's zero rhythmic swell
        mono_sq = np.mean(raw * raw, axis=1)
        w = max(64, int(0.18 * SR))
        k = np.hanning(w)
        k /= np.sum(k)
        env = np.sqrt(np.maximum(signal.fftconvolve(mono_sq, k, mode="same"), 1e-10))
        raw = raw * np.clip(float(np.median(env)) / env, 0.55, 1.65)[:, None]
        xf = min(int(0.32 * SR), len(raw) // 3)
        fwd = raw.copy()
        rev = raw[::-1].copy()
        # Stitch fwd -> rev with smooth equal-power crossfade
        t = np.linspace(0.0, 0.5 * math.pi, xf)[:, None]
        mid_xf = fwd[-xf:] * np.cos(t) + rev[:xf] * np.sin(t)
        pal = np.concatenate([fwd[:-xf], mid_xf, rev[xf:]], axis=0)
        return make_seamless_loop(pal, target_sec=target_sec, xfade_sec=min(0.45, len(pal) / SR / 4.0))[: int(target_sec * SR)]

    # 3b. poker_all_in_runout.mp3 (7.2s TRUE EVOLVING 4-BAR BROADCAST ORCHESTRAL CRESCENDO — ZERO 0.9s LOOP!)
    #     Bar 1 (0.0-1.8s): Dark G2 cello/horn lock + deep timpani anchor + low piano octave
    #     Bar 2 (1.8-3.6s): Semitone Phrygian tension climb (Ab3 viola + muted horn/trumpet swell)
    #     Bar 3 (3.6-5.4s): Turn escalation (high violin D5->Eb5 shimmer + real bdrum_rub2 orchestral roll!)
    #     Bar 4 (5.4-7.2s): Full WSOP River Climax brass+strings crescendo + accelerating timpani crest!
    ai_sec = 7.2
    ai_n = int(ai_sec * SR)
    ai_buf = np.zeros((ai_n, 2), dtype=np.float64)
    t_ai = np.linspace(0.0, ai_sec, ai_n)

    # Continuous zero-pulse deep G2 cello & French horn foundation swelling smoothly over 7.2s
    c_g2 = pan_stereo(palindrome_drone("cello_arco_A2.wav", 0.55, 1.35, -2.0, ai_sec), -0.22)
    h_g2 = pan_stereo(palindrome_drone("horn_mute_F2.wav", 0.45, 1.15, 2.0, ai_sec), 0.20)
    # Smooth macro crescendo envelope (0.48 -> 1.15 over full 7.2s, zero periodic pulsing!)
    base_env = 0.48 + 0.67 * ((t_ai / ai_sec) ** 1.35)
    ai_buf += (0.58 * c_g2 + 0.44 * h_g2) * base_env[:, None]

    # Bar 2-4 (1.6..7.2s): Rising Ab3 tense viola pedal fading in smoothly (Phrygian tension!)
    va_ab = pan_stereo(palindrome_drone("viola_arco_A3.wav", 0.55, 1.35, -1.0, ai_sec), -0.26)
    bar2_env = np.clip((t_ai - 1.45) / 2.2, 0.0, 1.0) ** 1.4
    ai_buf += 0.34 * va_ab * bar2_env[:, None]

    # Bar 3-4 (3.2..7.2s): Soaring high violin tension harmonic climbing D5 -> Eb5 into River climax!
    vn_d5 = pan_stereo(palindrome_drone("violin_arco_A4.wav", 0.55, 1.35, 5.0, ai_sec), 0.28)
    vn_eb5 = pan_stereo(palindrome_drone("violin_arco_A4.wav", 0.55, 1.35, 6.0, ai_sec), -0.18)
    bar3_env = np.clip((t_ai - 3.0) / 1.8, 0.0, 1.0) * np.clip(1.0 - (t_ai - 5.2) / 1.4, 0.25, 1.0)
    bar4_env = np.clip((t_ai - 4.7) / 1.8, 0.0, 1.0) ** 1.2
    ai_buf += (0.24 * vn_d5 * bar3_env[:, None]) + (0.30 * vn_eb5 * bar4_env[:, None])

    # Evolving acoustic piano, muted brass & soaring straight brass narrative moments (NOT repeated hits!)
    mix_at(ai_buf, inst("timpani_1.wav", -2.0, max_s=1.4), 0.00, gain=0.72, pan=0.0)
    mix_at(ai_buf, inst("upiano_012.wav", -2.0, max_s=2.4), 0.05, gain=0.46, pan=-0.16)
    mix_at(ai_buf, inst("cello_pizz_A2.wav", -2.0, max_s=0.6), 0.95, gain=0.38, pan=0.22)
    mix_at(ai_buf, inst("cello_pizz_A2.wav", -1.0, max_s=0.6), 1.85, gain=0.44, pan=-0.22)
    mix_at(ai_buf, inst("horn_mute_D3.wav", 0.0, max_s=2.4), 1.85, gain=0.52, pan=0.18)
    mix_at(ai_buf, fade_edges(inst("tpt_harmon_D4.wav", 0.0, max_s=2.0), fi_ms=260.0, fo_ms=320.0), 2.35, gain=0.42, pan=-0.16)
    mix_at(ai_buf, inst("timpani_2.wav", -2.0, max_s=1.1), 3.40, gain=0.66, pan=-0.10)
    mix_at(ai_buf, inst("horn_mute_C3.wav", 2.0, max_s=2.6), 3.60, gain=0.58, pan=-0.20)
    mix_at(ai_buf, fade_edges(inst("tpt_harmon_F4.wav", -1.0, max_s=2.2), fi_ms=240.0, fo_ms=280.0), 3.95, gain=0.46, pan=0.22)

    # Real orchestral bass-drum swell roll (`bdrum_rub2.wav`) tucked cleanly beneath brass & strings (NOT swallowing Bar 4!)
    broll = fade_edges(sos_filter(inst_raw("bdrum_rub2.wav", 0.10, 3.0), "bandpass", [52.0, 2400.0], order=2), fi_ms=550.0, fo_ms=320.0)
    broll /= float(np.sqrt(np.mean(broll * broll)) + 1e-12)
    mix_at(ai_buf, broll, 4.10, gain=0.042, pan=0.0)

    # Bar 4 (5.0..7.2s): Blazing ESPN/WSOP brass + soaring strings crescendo + accelerating timpani + bell-tree!
    mix_at(ai_buf, fade_edges(inst("horn_mute_D3.wav", 0.0, max_s=2.1), fi_ms=220.0, fo_ms=220.0), 5.00, gain=1.05, pan=-0.22)
    mix_at(ai_buf, fade_edges(inst("tpt_straight_G3.wav", 0.0, max_s=2.05), fi_ms=220.0, fo_ms=220.0), 5.08, gain=1.22, pan=-0.16)
    mix_at(ai_buf, fade_edges(inst("tpt_straight_D4.wav", 0.0, max_s=1.95), fi_ms=240.0, fo_ms=220.0), 5.22, gain=1.18, pan=0.18)
    mix_at(ai_buf, fade_edges(inst("tpt_straight_D4.wav", 5.0, max_s=1.55), fi_ms=260.0, fo_ms=200.0), 5.65, gain=0.92, pan=0.22)
    mix_at(ai_buf, inst("bell_tree_1.wav", 0.0, max_s=1.65), 5.45, gain=0.58, pan=-0.24)
    for dt_c, g_c, semi_c in [(5.20, 0.54, -2.0), (5.85, 0.62, -1.0), (6.32, 0.70, 0.0), (6.68, 0.78, 0.0), (6.94, 0.88, 2.0)]:
        mix_at(ai_buf, inst("timpani_1.wav", semi_c, max_s=0.55), dt_c, gain=g_c, pan=0.0)

    ai_buf = fade_edges(ai_buf, fi_ms=90.0, fo_ms=180.0)
    save_cue(SFX_DIR, "poker_all_in_runout.mp3", ai_buf, target_rms_db=-19.0, ceiling_db=-3.2, hp_hz=50.0, lp_hz=15000.0, air_db=2.4, warm_db=0.6, hall_wet=0.24, bitrate=96, max_bytes=98 * 1024, is_loop=True)

    # 3c. poker_river_sweat.mp3 (6.0s evolving 3-bar River tension — palindrome continuous strings, ZERO 1s loop!)
    rv_sec = 6.0
    rv_n = int(rv_sec * SR)
    t_rv = np.linspace(0.0, rv_sec, rv_n)
    rv_buf = np.zeros((rv_n, 2), dtype=np.float64)
    rv_env = 0.55 + 0.55 * ((t_rv / rv_sec) ** 1.25)
    rv_buf += (0.48 * pan_stereo(palindrome_drone("viola_arco_A3.wav", 0.55, 1.35, 0.0, rv_sec), -0.22)
               + 0.30 * pan_stereo(palindrome_drone("violin_arco_A4.wav", 0.55, 1.35, 6.0, rv_sec), 0.24)
               + 0.36 * pan_stereo(palindrome_drone("cello_arco_A2.wav", 0.55, 1.35, 0.0, rv_sec), 0.14)) * rv_env[:, None]
    # Organic evolving pizzicato bass & muted horn narrative (not mechanical clock ticks!)
    for dt_p, semi_p, pan_p, g_p in [
        (0.00, 0.0, -0.22, 0.44), (0.85, 1.0, 0.22, 0.40), (1.65, 0.0, -0.20, 0.46),
        (2.40, 3.0, 0.20, 0.48), (3.10, 1.0, -0.24, 0.50), (3.75, 0.0, 0.24, 0.52),
        (4.35, 6.0, -0.18, 0.54), (4.90, 5.0, 0.18, 0.58), (5.38, 6.0, 0.0, 0.62),
    ]:
        mix_at(rv_buf, inst("cello_pizz_A2.wav", semi_p, max_s=0.45), dt_p, gain=g_p, pan=pan_p)
    mix_at(rv_buf, fade_edges(inst("horn_mute_D3.wav", 0.0, max_s=2.4), fi_ms=300.0, fo_ms=340.0), 1.60, gain=0.44, pan=-0.16)
    mix_at(rv_buf, fade_edges(inst("tpt_harmon_D4.wav", 1.0, max_s=2.2), fi_ms=260.0, fo_ms=260.0), 3.65, gain=0.44, pan=0.20)
    mix_at(rv_buf, inst("timpani_4.wav", -2.0, max_s=0.8), 0.00, gain=0.56, pan=0.0)
    mix_at(rv_buf, inst("timpani_3.wav", -1.0, max_s=0.8), 3.10, gain=0.60, pan=0.0)
    mix_at(rv_buf, inst("timpani_1.wav", 0.0, max_s=0.9), 5.38, gain=0.70, pan=0.0)
    rv_buf = fade_edges(rv_buf, fi_ms=80.0, fo_ms=160.0)
    save_cue(SFX_DIR, "poker_river_sweat.mp3", rv_buf, target_rms_db=-19.6, ceiling_db=-3.4, hp_hz=48.0, lp_hz=14000.0, air_db=2.0, hall_wet=0.20, bitrate=96, max_bytes=84 * 1024, is_loop=True)

    # 3d. blackjack_dealer_peek_suspense.mp3 (3.0s Vegas dealer hole-card peek!)
    pk_buf = render_layers(3.0, [
        ("cello_arco_A2.wav", 0.0, 0.000, 2.6, 0.70, -0.20),
        ("viola_arco_A3.wav", 1.0, 0.080, 2.5, 0.56, 0.22),
        ("tpt_harmon_D4.wav", 1.0, 0.450, 2.1, 0.50, 0.16),
        ("timpani_3.wav", -2.0, 0.000, 0.8, 0.68, 0.00),
        ("timpani_3.wav", -2.0, 0.850, 0.8, 0.72, 0.00),
        ("timpani_1.wav", -1.0, 1.650, 1.0, 0.82, 0.00),
        ("violin_arco_A4.wav", 6.0, 1.200, 1.5, 0.48, -0.24),
    ])
    save_cue(SFX_DIR, "blackjack_dealer_peek_suspense.mp3", pk_buf, target_rms_db=-19.2, ceiling_db=-3.4, air_db=2.0, hall_wet=0.22, max_bytes=48 * 1024)

    # 3e. poker_staredown_heartbeat.mp3 (1.05s organic studio lub-DUB for 72..145 BPM discrete scheduler!)
    hb = np.zeros((int(1.05 * SR), 2), dtype=np.float64)
    bd1 = sos_filter(inst("bdrum_rub1.wav", -3.0, max_s=0.35), "bandpass", [46.0, 1800.0])
    bd2 = sos_filter(inst("timpani_4.wav", -4.0, max_s=0.30), "bandpass", [50.0, 2200.0])
    mix_at(hb, bd1, 0.000, gain=1.00, pan=-0.04)
    mix_at(hb, bd2, 0.004, gain=0.52, pan=0.04)
    mix_at(hb, pitch_shift(bd1, 2.2), 0.215, gain=0.72, pan=0.04)
    mix_at(hb, pitch_shift(bd2, 2.0), 0.220, gain=0.40, pan=-0.04)
    save_cue(SFX_DIR, "poker_staredown_heartbeat.mp3", hb, target_rms_db=-18.5, ceiling_db=-3.2, hp_hz=44.0, lp_hz=5500.0, air_db=0.0, warm_db=2.2, hall_wet=0.14, max_bytes=22 * 1024)

    # =========================================================================
    # 4. GAME-SPECIFIC EMOTIONAL MICRO-WINS & SHOCK STINGERS (14 FULL-BANDWIDTH CUES)
    # =========================================================================
    print("\n--- [4/5] GAME-SPECIFIC MICRO-WINS & SHOCK STINGERS ---")
    save_cue(SFX_DIR, "go_fish_book_flourish.mp3", render_layers(1.35, [
        ("harp_D4.wav", 0.0, 0.000, 0.80, 0.72, -0.24),
        ("harp_A4.wav", 0.0, 0.065, 0.85, 0.76, -0.06),
        ("flute_stac_A3.wav", 5.0, 0.130, 0.65, 0.68, 0.18),
        ("marimba_F5.wav", -3.0, 0.140, 0.80, 0.78, -0.14),
        ("glock_G5.wav", -5.0, 0.200, 0.90, 0.66, 0.22),
        ("bell_tree_1.wav", 0.0, 0.180, 0.95, 0.34, 0.12),
    ]), target_rms_db=-18.0, air_db=2.2, max_bytes=34 * 1024)

    save_cue(SFX_DIR, "old_maid_pair_lift.mp3", render_layers(0.95, [
        ("harp_A4.wav", 0.0, 0.000, 0.65, 0.76, -0.18),
        ("harp_E5.wav", 0.0, 0.085, 0.75, 0.82, 0.18),
        ("glock_G5.wav", 2.0, 0.130, 0.72, 0.56, 0.12),
        ("marimba_B4.wav", 2.0, 0.090, 0.60, 0.62, -0.12),
    ]), target_rms_db=-18.4, air_db=2.2, max_bytes=26 * 1024)

    save_cue(SFX_DIR, "gin_meld_glint.mp3", trim_tight_onset(render_layers(0.92, [
        ("upiano_028.wav", 0.0, 0.000, 0.72, 0.76, -0.16),
        ("harp_E5.wav", 0.0, 0.060, 0.76, 0.80, 0.18),
        ("glock_C5.wav", 7.0, 0.115, 0.72, 0.64, -0.08),
    ]), pre_roll_ms=1.0, thresh_frac=0.15, min_sec=0.45, max_sec=0.92, tail_pad_ms=90.0), target_rms_db=-18.4, air_db=2.2, max_bytes=25 * 1024)

    save_cue(SFX_DIR, "crazy_eight_wild_swagger.mp3", render_layers(1.10, [
        ("cello_pizz_A2.wav", 0.0, 0.000, 0.35, 0.82, -0.18),
        ("cello_pizz_C3.wav", 2.0, 0.105, 0.40, 0.82, -0.08),
        ("tpt_harmon_D4.wav", 0.0, 0.115, 0.50, 0.84, 0.16),
        ("tpt_harmon_F4.wav", 2.0, 0.240, 0.70, 0.88, 0.22),
        ("marimba_G4.wav", 0.0, 0.235, 0.62, 0.68, -0.14),
    ]), target_rms_db=-17.8, air_db=2.2, max_bytes=30 * 1024)

    save_cue(SFX_DIR, "trio_chime.mp3", render_layers(0.95, [
        ("harp_C5.wav", 0.0, 0.000, 0.65, 0.76, -0.20),
        ("harp_E5.wav", 0.0, 0.075, 0.70, 0.78, 0.00),
        ("glock_G5.wav", 0.0, 0.150, 0.75, 0.74, 0.20),
    ]), target_rms_db=-18.4, air_db=2.2, max_bytes=26 * 1024)

    wflip = render_layers(0.95, [
        ("timpani_1.wav", 0.0, 0.000, 0.82, 0.96, 0.00),
        ("tpt_straight_G3.wav", 0.0, 0.005, 0.68, 0.80, -0.16),
        ("horn_mute_C3.wav", 0.0, 0.005, 0.72, 0.80, 0.16),
    ])
    mix_at(wflip, card_plc, 0.000, gain=0.68, pan=0.0)
    save_cue(SFX_DIR, "war_flip_impact.mp3", wflip, target_rms_db=-17.2, air_db=2.0, warm_db=1.6, max_bytes=28 * 1024)

    save_cue(SFX_DIR, "war_tie_clash.mp3", render_layers(1.45, [
        ("timpani_2.wav", 0.0, 0.000, 0.55, 0.88, -0.16),
        ("timpani_1.wav", -2.0, 0.150, 1.15, 1.00, 0.12),
        ("tpt_straight_D4.wav", 0.0, 0.006, 0.55, 0.80, 0.18),
        ("tpt_straight_G3.wav", 0.0, 0.152, 1.10, 0.88, -0.18),
        ("horn_mute_F2.wav", 2.0, 0.152, 1.15, 0.86, 0.16),
        ("tbell_G4.wav", 0.0, 0.158, 1.15, 0.52, -0.08),
    ]), target_rms_db=-16.8, air_db=2.2, warm_db=1.6, max_bytes=38 * 1024)

    save_cue(SFX_DIR, "war_royal_shimmer.mp3", render_layers(1.10, [
        ("harp_A4.wav", 0.0, 0.000, 0.75, 0.72, -0.22),
        ("harp_E5.wav", 0.0, 0.070, 0.85, 0.78, 0.18),
        ("horn_mute_D4.wav", 0.0, 0.085, 0.85, 0.66, -0.12),
        ("bell_tree_1.wav", 2.0, 0.040, 0.95, 0.48, 0.20),
    ]), target_rms_db=-18.2, air_db=2.4, max_bytes=30 * 1024)

    save_cue(SFX_DIR, "undercut_twist.mp3", render_layers(1.35, [
        ("cello_spic_B3.wav", 0.0, 0.000, 0.45, 0.88, -0.16),
        ("tpt_harmon_F4.wav", 0.0, 0.005, 0.45, 0.82, 0.16),
        ("timpani_2.wav", 0.0, 0.000, 0.65, 0.80, 0.00),
        ("tpt_straight_D4.wav", 2.0, 0.220, 0.95, 0.84, 0.14),
        ("harp_E5.wav", 0.0, 0.230, 0.95, 0.72, -0.18),
    ]), target_rms_db=-17.4, air_db=2.2, max_bytes=34 * 1024)

    save_cue(SFX_DIR, "hearts_broken_sting.mp3", render_layers(1.10, [
        ("cello_spic_B3.wav", 1.0, 0.000, 0.55, 0.90, -0.18),
        ("violin_pizz_A4.wav", 1.0, 0.015, 0.50, 0.80, 0.22),
        ("horn_mute_D4.wav", -1.0, 0.010, 0.85, 0.78, 0.14),
        ("timpani_3.wav", -2.0, 0.000, 0.75, 0.82, 0.00),
    ]), target_rms_db=-17.6, air_db=2.0, max_bytes=30 * 1024)

    save_cue(SFX_DIR, "qspade_shock.mp3", render_layers(1.50, [
        ("timpani_1.wav", -2.0, 0.000, 1.25, 1.00, 0.00),
        ("cello_arco_A2.wav", 0.0, 0.000, 1.25, 0.86, -0.22),
        ("viola_arco_A3.wav", 1.0, 0.004, 1.20, 0.82, 0.22),   # spine-chilling minor 2nd clash!
        ("violin_arco_A4.wav", 6.0, 0.008, 1.15, 0.78, -0.18), # Eb5 tritone shock!
        ("tpt_harmon_F4.wav", 1.0, 0.010, 0.90, 0.76, 0.18),
        ("horn_mute_F2.wav", 0.0, 0.000, 1.25, 0.88, 0.00),
    ]), target_rms_db=-16.8, ceiling_db=-2.8, air_db=2.2, warm_db=1.6, max_bytes=40 * 1024)

    save_cue(SFX_DIR, "xray_sting.mp3", render_layers(0.75, [
        ("harp_A6.wav", -5.0, 0.000, 0.62, 0.76, -0.18),
        ("tpt_harmon_F4.wav", 0.0, 0.025, 0.58, 0.68, 0.18),
        ("glock_G5.wav", 0.0, 0.050, 0.58, 0.48, 0.08),
    ]), target_rms_db=-18.8, air_db=2.4, max_bytes=22 * 1024)

    sroyal = render_layers(0.82, [
        ("violin_pizz_A4.wav", 0.0, 0.000, 0.40, 0.78, -0.18),
        ("glock_G5.wav", 2.0, 0.075, 0.65, 0.78, 0.20),
        ("harp_E5.wav", 0.0, 0.080, 0.65, 0.72, -0.10),
    ])
    mix_at(sroyal, coin_ring, 0.020, gain=0.58, pan=0.14)
    save_cue(SFX_DIR, "stolen_royal_chime.mp3", sroyal, target_rms_db=-18.4, air_db=2.2, max_bytes=24 * 1024)

    save_cue(SFX_DIR, "loupe_chime.mp3", render_layers(0.62, [
        ("harp_B5.wav", 0.0, 0.000, 0.50, 0.76, -0.14),
        ("glock_G5.wav", 0.0, 0.045, 0.50, 0.56, 0.16),
    ]), target_rms_db=-19.2, air_db=2.2, max_bytes=18 * 1024)

    # =========================================================================
    # 5. RESTRAINED WIMBLEDON / WSOP VELVET-ROPE STUDIO AUDIENCE (Q7 — 100% REAL CC0 RECORDINGS!)
    #    ZERO solo male grunts! ZERO close-mic moans! ZERO rattling clatter!
    # =========================================================================
    print("\n--- [5/5] RESTRAINED WIMBLEDON / WSOP STUDIO CROWD (REAL CC0 AUDIENCE) ---")
    CROWD_CC0 = CACHE / "crowd_cc0"

    # 5a. crowd_studio_applause.mp3 — Real recorded CC0 polite intimate small-hall applause!
    app_raw = decode_stereo_float(CROWD_CC0 / "oga_applause_cc0.ogg", start_sec=0.0, duration_sec=2.95)
    app_clean = sos_filter(app_raw, "bandpass", [180.0, 12800.0], order=2)
    app_clean = fade_edges(app_clean, fi_ms=140.0, fo_ms=520.0)
    save_cue(
        SFX_DIR,
        "crowd_studio_applause.mp3",
        app_clean,
        target_rms_db=-20.8,
        ceiling_db=-4.2,
        hp_hz=170.0,
        lp_hz=13000.0,
        air_db=0.8,
        warm_db=0.4,
        hall_wet=0.08,
        fi_ms=90.0,
        fo_ms=340.0,
        bitrate=96,
        max_bytes=38 * 1024,
    )

    # 5b. crowd_studio_murmur.mp3 — Clean clap-free velvet gallery settling murmur (`wm_applause_1.ogg` 11.20..14.35s)
    mur_raw = decode_stereo_float(CROWD_CC0 / "wm_applause_1.ogg", start_sec=11.20, duration_sec=3.15)
    mur_clean = sos_filter(mur_raw, "bandpass", [150.0, 2600.0], order=2)
    mur_clean = add_parlor_hall(mur_clean, wet=0.22, decay_s=0.45)[: len(mur_raw)]
    mur_clean = fade_edges(mur_clean, fi_ms=340.0, fo_ms=480.0)
    save_cue(
        SFX_DIR,
        "crowd_studio_murmur.mp3",
        mur_clean,
        target_rms_db=-24.4,
        ceiling_db=-6.4,
        hp_hz=140.0,
        lp_hz=3200.0,
        air_db=0.0,
        warm_db=0.4,
        hall_wet=0.0,
        fi_ms=260.0,
        fo_ms=380.0,
        bitrate=96,
        max_bytes=38 * 1024,
    )

    # 5c. crowd_studio_gasp.mp3 — Ultra-classy broadcast acoustic "Suspense Intake" swell!
    #     ZERO creature breath hiss! ZERO male gut-punch grunt!
    #     Silky reversed orchestral violin/viola breath-in swell -> delicate muted harp harmonic catch + hushed hall air!
    gasp_sec = 0.96
    gasp_buf = np.zeros((int(gasp_sec * SR), 2), dtype=np.float64)
    vn_rev = inst_raw("violin_arco_A4.wav", 0.40, 0.62, semi=3.0)[::-1].copy()
    va_rev = inst_raw("viola_arco_A3.wav", 0.40, 0.62, semi=1.0)[::-1].copy()
    vn_rev = fade_edges(sos_filter(vn_rev, "bandpass", [360.0, 7200.0], order=2), 260.0, 120.0)
    va_rev = fade_edges(sos_filter(va_rev, "bandpass", [240.0, 4800.0], order=2), 260.0, 120.0)
    vn_rev /= float(np.sqrt(np.mean(vn_rev * vn_rev)) + 1e-12)
    va_rev /= float(np.sqrt(np.mean(va_rev * va_rev)) + 1e-12)
    mix_at(gasp_buf, vn_rev, 0.02, gain=0.68, pan=-0.24)
    mix_at(gasp_buf, va_rev, 0.04, gain=0.64, pan=0.24)
    # Crisp hushed hall air swell + tiny delicate harp harmonic catch right at peak!
    hush = decode_stereo_float(CROWD_CC0 / "oga_applause_cc0.ogg", start_sec=35.5, duration_sec=0.72)
    hush = fade_edges(sos_filter(hush, "bandpass", [260.0, 5200.0], order=2), 180.0, 220.0)
    hush /= float(np.sqrt(np.mean(hush * hush)) + 1e-12)
    mix_at(gasp_buf, hush, 0.06, gain=0.28, pan=0.0)
    hp_c = inst("harp_A6.wav", -5.0, max_s=0.45)
    hp_c /= float(np.sqrt(np.mean(hp_c * hp_c)) + 1e-12)
    mix_at(gasp_buf, hp_c, 0.50, gain=0.38, pan=0.14)
    save_cue(
        SFX_DIR,
        "crowd_studio_gasp.mp3",
        gasp_buf,
        target_rms_db=-21.4,
        ceiling_db=-4.8,
        hp_hz=180.0,
        lp_hz=8800.0,
        air_db=1.2,
        warm_db=0.4,
        hall_wet=0.30,
        fi_ms=80.0,
        fo_ms=220.0,
        bitrate=112,
        max_bytes=24 * 1024,
    )


def build_crowd_only() -> None:
    """Fast 2-second rebuild of ONLY the 3 studio crowd cues."""
    CROWD_CC0 = CACHE / "crowd_cc0"

    def inst_raw(name: str, start_s: float = 0.0, dur_s: float = 3.0, semi: float = 0.0) -> np.ndarray:
        x = decode_stereo_float(CACHE / name, start_s, dur_s)
        return pitch_shift(x, semi) if abs(semi) > 0.01 else x.copy()

    def save_c(fname: str, buf: np.ndarray, rms_t: float, ceil_t: float, hp: float, lp: float, air: float, hall: float, fi: float, fo: float, br: int, mb: int) -> None:
        x = add_parlor_hall(buf, wet=hall, decay_s=0.42)
        x = sos_filter(x, "highpass", hp, order=2)
        x = sos_filter(x, "lowpass", lp, order=2)
        if abs(air) > 0.05:
            x = high_shelf_air(x, 3400.0, air)
        x = ensure_true_stereo(x, delay_ms=4.8, mix=0.22)
        x = fade_edges(x, fi_ms=fi, fo_ms=fo)
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(rms_t) / cur
        x = transparent_limiter(x, ceiling_db=ceil_t)
        x -= np.mean(x, axis=0, keepdims=True)
        sz, pk = write_mp3_verified(SFX_DIR / fname, x, start_br=br, max_bytes=mb, max_decoded_peak_db=-2.6)
        dec = decode_stereo_float(SFX_DIR / fname)
        r95, h3, _ = spectral_summary(dec)
        print(f"  [CROWD-FIX] {fname:26s}: {len(dec)/SR:4.2f}s | {sz/1024:4.1f}KB | rms={rms_dbfs(dec):5.1f} | pk={pk:5.1f} | roll95={r95:5.0f}Hz | >3.2k={h3:4.1f}%")

    mur_sec = 2.60
    mur_raw = decode_stereo_float(CROWD_CC0 / "oga_applause_cc0.ogg", start_sec=36.35, duration_sec=mur_sec)
    mur_hall = sos_filter(mur_raw, "bandpass", [150.0, 3800.0], order=2)
    c_air = sos_filter(inst_raw("cello_arco_A2.wav", 0.5, 2.0), "bandpass", [95.0, 340.0], order=2)
    mur_pad = make_seamless_loop(c_air, target_sec=mur_sec, xfade_sec=0.5)[: len(mur_hall)]
    mur_clean = 0.85 * (mur_hall / (float(np.sqrt(np.mean(mur_hall * mur_hall))) + 1e-12)) + 0.18 * (
        mur_pad / (float(np.sqrt(np.mean(mur_pad * mur_pad))) + 1e-12)
    )
    save_c("crowd_studio_murmur.mp3", mur_clean, -24.2, -6.4, 120.0, 4600.0, 0.0, 0.16, 280.0, 420.0, 96, 38 * 1024)

    gasp_sec = 0.96
    gasp_buf = np.zeros((int(gasp_sec * SR), 2), dtype=np.float64)
    vn_rev = inst_raw("violin_arco_A4.wav", 0.40, 0.62, semi=3.0)[::-1].copy()
    va_rev = inst_raw("viola_arco_A3.wav", 0.40, 0.62, semi=1.0)[::-1].copy()
    vn_rev = fade_edges(sos_filter(vn_rev, "bandpass", [360.0, 7200.0], order=2), 260.0, 120.0)
    va_rev = fade_edges(sos_filter(va_rev, "bandpass", [240.0, 4800.0], order=2), 260.0, 120.0)
    vn_rev /= float(np.sqrt(np.mean(vn_rev * vn_rev)) + 1e-12)
    va_rev /= float(np.sqrt(np.mean(va_rev * va_rev)) + 1e-12)
    mix_at(gasp_buf, vn_rev, 0.02, gain=0.68, pan=-0.24)
    mix_at(gasp_buf, va_rev, 0.04, gain=0.64, pan=0.24)
    hush = decode_stereo_float(CROWD_CC0 / "oga_applause_cc0.ogg", start_sec=35.5, duration_sec=0.72)
    hush = fade_edges(sos_filter(hush, "bandpass", [260.0, 5200.0], order=2), 180.0, 220.0)
    hush /= float(np.sqrt(np.mean(hush * hush)) + 1e-12)
    mix_at(gasp_buf, hush, 0.06, gain=0.28, pan=0.0)
    hp_c = trim_tight_onset(decode_stereo_float(CACHE / "harp_A6.wav", 0.0, 1.0), 1.5, 0.04, 0.12, 0.45, 90.0)
    hp_c = pitch_shift(hp_c, -5.0)
    hp_c /= float(np.sqrt(np.mean(hp_c * hp_c)) + 1e-12)
    mix_at(gasp_buf, hp_c, 0.50, gain=0.38, pan=0.14)
    save_c("crowd_studio_gasp.mp3", gasp_buf, -21.4, -4.8, 180.0, 8800.0, 1.2, 0.30, 80.0, 220.0, 112, 24 * 1024)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "crowd":
        build_crowd_only()
    else:
        build_batch4_all()
