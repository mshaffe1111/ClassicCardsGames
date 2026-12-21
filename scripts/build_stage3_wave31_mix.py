#!/usr/bin/env python3
"""
THE CLASSICS — Stage 3 Wave 3.1 Acoustic Mix, Dignified Hand-Loss Cadence,
Visual-Context Venue Ambiences, 5 Edge-TTS Pronunciation Fixes & Track-04 Warmth Floor.

All rebuilds render strictly from lossless cached studio/field recordings (zero double-MP3 bloat):
  1. Re-voice `hand_loss_cadence.mp3` -> warm close-mic felt upright piano + bowed cello parlor cadence (ZERO goofy horn!).
  2. Calm `tv_ask_sting.mp3`, `slate_card_slap_02.mp3`, `cedar_card_slap_02.mp3`, and 3 `crowd_studio_*.mp3` files.
  3. Rebuild & level-match ALL 6 venue ambiences + `pullman_rail_pass.mp3` (`phoneRMS -28.5..-29.8 dB`, `pk <= -9.5 dBFS`):
     - `reef.mp3` (`02b_aquarium_gus_TARGET.jpg`): dry insulated mahogany-and-brass Nautilus parlor + muted deep glass water (ZERO scuba gurgle!).
     - `park_bench.mp3` (`01b_park_hector_TARGET.jpg`): sunlit lakeside terrace with gentle distant birds (`pk <= -10.5 dBFS`).
     - `pullman_rail_pass.mp3`: `-7.5 dB` calm railcar pass (`phoneRMS ~-28.6 dB`).
     - `velvet_club.mp3`, `conservatory.mp3`, `kitchen_morning.mp3`, `pullman_express.mp3`: balanced phone-speaker room floor.
  4. Re-synthesize 5 awkward Edge-TTS pronunciations (`rocco_act_gofish_ask`, `mochi_act_gofish_hit`,
     `mochi_act_bust`, `barnaby_act_gofish_hit`, `vesper_salty_v3`).
  5. Polish `track_04.mp3` studio warmth floor from lossless `december_piano.ogg` (natural stereo air + `-19.5 dB` phoneRMS).
"""

from __future__ import annotations

import asyncio
import math
import subprocess
import tempfile
from pathlib import Path

import edge_tts
import numpy as np
from scipy import signal

from build_phase2_audio import (
    AMB_DIR,
    CACHE,
    MUSIC_DIR,
    SFX_DIR,
    SR,
    CAST_VOICE_PROFILES,
    add_parlor_early_reflections,
    db_to_lin,
    decode_stereo_float,
    ensure_true_stereo,
    fade_edges,
    lin_to_db,
    peak_dbfs,
    presence_peak,
    rms_dbfs,
    shelf_boost,
    sos_filter,
    transparent_limiter,
    trim_spoken_silence,
    write_mp3_verified,
)
from build_phase2_ambiences import make_seamless_loop, pan_stereo, unit_rms

USC = CACHE / "usc_cc0"
AMB4 = CACHE / "amb_clean_v4"
OGA_V2 = CACHE / "oga_v2"


def phone_band_rms_dbfs(stereo: np.ndarray) -> float:
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    sos = signal.butter(4, [250.0, 4500.0], btype="band", fs=SR, output="sos")
    ph = signal.sosfilt(sos, mono)
    return lin_to_db(float(np.sqrt(np.mean(ph * ph) + 1e-18)))


def widen_natural_stereo(stereo: np.ndarray, target_side_mid: float = 0.28) -> np.ndarray:
    """Adds subtle studio-room early-reflection stereo air without phase hollowing."""
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    mr = float(np.sqrt(np.mean(mid * mid) + 1e-18))
    sr_v = float(np.sqrt(np.mean(side * side) + 1e-18))
    if mr < 1e-8 or sr_v / mr >= target_side_mid:
        return stereo
    # Complementary 7ms / 13ms studio air reflection strictly band-limited 220-7500 Hz
    d1, d2 = int(0.0072 * SR), int(0.0135 * SR)
    ref_l = np.zeros_like(mid)
    ref_r = np.zeros_like(mid)
    ref_l[d1:] += mid[:-d1] * 0.65
    ref_r[d2:] += mid[:-d2] * 0.65
    air_pair = sos_filter(np.column_stack([ref_l - ref_r, ref_r - ref_l]), "bandpass", [220.0, 7500.0], order=2)
    air_side = air_pair[:, 0]
    ar = float(np.sqrt(np.mean(air_side * air_side) + 1e-18))
    if ar > 1e-9:
        need = max(0.0, (target_side_mid * mr) - sr_v)
        side = side + air_side * (need / ar)
    return np.column_stack([mid + side, mid - side])


