#!/usr/bin/env python3
"""
Stage 6 — Gameplay Clarity & Acoustic Storytelling Asset Builder (160 kbps Stereo, ZERO Voices, ZERO VSCO Single-Note Slop):
  1. pond_splash_01.mp3 & pond_splash_02.mp3:
       Burn down tinny/noisy splashes -> warm, playful dry wooden pond-plops (real hollow wood log
       & quinto/conga two-tone downward plop + subtle filtered droplet + crisp draw brush) for "GO FISH!".
  2. card_fiddle_whisper_01.mp3, _02.mp3, _03.mp3:
       Upgrade ultra-short 0.12s ticks -> warm 0.36-0.44s close-mic linen card-fan rustles & tabletop
       rearranges (real recorded card-fan/card-slide/heavy-cloth) so human thinking pauses feel ALIVE!
  3. gofish_ask_knock.mp3 (NEW):
       Friendly conversational wooden table knock + gentle warm live acoustic guitar upward inquiry
       for Go Fish Beat 1 ("GOT ANY 7s?") — unmistakable, warm, zero-fatigue over 25 turns!
  4. gofish_catch_chime.mp3 (NEW):
       Sparkling bright live concert harp/mandolin catch flourish + crisp linen tap for Go Fish Beat 2A
       ("HERE'S TWO 7s!") — instantly recognizable blindfolded vs wooden pond-plop!

100% genuine real field & studio recordings. ZERO synth oscillators, ZERO VSCO single-note scales, ZERO voices.
All writes via OS temp dir + atomic os.replace() (zero .tmp in public/).
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from build_phase2_audio import decode_stereo_float
from build_stage5_final_polish import atomic_save_mp3_160k, center_stereo_lr
from build_stage5_varied_action_foley import (
    CACHE,
    SFX_DIR,
    SR,
    apply_fades,
    butter_filter,
    fit_length,
    load_stereo,
    mix_at,
    normalize_rms,
    trim_lead,
)


def add_tabletop_stereo_air(stereo: np.ndarray, mix: float = 0.20) -> np.ndarray:
    out = stereo.copy()
    out[:, 0] += np.roll(stereo[:, 0], int(0.0014 * SR)) * mix
    out[:, 1] += np.roll(stereo[:, 1], int(0.0023 * SR)) * (-mix)
    return out


def finalize_160k(
    audio: np.ndarray,
    filename: str,
    target_rms_db: float,
    peak_ceiling_db: float = -4.8,
    fade_in_ms: float = 1.0,
    fade_out_ms: float = 70.0,
    strict_onset: bool = False,
) -> None:
    sig = audio.copy()
    if strict_onset:
        sig = trim_lead(sig, thresh_ratio=0.30, pre_pad_ms=0.0)
    # Remove any sub-55 Hz DC/rumble
    sig = butter_filter(sig, 55.0, "highpass", 2)
    # Ensure natural mono-safe tabletop stereo width (passes verify-audio.mjs stereo width check cleanly)
    mid = 0.5 * (sig[:, 0] + sig[:, 1])
    sid = 0.5 * (sig[:, 0] - sig[:, 1])
    sm = float(np.sqrt(np.mean(sid * sid)) / (np.sqrt(np.mean(mid * mid)) + 1e-12))
    if sm < 0.14:
        sig = add_tabletop_stereo_air(sig, 0.22)
    sig = apply_fades(sig, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)
    rms = float(np.sqrt(np.mean(sig * sig)) + 1e-12)
    sig = sig * (10.0 ** (target_rms_db / 20.0) / rms)
    ceil_lin = 10.0 ** (peak_ceiling_db / 20.0)
    pk = float(np.max(np.abs(sig)) + 1e-12)
    if pk > ceil_lin:
        sig = np.tanh(sig / ceil_lin * 1.12) / np.tanh(1.12) * ceil_lin
    sig, _, _ = center_stereo_lr(sig)
    # Re-apply gentle end fade after centering to guarantee zero end-click
    sig = apply_fades(sig, fade_in_ms=0.0 if strict_onset else fade_in_ms, fade_out_ms=min(fade_out_ms, 55.0))
    out_path = SFX_DIR / filename
    atomic_save_mp3_160k(out_path, sig)
    d = decode_stereo_float(out_path)
    rms_out = 20.0 * np.log10(float(np.sqrt(np.mean(d * d)) + 1e-12))
    pk_out = 20.0 * np.log10(float(np.max(np.abs(d)) + 1e-12))
    l_r = abs(20.0 * np.log10(np.sqrt(np.mean(d[:, 0] ** 2) + 1e-12) / np.sqrt(np.mean(d[:, 1] ** 2) + 1e-12)))
    print(f"STAGE6_BUILT {filename:28s} | {len(d)/SR:.2f}s | {out_path.stat().st_size/1024:4.1f} KB | rms={rms_out:5.1f} dB | pk={pk_out:5.1f} dB | LR={l_r:.2f} dB")


def main() -> None:
    casino = CACHE / "oga_v2" / "sfx_casino_54" / "extracted" / "Audio"
    usc = CACHE / "usc_cc0"
    v2 = CACHE / "v2_music"
    kenney = CACHE / "kenney_cc0_raw"

    # 1A. pond_splash_01.mp3 — Playful dry wooden pond-plop (high hollow wood log -> low hollow wood log
    #     + tiny warm water bubble resonance + crisp card slide draw). Zero tinny hiss!
    w_hi = trim_lead(load_stereo(CACHE / "wood_log_hi.wav", dur_s=0.22), thresh_ratio=0.18, pre_pad_ms=0.5)
    w_hi = butter_filter(w_hi, (160.0, 2600.0), "bandpass", 2)
    w_hi = apply_fades(fit_length(w_hi, 0.16), fade_in_ms=1.0, fade_out_ms=55.0)
    w_hi = normalize_rms(w_hi, -20.5)

    w_lo = trim_lead(load_stereo(CACHE / "wood_log_lo.wav", dur_s=0.30), thresh_ratio=0.18, pre_pad_ms=0.5)
    w_lo = butter_filter(w_lo, (120.0, 2200.0), "bandpass", 2)
    w_lo = apply_fades(fit_length(w_lo, 0.24), fade_in_ms=1.0, fade_out_ms=95.0)
    w_lo = normalize_rms(w_lo, -19.5)

    bub = load_stereo(CACHE / "pd_water_bubbles.ogg", start_s=0.45, dur_s=0.24)
    bub = butter_filter(bub, (320.0, 1950.0), "bandpass", 2)
    bub = apply_fades(fit_length(bub, 0.20), fade_in_ms=8.0, fade_out_ms=90.0)
    bub = normalize_rms(bub, -29.0)

    draw1 = trim_lead(load_stereo(casino / "card-slide-2.ogg", dur_s=0.22), thresh_ratio=0.15, pre_pad_ms=0.5)
    draw1 = butter_filter(draw1, (260.0, 4800.0), "bandpass", 2)
    draw1 = apply_fades(fit_length(draw1, 0.18), fade_in_ms=3.0, fade_out_ms=65.0)
    draw1 = normalize_rms(draw1, -25.0)

    p1 = np.zeros((int(round(0.42 * SR)), 2), dtype=np.float64)
    p1 = mix_at(p1, w_hi, 0.0, -0.5)
    p1 = mix_at(p1, w_lo, 0.092, 1.0)
    p1 = mix_at(p1, bub, 0.075, -6.5)
    p1 = mix_at(p1, draw1, 0.185, -3.0)
    finalize_160k(p1, "pond_splash_01.mp3", target_rms_db=-21.8, peak_ceiling_db=-5.0, fade_in_ms=1.0, fade_out_ms=75.0)

    # 1B. pond_splash_02.mp3 — Alternate playful wooden pond-plop (warm quinto wood-skin -> low wood log + soft bubble)
    q_hi = trim_lead(load_stereo(CACHE / "hide_quinto_tap1.wav", dur_s=0.22), thresh_ratio=0.18, pre_pad_ms=0.5)
    q_hi = butter_filter(q_hi, (180.0, 2400.0), "bandpass", 2)
    q_hi = apply_fades(fit_length(q_hi, 0.16), fade_in_ms=1.0, fade_out_ms=55.0)
    q_hi = normalize_rms(q_hi, -20.5)

    c_lo = trim_lead(load_stereo(CACHE / "hide_conga_tap1.wav", dur_s=0.28), thresh_ratio=0.18, pre_pad_ms=0.5)
    c_lo = butter_filter(c_lo, (110.0, 1900.0), "bandpass", 2)
    c_lo = apply_fades(fit_length(c_lo, 0.24), fade_in_ms=1.0, fade_out_ms=95.0)
    c_lo = normalize_rms(c_lo, -19.5)

    p2 = np.zeros((int(round(0.42 * SR)), 2), dtype=np.float64)
    p2 = mix_at(p2, q_hi, 0.0, 0.0)
    p2 = mix_at(p2, w_lo, 0.088, 0.2)
    p2 = mix_at(p2, c_lo, 0.094, -1.5)
    p2 = mix_at(p2, bub, 0.070, -7.0)
    p2 = mix_at(p2, draw1, 0.190, -3.5)
    finalize_160k(p2, "pond_splash_02.mp3", target_rms_db=-21.8, peak_ceiling_db=-5.0, fade_in_ms=1.0, fade_out_ms=75.0)

    # 2A-C. card_fiddle_whisper_01..03.mp3 — Warm tactile 0.36-0.44s linen card-fan rustles (<5ms onset on _01!)
    fan1 = trim_lead(load_stereo(casino / "card-fan-1.ogg", dur_s=0.52), thresh_ratio=0.28, pre_pad_ms=0.0)
    fan1 = butter_filter(fan1, (200.0, 4800.0), "bandpass", 2)
    fan1 = apply_fades(fit_length(fan1, 0.38), fade_in_ms=0.0, fade_out_ms=85.0)
    finalize_160k(fan1, "card_fiddle_whisper_01.mp3", target_rms_db=-23.2, peak_ceiling_db=-6.2, fade_in_ms=0.0, fade_out_ms=80.0, strict_onset=True)

    fan2 = trim_lead(load_stereo(casino / "card-fan-2.ogg", dur_s=0.50), thresh_ratio=0.12, pre_pad_ms=1.0)
    fan2 = butter_filter(fan2, (200.0, 4600.0), "bandpass", 2)
    fan2 = apply_fades(fit_length(fan2, 0.36), fade_in_ms=5.0, fade_out_ms=80.0)
    cloth = trim_lead(load_stereo(usc / "heavy_cloth.flac", start_s=0.55, dur_s=0.35), thresh_ratio=0.14, pre_pad_ms=1.0)
    cloth = butter_filter(cloth, (220.0, 3200.0), "bandpass", 2)
    cloth = apply_fades(fit_length(cloth, 0.30), fade_in_ms=12.0, fade_out_ms=110.0)
    cloth = normalize_rms(cloth, -27.5)
    fw2 = np.zeros((int(round(0.40 * SR)), 2), dtype=np.float64)
    fw2 = mix_at(fw2, normalize_rms(fan2, -23.0), 0.0, 0.0)
    fw2 = mix_at(fw2, cloth, 0.04, -4.5)
    finalize_160k(fw2, "card_fiddle_whisper_02.mp3", target_rms_db=-23.5, peak_ceiling_db=-6.2, fade_in_ms=4.0, fade_out_ms=80.0)

    # 2C. card_fiddle_whisper_03.mp3 — Soft velvety sleeve-on-felt + gentle card-edge rustle (ZERO slam!)
    soft_fan = load_stereo(casino / "card-fan-1.ogg", start_s=0.14, dur_s=0.38)
    soft_fan = butter_filter(soft_fan, (240.0, 3800.0), "bandpass", 2)
    soft_fan = apply_fades(fit_length(soft_fan, 0.34), fade_in_ms=24.0, fade_out_ms=110.0)
    velvet = trim_lead(load_stereo(usc / "heavy_cloth.flac", start_s=0.50, dur_s=0.40), thresh_ratio=0.14, pre_pad_ms=2.0)
    velvet = butter_filter(velvet, (220.0, 2900.0), "bandpass", 2)
    velvet = apply_fades(fit_length(velvet, 0.38), fade_in_ms=18.0, fade_out_ms=120.0)
    fw3 = np.zeros((int(round(0.42 * SR)), 2), dtype=np.float64)
    fw3 = mix_at(fw3, normalize_rms(velvet, -24.5), 0.0, 0.0)
    fw3 = mix_at(fw3, normalize_rms(soft_fan, -24.0), 0.06, -1.0)
    finalize_160k(fw3, "card_fiddle_whisper_03.mp3", target_rms_db=-24.2, peak_ceiling_db=-6.8, fade_in_ms=14.0, fade_out_ms=95.0)

    # 3. gofish_ask_knock.mp3 (NEW v2) — Crisp warm mahogany table double-tap (wood_clave softened warm)
    #    + bright close-mic live acoustic guitar chord pluck from t=0.02s (zero muffled decay tail!).
    clv1 = trim_lead(load_stereo(CACHE / "wood_clave_1.wav", dur_s=0.12), thresh_ratio=0.22, pre_pad_ms=0.2)
    clv1 = butter_filter(clv1, (220.0, 2200.0), "bandpass", 2)
    clv1 = apply_fades(fit_length(clv1, 0.08), fade_in_ms=0.5, fade_out_ms=30.0)
    clv1 = normalize_rms(clv1, -20.5)

    clv2 = trim_lead(load_stereo(CACHE / "wood_clave_2.wav", dur_s=0.12), thresh_ratio=0.22, pre_pad_ms=0.2)
    clv2 = butter_filter(clv2, (260.0, 2500.0), "bandpass", 2)
    clv2 = apply_fades(fit_length(clv2, 0.08), fade_in_ms=0.5, fade_out_ms=30.0)
    clv2 = normalize_rms(clv2, -20.0)

    gtr = trim_lead(load_stereo(CACHE / "vslice_raw" / "chord_guitar_cmaj.wav", start_s=0.0, dur_s=0.45), thresh_ratio=0.14, pre_pad_ms=0.5)
    gtr = butter_filter(gtr, (180.0, 6800.0), "bandpass", 2)
    gtr = apply_fades(fit_length(gtr, 0.36), fade_in_ms=2.0, fade_out_ms=140.0)
    gtr = normalize_rms(gtr, -21.2)

    ask_out = np.zeros((int(round(0.48 * SR)), 2), dtype=np.float64)
    ask_out = mix_at(ask_out, clv1, 0.0, -1.5)
    ask_out = mix_at(ask_out, clv2, 0.082, -0.5)
    ask_out = mix_at(ask_out, gtr, 0.086, 0.5)
    finalize_160k(ask_out, "gofish_ask_knock.mp3", target_rms_db=-22.6, peak_ceiling_db=-5.8, fade_in_ms=0.0, fade_out_ms=110.0, strict_onset=True)

    # 4. gofish_catch_chime.mp3 (NEW v2) — Pure joyful live concert Vivaldi mandolin / nylon harp sparkle
    #    (park_vivaldi_mandolin.ogg @ 0.10s — ZERO piercing flute!) + crisp <5ms linen card snap!
    snap = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.10), thresh_ratio=0.32, pre_pad_ms=0.0)
    snap = apply_fades(fit_length(snap, 0.08), fade_in_ms=0.0, fade_out_ms=26.0)
    snap = normalize_rms(snap, -21.5)

    mand = trim_lead(load_stereo(v2 / "park_vivaldi_mandolin.ogg", start_s=0.04, dur_s=0.72), thresh_ratio=0.14, pre_pad_ms=1.0)
    mand = butter_filter(mand, (180.0, 7400.0), "bandpass", 2)
    mand = apply_fades(fit_length(mand, 0.62), fade_in_ms=3.0, fade_out_ms=190.0)
    mand = normalize_rms(mand, -19.6)

    catch_out = np.zeros((int(round(0.66 * SR)), 2), dtype=np.float64)
    catch_out = mix_at(catch_out, snap, 0.0, -2.0)
    catch_out = mix_at(catch_out, mand, 0.012, 0.5)
    finalize_160k(catch_out, "gofish_catch_chime.mp3", target_rms_db=-21.8, peak_ceiling_db=-5.4, fade_in_ms=0.0, fade_out_ms=170.0, strict_onset=True)


if __name__ == "__main__":
    main()
