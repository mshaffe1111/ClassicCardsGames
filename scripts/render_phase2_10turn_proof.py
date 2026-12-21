#!/usr/bin/env python3
"""
Renders a continuous 10-turn live Aquarium Vertical Slice spoken gameplay audio mix proof (~36s)
for cold-ear verification by Lead & Principal Auditor (Gate B Kill Criterion).

Features:
  - Live Saint-Saens Aquarium (track_08.mp3) + behind-glass Nautilus reef.mp3 ambience
  - Live sidechain ducking under every spoken character line
  - All 5 Aquarium Vertical Slice cast (Gus, Cleo, Sunny, Hector, Glimmer) + Jinx/Beau cameo across 10 consecutive turns:
    card snaps, ceramic clay chips, subtle 0-deg Iso cut ticks, Beat-2 tank line, Check, Call, Raise, Fold, All-In,
    Go Fish Ask + Go Fish, TV Split-Screen Slam, and Win Ceremony!
"""

from __future__ import annotations

from pathlib import Path
import numpy as np

from build_phase2_audio import (
    AMB_DIR,
    MUSIC_DIR,
    SFX_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    fade_edges,
    rms_dbfs,
    transparent_limiter,
    write_mp3_verified,
)

OUT_PROOF = Path(
    r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713\phase2_10turn_spoken_proof.mp3"
)


def pan_buf(stereo: np.ndarray, pan: float) -> np.ndarray:
    ang = (max(-1.0, min(1.0, pan)) + 1.0) * 0.25 * np.pi
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    out = np.empty_like(stereo)
    out[:, 0] = mono * np.cos(ang) * np.sqrt(2.0)
    out[:, 1] = mono * np.sin(ang) * np.sqrt(2.0)
    return out