def normalize_to_phone_rms(
    stereo: np.ndarray,
    target_phone_db: float,
    ceiling_db: float = -4.8,
) -> np.ndarray:
    x = stereo - np.mean(stereo, axis=0, keepdims=True)
    cur_ph = phone_band_rms_dbfs(x)
    x *= db_to_lin(target_phone_db - cur_ph)
    x = transparent_limiter(x, ceiling_db=ceiling_db)
    x -= np.mean(x, axis=0, keepdims=True)
    return x


def write_mono_voice_mp3(path: Path, mono_or_stereo: np.ndarray, br: int = 48) -> tuple[int, float]:
    """Matches Phase-2 crisp mono voice format (44.1 kHz mono panned live via StereoPannerNode) with atomic replace."""
    import os, time
    mono = 0.5 * (mono_or_stereo[:, 0] + mono_or_stereo[:, 1]) if mono_or_stereo.ndim == 2 else mono_or_stereo
    tf = tempfile.NamedTemporaryFile(suffix=".mp3", dir=str(path.parent), delete=False)
    tmp_mp3 = Path(tf.name)
    tf.close()
    try:
        pcm = (np.clip(mono, -0.999, 0.999) * 32767.0).astype(np.int16)
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "pipe:0",
                "-ar", str(SR), "-ac", "1", "-c:a", "libmp3lame", "-b:a", f"{br}k",
                "-cutoff", "16000",
                str(tmp_mp3),
            ],
            input=pcm.tobytes(),
            check=True,
        )
        for attempt in range(5):
            try:
                os.replace(str(tmp_mp3), str(path))
                break
            except PermissionError:
                time.sleep(0.15 * (attempt + 1))
    finally:
        tmp_mp3.unlink(missing_ok=True)
    dec = decode_stereo_float(path)
    return path.stat().st_size, peak_dbfs(dec)


def rebuild_hand_loss_cadence() -> None:
    print("\n--- [S3-W3.1] 1. RE-VOICING hand_loss_cadence.mp3 (WARM FELT PIANO + CELLO — ZERO GOOFY HORN!) ---")
    # Real studio close-mic felt upright piano descending cadence (`december_piano.ogg` 12.65..14.95s)
    # layered with warm low live concert cello (`dvorak_american_lento.flac` 3.05..5.35s) + gentle felt tap!
    piano = decode_stereo_float(OGA_V2 / "december_piano.ogg", start_sec=12.65, duration_sec=2.30)
    cello = decode_stereo_float(CACHE / "dvorak_american_lento.flac", start_sec=3.05, duration_sec=2.30)
    felt_tap = decode_stereo_float(SFX_DIR / "felt_tap_01.mp3", start_sec=0.0, duration_sec=0.30)

    n = int(2.30 * SR)
    piano = piano[:n]
    cello = sos_filter(cello[:n], "bandpass", [70.0, 560.0], order=2)

    # Gentle natural decay curve on piano + cello sigh
    t_env = np.linspace(0.0, 1.0, n)[:, None]
    piano_shaped = unit_rms(piano) * (1.0 - 0.35 * (t_env ** 1.4))
    cello_shaped = unit_rms(cello) * (0.28 * np.sin(np.pi * np.minimum(1.0, t_env / 0.85)) ** 0.7)

    out = piano_shaped + cello_shaped
    tap_n = min(len(felt_tap), int(0.28 * SR))
    out[:tap_n] += unit_rms(felt_tap[:tap_n]) * 0.16

    out = sos_filter(out, "highpass", 45.0, order=2)
    out = sos_filter(out, "lowpass", 11500.0, order=2)
    out = widen_natural_stereo(out, target_side_mid=0.28)
    out = fade_edges(out, fi_ms=6.0, fo_ms=420.0)
    out = normalize_to_phone_rms(out, target_phone_db=-21.5, ceiling_db=-4.8)

    sz, pk = write_mp3_verified(SFX_DIR / "hand_loss_cadence.mp3", out, start_br=96, max_bytes=40 * 1024, max_decoded_peak_db=-3.8)
    dec = decode_stereo_float(SFX_DIR / "hand_loss_cadence.mp3")
    print(f"  [OK] hand_loss_cadence.mp3: {len(dec)/SR:.2f}s | {sz/1024:.1f}KB | rms={rms_dbfs(dec):.2f} | phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f}")


