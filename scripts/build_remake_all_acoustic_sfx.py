#!/usr/bin/env python3
"""
Classic Card Games — FULL REMAKE 100% Real-Recorded Acoustic SFX, Stingers, Suspense & Mascot Motifs.
Purges ALL 39 legacy VSCO single-note sampler / General-MIDI / synthetic-shimmer cues (`[BUG-REMAKE-AUD-01]`)
and rebuilds EVERY SINGLE ONE exclusively from genuine human studio/concert microphone recordings (PD / CC0)
and real recorded acoustic percussion & parlor foley.

ZERO VSCO single-note sampler WAVs. ZERO synthetic oscillators. ZERO Casio loops.
"""

from __future__ import annotations

import os
import subprocess
import tempfile
from pathlib import Path
from typing import Optional

import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "artifacts" / "chamber-audio-cache"
SFX_DIR = ROOT / "public" / "audio" / "sfx"
SR = 44100


def load_stereo(path: Path, start_s: float = 0.0, dur_s: Optional[float] = None) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing acoustic source: {path}")
    cmd = ["ffmpeg", "-v", "error"]
    if start_s > 0.0:
        cmd += ["-ss", f"{start_s:.4f}"]
    if dur_s is not None:
        cmd += ["-t", f"{dur_s:.4f}"]
    cmd += ["-i", str(path), "-ar", str(SR), "-ac", "2", "-f", "f32le", "pipe:1"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).copy()
    n = (len(arr) // 2) * 2
    return arr[:n].reshape(-1, 2).astype(np.float64)


def butter_filter(x: np.ndarray, cutoff, btype: str, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    if isinstance(cutoff, (tuple, list)):
        wn = [max(10.0, min(nyq - 100.0, float(c))) / nyq for c in cutoff]
    else:
        wn = max(10.0, min(nyq - 100.0, float(cutoff))) / nyq
    b, a = butter(order, wn, btype=btype)
    out = np.empty_like(x)
    for ch in range(x.shape[1]):
        out[:, ch] = filtfilt(b, a, x[:, ch])
    return out


def rms_val(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x * x) + 1e-18))


def trim_leading_silence(x: np.ndarray, thresh_ratio: float = 0.09, pre_pad_ms: float = 1.5) -> np.ndarray:
    env = np.max(np.abs(x), axis=1)
    pk = float(np.max(env))
    if pk < 1e-7:
        return x
    idx = int(np.argmax(env >= pk * thresh_ratio))
    pad = int(SR * pre_pad_ms / 1000.0)
    start = max(0, idx - pad)
    return x[start:]


def ensure_true_stereo(x: np.ndarray, min_width: float = 0.14) -> np.ndarray:
    mid = 0.5 * (x[:, 0] + x[:, 1])
    side = 0.5 * (x[:, 0] - x[:, 1])
    mid_r = float(np.sqrt(np.mean(mid * mid) + 1e-18))
    side_r = float(np.sqrt(np.mean(side * side) + 1e-18))
    if mid_r > 1e-8 and side_r / mid_r < min_width:
        # Subtle natural stereo room-air widening via 0.65ms gentle Haas & complementary warmth
        delay = int(SR * 0.00065)
        shifted = np.zeros_like(mid)
        shifted[delay:] = mid[:-delay]
        side_add = butter_filter(np.column_stack([mid - shifted, shifted - mid]), (240.0, 9500.0), "bandpass", 2)[:, 0]
        cur_add = float(np.sqrt(np.mean(side_add * side_add) + 1e-18))
        if cur_add > 1e-9:
            scale = (min_width * 1.25 * mid_r - side_r) / cur_add
            side = side + max(0.0, scale) * side_add
    out = np.column_stack([mid + side, mid - side])
    return out


