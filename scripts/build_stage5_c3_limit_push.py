#!/usr/bin/env python3
"""
Stage 5 Candidate #3 ($15.99 -> $30 AAA Limit-Push) Audio Elevation Builder:
  1. track_10.mp3            — Replaces mournful funeral-cello Borodin Notturno with upbeat CC0
                               "Rooftop Lounge" (23_hol_rooftops.mp3, Neo-Soul Rhodes/Piano/Chillhop,
                               48.0s full-phrase, 128 kbps stereo, 0 vocals, <= 776 KB).
  2. hand_push_cadence.mp3   — Replaces confusing win-like fairy harp shimmer with unmistakable
                               neutral tabletop Push resolve: crisp ceramic chip push-back + balanced
                               level acoustic Rhodes/piano sus2/5th resolve (neither win nor loss!).
  3. hand_loss_cadence_02.mp3 — New 160 kbps sympathetic classical nylon-guitar + warm bass parlor
                               descending resolution rotating with felt-piano hand_loss_cadence.mp3.
  4. win_ceremony_03.mp3     — New 160 kbps upbeat live funk-guitar + 14g clay chip victory flourish
                               rotating alongside brass win_ceremony & orchestral win_ceremony_02.
  5. poker_muck_fold.mp3     — Replaces sharp single card snap with soft, low-pitched, dismissive
                               two-card face-down felt muck sweep (shhh-shhh-thup).
  6. poker_hole_squeeze.mp3  — Replaces harsh card-riffle rip with silky close-mic thumb corner-peel bend.

100% genuine real human recordings & field foley. ZERO MIDI, ZERO synthetic oscillators, ZERO human voices.
All writes via OS temp directory + atomic os.replace() (zero .tmp files inside public/).
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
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
from build_stage4_studio_music import S4E, master_track


def build_track_10_rooftop_neosoul() -> None:
    master_track({
        "id": "track_10",
        "src": S4E / "23_hol_rooftops.mp3",
        "start_sec": 10.0,
        "dur_sec": 48.0,
        "max_kb": 776,
        "br": 128,
        "warm_db": 0.8,
        "air_db": 1.0,
        "fi_ms": 220.0,
        "fo_ms": 2300.0,
    })


def build_c3_sfx() -> None:
    v2 = CACHE / "v2_music"
    s4e = CACHE / "stage4_eclectic"
    kenney = CACHE / "kenney_cc0_raw"
    usc = CACHE / "usc_cc0"

    # 2. hand_push_cadence.mp3 — Pure Real Acoustic Parlor Neutral Push / Split-Pot Resolve:
    #    Crisp dry ceramic chip set-down + clean close-mic real felt upright piano neutral chord
    #    (oga_v2/december_piano.ogg — ZERO vinyl hiss, ZERO airy whoosh, ZERO synthetic pad!).
    chip_back = trim_lead(load_stereo(SFX_DIR / "chip_clink_01.mp3", dur_s=0.20), thresh_ratio=0.22, pre_pad_ms=0.5)
    chip_back = np.clip(normalize_rms(chip_back, -22.5), -0.26, 0.26)
    piano = load_stereo(CACHE / "oga_v2" / "december_piano.ogg", start_s=0.05, dur_s=1.35)
    piano = trim_lead(piano, thresh_ratio=0.08, pre_pad_ms=2.0)
    piano = butter_filter(piano, (130.0, 9600.0), "bandpass", 2)
    piano = apply_fades(fit_length(piano, 1.24), fade_in_ms=8.0, fade_out_ms=420.0)
    piano = normalize_rms(piano, -20.5)
    push_out = np.zeros((int(round(1.30 * SR)), 2), dtype=np.float64)
    push_out = mix_at(push_out, chip_back, 0.0, -1.5)
    push_out = mix_at(push_out, piano, 0.028, 0.0)
    master_and_save_160k(
        push_out,
        "hand_push_cadence.mp3",
        target_rms_db=-21.0,
        peak_ceiling_db=-5.0,
        fade_in_ms=1.5,
        fade_out_ms=340.0,
    )

    # 3. hand_loss_cadence_02.mp3 — Sympathetic Close-Mic Nylon Guitar Parlor Descending Cadence:
    #    Maurizio Oddone live classical guitar melancholic descending phrase (tarrega_maria.mp3)
    #    so tough hands alternate cleanly between felt upright piano & warm acoustic nylon guitar!
    p2 = CACHE / "phase2_live_music"
    gtr_loss = load_stereo(p2 / "tarrega_maria.mp3", start_s=0.35, dur_s=1.82)
    gtr_loss = trim_lead(gtr_loss, thresh_ratio=0.06, pre_pad_ms=3.0)
    gtr_loss = butter_filter(gtr_loss, (110.0, 9200.0), "bandpass", 2)
    gtr_loss = apply_fades(fit_length(gtr_loss, 1.72), fade_in_ms=14.0, fade_out_ms=460.0)
    gtr_loss = normalize_rms(gtr_loss, -20.6)
    master_and_save_160k(
        gtr_loss,
        "hand_loss_cadence_02.mp3",
        target_rms_db=-21.0,
        peak_ceiling_db=-4.8,
        fade_in_ms=4.0,
        fade_out_ms=380.0,
    )

    # 4. win_ceremony_03.mp3 — Upbeat Live Funk Guitar/Groove + 14g Clay Chip Celebration Flourish:
    #    Rotates cleanly alongside brass win_ceremony.mp3 & orchestral win_ceremony_02.mp3 (zero brass fatigue!).
    funk_win = load_stereo(s4e / "19_funk_make_funk.mp3", start_s=14.02, dur_s=2.18)
    funk_win = apply_fades(fit_length(funk_win, 2.12), fade_in_ms=12.0, fade_out_ms=420.0)
    funk_win = normalize_rms(funk_win, -20.2)
    chips_win = trim_lead(load_stereo(SFX_DIR / "chip_splash.mp3", dur_s=0.75), thresh_ratio=0.08, pre_pad_ms=1.5)
    chips_win = normalize_rms(chips_win, -24.5)
    w3_out = np.zeros((int(round(2.18 * SR)), 2), dtype=np.float64)
    w3_out = mix_at(w3_out, funk_win, 0.0, 0.0)
    w3_out = mix_at(w3_out, chips_win, 0.06, -3.5)
    master_and_save_160k(
        w3_out,
        "win_ceremony_03.mp3",
        target_rms_db=-20.6,
        peak_ceiling_db=-4.6,
        fade_in_ms=3.0,
        fade_out_ms=360.0,
    )

    # 5. poker_muck_fold.mp3 — Soft, Low-Pitched, Dismissive Two-Card Face-Down Felt Muck Sweep:
    #    Two warm low-passed felt card slides (shhh-shhh) + quiet discard-pile thup (crisp <=8ms onset!).
    sl1 = trim_lead(load_stereo(kenney / "card_slide_01.wav", dur_s=0.22), thresh_ratio=0.36, pre_pad_ms=0.0)
    sl2 = trim_lead(load_stereo(kenney / "card_slide_02.wav", dur_s=0.24), thresh_ratio=0.14, pre_pad_ms=0.5)
    sl1 = butter_filter(sl1, (160.0, 3400.0), "bandpass", 2)
    sl2 = butter_filter(sl2, (140.0, 3000.0), "bandpass", 2)
    cloth_settle = trim_lead(load_stereo(usc / "heavy_cloth.flac", start_s=0.50, dur_s=0.28), thresh_ratio=0.10, pre_pad_ms=1.5)
    cloth_settle = butter_filter(cloth_settle, (140.0, 2200.0), "bandpass", 2)
    muck = np.zeros((int(round(0.44 * SR)), 2), dtype=np.float64)
    muck = mix_at(muck, normalize_rms(sl1, -20.2), 0.0, 1.5)
    muck = mix_at(muck, normalize_rms(sl2, -22.2), 0.072, -1.5)
    muck = mix_at(muck, normalize_rms(cloth_settle, -24.8), 0.165, -2.5)
    master_and_save_160k(
        muck,
        "poker_muck_fold.mp3",
        target_rms_db=-21.8,
        peak_ceiling_db=-5.2,
        fade_in_ms=0.0,
        fade_out_ms=110.0,
        strict_trim_onset=True,
    )

    # 6. poker_hole_squeeze.mp3 — Silky Close-Mic Two-Card Thumb Corner-Peel Bend:
    #    Gentle cardstock friction glide + subtle linen bend flex (replaces harsh card-riffle rip!).
    s_glide = trim_lead(load_stereo(kenney / "card_slide_03.wav", dur_s=0.32), thresh_ratio=0.08, pre_pad_ms=1.5)
    s_glide = butter_filter(s_glide, (220.0, 4600.0), "bandpass", 2)
    s_cloth = trim_lead(load_stereo(usc / "heavy_cloth.flac", start_s=0.54, dur_s=0.38), thresh_ratio=0.08, pre_pad_ms=2.0)
    s_cloth = butter_filter(s_cloth, (240.0, 3600.0), "bandpass", 2)
    s_tick = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.06), thresh_ratio=0.20, pre_pad_ms=0.5)
    s_tick = butter_filter(s_tick, (320.0, 4200.0), "bandpass", 2)
    s_tick = np.clip(normalize_rms(s_tick, -26.0), -0.14, 0.14)
    sq = np.zeros((int(round(0.46 * SR)), 2), dtype=np.float64)
    sq = mix_at(sq, np.clip(normalize_rms(s_cloth, -22.0), -0.24, 0.24), 0.0, -0.5)
    sq = mix_at(sq, np.clip(normalize_rms(s_glide, -21.5), -0.26, 0.26), 0.032, 0.0)
    sq = mix_at(sq, s_tick, 0.235, -3.5)
    master_and_save_160k(
        sq,
        "poker_hole_squeeze.mp3",
        target_rms_db=-23.5,
        peak_ceiling_db=-5.2,
        fade_in_ms=3.0,
        fade_out_ms=135.0,
    )


def build_c3_pass2_sfx() -> None:
    """C3 Pass-2 Cold-Ear Escalations: War 4th-card TV clash, clean downbeat Wild-8 swagger, sparkling Gin meld glint."""
    v2 = CACHE / "v2_music"
    s4m = CACHE / "stage4_masters"
    kenney = CACHE / "kenney_cc0_raw"

    # 7. war_flip_impact.mp3 — Prime-Time TV War 4th-Card Clash Reveal (Plate 16):
    #    Crisp <5ms heavy leather-and-linen card SLAM + real concert timpani chest boom + subtle antique brass shimmer!
    w_snap = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.12), thresh_ratio=0.35, pre_pad_ms=0.0)
    w_snap = np.clip(normalize_rms(w_snap, -19.5), -0.24, 0.24)
    w_slap = trim_lead(load_stereo(SFX_DIR / "leather_card_slap_01.wav", dur_s=0.22), thresh_ratio=0.20, pre_pad_ms=0.2)
    w_slap = np.clip(normalize_rms(w_slap, -20.0), -0.24, 0.24)
    timp = trim_lead(load_stereo(CACHE / "timpani_1.wav", dur_s=1.10), thresh_ratio=0.14, pre_pad_ms=1.0)
    timp = butter_filter(timp, (60.0, 2600.0), "bandpass", 2)
    timp = apply_fades(fit_length(timp, 0.96), fade_in_ms=2.0, fade_out_ms=280.0)
    timp = normalize_rms(timp, -18.5)
    bell = trim_lead(load_stereo(CACHE / "tbell_G4.wav", dur_s=0.95), thresh_ratio=0.10, pre_pad_ms=1.5)
    bell = butter_filter(bell, (650.0, 8200.0), "bandpass", 2)
    bell = apply_fades(fit_length(bell, 0.88), fade_in_ms=6.0, fade_out_ms=340.0)
    bell = normalize_rms(bell, -25.5)
    war_out = np.zeros((int(round(1.04 * SR)), 2), dtype=np.float64)
    war_out = mix_at(war_out, w_snap, 0.0, 1.5)
    war_out = mix_at(war_out, w_slap, 0.004, 0.5)
    war_out = mix_at(war_out, timp, 0.008, 1.8)
    war_out = mix_at(war_out, bell, 0.024, -4.0)
    master_and_save_160k(
        war_out,
        "war_flip_impact.mp3",
        target_rms_db=-20.8,
        peak_ceiling_db=-4.6,
        fade_in_ms=0.0,
        fade_out_ms=260.0,
        strict_trim_onset=True,
    )

    # 8. crazy_eight_wild_swagger.mp3 (Take 1) — Crisp <5ms card snap + clean downbeat U.S. Army Blues
    #    live big-band jazz brass turnaround (pairs dynamically with Take 2 slap-bass funk!).
    c8_snap = trim_lead(load_stereo(kenney / "card_snap_02.wav", dur_s=0.10), thresh_ratio=0.32, pre_pad_ms=0.0)
    c8_snap = np.clip(normalize_rms(c8_snap, -19.0), -0.40, 0.40)
    brass = load_stereo(s4m / "ab_bugablue.mp3", start_s=0.02, dur_s=1.18)
    brass = trim_lead(brass, thresh_ratio=0.10, pre_pad_ms=2.0)
    brass = apply_fades(fit_length(brass, 1.08), fade_in_ms=6.0, fade_out_ms=280.0)
    brass = normalize_rms(brass, -20.0)
    c8_out = np.zeros((int(round(1.14 * SR)), 2), dtype=np.float64)
    c8_out = mix_at(c8_out, c8_snap, 0.0, 2.5)
    c8_out = mix_at(c8_out, brass, 0.018, 0.0)
    master_and_save_160k(
        c8_out,
        "crazy_eight_wild_swagger.mp3",
        target_rms_db=-21.0,
        peak_ceiling_db=-4.8,
        fade_in_ms=0.0,
        fade_out_ms=260.0,
        strict_trim_onset=True,
    )

    # 9. gin_meld_glint.mp3 (Take 1) — Crisp <5ms 3-card fan snap + sparkling bright Maurizio Oddone
    #    classical nylon-guitar high major chord arpeggio (replaces dull dark single low note!).
    gm_snap = trim_lead(load_stereo(kenney / "card_snap_01.wav", dur_s=0.10), thresh_ratio=0.32, pre_pad_ms=0.0)
    gm_snap = np.clip(normalize_rms(gm_snap, -18.5), -0.42, 0.42)
    gm_gtr = load_stereo(v2 / "park_tarrega_gran_vals.ogg", start_s=4.55, dur_s=0.98)
    gm_gtr = trim_lead(gm_gtr, thresh_ratio=0.08, pre_pad_ms=1.5)
    gm_gtr = butter_filter(gm_gtr, (220.0, 11000.0), "bandpass", 2)
    gm_gtr = apply_fades(fit_length(gm_gtr, 0.90), fade_in_ms=6.0, fade_out_ms=280.0)
    gm_gtr = normalize_rms(gm_gtr, -20.6)
    gm_out = np.zeros((int(round(0.95 * SR)), 2), dtype=np.float64)
    gm_out = mix_at(gm_out, gm_snap, 0.0, 3.0)
    gm_out = mix_at(gm_out, gm_gtr, 0.016, 0.0)
    master_and_save_160k(
        gm_out,
        "gin_meld_glint.mp3",
        target_rms_db=-21.2,
        peak_ceiling_db=-4.8,
        fade_in_ms=0.0,
        fade_out_ms=250.0,
        strict_trim_onset=True,
    )


if __name__ == "__main__":
    build_track_10_rooftop_neosoul()
    build_c3_sfx()
    build_c3_pass2_sfx()