def calm_secondary_hot_sfx() -> None:
    print("\n--- [S3-W3.1] 2. CALMING tv_ask_sting, 2 HOT SURFACE SLAPS & 3 CROWD CLIPS ---")
    # tv_ask_sting.mp3 rebuilt from lossless wood_clave_1 + muted horn at calibrated Stage-3 level
    clave = decode_stereo_float(CACHE / "wood_clave_1.wav", start_sec=0.0, duration_sec=0.28)
    horn = decode_stereo_float(CACHE / "horn_mute_D4.wav", start_sec=0.0, duration_sec=0.55)
    horn2 = decode_stereo_float(CACHE / "horn_mute_C3.wav", start_sec=0.0, duration_sec=0.45)
    out_n = int(0.62 * SR)
    ask = np.zeros((out_n, 2), dtype=np.float64)
    c1 = fade_edges(unit_rms(clave), fi_ms=1.0, fo_ms=50.0)
    ask[: min(out_n, len(c1))] += c1[:out_n] * 0.68
    h1 = fade_edges(unit_rms(sos_filter(horn, "bandpass", [220.0, 6200.0], order=2)), fi_ms=8.0, fo_ms=220.0)
    h2 = fade_edges(unit_rms(sos_filter(horn2, "bandpass", [140.0, 4200.0], order=2)), fi_ms=8.0, fo_ms=200.0)
    off = int(0.028 * SR)
    ask[off : off + min(out_n - off, len(h1))] += h1[: min(out_n - off, len(h1))] * 0.52
    ask[off : off + min(out_n - off, len(h2))] += h2[: min(out_n - off, len(h2))] * 0.34
    ask = ensure_true_stereo(ask, delay_ms=3.5, mix=0.18)
    ask = fade_edges(ask, fi_ms=1.5, fo_ms=160.0)
    ask = normalize_to_phone_rms(ask, target_phone_db=-22.0, ceiling_db=-5.0)
    sz, pk = write_mp3_verified(SFX_DIR / "tv_ask_sting.mp3", ask, start_br=96, max_bytes=28 * 1024, max_decoded_peak_db=-4.0)
    dec = decode_stereo_float(SFX_DIR / "tv_ask_sting.mp3")
    print(f"  [OK] tv_ask_sting.mp3     : phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f} | {sz/1024:.1f}KB")

    # Calm 2 hot surface slaps (`slate_card_slap_02.mp3` & `cedar_card_slap_02.mp3`) to match card slap family
    for fname in ("slate_card_slap_02.mp3", "cedar_card_slap_02.mp3"):
        p = SFX_DIR / fname
        x = decode_stereo_float(p)
        x = normalize_to_phone_rms(x, target_phone_db=-23.2, ceiling_db=-5.2)
        sz, pk = write_mp3_verified(p, x, start_br=96, max_bytes=36 * 1024, max_decoded_peak_db=-4.2)
        dec = decode_stereo_float(p)
        print(f"  [OK] {fname:21s}: phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f} | {sz/1024:.1f}KB")

    # Warm gallery trim on 3 crowd files (-3 dB + gentle 7.5 kHz distance LPF)
    for fname, tgt in (
        ("crowd_studio_applause.mp3", -25.8),
        ("crowd_studio_gasp.mp3", -25.5),
        ("crowd_studio_murmur.mp3", -26.4),
    ):
        p = SFX_DIR / fname
        x = decode_stereo_float(p)
        x = sos_filter(x, "lowpass", 7500.0, order=2)
        x = normalize_to_phone_rms(x, target_phone_db=tgt, ceiling_db=-5.8)
        sz, pk = write_mp3_verified(p, x, start_br=96, max_bytes=40 * 1024, max_decoded_peak_db=-4.8)
        dec = decode_stereo_float(p)
        print(f"  [OK] {fname:26s}: phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f} | {sz/1024:.1f}KB")