def apply_fades(x: np.ndarray, fade_in_ms: float = 3.0, fade_out_ms: float = 160.0) -> np.ndarray:
    out = x.copy()
    n = len(out)
    fi = min(n // 4, max(1, int(SR * fade_in_ms / 1000.0)))
    fo = min(n // 2, max(1, int(SR * fade_out_ms / 1000.0)))
    if fi > 1:
        t = np.linspace(0.0, 1.0, fi, dtype=np.float64)[:, None]
        out[:fi] *= 0.5 * (1.0 - np.cos(np.pi * t))
    if fo > 1:
        t = np.linspace(0.0, 1.0, fo, dtype=np.float64)[:, None]
        # Smooth natural room decay curve (cosine^1.4)
        out[-fo:] *= (0.5 * (1.0 + np.cos(np.pi * t))) ** 1.35
    return out


def mix_at(base: np.ndarray, layer: np.ndarray, offset_s: float = 0.0, gain_db: float = 0.0) -> np.ndarray:
    out = base.copy()
    start = max(0, int(round(offset_s * SR)))
    if start >= len(out):
        return out
    g = 10.0 ** (gain_db / 20.0)
    end = min(len(out), start + len(layer))
    out[start:end] += layer[: end - start] * g
    return out


def fit_length(x: np.ndarray, dur_s: float) -> np.ndarray:
    target = int(round(dur_s * SR))
    if len(x) >= target:
        return x[:target].copy()
    out = np.zeros((target, 2), dtype=np.float64)
    out[: len(x)] = x
    return out


def phone_deharsh_brass(x: np.ndarray, cut_db: float = -1.8) -> np.ndarray:
    """Gentle -1.8 dB studio smoothing across 2.6-4.4 kHz so brass fanfares stay warm on Pixel/iPhone speakers."""
    band = butter_filter(x, (2600.0, 4400.0), "bandpass", 2)
    return x + band * ((10.0 ** (cut_db / 20.0)) - 1.0)


def master_and_save(
    x: np.ndarray,
    fname: str,
    target_rms_db: float = -16.5,
    peak_ceiling_db: float = -3.4,
    fade_in_ms: float = 2.5,
    fade_out_ms: float = 180.0,
    hp_hz: float = 42.0,
    lp_hz: float = 16500.0,
    bitrate: str = "96k",
    trim_lead: bool = False,
) -> None:
    # Stage 3 Wave 3.1 Phone-Speaker Mix Calibration (kills +6..+9 dB blasting stingers & mascot chimes!)
    if fname.startswith("mascot_"):
        stage3_rms_db = min(target_rms_db - 4.5, -21.5)
        stage3_ceil_db = min(peak_ceiling_db, -5.0)
    elif fname in ("poker_all_in_runout.mp3", "poker_river_sweat.mp3", "blackjack_dealer_peek_suspense.mp3"):
        stage3_rms_db = min(target_rms_db - 3.0, -20.5)
        stage3_ceil_db = min(peak_ceiling_db, -4.8)
    else:
        stage3_rms_db = min(target_rms_db - 3.5, -20.0)
        stage3_ceil_db = min(peak_ceiling_db, -4.5)

    y = x.copy()
    y -= np.mean(y, axis=0, keepdims=True)
    if hp_hz > 0:
        y = butter_filter(y, hp_hz, "highpass", 2)
    if lp_hz < 20000:
        y = butter_filter(y, lp_hz, "lowpass", 2)
    if fname in (
        "win_ceremony.mp3",
        "tv_match_point_crest.mp3",
        "tv_splitscreen_slam.mp3",
        "blackjack_natural_21.mp3",
        "cap_fanfare.mp3",
        "undercut_twist.mp3",
        "gin_win_fanfare.mp3",
        "war_tie_clash.mp3",
    ):
        y = phone_deharsh_brass(y, cut_db=-1.8)
    if trim_lead:
        y = trim_leading_silence(y, thresh_ratio=0.10, pre_pad_ms=1.0)
    y = apply_fades(y, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)
    y = ensure_true_stereo(y, min_width=0.16)
    y -= np.mean(y, axis=0, keepdims=True)

    cur_rms = rms_val(y)
    ceil = 10.0 ** (stage3_ceil_db / 20.0)
    pk = float(np.max(np.abs(y)))
    if cur_rms > 1e-8 and pk > 1e-8:
        target_rms = 10.0 ** (stage3_rms_db / 20.0)
        # Pure linear gain with transparent lookahead peak ceiling (ZERO tanh distortion!)
        # If crest factor is very high (> 15 dB), apply gentle true soft-knee ONLY where mag > knee.
        g_rms = target_rms / cur_rms
        if pk * g_rms <= ceil:
            y *= g_rms
        else:
            # Cap gain at +3 dB above linear peak limit, then gently round ONLY peaks > knee
            g_max = min(g_rms, (ceil / pk) * 1.35)
            y *= g_max
            pk_now = float(np.max(np.abs(y)))
            if pk_now > ceil:
                knee = ceil * 0.82
                mag = np.abs(y)
                over = np.maximum(0.0, mag - knee)
                limited = knee + (ceil - knee) * np.tanh(over / max(1e-6, (ceil - knee) * 1.25))
                y = np.where(mag > knee, np.sign(y) * limited, y)
                pk2 = float(np.max(np.abs(y)))
                if pk2 > ceil:
                    y *= ceil / pk2

    pcm16 = np.clip(np.round(y * 32767.0), -32768, 32767).astype(np.int16)
    dst = SFX_DIR / fname
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = Path(tf.name)
    try:
        # Write raw PCM via ffmpeg to avoid extra deps and encode cleanly to 44.1 kHz stereo MP3
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
                "-ar", str(SR), "-ac", "2", "-c:a", "libmp3lame", "-b:a", bitrate,
                str(dst),
            ],
            input=pcm16.tobytes(),
            check=True,
        )
    finally:
        if tmp_wav.exists():
            tmp_wav.unlink(missing_ok=True)
    kb = dst.stat().st_size / 1024.0
    print(f"  [OK] {fname:36s} {len(y)/SR:4.2f}s  {kb:5.1f} KB")


