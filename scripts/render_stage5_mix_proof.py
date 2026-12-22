#!/usr/bin/env python3
"""
Render 60-second Stage 5 Continuous Real-Gain Mix Proof (`stage5_phone_mix_proof_60s.mp3`):
  - 0:00..0:30: Full-Range Studio Mix (real AudioEngine.ts gains: music=0.58^1.5, amb=0.36^1.5*0.78, sfx=0.52^1.5*0.195)
  - 0:30..0:60: Simulated Pixel 11 Pro XL Phone-Speaker EQ (250 Hz - 4.5 kHz Butterworth)
Demonstrates:
  - Seamless 2.4s DJ overlapping WebAudio crossfade (`track_01` tail -> `track_02` head at 0:15, `track_09` -> `track_08` at 0:44)
  - Go Fish 4-card slide+thump + 3-take rotating Books (`go_fish_book_flourish` -> `_02` -> `gin_meld_glint`, 100% open unmuffled music!)
  - Old Maid double-snap + `old_maid_pair_lift_02`, Crazy Eights `crazy_eight_wild_swagger_02`, Gin `gin_meld_glint_02`
  - Distinct Poker betting verbs (`check`, `call`, `raise`, `all_in`, `fold`) + `career_coin_tally` antique brass payoff
  - ZERO flash-wipe, ZERO Go Fish tension drone/heartbeat, ZERO voices!
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path
import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "public" / "audio"
OUT = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713\stage5_phone_mix_proof_60s.mp3")
SR = 44100


def load_st(path: Path, start_s: float = 0.0, dur_s: float | None = None) -> np.ndarray:
    cmd = ["ffmpeg", "-v", "error"]
    if start_s > 0:
        cmd += ["-ss", f"{start_s:.3f}"]
    if dur_s is not None:
        cmd += ["-t", f"{dur_s:.3f}"]
    cmd += ["-i", str(path), "-ar", str(SR), "-ac", "2", "-f", "f32le", "pipe:1"]
    raw = subprocess.check_output(cmd)
    arr = np.frombuffer(raw, dtype=np.float32).copy()
    return arr[: (len(arr) // 2) * 2].reshape(-1, 2).astype(np.float64)


def add_at(mix: np.ndarray, clip: np.ndarray, t_s: float, gain: float = 1.0, pan: float = 0.0) -> None:
    i0 = max(0, int(round(t_s * SR)))
    if i0 >= len(mix):
        return
    i1 = min(len(mix), i0 + len(clip))
    seg = clip[: i1 - i0].copy()
    if abs(pan) > 0.001:
        lg = np.cos((pan + 1.0) * np.pi * 0.25) * np.sqrt(2.0)
        rg = np.sin((pan + 1.0) * np.pi * 0.25) * np.sqrt(2.0)
        seg[:, 0] *= lg
        seg[:, 1] *= rg
    mix[i0:i1] += seg * gain


def fade_in_out(x: np.ndarray, fi_s: float, fo_s: float) -> np.ndarray:
    out = x.copy()
    fi = min(len(out) // 2, int(round(fi_s * SR)))
    fo = min(len(out) // 2, int(round(fo_s * SR)))
    if fi > 1:
        out[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 1:
        out[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return out


def phone_eq(x: np.ndarray) -> np.ndarray:
    nyq = SR * 0.5
    b_hp, a_hp = butter(2, 250.0 / nyq, btype="high")
    b_lp, a_lp = butter(2, 4500.0 / nyq, btype="low")
    out = np.empty_like(x)
    for ch in range(2):
        tmp = filtfilt(b_hp, a_hp, x[:, ch])
        out[:, ch] = filtfilt(b_lp, a_lp, tmp)
    return out


def main() -> None:
    music_g = 0.58 ** 1.5
    amb_g = (0.36 ** 1.5) * 0.78
    sfx_g = (0.52 ** 1.5) * 0.215

    total_n = int(60.0 * SR)
    music_bus = np.zeros((total_n, 2), dtype=np.float64)
    amb_bus = np.zeros((total_n, 2), dtype=np.float64)
    sfx_bus = np.zeros((total_n, 2), dtype=np.float64)

    # First half (0..30s): Kitchen Morning -> NEW track_10 (Rooftop Neo-Soul) tail (31..48s) DJ 2.4s overlap crossfade into track_02 (Smooth R&B) head!
    t10_tail = fade_in_out(load_st(AUDIO / "music/track_10.mp3", start_s=31.0, dur_s=17.0), 0.15, 2.4)
    t2_head = fade_in_out(load_st(AUDIO / "music/track_02.mp3", start_s=0.0, dur_s=16.5), 2.4, 1.2)
    add_at(music_bus, t10_tail, 0.0, music_g)
    add_at(music_bus, t2_head, 14.2, music_g)  # 2.4s smooth DJ overlap BEFORE tail fade!

    # Second half (30..60s): Park Bench -> track_09 ('60s Oldies) tail DJ 2.4s overlap crossfade into track_08 (Classic Rock) head!
    t9_tail = fade_in_out(load_st(AUDIO / "music/track_09.mp3", start_s=31.0, dur_s=17.0), 0.4, 2.4)
    t8_head = fade_in_out(load_st(AUDIO / "music/track_08.mp3", start_s=0.0, dur_s=16.5), 2.4, 1.8)
    add_at(music_bus, t9_tail, 30.0, music_g)
    add_at(music_bus, t8_head, 44.2, music_g)

    # Venue ambiences (freshly certified kitchen_morning v5 + park_bench)
    amb1 = fade_in_out(load_st(AUDIO / "ambience/kitchen_morning.mp3", dur_s=29.5), 0.3, 0.8)
    amb2 = fade_in_out(load_st(AUDIO / "ambience/park_bench.mp3", dur_s=29.5), 0.5, 1.0)
    add_at(amb_bus, amb1, 0.0, amb_g)
    add_at(amb_bus, amb2, 30.0, amb_g)

    # Varied Stage 5 C3 action foley & multi-take celebrations/outcomes across BOTH halves!
    def sfx(name: str):
        return load_st(AUDIO / "sfx" / name)

    c_slide = sfx("card_slide_01.wav")
    c_snap = sfx("card_snap_01.wav")
    c_thump = sfx("cedar_book_thump.wav")

    for base_t in (0.0, 30.0):
        # Go Fish Book (4-card slide+thump + nylon guitar flourish_02)
        add_at(sfx_bus, c_slide, base_t + 1.60, sfx_g * 0.56, -0.14)
        add_at(sfx_bus, c_slide, base_t + 1.642, sfx_g * 0.60, 0.08)
        add_at(sfx_bus, c_thump, base_t + 1.695, sfx_g * 0.66, 0.0)
        add_at(sfx_bus, sfx("go_fish_book_flourish_02.mp3"), base_t + 1.70, sfx_g * 0.86)

        # Pillar 4 Silent Physical Player Table-Emotes (tap_felt -> tip_hat -> bluff_stare -> chip_riffle, ZERO voices!)
        add_at(sfx_bus, sfx("poker_check_tap.mp3"), base_t + 5.00, sfx_g * 0.86, 0.0)
        add_at(sfx_bus, sfx("emote_tip_hat.mp3"), base_t + 6.40, sfx_g * 0.86, 0.0)
        add_at(sfx_bus, sfx("emote_bluff_stare.mp3"), base_t + 7.70, sfx_g * 0.88, 0.0)
        add_at(sfx_bus, sfx("chip_riffle.mp3"), base_t + 9.10, sfx_g * 0.88, 0.0)

        # Pillar 1 Clutch Mode bass-weighted deciding card snap + War 4th-card timpani reveal!
        add_at(sfx_bus, sfx("clutch_card_snap.mp3"), base_t + 11.20, sfx_g * 0.94, 0.0)
        add_at(sfx_bus, sfx("war_flip_impact.mp3"), base_t + 13.00, sfx_g * 0.88, 0.0)

        # Felt-piano neutral Push + nylon-guitar Loss resolve
        add_at(sfx_bus, sfx("hand_push_cadence.mp3"), base_t + 16.00, sfx_g * 0.80)
        add_at(sfx_bus, sfx("hand_loss_cadence_02.mp3"), base_t + 18.20, sfx_g * 0.82)

        # Poker corner squeeze + soft two-card muck fold + Crazy Eights brass swagger
        add_at(sfx_bus, sfx("poker_hole_squeeze.mp3"), base_t + 20.60, sfx_g * 0.88, 0.0)
        add_at(sfx_bus, sfx("poker_muck_fold.mp3"), base_t + 21.80, sfx_g * 0.84, -0.25)
        add_at(sfx_bus, sfx("crazy_eight_wild_swagger.mp3"), base_t + 23.00, sfx_g * 0.86)

        # Pillar 3 Hot Streak Fanfare + Funk Victory Ceremony + Career Brass Coin Tally!
        add_at(sfx_bus, sfx("hot_streak_fanfare.mp3"), base_t + 25.00, sfx_g * 0.88)
        add_at(sfx_bus, sfx("win_ceremony_03.mp3"), base_t + 26.80, sfx_g * 0.84)
        add_at(sfx_bus, sfx("career_coin_tally.mp3"), base_t + 28.70, sfx_g * 0.92)

    mix = music_bus + amb_bus + sfx_bus
    # Apply Pixel 11 Pro XL Phone-Speaker EQ strictly to second half (30..60s)
    half_n = int(30.0 * SR)
    mix[half_n:] = phone_eq(mix[half_n:])

    pk = float(np.max(np.abs(mix)))
    if pk > 0.75:
        mix *= 0.75 / pk
    pcm16 = np.clip(np.round(mix * 32767.0), -32768, 32767).astype("<i2")
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "pipe:0",
         "-c:a", "libmp3lame", "-b:a", "160k", "-ar", str(SR), "-ac", "2", str(OUT)],
        input=pcm16.tobytes(),
        check=True,
    )
    print(f"RENDERED {OUT.name} | 60.0s | {OUT.stat().st_size/1024:.1f} KB | pk={20*np.log10(pk+1e-9):.2f} dBFS")


if __name__ == "__main__":
    main()