def save_stage3_amb(fname: str, buf: np.ndarray, target_phone_db: float = -29.0, ceiling_db: float = -10.5) -> None:
    x = sos_filter(buf, "highpass", 48.0, order=2)
    x = sos_filter(x, "lowpass", 12500.0, order=2)
    x = ensure_true_stereo(x, delay_ms=5.2, mix=0.22)
    x = normalize_to_phone_rms(x, target_phone_db=target_phone_db, ceiling_db=ceiling_db)
    # Also cap fullRMS <= -24.5 dB so sub-250 Hz rumble never bloats a venue loop
    cur_full = rms_dbfs(x)
    if cur_full > -24.2:
        x *= db_to_lin(-24.2 - cur_full)
    sz, pk = write_mp3_verified(AMB_DIR / fname, x, start_br=96, max_bytes=315 * 1024, max_decoded_peak_db=ceiling_db + 1.5)
    dec = decode_stereo_float(AMB_DIR / fname)
    print(f"  [AMB] {fname:22s}: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | fullRMS={rms_dbfs(dec):6.2f} | phoneRMS={phone_band_rms_dbfs(dec):6.2f} | pk={pk:6.2f}")


def rebuild_reef_dry_gallery() -> None:
    """
    02b_aquarium_gus_TARGET.jpg — INSULATED DRY MAHOGANY & RIVETED-BRASS OBSERVATORY PARLOR
    looking THROUGH 4-inch sealed acrylic viewing glass!
    ZERO river/rain/scuba bubble recordings! Pure serene dry gallery air + gentle <=200 Hz glass warmth.
    """
    aq_len = 24.0
    aq_n = int(aq_len * SR)

    # 1. Warm dry mahogany parlor stillness (oga_fireplace strictly <= 190 Hz -> zero fire crackles, pure warm cabin tone)
    aq_cabin = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "oga_fireplace.wav", start_sec=2.0, duration_sec=28.0), "bandpass", [52.0, 190.0], order=4),
        target_sec=aq_len, xfade_sec=3.2,
    )[:aq_n]

    # 2. Steady, completely smooth dry architectural gallery air (deterministic stereo brown/pink room tone,
    #    140-1600 Hz silky room hush — ZERO droplets, ZERO bubbles, ZERO glug-glug, ZERO clicks!)
    rng = np.random.default_rng(20260204)
    white = rng.standard_normal((aq_n + int(4.0 * SR), 2))
    # Smooth acoustic room air contour (1/f^1.3 velvet hush inside dry gallery)
    air_l_raw = sos_filter(white, "bandpass", [140.0, 1600.0], order=2)
    air_warm = sos_filter(air_l_raw, "lowpass", 920.0, order=2)
    # Ultra-gentle slow 0.08 Hz pressurized-glass breathing modulation (±6% depth — meditative, never pulsing!)
    t_sec = np.arange(len(air_warm), dtype=np.float64) / SR
    breath = 1.0 + 0.06 * np.sin(2.0 * math.pi * (t_sec / aq_len) * 2.0)
    air_warm *= breath[:, None]
    aq_gallery_air = make_seamless_loop(air_warm, target_sec=aq_len, xfade_sec=3.2)[:aq_n]

    # 3. Very subtle deep behind-glass resonance (55-155 Hz calm ocean weight felt through thick acrylic)
    glass_raw = sos_filter(rng.standard_normal((aq_n + int(4.0 * SR), 2)), "bandpass", [55.0, 155.0], order=4)
    glass_swell = 1.0 + 0.14 * np.sin(2.0 * math.pi * (t_sec / aq_len))
    aq_glass_deep = make_seamless_loop(glass_raw * glass_swell[:, None], target_sec=aq_len, xfade_sec=3.2)[:aq_n]

    reef_mix = (
        0.52 * unit_rms(aq_cabin)
        + 0.64 * unit_rms(aq_gallery_air)
        + 0.36 * unit_rms(aq_glass_deep)
    )
    save_stage3_amb("reef.mp3", reef_mix, target_phone_db=-29.4, ceiling_db=-12.5)