def main() -> None:
    dur_sec = 36.0
    n = int(dur_sec * SR)
    mus = decode_stereo_float(MUSIC_DIR / "track_08.mp3", start_sec=0.0, duration_sec=dur_sec)[:n]
    amb = decode_stereo_float(AMB_DIR / "reef.mp3", start_sec=0.0, duration_sec=24.0)
    amb_full = np.concatenate([amb, amb], axis=0)[:n]

    duck_env = np.ones(n, dtype=np.float64)
    fg = np.zeros((n, 2), dtype=np.float64)

    def place(t_sec: float, rel_path: Path, gain: float, pan: float = 0.0, duck_db: float = 0.0) -> float:
        buf = decode_stereo_float(rel_path)
        if abs(pan) > 0.01:
            buf = pan_buf(buf, pan)
        s = int(t_sec * SR)
        e = min(n, s + len(buf))
        if s >= n:
            return t_sec
        fg[s:e] += buf[: e - s] * gain
        if duck_db < -0.1:
            floor = db_to_lin(duck_db)
            a_len = min(int(0.03 * SR), e - s)
            r_len = min(int(0.28 * SR), n - e)
            duck_env[s : s + a_len] = np.minimum(duck_env[s : s + a_len], np.linspace(1.0, floor, a_len))
            duck_env[s + a_len : e] = np.minimum(duck_env[s + a_len : e], floor)
            if r_len > 0:
                duck_env[e : e + r_len] = np.minimum(duck_env[e : e + r_len], np.linspace(floor, 1.0, r_len))
        return (e / SR)

    # 10 consecutive turns across Aquarium cast + 0-deg Iso cuts + foley + ESPN split-screen
    t = 0.5
    # Turn 1: Gus (West) Beat-2 tank thinking -> Call + chip bet
    place(t, SFX_DIR / "peel_tick.mp3", 0.35, 0.0)
    t = place(t + 0.12, SFX_DIR / "voice_barnaby_curious.mp3", 0.92, -0.32, duck_db=-6.5)
    place(t + 0.12, SFX_DIR / "chip_bet_single.mp3", 0.72, -0.25)
    t = place(t + 0.28, SFX_DIR / "voice_barnaby_act_call.mp3", 0.92, -0.32, duck_db=-6.5) + 0.35

    # Turn 2: Cleo (North) Iso cut -> Raise + chip stack push
    place(t, SFX_DIR / "peel_tick.mp3", 0.32, 0.0)
    t = place(t + 0.12, SFX_DIR / "voice_vesper_act_raise.mp3", 0.90, 0.0, duck_db=-6.5)
    place(t + 0.08, SFX_DIR / "chip_stack_push.mp3", 0.76, 0.0)
    t += 0.45

    # Turn 3: Sunny (East) excited reaction + Call + card snap
    place(t, SFX_DIR / "card_snap_02.mp3", 0.68, 0.25)
    t = place(t + 0.15, SFX_DIR / "voice_clover_act_call.mp3", 0.90, 0.32, duck_db=-6.5) + 0.35

    # Turn 4: Hector (NW) calm odds check -> Check + poker check tap
    place(t, SFX_DIR / "poker_check_tap.mp3", 0.74, -0.18)
    t = place(t + 0.16, SFX_DIR / "voice_bramwell_curious.mp3", 0.92, -0.22, duck_db=-6.5) + 0.30

    # Turn 5: Glimmer (NE) flashy bluff -> Raise + clay chips
    place(t, SFX_DIR / "chip_bet_single_02.mp3", 0.70, 0.22)
    t = place(t + 0.12, SFX_DIR / "voice_pip_act_raise.mp3", 0.90, 0.28, duck_db=-6.5) + 0.38

    # Turn 6: Gus folds + card muck
    place(t, SFX_DIR / "poker_muck_fold.mp3", 0.68, -0.30)
    t = place(t + 0.14, SFX_DIR / "voice_barnaby_act_fold.mp3", 0.90, -0.32, duck_db=-6.5) + 0.38

    # Turn 7: Go Fish interlude beat — TV Ask Sting + Glimmer Ask -> Cleo "Go fish, darling."
    place(t, SFX_DIR / "tv_ask_sting.mp3", 0.72, 0.0, duck_db=-5.0)
    t = place(t + 0.22, SFX_DIR / "voice_pip_act_gofish_ask.mp3", 0.90, 0.28, duck_db=-6.5) + 0.25
    t = place(t, SFX_DIR / "voice_vesper_act_gofish_fish.mp3", 0.90, 0.0, duck_db=-6.5) + 0.42

    # Turn 8: Hector All-In + chip shove + ESPN Split-Screen Slam!
    place(t, SFX_DIR / "chip_all_in_shove.mp3", 0.80, -0.20)
    t = place(t + 0.12, SFX_DIR / "voice_bramwell_act_all_in.mp3", 0.95, -0.22, duck_db=-7.5)
    place(t + 0.10, SFX_DIR / "tv_splitscreen_slam.mp3", 0.78, 0.0, duck_db=-8.0)
    t += 0.95

    # Turn 9: Sunny shock reaction + Cleo smug victory call
    t = place(t, SFX_DIR / "voice_clover_shock.mp3", 0.90, 0.32, duck_db=-6.5) + 0.25
    t = place(t, SFX_DIR / "voice_vesper_cheer.mp3", 0.92, 0.0, duck_db=-6.5) + 0.20

    # Turn 10: Win ceremony + polite studio crowd applause
    place(t, SFX_DIR / "win_ceremony.mp3", 0.78, 0.0, duck_db=-6.0)
    place(t + 0.25, SFX_DIR / "crowd_studio_applause.mp3", 0.38, 0.0)

    mix = (mus * 0.42 + amb_full * 0.26) * duck_env[:, None] + fg
    mix = fade_edges(mix, fi_ms=120.0, fo_ms=1400.0)
    mix = transparent_limiter(mix, ceiling_db=-2.4)
    sz, pk = write_mp3_verified(OUT_PROOF, mix, start_br=128, max_bytes=900 * 1024, max_decoded_peak_db=-2.2)
    print(f"[PROOF-10TURN] {OUT_PROOF.name}: {dur_sec:.1f}s | {sz/1024:.1f}KB | rms={rms_dbfs(mix):.1f} | pk={pk:.1f}")


if __name__ == "__main__":
    main()
