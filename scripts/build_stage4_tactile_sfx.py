#!/usr/bin/env python3
"""
THE CLASSICS — Stage 4 Triple-Leap 160 kbps Hi-Fi Acoustic SFX, Celebrations & Broadcast Stingers.

Upgrades ALL 44 legacy 96 kbps SFX MP3s + pond_splash_01..02 strictly from 285-1,308 kbps
lossless/hi-fi real human recordings -> TRUE 160 kbps stereo (LAME -q 0, 18.5 kHz open air,
atomic cross-directory os.replace(), ZERO .tmp files in public/).

Key Stage 4 Sonic Leaps:
  1. Purges ALL 9 remaining 24 kbps Airmen of Note clips -> replaced with 285 kbps U.S. Army Blues
     Live at Blues Alley US Gov PD originals (BugaBlue, Dance of the Stargazer, Bayou Farewell).
  2. Rebuilds weak go_fish_book_flourish.mp3 (cedar 4-card book settle + joyous 400 kbps Mozart
     Flute & Harp flourish) and rushed pond_splash_01..02.mp3 (organic gentle water drop + resonant marimba).
  3. Upgrades ALL orchestral suspense beds, celebrations, outcome cadences, crowd beds, tv_ask_sting,
     and 10 bespoke acoustic mascot signatures from 96 kbps -> TRUE 160 kbps stereo with gentle
     -1.8 dB 2.6-4.4 kHz brass de-harshing for non-fatiguing Pixel 11 Pro XL phone-speaker clarity.
  4. 100% ZERO human vocals / sighs / breaths / gasps across EVERY cue!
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
S4M = CACHE / "stage4_masters"
USC = CACHE / "usc_cc0"
OGA2 = CACHE / "oga_v2"
SFX_DIR = ROOT / "public" / "audio" / "sfx"
SR = 44100


def load_stereo(path: Path, start_s: float = 0.0, dur_s: Optional[float] = None) -> np.ndarray:
    if not path.exists():
        raise FileNotFoundError(f"Missing hi-fi acoustic source: {path}")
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


def unit_rms(x: np.ndarray) -> np.ndarray:
    return x / max(rms_val(x), 1e-9)


def trim_leading_silence(x: np.ndarray, thresh_ratio: float = 0.09, pre_pad_ms: float = 1.2) -> np.ndarray:
    env = np.max(np.abs(x), axis=1)
    pk = float(np.max(env))
    if pk < 1e-7:
        return x
    idx = int(np.argmax(env >= pk * thresh_ratio))
    pad = int(SR * pre_pad_ms / 1000.0)
    start = max(0, idx - pad)
    return x[start:]


def ensure_true_stereo(x: np.ndarray, min_width: float = 0.16) -> np.ndarray:
    mid = 0.5 * (x[:, 0] + x[:, 1])
    side = 0.5 * (x[:, 0] - x[:, 1])
    mid_r = float(np.sqrt(np.mean(mid * mid) + 1e-18))
    side_r = float(np.sqrt(np.mean(side * side) + 1e-18))
    if mid_r > 1e-8 and side_r / mid_r < min_width:
        delay = int(SR * 0.00065)
        shifted = np.zeros_like(mid)
        shifted[delay:] = mid[:-delay]
        side_add = butter_filter(np.column_stack([mid - shifted, shifted - mid]), (240.0, 9500.0), "bandpass", 2)[:, 0]
        cur_add = float(np.sqrt(np.mean(side_add * side_add) + 1e-18))
        if cur_add > 1e-9:
            scale = (min_width * 1.25 * mid_r - side_r) / cur_add
            side = side + max(0.0, scale) * side_add
    return np.column_stack([mid + side, mid - side])


def apply_fades(x: np.ndarray, fade_in_ms: float = 2.5, fade_out_ms: float = 160.0) -> np.ndarray:
    out = x.copy()
    n = len(out)
    fi = min(n // 4, max(1, int(SR * fade_in_ms / 1000.0)))
    fo = min(n // 2, max(1, int(SR * fade_out_ms / 1000.0)))
    if fi > 1:
        t = np.linspace(0.0, 1.0, fi, dtype=np.float64)[:, None]
        out[:fi] *= 0.5 * (1.0 - np.cos(np.pi * t))
    if fo > 1:
        t = np.linspace(0.0, 1.0, fo, dtype=np.float64)[:, None]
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


def phone_deharsh_brass(x: np.ndarray, cut_db: float = -2.0) -> np.ndarray:
    band = butter_filter(x, (2600.0, 4400.0), "bandpass", 2)
    return x + band * ((10.0 ** (cut_db / 20.0)) - 1.0)


def master_and_save_hifi(
    x: np.ndarray,
    fname: str,
    target_rms_db: float = -16.5,
    peak_ceiling_db: float = -3.4,
    fade_in_ms: float = 2.0,
    fade_out_ms: float = 180.0,
    hp_hz: float = 42.0,
    lp_hz: float = 17500.0,
    bitrate: str = "160k",
    trim_lead: bool = False,
    exact_rms_override: bool = False,
) -> None:
    if exact_rms_override:
        cal_rms_db = target_rms_db
        cal_ceil_db = peak_ceiling_db
    elif fname.startswith("mascot_"):
        cal_rms_db = min(target_rms_db - 4.5, -21.5)
        cal_ceil_db = min(peak_ceiling_db, -5.0)
    elif fname in ("poker_all_in_runout.mp3", "poker_river_sweat.mp3", "blackjack_dealer_peek_suspense.mp3"):
        cal_rms_db = min(target_rms_db - 3.0, -20.5)
        cal_ceil_db = min(peak_ceiling_db, -4.8)
    else:
        cal_rms_db = min(target_rms_db - 3.5, -20.0)
        cal_ceil_db = min(peak_ceiling_db, -4.5)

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
        "blackjack_dealer_bust.mp3",
        "cap_fanfare.mp3",
        "undercut_twist.mp3",
        "gin_win_fanfare.mp3",
        "war_tie_clash.mp3",
    ):
        y = phone_deharsh_brass(y, cut_db=-2.0)
    if trim_lead:
        y = trim_leading_silence(y, thresh_ratio=0.10, pre_pad_ms=0.8)
    y = apply_fades(y, fade_in_ms=fade_in_ms, fade_out_ms=fade_out_ms)
    y = ensure_true_stereo(y, min_width=0.16)
    y -= np.mean(y, axis=0, keepdims=True)

    cur_rms = rms_val(y)
    ceil = 10.0 ** (cal_ceil_db / 20.0)
    pk = float(np.max(np.abs(y)))
    if cur_rms > 1e-8 and pk > 1e-8:
        target_rms = 10.0 ** (cal_rms_db / 20.0)
        g_rms = target_rms / cur_rms
        if pk * g_rms <= ceil:
            y *= g_rms
        else:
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
    tf = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
    tmp_mp3 = Path(tf.name)
    tf.close()
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
                "-ar", str(SR), "-ac", "2", "-c:a", "libmp3lame",
                "-b:a", bitrate, "-compression_level", "0", "-cutoff", "18500",
                str(tmp_mp3),
            ],
            input=pcm16.tobytes(),
            check=True,
        )
        os.replace(str(tmp_mp3), str(dst))
    finally:
        if tmp_mp3.exists():
            tmp_mp3.unlink(missing_ok=True)
    kb = dst.stat().st_size / 1024.0
    print(f"  [S4-160k] {fname:36s} {len(y)/SR:4.2f}s  {kb:5.1f} KB")


def main() -> None:
    print("=== STAGE 4 TRIPLE-LEAP 160 KBPS HI-FI ACOUSTIC SFX & CELEBRATIONS ===")

    # Tactile lossless/hi-fi downbeat accents
    card_snap = trim_leading_silence(load_stereo(SFX_DIR / "card_snap_01.wav"), 0.12, 0.4)
    card_slide = trim_leading_silence(load_stereo(SFX_DIR / "card_slide_01.wav"), 0.10, 0.4)
    cedar_slap = trim_leading_silence(load_stereo(SFX_DIR / "cedar_card_slap_01.wav"), 0.12, 0.4)
    cedar_book = trim_leading_silence(load_stereo(SFX_DIR / "cedar_book_thump.wav"), 0.12, 0.4)
    chip_sweep = trim_leading_silence(load_stereo(SFX_DIR / "chip_pot_sweep.mp3"), 0.10, 0.4)
    chip_splash = trim_leading_silence(load_stereo(SFX_DIR / "chip_splash.mp3"), 0.10, 0.4)
    check_tap = trim_leading_silence(load_stereo(SFX_DIR / "poker_check_tap.mp3"), 0.12, 0.4)
    ui_snap = trim_leading_silence(load_stereo(SFX_DIR / "ui_toggle_snap.mp3"), 0.12, 0.4)
    felt_tap = trim_leading_silence(load_stereo(SFX_DIR / "felt_tap_01.mp3"), 0.12, 0.4)
    bdrum1 = load_stereo(CACHE / "bdrum_rub1.wav")
    bdrum2 = load_stereo(CACHE / "bdrum_rub2.wav")
    conga1 = trim_leading_silence(load_stereo(CACHE / "hide_conga_tap1.wav"), 0.10, 0.4)
    clave1 = trim_leading_silence(load_stereo(CACHE / "wood_clave_1.wav"), 0.10, 0.4)
    coins = trim_leading_silence(load_stereo(CACHE / "english_coins.ogg", 0.0, 2.0), 0.12, 0.4)

    # =========================================================================
    # 1. ALL 3 ORCHESTRAL SUSPENSE STEMS (UPGRADED TO 160 KBPS OPEN STEREO)
    # =========================================================================
    suk_river = load_stereo(CACHE / "suk_meditation_quartet.flac", 0.80, 5.20)
    bd_swell = fit_length(butter_filter(bdrum2, 230.0, "lowpass", 2), 5.20)
    t_env = np.linspace(0.0, 1.0, len(bd_swell))[:, None]
    bd_swell *= (0.20 + 0.80 * (t_env ** 1.6))
    master_and_save_hifi(
        mix_at(suk_river, bd_swell, 0.0, gain_db=-10.0),
        "poker_river_sweat.mp3",
        target_rms_db=-17.5, peak_ceiling_db=-3.5, fade_in_ms=140.0, fade_out_ms=420.0, hp_hz=40.0, lp_hz=13500.0,
    )

    dvorak_peek = load_stereo(CACHE / "dvorak_american_lento.flac", 0.34, 2.60)
    bd_peek = fit_length(butter_filter(bdrum1, 210.0, "lowpass", 2), 2.60)
    bd_peek *= (0.25 + 0.75 * np.linspace(0.0, 1.0, len(bd_peek))[:, None])
    master_and_save_hifi(
        mix_at(dvorak_peek, bd_peek, 0.0, gain_db=-12.0),
        "blackjack_dealer_peek_suspense.mp3",
        target_rms_db=-17.5, peak_ceiling_db=-3.5, fade_in_ms=90.0, fade_out_ms=340.0, hp_hz=40.0, lp_hz=13000.0,
    )

    alb_runout = load_stereo(CACHE / "albinoni_oboe_adagio.ogg", 1.50, 6.80)
    t_all = np.linspace(0.0, 1.0, len(alb_runout))[:, None]
    alb_runout *= (0.72 + 0.45 * (t_all ** 1.35))
    bd_raw = butter_filter(bdrum2, 240.0, "lowpass", 2)
    bd_run = np.zeros_like(alb_runout)
    if len(bd_raw) >= len(alb_runout):
        bd_run = bd_raw[: len(alb_runout)].copy()
    else:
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
    master_and_save_hifi(
        mix_at(alb_runout, bd_run, 0.0, gain_db=-9.0),
        "poker_all_in_runout.mp3",
        target_rms_db=-16.5, peak_ceiling_db=-3.5, fade_in_ms=140.0, fade_out_ms=520.0, hp_hz=40.0, lp_hz=14500.0,
    )

    # =========================================================================
    # 2. HERO CELEBRATIONS, OUTCOMES & TV BROADCAST SLAMS (285-400 KBPS MASTERS!)
    # =========================================================================

    # win_ceremony.mp3 (2.65s): 285 kbps U.S. Army Blues Dance of the Stargazer blazing brass finale (ends BEFORE applause!)
    win_c = load_stereo(S4M / "ab_dance_stargazer.mp3", 688.15, 2.75)
    master_and_save_hifi(
        win_c, "win_ceremony.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_in_ms=14.0, fade_out_ms=420.0,
    )

    # tv_match_point_crest.mp3 (2.10s): 285 kbps U.S. Army Blues soaring brass crest + bass drum slam
    tv_mp = load_stereo(S4M / "ab_dance_stargazer.mp3", 689.20, 2.15)
    tv_mp = mix_at(tv_mp, butter_filter(bdrum1[: int(0.50 * SR)], 220.0, "lowpass", 2), 0.0, gain_db=-9.0)
    master_and_save_hifi(
        tv_mp, "tv_match_point_crest.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=320.0, trim_lead=True,
    )

    # tv_splitscreen_slam.mp3 (1.60s): 285 kbps U.S. Army Blues BugaBlue tight big-band brass impact + bass drum!
    tv_slam = load_stereo(S4M / "ab_bugablue.mp3", 0.50, 1.65)
    tv_slam = mix_at(tv_slam, butter_filter(bdrum1[: int(0.45 * SR)], 220.0, "lowpass", 2), 0.0, gain_db=-8.5)
    master_and_save_hifi(
        tv_slam, "tv_splitscreen_slam.mp3",
        target_rms_db=-15.6, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=260.0, trim_lead=True,
    )

    # blackjack_natural_21.mp3 (2.15s): 285 kbps BugaBlue brass hit + sparkling chip sweep!
    bj21 = load_stereo(S4M / "ab_bugablue.mp3", 0.50, 2.20)
    bj21 = trim_leading_silence(bj21, thresh_ratio=0.14, pre_pad_ms=0.5)
    bj21 = mix_at(bj21, chip_sweep, 0.0, gain_db=-9.5)
    master_and_save_hifi(
        bj21, "blackjack_natural_21.mp3",
        target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=300.0, trim_lead=True,
    )

    # blackjack_dealer_bust.mp3 (1.45s): 285 kbps BugaBlue snappy swinging horn stab + ceramic chip splash!
    bj_bust = load_stereo(S4M / "ab_bugablue.mp3", 40.32, 1.48)
    bj_bust = trim_leading_silence(bj_bust, thresh_ratio=0.14, pre_pad_ms=0.5)
    bj_bust = mix_at(bj_bust, chip_splash, 0.0, gain_db=-8.0)
    master_and_save_hifi(
        bj_bust, "blackjack_dealer_bust.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.0, fade_in_ms=1.5, fade_out_ms=220.0, trim_lead=True,
    )

    # crazy_eight_wild_swagger.mp3 (1.55s): 285 kbps Stargazer swinging hollow-body jazz guitar swagger + card snap!
    c8 = load_stereo(S4M / "ab_dance_stargazer.mp3", 180.50, 1.55)
    c8 = mix_at(c8, card_snap, 0.0, gain_db=-9.0)
    master_and_save_hifi(
        c8, "crazy_eight_wild_swagger.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=220.0, trim_lead=True,
    )

    # hand_push_cadence.mp3 (1.65s): 285 kbps Bayou Farewell velvety grand piano + flugelhorn resolve + card slide!
    hpush = load_stereo(S4M / "ab_bayou_farewell.mp3", 425.10, 1.65)
    hpush = mix_at(hpush, card_slide[: int(0.32 * SR)], 0.0, gain_db=-11.5)
    master_and_save_hifi(
        hpush, "hand_push_cadence.mp3",
        target_rms_db=-16.8, peak_ceiling_db=-4.2, fade_in_ms=2.0, fade_out_ms=300.0, trim_lead=True,
    )

    # hand_loss_cadence.mp3 (2.30s): Warm close-mic felt upright piano + bowed lossless Dvorak cello (160 kbps!)
    piano_loss = load_stereo(OGA2 / "december_piano.ogg", 12.65, 2.30)
    cello_loss = butter_filter(load_stereo(CACHE / "dvorak_american_lento.flac", 3.05, 2.30), (70.0, 560.0), "bandpass", 2)
    n_loss = min(len(piano_loss), len(cello_loss))
    t_l = np.linspace(0.0, 1.0, n_loss)[:, None]
    hloss = unit_rms(piano_loss[:n_loss]) * (1.0 - 0.35 * (t_l ** 1.4))
    hloss += unit_rms(cello_loss[:n_loss]) * (0.28 * np.sin(np.pi * np.minimum(1.0, t_l / 0.85)) ** 0.7)
    hloss = mix_at(hloss, unit_rms(felt_tap[: int(0.28 * SR)]), 0.0, gain_db=-16.0)
    master_and_save_hifi(
        hloss, "hand_loss_cadence.mp3",
        target_rms_db=-21.5, peak_ceiling_db=-4.8, fade_in_ms=6.0, fade_out_ms=420.0,
        hp_hz=45.0, lp_hz=13500.0, exact_rms_override=True,
    )

    # go_fish_book_flourish.mp3 (1.65s): REBUILT! Crisp 4-card cedar stack settle + joyous 400 kbps Mozart Flute & Harp!
    moz_book = load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 0.42, 1.65)
    gf_book = mix_at(moz_book, cedar_book, 0.0, gain_db=-7.5)
    master_and_save_hifi(
        gf_book, "go_fish_book_flourish.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=260.0, trim_lead=True,
    )

    # pond_splash_01..02.mp3 (0.62s): REBUILT! Gentle organic water plop + warm resonant acoustic marimba/harp drop!
    river_raw = load_stereo(USC / "gentle_river.flac", 2.0, 4.0)
    mar_c4 = trim_leading_silence(load_stereo(CACHE / "marimba_C4.wav", 0.0, 0.60), 0.08, 0.4)
    harp_d4 = trim_leading_silence(load_stereo(CACHE / "harp_D4.wav", 0.0, 0.60), 0.08, 0.4)
    for idx_sp, (riv_off, tone_clip, name_sp) in enumerate([
        (0.2, mar_c4, "pond_splash_01.mp3"),
        (1.6, harp_d4, "pond_splash_02.mp3"),
    ]):
        n_sp = int(0.62 * SR)
        seg_r = river_raw[int(riv_off * SR) : int(riv_off * SR) + n_sp].copy()
        seg_r = butter_filter(seg_r, (320.0, 4200.0), "bandpass", 2)
        t_sp = np.linspace(0.0, 1.0, n_sp)[:, None]
        seg_r *= np.exp(-t_sp * 5.2) * np.minimum(1.0, t_sp * 24.0)
        sp_buf = unit_rms(seg_r) * 0.42
        sp_buf = mix_at(sp_buf, unit_rms(fit_length(tone_clip, 0.45)) * 0.58, 0.0, gain_db=0.0)
        master_and_save_hifi(
            sp_buf, name_sp,
            target_rms_db=-20.8, peak_ceiling_db=-4.6, fade_in_ms=1.5, fade_out_ms=95.0,
            hp_hz=150.0, lp_hz=8500.0, trim_lead=True, exact_rms_override=True,
        )

    # cap_fanfare, gin_win_fanfare, war_tie_clash, undercut_twist, qspade_shock, hearts_broken_sting -> 160 kbps!
    master_and_save_hifi(
        load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_1.ogg", 0.425, 2.25),
        "cap_fanfare.mp3", target_rms_db=-16.0, peak_ceiling_db=-3.8, fade_in_ms=10.0, fade_out_ms=320.0,
    )

    gin_w = mix_at(load_stereo(CACHE / "vslice_raw/cadence_jazz_piano_251.ogg", 10.75, 2.40), check_tap, 0.0, gain_db=-11.0)
    master_and_save_hifi(gin_w, "gin_win_fanfare.mp3", target_rms_db=-16.0, peak_ceiling_db=-3.8, fade_in_ms=6.0, fade_out_ms=360.0)

    war_tie = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 345.92, 1.68)
    war_tie = mix_at(war_tie, cedar_slap, 0.0, gain_db=-8.0)
    war_tie = mix_at(war_tie, butter_filter(bdrum1[: int(0.5 * SR)], 240.0, "lowpass", 2), 0.0, gain_db=-9.0)
    master_and_save_hifi(war_tie, "war_tie_clash.mp3", target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=240.0, trim_lead=True)

    undercut = mix_at(load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 0.27, 1.65), card_snap, 0.0, gain_db=-12.0)
    master_and_save_hifi(undercut, "undercut_twist.mp3", target_rms_db=-16.2, peak_ceiling_db=-3.8, fade_in_ms=2.0, fade_out_ms=220.0, trim_lead=True)

    qs = load_stereo(CACHE / "albinoni_oboe_adagio.ogg", 4.58, 1.85)
    bd_hit = trim_leading_silence(butter_filter(bdrum1, 240.0, "lowpass", 2), 0.12, 0.5)
    qs = mix_at(qs, bd_hit, 0.0, gain_db=-5.0)
    qs = mix_at(qs, cedar_slap, 0.0, gain_db=-9.0)
    master_and_save_hifi(qs, "qspade_shock.mp3", target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_in_ms=2.0, fade_out_ms=300.0)

    hb = load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 346.50, 1.40)
    hb = mix_at(hb, card_snap, 0.0, gain_db=-7.5)
    hb = mix_at(hb, conga1, 0.0, gain_db=-10.0)
    master_and_save_hifi(hb, "hearts_broken_sting.mp3", target_rms_db=-16.0, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=220.0, trim_lead=True)

    # hook_win, hook_call, hook_miss, war_royal_shimmer, trio_chime, old_maid_pair_lift -> 160 kbps!
    master_and_save_hifi(load_stereo(CACHE / "vslice_raw/cadence_jazz_piano.ogg", 7.60, 1.38), "hook_win.mp3", target_rms_db=-16.2, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=200.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "vslice_raw/chord_bossa_cmaj9.wav", 0.0, 0.95), "hook_call.mp3", target_rms_db=-16.5, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=150.0, trim_lead=True)
    hm = mix_at(load_stereo(CACHE / "vslice_raw/chord_spanish_14.wav", 2.06, 0.85), card_slide[: int(0.32 * SR)], 0.0, gain_db=-10.0)
    master_and_save_hifi(hm, "hook_miss.mp3", target_rms_db=-17.2, peak_ceiling_db=-4.0, fade_in_ms=1.5, fade_out_ms=160.0, trim_lead=True)
    wroy = mix_at(load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 4.35, 1.55), card_snap, 0.0, gain_db=-10.0)
    master_and_save_hifi(wroy, "war_royal_shimmer.mp3", target_rms_db=-16.5, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=240.0, trim_lead=True)
    trio = mix_at(load_stereo(CACHE / "v2_music/conservatory_debussy_arabesque1.ogg", 2.40, 1.22), card_snap, 0.0, gain_db=-11.0)
    master_and_save_hifi(trio, "trio_chime.mp3", target_rms_db=-16.5, peak_ceiling_db=-4.5, fade_in_ms=1.5, fade_out_ms=190.0, trim_lead=True)
    om_pair = mix_at(load_stereo(CACHE / "vslice_raw/cadence_jazz_piano.ogg", 2.515, 1.22), card_slide[: int(0.30 * SR)], 0.0, gain_db=-12.0)
    master_and_save_hifi(om_pair, "old_maid_pair_lift.mp3", target_rms_db=-16.5, peak_ceiling_db=-3.8, fade_in_ms=1.5, fade_out_ms=180.0, trim_lead=True)

    # =========================================================================
    # 3. 10 BESPOKE ACOUSTIC MASCOT SIGNATURES + 7 SPECIAL / BROADCAST CUES (160 KBPS!)
    # =========================================================================
    # Upgraded barnaby & mochi from 24k aon -> 285-320k hi-fi live jazz!
    master_and_save_hifi(load_stereo(S4M / "ab_dance_stargazer.mp3", 180.20, 1.05), "mascot_barnaby.mp3", target_rms_db=-17.0, fade_out_ms=160.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "v2_music/flaxen_debussy.ogg", 1.00, 1.10), "mascot_vesper.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "v2_music/kitchen_mozart_flute_harp_3.ogg", 0.28, 1.05), "mascot_clover.mp3", target_rms_db=-17.0, fade_out_ms=160.0, trim_lead=True)
    m_bram = mix_at(load_stereo(CACHE / "borodin_notturno_quartet.flac", 0.50, 1.15), conga1, 0.0, gain_db=-14.0)
    master_and_save_hifi(m_bram, "mascot_bramwell.mp3", target_rms_db=-17.2, fade_out_ms=180.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "v2_music/park_vivaldi_mandolin.ogg", 0.235, 1.00), "mascot_pip.mp3", target_rms_db=-16.8, fade_out_ms=160.0, trim_lead=True)
    master_and_save_hifi(load_stereo(S4M / "ab_bayou_farewell.mp3", 120.20, 1.05), "mascot_mochi.mp3", target_rms_db=-16.8, fade_out_ms=160.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "phase2_live_music/tarrega_maria.mp3", 0.0, 1.15), "mascot_aldous.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "v2_music/velvet_ravel_quartet2.ogg", 2.20, 0.95), "mascot_rocco.mp3", target_rms_db=-16.8, fade_out_ms=140.0, trim_lead=True)
    master_and_save_hifi(load_stereo(CACHE / "phase2_live_music/tarrega_capriccio.mp3", 0.0, 1.15), "mascot_peacock.mp3", target_rms_db=-16.8, fade_out_ms=180.0, trim_lead=True)
    m_cham = mix_at(load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 0.45, 1.10), card_slide[: int(0.25 * SR)], 0.0, gain_db=-14.0)
    master_and_save_hifi(m_cham, "mascot_chameleon.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    # xray_sting, war_flip_impact, gin_meld_glint, stolen_royal_chime, loupe_chime, poker_staredown_heartbeat -> 160 kbps!
    xray = butter_filter(load_stereo(CACHE / "v2_music/aquarium_saint_saens.ogg", 1.85, 0.95), 240.0, "highpass", 2)
    xray = mix_at(xray, card_slide[: int(0.28 * SR)], 0.0, gain_db=-8.0)
    master_and_save_hifi(xray, "xray_sting.mp3", target_rms_db=-17.0, fade_out_ms=180.0, trim_lead=True)

    wf = fit_length(cedar_slap, 0.72)
    wf = mix_at(wf, card_snap, 0.0, gain_db=-3.0)
    wf = mix_at(wf, trim_leading_silence(butter_filter(bdrum1, 220.0, "lowpass", 2), 0.12, 0.5)[: int(0.45 * SR)], 0.0, gain_db=-6.0)
    master_and_save_hifi(wf, "war_flip_impact.mp3", target_rms_db=-15.8, peak_ceiling_db=-3.8, fade_out_ms=140.0, trim_lead=True)

    gm = mix_at(load_stereo(CACHE / "vslice_raw/chord_guitar_cmaj.wav", 0.60, 1.15), card_snap, 0.0, gain_db=-10.0)
    master_and_save_hifi(gm, "gin_meld_glint.mp3", target_rms_db=-16.5, fade_out_ms=200.0, trim_lead=True)

    sr_ch = mix_at(load_stereo(CACHE / "phase2_live_music/tarrega_mazurka.mp3", 0.0, 0.95), coins[: int(0.35 * SR)], 0.0, gain_db=-11.0)
    master_and_save_hifi(sr_ch, "stolen_royal_chime.mp3", target_rms_db=-16.5, peak_ceiling_db=-4.8, fade_out_ms=160.0, trim_lead=True)

    lp = butter_filter(load_stereo(CACHE / "vslice_raw/chord_guitar_cmaj.wav", 0.62, 0.78), 220.0, "highpass", 2)
    lp = mix_at(lp, ui_snap, 0.0, gain_db=-10.0)
    master_and_save_hifi(lp, "loupe_chime.mp3", target_rms_db=-17.2, peak_ceiling_db=-4.8, fade_in_ms=2.0, fade_out_ms=170.0, trim_lead=True)

    hb_buf = np.zeros((int(0.92 * SR), 2), dtype=np.float64)
    lub_sub = trim_leading_silence(butter_filter(bdrum1, 220.0, "lowpass", 2), 0.12, 1.0)[: int(0.32 * SR)]
    lub_skin = trim_leading_silence(butter_filter(conga1, (180.0, 560.0), "bandpass", 2), 0.10, 1.0)[: int(0.28 * SR)]
    dub_sub = trim_leading_silence(butter_filter(bdrum1, 250.0, "lowpass", 2), 0.12, 1.0)[: int(0.28 * SR)]
    dub_skin = trim_leading_silence(butter_filter(conga1, (220.0, 640.0), "bandpass", 2), 0.10, 1.0)[: int(0.24 * SR)]
    hb_buf = mix_at(hb_buf, lub_sub, 0.01, gain_db=0.0)
    hb_buf = mix_at(hb_buf, lub_skin, 0.012, gain_db=-3.0)
    hb_buf = mix_at(hb_buf, dub_sub, 0.25, gain_db=-3.0)
    hb_buf = mix_at(hb_buf, dub_skin, 0.252, gain_db=-5.0)
    master_and_save_hifi(
        hb_buf, "poker_staredown_heartbeat.mp3",
        target_rms_db=-16.0, peak_ceiling_db=-4.2, fade_in_ms=4.0, fade_out_ms=180.0, hp_hz=38.0, lp_hz=1200.0,
    )

    # tv_ask_sting.mp3 (0.48s): Crisp ESPN wood-clave + warm muted horn stab (upgraded to 160 kbps!)
    horn_m = trim_leading_silence(load_stereo(CACHE / "horn_mute_D3.wav", 0.0, 0.45), 0.08, 0.4)
    ask_buf = fit_length(unit_rms(clave1) * 0.68, 0.48)
    ask_buf = mix_at(ask_buf, unit_rms(horn_m) * 0.44, 0.008, gain_db=0.0)
    master_and_save_hifi(
        ask_buf, "tv_ask_sting.mp3",
        target_rms_db=-22.5, peak_ceiling_db=-5.5, fade_in_ms=1.0, fade_out_ms=120.0,
        hp_hz=180.0, lp_hz=9500.0, trim_lead=True, exact_rms_override=True,
    )

    # crowd_studio_applause.mp3 & crowd_studio_murmur.mp3 -> 160 kbps warm non-vocal gallery polish!
    # (crowd_studio_gasp.mp3 is ALREADY pure non-vocal Dvorak string swell at 128k — upgrade cleanly to 160k too!)
    dvorak_gasp = load_stereo(CACHE / "dvorak_american_lento.flac", 32.0, 1.35)
    t_g = np.linspace(0.0, 1.0, len(dvorak_gasp))[:, None]
    dvorak_gasp *= np.sin(np.pi * np.minimum(1.0, t_g / 0.78)) ** 0.85
    master_and_save_hifi(
        dvorak_gasp, "crowd_studio_gasp.mp3",
        target_rms_db=-24.5, peak_ceiling_db=-7.5, fade_in_ms=80.0, fade_out_ms=340.0,
        hp_hz=110.0, lp_hz=7800.0, exact_rms_override=True,
    )
    app_raw = load_stereo(CACHE / "crowd_cc0/oga_applause_cc0.ogg", 0.25, 3.00)
    master_and_save_hifi(
        app_raw, "crowd_studio_applause.mp3",
        target_rms_db=-23.5, peak_ceiling_db=-7.0, fade_in_ms=90.0, fade_out_ms=520.0,
        hp_hz=180.0, lp_hz=7400.0, exact_rms_override=True,
    )
    # Hushed velvet gallery settling hush (smooth distant room-air settling, ZERO abrupt rustle/creak/voices!)
    mur_src = load_stereo(CACHE / "amb_clean_v4/oga_fireplace.wav", 12.0, 3.20)
    mur_cloth = load_stereo(USC / "heavy_cloth.flac", 3.5, 3.20)
    mur_air = butter_filter(mur_src, (220.0, 2400.0), "bandpass", 2)
    mur_soft = butter_filter(mur_cloth, (240.0, 2600.0), "bandpass", 2)
    n_m = int(3.00 * SR)
    t_m = np.linspace(0.0, 1.0, n_m)[:, None]
    swell_m = np.sin(np.pi * t_m) ** 0.7
    mur_mix = (unit_rms(mur_air[:n_m]) * 0.78 + unit_rms(mur_soft[:n_m]) * 0.22) * swell_m
    master_and_save_hifi(
        mur_mix, "crowd_studio_murmur.mp3",
        target_rms_db=-27.0, peak_ceiling_db=-11.5, fade_in_ms=350.0, fade_out_ms=520.0,
        hp_hz=180.0, lp_hz=4800.0, exact_rms_override=True,
    )

    tot_sfx = sum(p.stat().st_size for p in SFX_DIR.glob("*"))
    tot_all = sum(p.stat().st_size for p in (ROOT / "public" / "audio").rglob("*") if p.is_file())
    print(f"\n=== S4-4 COMPLETE | public/audio/sfx/: {tot_sfx/1048576:.2f} MB | TOTAL public/audio/: {tot_all/1048576:.2f} MB (<= 15.50 MB) ===")


if __name__ == "__main__":
    main()