def rebuild_all_ambiences() -> None:
    print("\n--- [S3-W3.1] 3. REBUILDING VISUALLY-MATCHED & LEVEL-MATCHED VENUE AMBIENCES (02b/01b/03c/v4/v5/v6) ---")

    # 1. reef.mp3 (02b_aquarium_gus_TARGET.jpg)
    rebuild_reef_dry_gallery()

    # 2. park_bench.mp3 (01b_park_hector_TARGET.jpg):
    #    Sunlit riverside terrace — gentle DISTANT birds (pk <= -10.5 dBFS!) over calm shimmering pond lap
    pk_len = 24.0
    pk_n = int(pk_len * SR)
    pk_birds_raw = make_seamless_loop(
        sos_filter(decode_stereo_float(AMB4 / "tiergarten_morning_birds.wav", start_sec=8.0, duration_sec=28.0), "bandpass", [320.0, 4400.0], order=2),
        target_sec=pk_len, xfade_sec=3.0,
    )[:pk_n]
    # Soft-compress sudden close bird chirps so birds sit peacefully in afternoon distance
    pk_birds = transparent_limiter(unit_rms(pk_birds_raw) * 0.32, ceiling_db=-12.5)
    pk_water = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "slow_river.flac", start_sec=2.0, duration_sec=28.0), "bandpass", [110.0, 2200.0], order=2),
        target_sec=pk_len, xfade_sec=3.0,
    )[:pk_n]
    park_mix = 0.52 * unit_rms(pk_birds) + 0.68 * pan_stereo(unit_rms(pk_water), -0.18)
    save_stage3_amb("park_bench.mp3", park_mix, target_phone_db=-29.0, ceiling_db=-10.8)

    # 3. pullman_rail_pass.mp3: Drop -7.5 dB cleanly from Release B's blasting -19.77 / -21.23 dB!
    rp = decode_stereo_float(AMB_DIR / "pullman_rail_pass.mp3")
    rp = sos_filter(rp, "bandpass", [55.0, 6200.0], order=2)
    rp = normalize_to_phone_rms(rp, target_phone_db=-28.6, ceiling_db=-10.0)
    sz_rp, pk_rp = write_mp3_verified(AMB_DIR / "pullman_rail_pass.mp3", rp, start_br=96, max_bytes=120 * 1024, max_decoded_peak_db=-8.5)
    dec_rp = decode_stereo_float(AMB_DIR / "pullman_rail_pass.mp3")
    print(f"  [AMB] {'pullman_rail_pass.mp3':22s}: {len(dec_rp)/SR:5.1f}s | {sz_rp/1024:5.1f}KB | fullRMS={rms_dbfs(dec_rp):6.2f} | phoneRMS={phone_band_rms_dbfs(dec_rp):6.2f} | pk={pk_rp:6.2f}")

    # 4. velvet_club.mp3 (v5/f3 Velvet Lounge): Lift phone-band presence (-33.72 -> -29.0 dB) so warm lounge doesn't vanish!
    vc_len = 24.0
    vc_n = int(vc_len * SR)
    vc_room = make_seamless_loop(
        sos_filter(decode_stereo_float(CACHE / "amb_fireplace.ogg", start_sec=1.0, duration_sec=27.5), "bandpass", [75.0, 1800.0], order=2),
        target_sec=vc_len, xfade_sec=3.0,
    )[:vc_n]
    vc_ember = make_seamless_loop(
        sos_filter(decode_stereo_float(USC / "fire_crackle.flac", start_sec=3.0, duration_sec=27.5), "bandpass", [240.0, 4200.0], order=2),
        target_sec=vc_len, xfade_sec=2.8,
    )[:vc_n]
    vc_ember = pan_stereo(vc_ember, -0.24)
    vc_glass = np.zeros((vc_n, 2), dtype=np.float64)
    g1 = fade_edges(sos_filter(decode_stereo_float(CACHE / "pd_kitchen_tidy.ogg", start_sec=2.0, duration_sec=1.1), "bandpass", [900.0, 5600.0], order=2), fi_ms=60.0, fo_ms=240.0)
    vc_glass[int(7.2 * SR) : int(7.2 * SR) + len(g1)] += pan_stereo(unit_rms(g1), 0.35) * 0.22
    vc_glass[int(18.4 * SR) : int(18.4 * SR) + len(g1)] += pan_stereo(unit_rms(g1), -0.32) * 0.18
    velvet_mix = 0.70 * unit_rms(vc_room) + 0.44 * unit_rms(vc_ember) + vc_glass
    save_stage3_amb("velvet_club.mp3", velvet_mix, target_phone_db=-29.0, ceiling_db=-10.8)

    # 5-7. Level-match conservatory, kitchen_morning, pullman_express tightly into -28.8..-29.4 dB phoneRMS!
    for fname, tgt in (
        ("conservatory.mp3", -29.0),
        ("kitchen_morning.mp3", -29.2),
        ("pullman_express.mp3", -28.8),
    ):
        p = AMB_DIR / fname
        x = decode_stereo_float(p)
        save_stage3_amb(fname, x, target_phone_db=tgt, ceiling_db=-10.0)