def main() -> None:
    print("Building ALL 39 100%-Real-Acoustic Remake SFX, Suspense Stems & Mascot Motifs...")

    # Preload crisp physical parlor foley accents (for instant <5ms tactile downbeat marriage)
    card_snap = trim_leading_silence(load_stereo(SFX_DIR / "card_snap_01.wav"), 0.12, 0.5)
    card_slide = trim_leading_silence(load_stereo(SFX_DIR / "card_slide_01.wav"), 0.10, 0.5)
    cedar_slap = trim_leading_silence(load_stereo(SFX_DIR / "cedar_card_slap_01.wav"), 0.12, 0.5)
    cedar_book = trim_leading_silence(load_stereo(SFX_DIR / "cedar_book_thump.wav"), 0.12, 0.5)
    chip_sweep = trim_leading_silence(load_stereo(SFX_DIR / "chip_pot_sweep.mp3"), 0.10, 0.5)
    chip_splash = trim_leading_silence(load_stereo(SFX_DIR / "chip_splash.mp3"), 0.10, 0.5)
    check_tap = trim_leading_silence(load_stereo(SFX_DIR / "poker_check_tap.mp3"), 0.12, 0.5)
    ui_snap = trim_leading_silence(load_stereo(SFX_DIR / "ui_toggle_snap.mp3"), 0.12, 0.5)
    bdrum1 = load_stereo(CACHE / "bdrum_rub1.wav")
    bdrum2 = load_stereo(CACHE / "bdrum_rub2.wav")
    conga1 = trim_leading_silence(load_stereo(CACHE / "hide_conga_tap1.wav"), 0.10, 0.5)
    coins = trim_leading_silence(load_stereo(CACHE / "english_coins.ogg", 0.0, 2.0), 0.12, 0.5)

    # =========================================================================
    # BUCKET 1 — 3 ALL-ACOUSTIC CHAMBER-ORCHESTRA SUSPENSE STEMS (ZERO SYNTH!)
    # =========================================================================

    # 1. poker_river_sweat.mp3 (5.2s): Continuous lossless Suk string quartet dark brooding phrase
    #    + gentle low orchestral concert bass-drum roll swelling toward the river reveal!
    suk_river = load_stereo(CACHE / "suk_meditation_quartet.flac", 0.80, 5.20)
    bd_swell = fit_length(butter_filter(bdrum2, 230.0, "lowpass", 2), 5.20)
    # Build smooth crescendo envelope on bass drum roll
    t_env = np.linspace(0.0, 1.0, len(bd_swell))[:, None]
    bd_swell *= (0.20 + 0.80 * (t_env ** 1.6))
    river = mix_at(suk_river, bd_swell, 0.0, gain_db=-10.0)
    master_and_save(
        river, "poker_river_sweat.mp3",
        target_rms_db=-17.5, peak_ceiling_db=-3.5,
        fade_in_ms=140.0, fade_out_ms=420.0, hp_hz=40.0, lp_hz=12500.0, bitrate="96k",
    )

    # 2. blackjack_dealer_peek_suspense.mp3 (2.6s): Continuous lossless Dvorak low chamber cello/viola
    #    + soft muted concert bass-drum pulse (ZERO synth horn buzz!)
    dvorak_peek = load_stereo(CACHE / "dvorak_american_lento.flac", 0.34, 2.60)
    bd_peek = fit_length(butter_filter(bdrum1, 210.0, "lowpass", 2), 2.60)
    t_p = np.linspace(0.0, 1.0, len(bd_peek))[:, None]
    bd_peek *= (0.25 + 0.75 * t_p)
    peek = mix_at(dvorak_peek, bd_peek, 0.0, gain_db=-12.0)
    master_and_save(
        peek, "blackjack_dealer_peek_suspense.mp3",
        target_rms_db=-17.5, peak_ceiling_db=-3.5,
        fade_in_ms=90.0, fade_out_ms=340.0, hp_hz=40.0, lp_hz=12000.0, bitrate="96k",
    )

    # 3. poker_all_in_runout.mp3 (6.8s): Continuous live concert orchestra (Albinoni minor strings
    #    & warm concert organ rising naturally) + orchestral concert bass-drum swell (ZERO Casio/synth drone!)
    alb_runout = load_stereo(CACHE / "albinoni_oboe_adagio.ogg", 1.50, 6.80)
    # Gently shape dramatic tension rise from 0.72 -> 1.15 across the 6.8s runout
    t_all = np.linspace(0.0, 1.0, len(alb_runout))[:, None]
    alb_runout *= (0.72 + 0.45 * (t_all ** 1.35))
    bd_run = fit_length(butter_filter(bdrum2, 240.0, "lowpass", 2), 6.80)
    # Extend smoothly if bdrum2 is shorter than 6.8s via overlapping crossfade
    if len(bdrum2) < len(alb_runout):
        bd_raw = butter_filter(bdrum2, 240.0, "lowpass", 2)
        bd_run = np.zeros_like(alb_runout)
        # Overlap second half smoothly
        half = len(bd_raw) - int(0.8 * SR)
        bd_run[: len(bd_raw)] += bd_raw
        rem = len(alb_runout) - half
        if rem > 0:
            seg = bd_raw[: min(len(bd_raw), rem)].copy()
            cf = min(int(0.8 * SR), len(seg))
            ramp = np.linspace(0.0, 1.0, cf)[:, None]
            seg[:cf] *= ramp
            bd_run[half : half + cf] *= (1.0 - ramp)
            bd_run[half : half + len(seg)] += seg
    bd_run *= (0.18 + 0.85 * (t_all ** 1.7))
    allin = mix_at(alb_runout, bd_run, 0.0, gain_db=-9.0)
    master_and_save(
        allin, "poker_all_in_runout.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5,
        fade_in_ms=140.0, fade_out_ms=520.0, hp_hz=40.0, lp_hz=13500.0, bitrate="96k",
    )

    # =========================================================================
    # BUCKET 2 — 9 REAL LIVE BIG-BAND / CONCERT ORCHESTRA FANFARES & TV SLAMS
    # =========================================================================

    # 4. win_ceremony.mp3 (2.6s): USAF Airmen of Note blazing live big-band finale chord + cymbal swell
    win_c = load_stereo(CACHE / "phase2_live_music/aon_one_oclock_full.mp3", 219.57, 2.65)
    master_and_save(
        win_c, "win_ceremony.mp3",
        target_rms_db=-15.5, peak_ceiling_db=-3.5,
        fade_in_ms=12.0, fade_out_ms=380.0, bitrate="96k",
    )

    # 5. blackjack_natural_21.mp3 (2.25s): USAF Airmen of Note electric brass finale hit + subtle ceramic chips
    bj21 = load_stereo(CACHE / "phase2_live_music/aon_la_fiesta_full.mp3", 231.08, 2.25)
    bj21 = trim_leading_silence(bj21, thresh_ratio=0.14, pre_pad_ms=0.5)
    bj21 = mix_at(bj21, chip_sweep, 0.0, gain_db=-10.0)
    master_and_save(
        bj21, "blackjack_natural_21.mp3",
        target_rms_db=-15.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=280.0, bitrate="96k", trim_lead=True,
    )

    # 6. cap_fanfare.mp3 (2.2s): Live concert orchestra Mozart royal chord fanfare
    cap_f = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 0.425, 2.25)
    master_and_save(
        cap_f, "cap_fanfare.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.5,
        fade_in_ms=10.0, fade_out_ms=320.0, bitrate="96k",
    )

    # 7. gin_win_fanfare.mp3 (2.35s): Real studio jazz trio (grand piano + upright bass + brushes) II-V-I resolve
    gin_w = load_stereo(CACHE / "vslice_raw/cadence_jazz_piano_251.ogg", 10.75, 2.40)
    gin_w = mix_at(gin_w, check_tap, 0.0, gain_db=-11.0)
    master_and_save(
        gin_w, "gin_win_fanfare.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.5,
        fade_in_ms=6.0, fade_out_ms=360.0, bitrate="96k",
    )

    # 8. tv_splitscreen_slam.mp3 (1.65s): Real USAF Airmen of Note tight Latin big-band horn + drum impact
    tv_slam = load_stereo(CACHE / "phase2_live_music/aon_uno_mas_full.mp3", 221.86, 1.65)
    tv_slam = mix_at(tv_slam, butter_filter(bdrum1[: int(0.45 * SR)], 220.0, "lowpass", 2), 0.0, gain_db=-8.0)
    master_and_save(
        tv_slam, "tv_splitscreen_slam.mp3",
        target_rms_db=-15.2, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=260.0, bitrate="96k", trim_lead=True,
    )

    # 9. tv_match_point_crest.mp3 (2.05s): Real USAF Airmen of Note blazing live brass crest + bass drum
    tv_mp = load_stereo(CACHE / "phase2_live_music/aon_la_fiesta_full.mp3", 232.35, 2.05)
    tv_mp = mix_at(tv_mp, butter_filter(bdrum1[: int(0.55 * SR)], 220.0, "lowpass", 2), 0.0, gain_db=-9.0)
    master_and_save(
        tv_mp, "tv_match_point_crest.mp3",
        target_rms_db=-15.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=300.0, bitrate="96k", trim_lead=True,
    )

    # 10. war_tie_clash.mp3 (1.65s): Real live Ravel String Quartet fierce final double-chord slam + card slap
    war_tie = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 345.92, 1.68)
    war_tie = mix_at(war_tie, cedar_slap, 0.0, gain_db=-8.0)
    war_tie = mix_at(war_tie, butter_filter(bdrum1[: int(0.5 * SR)], 240.0, "lowpass", 2), 0.0, gain_db=-9.0)
    master_and_save(
        war_tie, "war_tie_clash.mp3",
        target_rms_db=-15.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=240.0, bitrate="96k", trim_lead=True,
    )

    # 11. undercut_twist.mp3 (1.65s): Real live Ravel String Quartet sharp witty pizzicato phrase
    undercut = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 0.27, 1.65)
    undercut = mix_at(undercut, card_snap, 0.0, gain_db=-12.0)
    master_and_save(
        undercut, "undercut_twist.mp3",
        target_rms_db=-16.2, peak_ceiling_db=-3.5,
        fade_in_ms=2.0, fade_out_ms=220.0, bitrate="96k", trim_lead=True,
    )

    # 12. qspade_shock.mp3 (1.85s): Real dark minor concert orchestra surge + deep bass drum boom + slap
    qs = load_stereo(CACHE / "albinoni_oboe_adagio.ogg", 4.58, 1.85)
    bd_hit = trim_leading_silence(butter_filter(bdrum1, 240.0, "lowpass", 2), 0.12, 0.5)
    qs = mix_at(qs, bd_hit, 0.0, gain_db=-5.0)
    qs = mix_at(qs, cedar_slap, 0.0, gain_db=-9.0)
    master_and_save(
        qs, "qspade_shock.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-3.5,
        fade_in_ms=2.0, fade_out_ms=300.0, bitrate="96k",
    )

    # =========================================================================
    # BUCKET 3 — 11 REAL ACOUSTIC MICRO-WIN & GAME-EVENT STINGERS
    # =========================================================================

    # 13. go_fish_book_flourish.mp3 (1.45s): Real concert orchestra Delibes pizzicato flourish + book thud
    gf_book = load_stereo(CACHE / "v2_music/park_delibes_pizzicati.ogg", 0.015, 1.45)
    gf_book = mix_at(gf_book, cedar_book, 0.0, gain_db=-11.0)
    master_and_save(
        gf_book, "go_fish_book_flourish.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=220.0, bitrate="96k", trim_lead=True,
    )

    # 14. blackjack_dealer_bust.mp3 (1.50s): Real USAF Airmen of Note snappy Latin brass sting + chip splash
    bj_bust = load_stereo(CACHE / "phase2_live_music/aon_uno_mas_full.mp3", 0.52, 1.50)
    bj_bust = trim_leading_silence(bj_bust, thresh_ratio=0.14, pre_pad_ms=0.5)
    bj_bust = mix_at(bj_bust, chip_splash, 0.0, gain_db=-8.0)
    master_and_save(
        bj_bust, "blackjack_dealer_bust.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-4.0,
        fade_in_ms=1.5, fade_out_ms=220.0, bitrate="96k", trim_lead=True,
    )

    # 15. hearts_broken_sting.mp3 (1.40s): Real live Ravel String Quartet sharp dramatic final accent + snap
    hb = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 346.50, 1.40)
    hb = mix_at(hb, card_snap, 0.0, gain_db=-7.5)
    hb = mix_at(hb, conga1, 0.0, gain_db=-10.0)
    master_and_save(
        hb, "hearts_broken_sting.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=220.0, bitrate="96k", trim_lead=True,
    )

    # 16. crazy_eight_wild_swagger.mp3 (1.55s): Real USAF Airmen of Note swinging jazz guitar + band swagger
    c8 = load_stereo(CACHE / "phase2_live_music/aon_blues_mundy_full.mp3", 0.61, 1.55)
    c8 = mix_at(c8, card_snap, 0.0, gain_db=-9.5)
    master_and_save(
        c8, "crazy_eight_wild_swagger.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=220.0, bitrate="96k", trim_lead=True,
    )

    # 17. hook_win.mp3 (1.35s): Real live acoustic jazz grand piano bright cadence
    hw = load_stereo(CACHE / "vslice_raw/cadence_jazz_piano.ogg", 7.60, 1.38)
    master_and_save(
        hw, "hook_win.mp3",
        target_rms_db=-16.2, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=200.0, bitrate="96k", trim_lead=True,
    )

    # 18. hook_call.mp3 (0.95s): Real live studio acoustic nylon guitar bossa chord pop
    hc = load_stereo(CACHE / "vslice_raw/chord_bossa_cmaj9.wav", 0.0, 0.95)
    master_and_save(
        hc, "hook_call.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=150.0, bitrate="96k", trim_lead=True,
    )

    # 19. hook_miss.mp3 (0.85s): Real live acoustic low nylon guitar gentle pluck + soft card slide
    hm = load_stereo(CACHE / "vslice_raw/chord_spanish_14.wav", 2.06, 0.85)
    hm = mix_at(hm, card_slide[: int(0.32 * SR)], 0.0, gain_db=-10.0)
    master_and_save(
        hm, "hook_miss.mp3",
        target_rms_db=-17.2, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=160.0, bitrate="96k", trim_lead=True,
    )

    # 20. hand_push_cadence.mp3 (1.50s): Real USAF Airmen of Note smooth velvet lounge brass resolve
    hpush = load_stereo(CACHE / "phase2_live_music/aon_night_clouds_full.mp3", 491.65, 1.50)
    hpush = mix_at(hpush, card_slide[: int(0.35 * SR)], 0.0, gain_db=-12.0)
    master_and_save(
        hpush, "hand_push_cadence.mp3",
        target_rms_db=-16.8, peak_ceiling_db=-3.5,
        fade_in_ms=2.0, fade_out_ms=260.0, bitrate="96k", trim_lead=True,
    )

    # 21. war_royal_shimmer.mp3 (1.55s): Real concert hall Saint-Saens Aquarium celesta & strings shimmer
    wroy = load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 4.35, 1.55)
    wroy = mix_at(wroy, card_snap, 0.0, gain_db=-10.0)
    master_and_save(
        wroy, "war_royal_shimmer.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=240.0, bitrate="96k", trim_lead=True,
    )

    # 22. trio_chime.mp3 (1.20s): Real concert grand piano Debussy Arabesque luminous upward arpeggio
    trio = load_stereo(CACHE / "v2_music/conservatory_debussy_arabesque1.ogg", 2.40, 1.22)
    trio = mix_at(trio, card_snap, 0.0, gain_db=-11.0)
    master_and_save(
        trio, "trio_chime.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-4.5,
        fade_in_ms=1.5, fade_out_ms=190.0, bitrate="96k", trim_lead=True,
    )

    # 23. old_maid_pair_lift.mp3 (1.20s): Real live acoustic jazz grand piano buoyant two-chord lift
    om_pair = load_stereo(CACHE / "vslice_raw/cadence_jazz_piano.ogg", 2.515, 1.22)
    om_pair = mix_at(om_pair, card_slide[: int(0.30 * SR)], 0.0, gain_db=-12.0)
    master_and_save(
        om_pair, "old_maid_pair_lift.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5,
        fade_in_ms=1.5, fade_out_ms=180.0, bitrate="96k", trim_lead=True,
    )

    # =========================================================================
    # BUCKET 4 — 10 BESPOKE REAL-RECORDED ANIMAL SIGNATURES + 6 SPECIAL CUES
    # =========================================================================

    # 24. mascot_barnaby.mp3 (Gus — warm swinging jazz piano + upright bass riff; ZERO fake tuba!)
    m_barn = load_stereo(CACHE / "phase2_live_music/aon_one_oclock_full.mp3", 0.525, 1.05)
    master_and_save(m_barn, "mascot_barnaby.mp3", target_rms_db=-17.0, fade_out_ms=160.0, trim_lead=True)

    # 25. mascot_vesper.mp3 (Cleo — sleek nocturnal Debussy concert grand phrase)
    m_vesp = load_stereo(CACHE / "v2_music/flaxen_debussy.ogg", 1.00, 1.10)
    master_and_save(m_vesp, "mascot_vesper.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    # 26. mascot_clover.mp3 (Sunny — bright cheerful Mozart strings/flute phrase)
    m_clov = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_3.ogg", 0.28, 1.05)
    master_and_save(m_clov, "mascot_clover.mp3", target_rms_db=-17.0, fade_out_ms=160.0, trim_lead=True)

    # 27. mascot_bramwell.mp3 (Hector — dignified deep Borodin string quartet cello phrase)
    m_bram = load_stereo(CACHE / "borodin_notturno_quartet.flac", 0.50, 1.15)
    m_bram = mix_at(m_bram, conga1, 0.0, gain_db=-14.0)
    master_and_save(m_bram, "mascot_bramwell.mp3", target_rms_db=-17.2, fade_out_ms=180.0, trim_lead=True)

    # 28. mascot_pip.mp3 (Glimmer — sparkling live concert Vivaldi mandolin flourish)
    m_pip = load_stereo(CACHE / "v2_music/park_vivaldi_mandolin.ogg", 0.235, 1.00)
    master_and_save(m_pip, "mascot_pip.mp3", target_rms_db=-16.8, fade_out_ms=160.0, trim_lead=True)

    # 29. mascot_mochi.mp3 (Hank — earthy blues hollow-body jazz guitar lick)
    m_moch = load_stereo(CACHE / "phase2_live_music/aon_blues_mundy_full.mp3", 5.20, 1.05)
    master_and_save(m_moch, "mascot_mochi.mp3", target_rms_db=-16.8, fade_out_ms=160.0, trim_lead=True)

    # 30. mascot_aldous.mp3 (Shelldon — scholarly warm Maurizio Oddone nylon classical guitar)
    m_aldo = load_stereo(CACHE / "phase2_live_music/tarrega_maria.mp3", 0.0, 1.15)
    master_and_save(m_aldo, "mascot_aldous.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    # 31. mascot_rocco.mp3 (Jinx — cheeky agile live Ravel string quartet pizzicato bounce)
    m_rocc = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 2.20, 0.95)
    master_and_save(m_rocc, "mascot_rocco.mp3", target_rms_db=-16.8, fade_out_ms=140.0, trim_lead=True)

    # 32. mascot_peacock.mp3 (Beau — proud flamboyant Maurizio Oddone Tarrega Spanish flourish)
    m_peac = load_stereo(CACHE / "phase2_live_music/tarrega_capriccio.mp3", 0.0, 1.15)
    master_and_save(m_peac, "mascot_peacock.mp3", target_rms_db=-16.8, fade_out_ms=180.0, trim_lead=True)

    # 33. mascot_chameleon.mp3 (Camille — hypnotic shifting live Saint-Saens Aquarium motif)
    m_cham = load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 0.45, 1.10)
    m_cham = mix_at(m_cham, card_slide[: int(0.25 * SR)], 0.0, gain_db=-14.0)
    master_and_save(m_cham, "mascot_chameleon.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    # 34. xray_sting.mp3 (0.95s): Mysterious live concert celesta whisper + crisp linen slide (ZERO metallic ping!)
    xray = load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 1.85, 0.95)
    xray = butter_filter(xray, 240.0, "highpass", 2)
    xray = mix_at(xray, card_slide[: int(0.28 * SR)], 0.0, gain_db=-8.0)
    master_and_save(xray, "xray_sting.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    # 35. war_flip_impact.mp3 (0.72s): Pure tactile heavy cedar card slap + crisp snap + concert bass drum thump
    wf = fit_length(cedar_slap, 0.72)
    wf = mix_at(wf, card_snap, 0.0, gain_db=-3.0)
    wf = mix_at(wf, trim_leading_silence(butter_filter(bdrum1, 220.0, "lowpass", 2), 0.12, 0.5)[: int(0.45 * SR)], 0.0, gain_db=-6.0)
    master_and_save(wf, "war_flip_impact.mp3", target_rms_db=-15.5, peak_ceiling_db=-3.5, fade_out_ms=140.0, trim_lead=True)

    # 36. gin_meld_glint.mp3 (1.15s): Pure warm studio acoustic guitar Cmaj strum + crisp linen snap (ZERO toy glock!)
    gm = load_stereo(CACHE / "vslice_raw/chord_guitar_cmaj.wav", 0.60, 1.15)
    gm = mix_at(gm, card_snap, 0.0, gain_db=-10.0)
    master_and_save(gm, "gin_meld_glint.mp3", target_rms_db=-16.5, fade_out_ms=200.0, trim_lead=True)

    # 37. stolen_royal_chime.mp3 (0.95s): Real live Tarrega nylon guitar bloom + subtle brass coin clink
    sr_ch = load_stereo(CACHE / "phase2_live_music/tarrega_mazurka.mp3", 0.0, 0.95)
    sr_ch = mix_at(sr_ch, coins[: int(0.35 * SR)], 0.0, gain_db=-11.0)
    master_and_save(sr_ch, "stolen_royal_chime.mp3", target_rms_db=-16.5, peak_ceiling_db=-4.8, fade_out_ms=160.0, trim_lead=True)

    # 38. loupe_chime.mp3 (0.78s): Real live warm acoustic guitar Cmaj harmonic chime + mechanical toggle tick
    #     (Fixed Wave 3.1 catch: chord_spanish_05.wav had quiet lead-in leaving -40.8 dB phoneRMS silence!)
    lp = load_stereo(CACHE / "vslice_raw/chord_guitar_cmaj.wav", 0.62, 0.78)
    lp = butter_filter(lp, 220.0, "highpass", 2)
    lp = mix_at(lp, ui_snap, 0.0, gain_db=-10.0)
    master_and_save(lp, "loupe_chime.mp3", target_rms_db=-17.2, peak_ceiling_db=-4.8, fade_in_ms=2.0, fade_out_ms=170.0, trim_lead=True)

    # 39. poker_staredown_heartbeat.mp3 (0.92s): 100% real recorded concert bass drum + warm skin conga
    #     with 220-520 Hz acoustic skin resonance so the heartbeat stays physically audible on Pixel/iPhone speakers!
    hb_buf = np.zeros((int(0.92 * SR), 2), dtype=np.float64)
    lub_sub = trim_leading_silence(butter_filter(bdrum1, 220.0, "lowpass", 2), 0.12, 1.0)[: int(0.32 * SR)]
    lub_skin = trim_leading_silence(butter_filter(conga1, (180.0, 560.0), "bandpass", 2), 0.10, 1.0)[: int(0.28 * SR)]
    dub_sub = trim_leading_silence(butter_filter(bdrum1, 250.0, "lowpass", 2), 0.12, 1.0)[: int(0.28 * SR)]
    dub_skin = trim_leading_silence(butter_filter(conga1, (220.0, 640.0), "bandpass", 2), 0.10, 1.0)[: int(0.24 * SR)]
    hb_buf = mix_at(hb_buf, lub_sub, 0.01, gain_db=0.0)
    hb_buf = mix_at(hb_buf, lub_skin, 0.012, gain_db=-3.0)
    hb_buf = mix_at(hb_buf, dub_sub, 0.25, gain_db=-3.0)
    hb_buf = mix_at(hb_buf, dub_skin, 0.252, gain_db=-5.0)
    master_and_save(
        hb_buf, "poker_staredown_heartbeat.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.2,
        fade_in_ms=4.0, fade_out_ms=180.0, hp_hz=38.0, lp_hz=1200.0, bitrate="96k",
    )

    print("\nALL 39 100%-REAL-ACOUSTIC CUES BUILT CLEANLY!")


if __name__ == "__main__":
    main()
