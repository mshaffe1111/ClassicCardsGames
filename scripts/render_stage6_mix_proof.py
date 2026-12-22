#!/usr/bin/env python3
"""
Render 60-second Stage 6 Continuous Real-Gain Acoustic Storytelling Mix Proof (`stage6_phone_mix_proof_60s.mp3`):
  - 0:00..0:30: Full-Range Studio Mix (real AudioEngine.ts gains: music=0.58^1.5, amb=0.36^1.5*0.78, sfx=0.52^1.5*0.215)
  - 0:30..0:60: Simulated Pixel 11 Pro XL Phone-Speaker EQ (250 Hz - 4.5 kHz Butterworth)
Demonstrates:
  - Seamless 2.4s DJ overlapping WebAudio crossfade (`track_10` -> `track_02`, `track_09` -> `track_08`)
  - Stage 6 Rival Think Fidgets (`card_fiddle_whisper_01..03`, `tell_bluff_chair_shift`, panned West/North/East)
  - Stage 6 Blindfolded Go Fish 2-Beat Storytelling:
      * Exchange A (HIT): `gofish_ask_knock` (+0.0s) -> 1.7s human hold -> `gofish_catch_chime` + 2 directional card glides (+1.7s)
      * Exchange B (GO FISH): `gofish_ask_knock` (+0.0s) -> 1.7s human hold -> `pond_splash_01` / `pond_splash_02` + pond draw (+1.7s)
  - Distinct Poker verbs (`check`, `call`, `raise`, `fold`) + Q-Spade shock + Wild-8 swagger + Go Fish Book
  - ZERO flash-wipe, ZERO Go Fish tension drone/heartbeat, ZERO voices!
"""

from __future__ import annotations

import subprocess
from pathlib import Path
import numpy as np
from scipy.signal import butter, filtfilt

