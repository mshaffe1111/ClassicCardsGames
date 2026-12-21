#!/usr/bin/env python3
"""
THE CLASSICS — Stage 3 Wave 3.1 Continuous 45-Second Real-AudioEngine-Gain Live Mix Proof.

Renders an honest 45-second continuous multi-hand gameplay capture using the EXACT default bus gains
from `src/audio/AudioEngine.ts` (`musicVolume=0.58^1.5`, `ambienceVolume=0.36^1.5 * 0.78`,
`sfxVolume=0.52^1.5 * 0.195` decoupled SFX bus, `sfxVolume=0.52^1.5 * 0.48` decoupled Voice bus,
and Stage-3 gentle `duckMixPocket` envelopes):
  - `0:00–0:24`: Full-Range Studio Bus Mix (`track_04.mp3` Warm Felt Upright + `reef.mp3` dry Nautilus parlor
                 + UI click, 3-card Flop cascade, ceramic chip raise, 5 rebuilt cast lines, dignified piano/cello
                 `hand_loss_cadence.mp3`, `tv_splitscreen_slam.mp3`, `win_ceremony.mp3`, gallery applause).
  - `0:24–0:45`: Real Pixel 11 Pro XL Phone-Speaker EQ Simulation (mono-summed `250 Hz–7.5 kHz` micro-driver
                 profile) running a second real-gain hand beat so we verify directly by ear that SFX NEVER
                 blast over music and voices stay clear & warm!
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
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)
from build_stage3_wave31_mix import phone_band_rms_dbfs

ARTIFACT_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\086ef4f8-4f3e-4912-b2af-b061157d9713")
OUT_MP3 = ARTIFACT_DIR / "stage3_w31_phone_mix_proof_45s.mp3"

# Exact AudioEngine.ts Stage-3 default perceptual bus gains!
MUSIC_BUS = 0.58 ** 1.5           # 0.4417 (-7.10 dB)
AMB_BUS = (0.36 ** 1.5) * 0.78    # 0.1685 (-15.47 dB)
SFX_BUS = (0.52 ** 1.5) * 0.195   # 0.0731 (-22.72 dB — Stage 3 decoupled -7.45 dB!)
VOICE_BUS = (0.52 ** 1.5) * 0.48  # 0.1800 (-14.89 dB — Stage 3 decoupled voice bus!)
TENSION_BUS = MUSIC_BUS           # 0.4417 (0.0000 Own Music leak!)


def apply_duck(env: np.ndarray, t_sec: float, hold_sec: float, rel_sec: float, ratio: float) -> None:
    s0 = int(t_sec * SR)
    atk = max(1, int(0.025 * SR))
    s1 = min(len(env), s0 + atk)
    s2 = min(len(env), s0 + int(hold_sec * SR))
    s3 = min(len(env), s2 + int(rel_sec * SR))
    if s1 > s0:
        ramp = np.linspace(1.0, ratio, s1 - s0)
        env[s0:s1] = np.minimum(env[s0:s1], ramp)
    if s2 > s1:
        env[s1:s2] = np.minimum(env[s1:s2], ratio)
    if s3 > s2:
        rel = np.linspace(ratio, 1.0, s3 - s2)
        env[s2:s3] = np.minimum(env[s2:s3], rel)


def add_at(dst: np.ndarray, src: np.ndarray, t_sec: float, gain: float, pan: float = 0.0) -> None:
    s0 = max(0, int(round(t_sec * SR)))
    if s0 >= len(dst):
        return
    n = min(len(src), len(dst) - s0)
    seg = src[:n] * gain
    if abs(pan) > 0.001:
        l_mul = np.sqrt(0.5 * (1.0 - pan))
        r_mul = np.sqrt(0.5 * (1.0 + pan))
        mono = 0.5 * (seg[:, 0] + seg[:, 1])
        seg = np.column_stack([mono * l_mul * 1.414, mono * r_mul * 1.414])
    dst[s0 : s0 + n] += seg


def render_mix() -> None:
    dur = 45.0
    total_n = int(dur * SR)

    # 0:00–0:24: NEW Stage-3 boot track_01.mp3 ("Morning Bossa Parlor") -> smooth 1.4s crossfade into NEW track_02.mp3 ("Cloudy Morning Quartet") for 0:24–0:45!
    split_n = int(24.0 * SR)
    xf_n = int(1.4 * SR)
    m1 = decode_stereo_float(MUSIC_DIR / "track_01.mp3", start_sec=0.0, duration_sec=26.0)[: split_n + xf_n]
    m2 = decode_stereo_float(MUSIC_DIR / "track_02.mp3", start_sec=0.0, duration_sec=23.0)[: total_n - split_n + xf_n]
    mus = np.zeros((total_n, 2), dtype=np.float64)
    mus[:split_n] = m1[:split_n]
    fade_out = np.linspace(1.0, 0.0, xf_n)[:, None]
    fade_in = np.linspace(0.0, 1.0, xf_n)[:, None]
    mus[split_n - xf_n : split_n] = m1[split_n - xf_n : split_n] * fade_out + m2[:xf_n] * fade_in
    rem = total_n - split_n
    mus[split_n:] = m2[xf_n : xf_n + rem]

    amb_1 = decode_stereo_float(AMB_DIR / "reef.mp3", start_sec=0.0, duration_sec=24.0)
    amb = np.tile(amb_1, (2, 1))[:total_n]

    music_duck = np.ones(total_n, dtype=np.float64)
    sfx_bus = np.zeros((total_n, 2), dtype=np.float64)
    voice_bus = np.zeros((total_n, 2), dtype=np.float64)
    tension_bus = np.zeros((total_n, 2), dtype=np.float64)

    def load_sfx(name: str) -> np.ndarray:
        return decode_stereo_float(SFX_DIR / name)

    # ---- PART 1 (0:00 - 0:24): Full-Range Studio Real-Gain Gameplay Mix ----
    # t=1.2s: UI click + 3-card Flop cascade (-0.24 / 0 / +0.24)
    add_at(sfx_bus, load_sfx("ui_click.wav"), 1.2, 0.62)
    add_at(sfx_bus, load_sfx("card_slide_01.wav"), 1.80, 0.28, -0.24)
    add_at(sfx_bus, load_sfx("card_snap_01.wav"), 1.82, 0.38, -0.24)
    add_at(sfx_bus, load_sfx("card_slide_01.wav"), 1.98, 0.32, 0.0)
    add_at(sfx_bus, load_sfx("card_snap_01.wav"), 2.00, 0.42, 0.0)
    add_at(sfx_bus, load_sfx("card_slide_01.wav"), 2.16, 0.35, 0.24)
    add_at(sfx_bus, load_sfx("card_snap_01.wav"), 2.18, 0.47, 0.24)

    # t=3.6s: Gus chip raise + rebuilt voice_barnaby_act_gofish_hit ("Alright, right here. Take it.")
    add_at(sfx_bus, load_sfx("chip_stack_push.mp3"), 3.60, 0.90, -0.30)
    v_gus = load_sfx("voice_barnaby_act_gofish_hit.mp3")
    add_at(voice_bus, v_gus, 4.30, 0.88, -0.30)
    apply_duck(music_duck, 4.30, len(v_gus) / SR * 0.9, 0.42, 0.64)

    # t=7.0s: Rebuilt Rocco ("Come on, hand them over!") + tv_ask_sting
    add_at(sfx_bus, load_sfx("tv_ask_sting.mp3"), 6.80, 0.64, 0.28)
    v_rocco = load_sfx("voice_rocco_act_gofish_ask.mp3")
    add_at(voice_bus, v_rocco, 7.35, 0.88, 0.28)
    apply_duck(music_duck, 7.35, len(v_rocco) / SR * 0.9, 0.42, 0.64)

    # t=10.2s: Rebuilt Hank ("Darn it! Busted.") + dignified warm piano/cello hand_loss_cadence!
    v_hank = load_sfx("voice_mochi_act_bust.mp3")
    add_at(voice_bus, v_hank, 10.00, 0.90, -0.25)
    apply_duck(music_duck, 10.00, len(v_hank) / SR * 0.9, 0.42, 0.64)
    add_at(sfx_bus, load_sfx("hand_loss_cadence.mp3"), 12.60, 0.68, 0.0)
    apply_duck(music_duck, 12.60, 1.40, 0.48, 0.56)

    # t=15.6s: Rebuilt Cleo ("Well, that will not happen twice.") + tv_splitscreen_slam + tension swell
    v_cleo = load_sfx("voice_vesper_salty_v3.mp3")
    add_at(voice_bus, v_cleo, 15.60, 0.88, 0.0)
    apply_duck(music_duck, 15.60, len(v_cleo) / SR * 0.9, 0.42, 0.64)
    add_at(sfx_bus, load_sfx("tv_splitscreen_slam.mp3"), 18.50, 0.78, 0.0)
    apply_duck(music_duck, 18.50, 1.10, 0.44, 0.44)

    # t=20.4s: Win ceremony + warm distant gallery applause
    add_at(sfx_bus, load_sfx("win_ceremony.mp3"), 20.40, 0.72, 0.0)
    add_at(sfx_bus, load_sfx("crowd_studio_applause.mp3"), 21.00, 0.50, 0.0)
    apply_duck(music_duck, 20.40, 1.95, 0.55, 0.48)

    # ---- PART 2 (0:24 - 0:45): Same Exact Gains -> Real Pixel 11 Pro XL Phone-Speaker EQ Sim ----
    add_at(sfx_bus, load_sfx("ui_click.wav"), 25.0, 0.62)
    add_at(sfx_bus, load_sfx("card_snap_01.wav"), 25.8, 0.90, -0.20)
    add_at(sfx_bus, load_sfx("chip_bet_single.mp3"), 26.5, 0.90, 0.22)
    add_at(sfx_bus, load_sfx("chip_all_in_shove.mp3"), 27.6, 0.92, -0.22)
    v_mochi2 = load_sfx("voice_mochi_act_gofish_hit.mp3")
    add_at(voice_bus, v_mochi2, 28.8, 0.88, -0.25)
    apply_duck(music_duck, 28.8, len(v_mochi2) / SR * 0.9, 0.42, 0.64)
    add_at(tension_bus, load_sfx("blackjack_dealer_peek_suspense.mp3"), 32.0, 0.62, 0.0)
    apply_duck(music_duck, 32.0, 1.8, 0.42, 0.40)
    add_at(sfx_bus, load_sfx("blackjack_natural_21.mp3"), 35.2, 0.85, 0.0)
    apply_duck(music_duck, 35.2, 1.85, 0.55, 0.36)
    add_at(sfx_bus, load_sfx("hand_loss_cadence.mp3"), 39.2, 0.68, 0.0)
    apply_duck(music_duck, 39.2, 1.40, 0.48, 0.56)
    add_at(sfx_bus, load_sfx("mascot_vesper.mp3"), 42.2, 0.64, 0.15)
    apply_duck(music_duck, 42.2, 0.90, 0.38, 0.74)

    mix = (
        mus * MUSIC_BUS * music_duck[:, None]
        + amb * AMB_BUS
        + sfx_bus * SFX_BUS
        + voice_bus * VOICE_BUS
        + tension_bus * TENSION_BUS
    )

    # Apply realistic Pixel 11 Pro XL micro-speaker EQ strictly to 24.0..45.0s for direct-ear phone audit!
    split = int(24.0 * SR)
    phone_part = mix[split:].copy()
    phone_mono = 0.5 * (phone_part[:, 0] + phone_part[:, 1])
    phone_eq = np.column_stack([phone_mono, phone_mono])
    phone_eq = sos_filter(phone_eq, "highpass", 250.0, order=3)
    phone_eq = sos_filter(phone_eq, "lowpass", 7500.0, order=2)
    # Crossfade cleanly at t = 24.0s
    xf = int(0.08 * SR)
    mix[split:] = phone_eq
    mix[split - xf : split] *= np.linspace(1.0, 0.0, xf)[:, None]
    mix[split : split + xf] *= np.linspace(0.0, 1.0, xf)[:, None]

    # Bring monitoring level up +8 dB uniformly across BOTH halves (preserving EXACT bus ratios!) for comfortable listening
    mix *= db_to_lin(8.0)
    mix = fade_edges(mix, fi_ms=80.0, fo_ms=500.0)
    mix = transparent_limiter(mix, ceiling_db=-2.2)

    sz, pk = write_mp3_verified(OUT_MP3, mix, start_br=128, max_bytes=900 * 1024, max_decoded_peak_db=-1.8)
    dec = decode_stereo_float(OUT_MP3)
    print(
        f"[MIX-PROOF] {OUT_MP3.name}: {len(dec)/SR:.1f}s | {sz/1024:.1f}KB | "
        f"fullRMS={rms_dbfs(dec):.2f} | phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f}"
    )


if __name__ == "__main__":
    render_mix()