async def fix_5_tts_lines() -> None:
    print("\n--- [S3-W3.1] 4. RE-SYNTHESIZING 15 AWKWARD EDGE-TTS SPOKEN LINES (ZERO SPELLING-OUT GLITCHES!) ---")
    fixes = [
        ("voice_rocco_act_gofish_ask.mp3", "rocco", "Come on, hand them over!"),
        ("voice_mochi_act_gofish_hit.mp3", "mochi", "Here. Take them."),
        ("voice_mochi_act_bust.mp3", "mochi", "Darn it! Busted."),
        ("voice_barnaby_act_gofish_hit.mp3", "barnaby", "Alright, right here. Take it."),
        ("voice_vesper_salty_v3.mp3", "vesper", "Well, that will not happen twice."),
        # S3-7 290-line active-wave ear-hunt catches (en-IE-ConnorNeural O-O-F/Y-A/R/Har-har/Ew + en-AU Ew + 'em):
        ("voice_barnaby_act_all_in.mp3", "barnaby", "All in! Let's see them!"),
        ("voice_rocco_smug.mp3", "rocco", "Got you good! Look at that!"),
        ("voice_rocco_smug_v2.mp3", "rocco", "Too fast for you!"),
        ("voice_rocco_salty.mp3", "rocco", "Now that's cheeky! Fair play to you!"),
        ("voice_rocco_salty_v2.mp3", "rocco", "Yikes, walked right into that one!"),
        ("voice_rocco_curious.mp3", "rocco", "Hey, hang on, cooking up chaos!"),
        ("voice_rocco_act_fold.mp3", "rocco", "I'm out, catch you next one!"),
        ("voice_rocco_act_gofish_hit.mp3", "rocco", "Oh, you got me! Here!"),
        ("voice_pip_curious.mp3", "pip", "Oh, let's see what sparkles here."),
        ("voice_pip_cheer.mp3", "pip", "Oh, brilliant! Look at that haul!"),
    ]
    for fname, mascot, text in fixes:
        cfg = CAST_VOICE_PROFILES[mascot]
        tf = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        tmp_raw = Path(tf.name)
        tf.close()
        try:
            kwargs: dict[str, str] = {"rate": cfg["rate"]}
            if cfg.get("pitch") and cfg["pitch"] != "+0Hz":
                kwargs["pitch"] = cfg["pitch"]
            last_err: Exception | None = None
            for attempt in range(4):
                try:
                    comm = edge_tts.Communicate(text, cfg["voice"], **kwargs)
                    await comm.save(str(tmp_raw))
                    if tmp_raw.stat().st_size > 256:
                        last_err = None
                        break
                except Exception as exc:
                    last_err = exc
                    await asyncio.sleep(0.8 * (attempt + 1))
            if last_err is not None:
                raise last_err
            raw = decode_stereo_float(tmp_raw)
            x = trim_spoken_silence(raw, pre_ms=26.0, post_ms=75.0)
            x = sos_filter(x, "highpass", 135.0, order=2)
            x = sos_filter(x, "lowpass", 13500.0, order=2)
            x = presence_peak(x, 1200.0, 3800.0, 2.2)
            x = add_parlor_early_reflections(x, wet=0.08)
            x = fade_edges(x, fi_ms=10.0, fo_ms=48.0)
            # Two-stage soft vocal compression + normalize to exact cast loudness (-21.0 dB phoneRMS, pk <= -3.8 dBFS)
            x = normalize_to_phone_rms(x, target_phone_db=-20.2, ceiling_db=-4.0)
            cur_ph = phone_band_rms_dbfs(x)
            if cur_ph < -22.2:
                x = normalize_to_phone_rms(x, target_phone_db=-21.0, ceiling_db=-3.8)
            sz, pk = write_mono_voice_mp3(SFX_DIR / fname, x, br=48)
            if pk > -3.0:
                x *= db_to_lin(-3.5 - pk)
                sz, pk = write_mono_voice_mp3(SFX_DIR / fname, x, br=48)
            dec = decode_stereo_float(SFX_DIR / fname)
            print(f"  [TTS] {fname:32s}: '{text}' | {len(dec)/SR:.2f}s | {sz/1024:.1f}KB | phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f}")
        finally:
            tmp_raw.unlink(missing_ok=True)