ROOT = Path(__file__).resolve().parent.parent
AUDIO = ROOT / "public" / "audio"
OUT = Path(
    r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713\stage6_phone_mix_proof_60s.mp3"
)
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

    # First half (0..30s): Kitchen Morning -> track_10 (Neo-Soul) DJ crossfade into track_02 (Smooth R&B)
    t10_tail = fade_in_out(load_st(AUDIO / "music/track_10.mp3", start_s=31.0, dur_s=17.0), 0.15, 2.4)
    t2_head = fade_in_out(load_st(AUDIO / "music/track_02.mp3", start_s=0.0, dur_s=16.5), 2.4, 1.2)
    add_at(music_bus, t10_tail, 0.0, music_g)
    add_at(music_bus, t2_head, 14.2, music_g)

    # Second half (30..60s): Park Bench -> track_09 ('60s Oldies) DJ crossfade into track_08 (Classic Rock)
    t9_tail = fade_in_out(load_st(AUDIO / "music/track_09.mp3", start_s=31.0, dur_s=17.0), 0.4, 2.4)
    t8_head = fade_in_out(load_st(AUDIO / "music/track_08.mp3", start_s=0.0, dur_s=16.5), 2.4, 1.8)
    add_at(music_bus, t9_tail, 30.0, music_g)
    add_at(music_bus, t8_head, 44.2, music_g)

    amb1 = fade_in_out(load_st(AUDIO / "ambience/kitchen_morning.mp3", dur_s=29.5), 0.3, 0.8)
    amb2 = fade_in_out(load_st(AUDIO / "ambience/park_bench.mp3", dur_s=29.5), 0.5, 1.0)
    add_at(amb_bus, amb1, 0.0, amb_g)
    add_at(amb_bus, amb2, 30.0, amb_g)

    def sfx(name: str) -> np.ndarray:
        return load_st(AUDIO / "sfx" / name)

    c_slide = sfx("card_slide_01.wav")
    c_thump = sfx("cedar_book_thump.wav")

    for half_idx, base_t in enumerate((0.0, 30.0)):
        # 1. Rival human thinking pause fidgets (West -> North -> East — alive, never frozen!)
        add_at(sfx_bus, sfx("card_fiddle_whisper_01.mp3"), base_t + 1.00, sfx_g * 0.84, -0.35)
        add_at(sfx_bus, sfx("card_fiddle_whisper_02.mp3"), base_t + 2.50, sfx_g * 0.84, 0.0)
        add_at(sfx_bus, sfx("card_fiddle_whisper_03.mp3"), base_t + 4.00, sfx_g * 0.84, 0.35)

        # 2. Go Fish Exchange A (HIT): Beat 1 Ask Knock (+5.6s West) -> 1.7s calm hold -> Beat 2 Catch Chime + 2 glides (+7.3s North)
        add_at(sfx_bus, sfx("gofish_ask_knock.mp3"), base_t + 5.60, sfx_g * 0.90, -0.32)
        add_at(sfx_bus, sfx("gofish_catch_chime.mp3"), base_t + 7.30, sfx_g * 0.90, 0.0)
        add_at(sfx_bus, c_slide, base_t + 7.42, sfx_g * 0.62, -0.12)
        add_at(sfx_bus, c_slide, base_t + 7.56, sfx_g * 0.66, -0.24)

        # 3. Go Fish Exchange B (GO FISH!): Beat 1 Ask Knock (+9.8s East) -> 1.7s calm hold -> Beat 2 Warm Wooden Pond Plop + Draw (+11.5s)
        add_at(sfx_bus, sfx("gofish_ask_knock.mp3"), base_t + 9.80, sfx_g * 0.90, 0.32)
        pond_name = "pond_splash_01.mp3" if half_idx == 0 else "pond_splash_02.mp3"
        add_at(sfx_bus, sfx(pond_name), base_t + 11.50, sfx_g * 0.96, 0.0)
        add_at(sfx_bus, c_slide, base_t + 11.68, sfx_g * 0.60, 0.20)

        # 4. Go Fish Book celebration (+14.0s)
        add_at(sfx_bus, c_slide, base_t + 14.00, sfx_g * 0.56, -0.14)
        add_at(sfx_bus, c_thump, base_t + 14.09, sfx_g * 0.66, 0.0)
        add_at(sfx_bus, sfx("go_fish_book_flourish_02.mp3"), base_t + 14.10, sfx_g * 0.86)

        # 5. Distinct Poker Verbs (Check double-knock -> Call single clay clack -> Raise heavy stack -> Soft 2-card Fold muck)
        add_at(sfx_bus, sfx("poker_check_tap.mp3"), base_t + 17.50, sfx_g * 0.90, -0.28)
        add_at(sfx_bus, sfx("chip_bet_single.mp3"), base_t + 19.30, sfx_g * 0.90, 0.0)
        add_at(sfx_bus, sfx("chip_stack_push.mp3"), base_t + 21.10, sfx_g * 0.92, 0.28)
        add_at(sfx_bus, sfx("chip_clink_02.mp3"), base_t + 21.22, sfx_g * 0.70, 0.28)
        add_at(sfx_bus, sfx("poker_muck_fold.mp3"), base_t + 23.00, sfx_g * 0.90, -0.22)
        add_at(sfx_bus, c_slide, base_t + 23.04, sfx_g * 0.50, -0.22)

        # 6. Signature Drama: Hearts Q-Spade Shock (+25.2s) -> Crazy Eights Wild-8 Swagger (+27.5s)
        add_at(sfx_bus, sfx("qspade_shock.mp3"), base_t + 25.20, sfx_g * 0.88, 0.0)
        add_at(sfx_bus, sfx("crazy_eight_wild_swagger.mp3"), base_t + 27.50, sfx_g * 0.86, 0.0)

    mix = music_bus + amb_bus + sfx_bus
    half_n = int(30.0 * SR)
    mix[half_n:] = phone_eq(mix[half_n:])

    pk = float(np.max(np.abs(mix)))
    if pk > 0.75:
        mix *= 0.75 / pk
    pcm16 = np.clip(np.round(mix * 32767.0), -32768, 32767).astype("<i2")
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-v",
            "error",
            "-f",
            "s16le",
            "-ar",
            str(SR),
            "-ac",
            "2",
            "-i",
            "pipe:0",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "160k",
            "-ar",
            str(SR),
            "-ac",
            "2",
            str(OUT),
        ],
        input=pcm16.tobytes(),
        check=True,
    )
    print(f"RENDERED {OUT.name} | 60.0s | {OUT.stat().st_size/1024:.1f} KB | pk={20*np.log10(pk+1e-9):.2f} dBFS")


if __name__ == "__main__":
    main()
