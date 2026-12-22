#!/usr/bin/env python3
"""
Stage 5 Candidate #4 — 5-Pillar Superstar Wave Audio Asset Builder:
  1. clutch_card_snap.mp3   (Pillar 1 — Clutch Mode): Crisp <5ms heavy linen card snap + cedar table thud
                             + tight real concert timpani chest anchor (hits right after 240ms silence drop!).
  2. hot_streak_fanfare.mp3 (Pillar 3 — Hot Streak 1.5x/2x/3x): Blazing live U.S. Army Blues rising unison
                             brass stab (ab_not_on_bus.mp3 @ 14.22s, zero applause) + antique brass coin shimmer!
  3. emote_tip_hat.mp3      (Pillar 4 — Silent Physical Emote): Silky close-mic felt brim brush + soft gentlemanly
                             wood/cuff settle (ZERO voices, ZERO cartoon whistles!).
  4. emote_bluff_stare.mp3  (Pillar 4 — Silent Physical Emote): Dry, cool, deadpan live concert quartet low
                             pizzicato bass pluck (velvet_ravel_quartet2.ogg) + subtle parlor settle (ZERO voices!).

100% genuine real human recordings & field foley. ZERO VSCO single-note WAVs, ZERO synthetic oscillators, ZERO voices.
All writes via OS temp directory + atomic os.replace() (zero .tmp files inside public/).
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from build_stage5_varied_action_foley import (
    CACHE,
    SFX_DIR,
    SR,
    apply_fades,
    butter_filter,
    fit_length,
    load_stereo,
    master_and_save_160k,
    mix_at,
    normalize_rms,
    trim_lead,
)


def main() -> None:
    kenney = CACHE / "kenney_cc0_raw"
    usc = CACHE / "usc_cc0"
    v2 = CACHE / "v2_music"
    s4m = CACHE / "stage4_masters"

    # 1. clutch_card_snap.mp3 (Pillar 1 — Bass-Weighted Deciding Card Snap after 240ms Silence Drop):
    #    Crisp <5ms heavy linen snap + weighted cedar thud + tight 320ms real concert timpani chest anchor
    #    (open to 720 Hz drumskin overtone so tiny mobile phone speakers feel real chest punch ~-21 LUFS!).
    c_snap = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.12), thresh_ratio=0.35, pre_pad_ms=0.0)
    c_snap = np.clip(normalize_rms(c_snap, -17.6), -0.36, 0.36)
    c_thud = trim_lead(load_stereo(SFX_DIR / "cedar_book_thump.wav", dur_s=0.22), thresh_ratio=0.20, pre_pad_ms=0.2)
    c_thud = np.clip(normalize_rms(c_thud, -18.2), -0.36, 0.36)
    c_timp = trim_lead(load_stereo(CACHE / "timpani_2.wav", dur_s=0.52), thresh_ratio=0.15, pre_pad_ms=0.5)
    c_timp = butter_filter(c_timp, (58.0, 720.0), "bandpass", 2)
    c_timp = apply_fades(fit_length(c_timp, 0.42), fade_in_ms=1.5, fade_out_ms=140.0)
    c_timp = normalize_rms(c_timp, -17.0)

    clutch_out = np.zeros((int(round(0.48 * SR)), 2), dtype=np.float64)
    clutch_out = mix_at(clutch_out, c_snap, 0.0, 2.2)
    clutch_out = mix_at(clutch_out, c_thud, 0.004, 1.4)
    clutch_out = mix_at(clutch_out, c_timp, 0.006, 2.8)
    master_and_save_160k(
        clutch_out,
        "clutch_card_snap.mp3",
        target_rms_db=-18.6,
        peak_ceiling_db=-3.8,
        fade_in_ms=0.0,
        fade_out_ms=130.0,
        strict_trim_onset=True,
    )

    # 2. hot_streak_fanfare.mp3 (Pillar 3 — Escalating 1.5x / 2x / 3x Hot Streak Blazing Live Brass Hit):
    #    Live U.S. Army Blues soaring unison brass rising stab (ab_not_on_bus.mp3 @ 14.22s, zero applause)
    #    + crisp antique brass coin shimmer, smoothly balanced (~-18.0 LUFS) with gentle top-end polish
    #    so +4 st (3x+ Hot Streak) pitch escalation stays rich and non-fatiguing on phone speakers!
    brass = load_stereo(s4m / "ab_not_on_bus.mp3", start_s=14.22, dur_s=1.42)
    brass = trim_lead(brass, thresh_ratio=0.12, pre_pad_ms=1.5)
    brass = butter_filter(brass, 6800.0, "lowpass", 2)
    brass = apply_fades(fit_length(brass, 1.32), fade_in_ms=5.0, fade_out_ms=320.0)
    brass = normalize_rms(brass, -20.8)
    coins = trim_lead(load_stereo(CACHE / "english_coins.ogg", start_s=0.12, dur_s=0.52), thresh_ratio=0.10, pre_pad_ms=1.0)
    coins = butter_filter(coins, (520.0, 7200.0), "bandpass", 2)
    coins = apply_fades(fit_length(coins, 0.44), fade_in_ms=2.0, fade_out_ms=160.0)
    coins = normalize_rms(coins, -24.5)

    streak_out = np.zeros((int(round(1.38 * SR)), 2), dtype=np.float64)
    streak_out = mix_at(streak_out, coins, 0.0, -3.5)
    streak_out = mix_at(streak_out, brass, 0.012, 0.0)
    master_and_save_160k(
        streak_out,
        "hot_streak_fanfare.mp3",
        target_rms_db=-21.8,
        peak_ceiling_db=-5.0,
        fade_in_ms=2.0,
        fade_out_ms=300.0,
    )

    # 3. emote_tip_hat.mp3 (Pillar 4 — Silent Physical Emote: Silky Felt Brim Brush + Polite Wood Settle):
    #    Crisp close-mic wool-felt brim swipe (heavy_cloth.flac) + soft muted wood/cuff touch (wood_hollow.flac).
    brim = trim_lead(load_stereo(usc / "heavy_cloth.flac", start_s=0.50, dur_s=0.40), thresh_ratio=0.16, pre_pad_ms=0.5)
    brim = butter_filter(brim, (280.0, 5200.0), "bandpass", 2)
    brim = apply_fades(fit_length(brim, 0.34), fade_in_ms=3.0, fade_out_ms=120.0)
    brim = np.clip(normalize_rms(brim, -20.5), -0.26, 0.26)
    cuff = trim_lead(load_stereo(usc / "wood_hollow.flac", start_s=4.05, dur_s=0.20), thresh_ratio=0.18, pre_pad_ms=0.5)
    cuff = butter_filter(cuff, (240.0, 2600.0), "bandpass", 2)
    cuff = np.clip(normalize_rms(cuff, -22.0), -0.20, 0.20)

    hat_out = np.zeros((int(round(0.44 * SR)), 2), dtype=np.float64)
    hat_out = mix_at(hat_out, brim, 0.0, 1.0)
    hat_out = mix_at(hat_out, cuff, 0.140, -1.8)
    master_and_save_160k(
        hat_out,
        "emote_tip_hat.mp3",
        target_rms_db=-22.5,
        peak_ceiling_db=-5.2,
        fade_in_ms=1.5,
        fade_out_ms=110.0,
    )

    # 4. emote_bluff_stare.mp3 (Pillar 4 — Silent Physical Emote: Cool Deadpan Live Concert Pizzicato Bass Pluck):
    #    Dry, poised live concert cello/string quartet pizzicato pluck (velvet_ravel_quartet2.ogg) with subtle
    #    upper-harmonic fingerboard body (380-1800 Hz) so it cuts cleanly through Classic Rock on tiny phone drivers!
    pizz = load_stereo(v2 / "velvet_ravel_quartet2.ogg", start_s=0.12, dur_s=0.62)
    pizz = trim_lead(pizz, thresh_ratio=0.18, pre_pad_ms=0.5)
    pizz_body = butter_filter(pizz, (75.0, 4200.0), "bandpass", 2)
    pizz_wood = butter_filter(pizz, (380.0, 1850.0), "bandpass", 2)
    pizz = pizz_body + pizz_wood * 0.45
    pizz = apply_fades(fit_length(pizz, 0.56), fade_in_ms=1.0, fade_out_ms=200.0)
    pizz = normalize_rms(pizz, -19.6)
    settle = trim_lead(load_stereo(usc / "wood_hollow.flac", start_s=4.08, dur_s=0.15), thresh_ratio=0.16, pre_pad_ms=0.5)
    settle = butter_filter(settle, (220.0, 2200.0), "bandpass", 2)
    settle = np.clip(normalize_rms(settle, -23.0), -0.22, 0.22)

    stare_out = np.zeros((int(round(0.60 * SR)), 2), dtype=np.float64)
    stare_out = mix_at(stare_out, settle, 0.0, -2.5)
    stare_out = mix_at(stare_out, pizz, 0.010, 0.8)
    master_and_save_160k(
        stare_out,
        "emote_bluff_stare.mp3",
        target_rms_db=-20.4,
        peak_ceiling_db=-4.5,
        fade_in_ms=0.5,
        fade_out_ms=180.0,
    )


if __name__ == "__main__":
    main()