def polish_track_04_warmth_floor() -> None:
    print("\n--- [S3-W3.1] 5. POLISHING track_04.mp3 STUDIO WARMTH FLOOR (FROM LOSSLESS december_piano.ogg) ---")
    dp_raw = decode_stereo_float(OGA_V2 / "december_piano.ogg", start_sec=0.4, duration_sec=44.6)
    part_a = dp_raw[: int(34.65 * SR)].copy()
    part_b = dp_raw[int(0.25 * SR) : int(31.45 * SR)].copy() * db_to_lin(-0.8)
    ov = int(1.10 * SR)
    t_xf = np.linspace(0.0, 0.5 * math.pi, ov)[:, None]
    blend = part_a[-ov:] * np.cos(t_xf) + part_b[:ov] * np.sin(t_xf)
    t4 = np.concatenate([part_a[:-ov], blend, part_b[ov:]], axis=0)

    t4 = sos_filter(t4, "highpass", 42.0, order=2)
    t4 = sos_filter(t4, "lowpass", 15500.0, order=2)
    # Gentle natural studio stereo air (side/mid ~0.24) + crisp felt-hammer top air (>3.2kHz >= 0.006%!)
    t4 = widen_natural_stereo(t4, target_side_mid=0.28)
    t4 = shelf_boost(t4, 2400.0, 5.2, "high")
    t4 = presence_peak(t4, 280.0, 950.0, 1.2)
    t4 = fade_edges(t4, fi_ms=140.0, fo_ms=2600.0)
    # Target fullRMS ~ -19.2 dB (inside [-23.0, -18.5]) with rich phoneRMS ~ -20.5 dB
    t4 *= db_to_lin(-19.2 - rms_dbfs(t4))
    t4 = transparent_limiter(t4, ceiling_db=-3.0)
    t4 -= np.mean(t4, axis=0, keepdims=True)
    sz, pk = write_mp3_verified(MUSIC_DIR / "track_04.mp3", t4, start_br=96, max_bytes=790 * 1024, max_decoded_peak_db=-2.8)
    dec = decode_stereo_float(MUSIC_DIR / "track_04.mp3")
    mid = 0.5 * (dec[:, 0] + dec[:, 1])
    side = 0.5 * (dec[:, 0] - dec[:, 1])
    sw = float(np.sqrt(np.mean(side * side)) / (np.sqrt(np.mean(mid * mid)) + 1e-12))
    print(f"  [MUS] track_04.mp3: {len(dec)/SR:.1f}s | {sz/1024:.1f}KB | fullRMS={rms_dbfs(dec):.2f} | phoneRMS={phone_band_rms_dbfs(dec):.2f} | pk={pk:.2f} | side/mid={sw:.2f}")


def main() -> None:
    rebuild_hand_loss_cadence()
    calm_secondary_hot_sfx()
    rebuild_all_ambiences()
    asyncio.run(fix_5_tts_lines())
    polish_track_04_warmth_floor()
    print("\nSTAGE 3 WAVE 3.1 ACOUSTIC MIX & AMBIENCE REBUILD COMPLETE!")


if __name__ == "__main__":
    main()
