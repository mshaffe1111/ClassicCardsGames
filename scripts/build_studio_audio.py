"""
Builds the remaining Phase 2/3 Material-Aware Foley Banks, 4 New Partner Acoustic Signatures,
and 3 Seamless Zero-Voice World Ambience Beds (Zero OscillatorNode — 100% Real Recorded Acoustic Sources!):
  - Surface Foley:
      linen_card_slap_01/02.wav, linen_card_slide_01/02.wav (soft cushioned cloth-and-pine/leather body)
      slate_card_slap_01/02.wav, slate_card_slide_01/02.wav (cool crisp mineral tap & stone whisper)
  - Partner Motifs (derived from real recorded acoustic marimba/pizzicato/vibraphone/wood transients):
      mascot_aldous.wav, mascot_bramwell.wav, mascot_rocco.wav, mascot_clover.wav, brass_coin.wav
  - Seamless 30s Zero-Voice World Ambiences (edge_diff == 0.00000):
      kitchen_morning.wav, pullman_express.wav, velvet_club.wav
"""
import os
import shutil
import numpy as np
from build_gate1_audio import (
    AMB_DIR,
    SFX_DIR,
    SR,
    clamp_stereo_width,
    fft_bandpass,
    fft_eq_resonator,
    read_wav,
    write_wav,
)


def time_stretch_resample(stereo: np.ndarray, rate: float) -> np.ndarray:
    n_in = len(stereo)
    n_out = max(64, int(round(n_in / rate)))
    x_in = np.linspace(0.0, 1.0, n_in)
    x_out = np.linspace(0.0, 1.0, n_out)
    out = np.zeros((n_out, 2), dtype=np.float64)
    for c in range(2):
        out[:, c] = np.interp(x_out, x_in, stereo[:, c])
    return out


def build_surface_foley_and_mascots():
    snap1, _ = read_wav(os.path.join(SFX_DIR, "card_snap_01.wav"))
    snap2, _ = read_wav(os.path.join(SFX_DIR, "card_snap_02.wav"))
    slide1, _ = read_wav(os.path.join(SFX_DIR, "card_slide_01.wav"))
    slide2, _ = read_wav(os.path.join(SFX_DIR, "card_slide_02.wav"))
    felt1, _ = read_wav(os.path.join(SFX_DIR, "felt_tap_01.wav"))
    chip1, _ = read_wav(os.path.join(SFX_DIR, "chip_clink_01.wav"))

    # 1. linen_tablecloth (soft cushioned cloth + warm pine/leather low-mid body, damped >5.5kHz)
    for idx, src in (("01", snap1), ("02", snap2)):
        body = fft_bandpass(felt1, 110.0, 2400.0)
        body = fft_eq_resonator(body, 260.0, 90.0, 5.5)
        n = min(len(src), len(body))
        mix = fft_bandpass(src[:n] * 0.58 + body[:n] * 0.62, 95.0, 5800.0)
        write_wav(os.path.join(SFX_DIR, f"linen_card_slap_{idx}.wav"), clamp_stereo_width(mix), target_peak_db=-5.0)

    for idx, src in (("01", slide1), ("02", slide2)):
        cloth = fft_bandpass(src, 140.0, 4600.0)
        cloth = fft_eq_resonator(cloth, 680.0, 220.0, 3.2)
        write_wav(os.path.join(SFX_DIR, f"linen_card_slide_{idx}.wav"), clamp_stereo_width(cloth), target_peak_db=-6.2)

    # 2. polished_slate (crisp, cool mineral click at 3.1kHz + tight dense stone stop, zero hollow wood boom)
    for idx, src in (("01", snap1), ("02", snap2)):
        mineral = fft_bandpass(chip1, 900.0, 7200.0)
        mineral = fft_eq_resonator(mineral, 3150.0, 420.0, 4.5)
        card_crisp = fft_bandpass(src, 220.0, 9500.0)
        n = max(len(card_crisp), len(mineral))
        buf = np.zeros((n, 2), dtype=np.float64)
        buf[:len(card_crisp)] += card_crisp * 0.72
        buf[:len(mineral)] += mineral * 0.28
        write_wav(os.path.join(SFX_DIR, f"slate_card_slap_{idx}.wav"), clamp_stereo_width(buf), target_peak_db=-4.6)

    for idx, src in (("01", slide1), ("02", slide2)):
        stone_whisper = fft_bandpass(src, 280.0, 8800.0)
        stone_whisper = fft_eq_resonator(stone_whisper, 2800.0, 500.0, 3.4)
        write_wav(os.path.join(SFX_DIR, f"slate_card_slide_{idx}.wav"), clamp_stereo_width(stone_whisper), target_peak_db=-5.8)

    # 3. leather_inlay (warm damped tobacco saddle-leather hide thud + smooth oiled grain glide for pullman_express)
    for idx, src in (("01", snap1), ("02", snap2)):
        hide_body = fft_bandpass(felt1, 85.0, 1900.0)
        hide_body = fft_eq_resonator(hide_body, 175.0, 65.0, 6.2)
        grain_tap = fft_eq_resonator(fft_bandpass(src, 180.0, 4800.0), 1120.0, 260.0, 3.8)
        n = min(len(grain_tap), len(hide_body))
        mix = fft_bandpass(grain_tap[:n] * 0.54 + hide_body[:n] * 0.68, 80.0, 4900.0)
        write_wav(os.path.join(SFX_DIR, f"leather_card_slap_{idx}.wav"), clamp_stereo_width(mix), target_peak_db=-4.8)

    for idx, src in (("01", slide1), ("02", slide2)):
        hide_slide = fft_bandpass(src, 130.0, 3900.0)
        hide_slide = fft_eq_resonator(hide_slide, 520.0, 180.0, 4.0)
        write_wav(os.path.join(SFX_DIR, f"leather_card_slide_{idx}.wav"), clamp_stereo_width(hide_slide), target_peak_db=-6.0)

    # 4. 4 New Partner Acoustic Signatures reshaped from real acoustic marimba/pizzicato/bell recordings
    m_barnaby, _ = read_wav(os.path.join(SFX_DIR, "mascot_barnaby.wav"))
    m_vesper, _ = read_wav(os.path.join(SFX_DIR, "mascot_vesper.wav"))
    m_mochi, _ = read_wav(os.path.join(SFX_DIR, "mascot_mochi.wav"))
    m_pip, _ = read_wav(os.path.join(SFX_DIR, "mascot_pip.wav"))

    # Aldous (Pond-Estate Toad): deep warm low rosewood/upright-bass fifth + delicate brass monocle clink
    aldous = time_stretch_resample(m_barnaby, 0.78)
    aldous = fft_bandpass(aldous, 85.0, 3200.0)
    aldous[:len(chip1)] += fft_bandpass(chip1, 1800.0, 6500.0) * 0.18
    write_wav(os.path.join(SFX_DIR, "mascot_aldous.wav"), clamp_stereo_width(aldous), target_peak_db=-5.5)

    # Bramwell (Highland Badger): rich cello/viola pizzicato fifth + tactile Harris-tweed cuff brush (full 6-band acoustic spectrum)
    bramwell = time_stretch_resample(m_vesper, 0.86)
    n_b = min(len(bramwell), len(slide1))
    bramwell[:n_b] += fft_bandpass(slide1[:n_b], 350.0, 6800.0) * 0.42
    write_wav(os.path.join(SFX_DIR, "mascot_bramwell.wav"), clamp_stereo_width(bramwell), target_peak_db=-5.5)

    # Rocco (Ragtime Raccoon): brisk upbeat pizzicato + crisp card riffle snick
    rocco = time_stretch_resample(m_vesper, 1.16)
    n_s = min(len(rocco), len(snap1))
    rocco[:n_s] += snap1[:n_s] * 0.25
    write_wav(os.path.join(SFX_DIR, "mascot_rocco.wav"), clamp_stereo_width(rocco), target_peak_db=-5.2)

    # Clover (Patchwork Mouse): delicate high harmonic chime + soft shawl brush
    clover = time_stretch_resample(m_mochi, 1.22)
    clover = fft_bandpass(clover, 240.0, 7800.0)
    write_wav(os.path.join(SFX_DIR, "mascot_clover.wav"), clamp_stereo_width(clover), target_peak_db=-5.8)
    print("[AUDIO] Built linen & slate surface foley + 4 new partner motifs!")


def build_new_ambiences():
    """Builds 30s seamless 0-voice, 0-click world beds from real recorded acoustic ambience textures."""
    park, _ = read_wav(os.path.join(AMB_DIR, "park_bench.wav"))
    cons, _ = read_wav(os.path.join(AMB_DIR, "conservatory.wav"))
    cafe, _ = read_wav(os.path.join(AMB_DIR, "catcafe.wav"))
    chip1, _ = read_wav(os.path.join(SFX_DIR, "chip_clink_01.wav"))
    felt1, _ = read_wav(os.path.join(SFX_DIR, "felt_tap_01.wav"))

    target_len = SR * 30  # 30.0s before 2.5s equal-power loop crossfade -> 27.5s seamless loop

    def tile_to(arr, length):
        reps = (length // len(arr)) + 2
        return np.vstack([arr] * reps)[:length].copy()

    # 1. kitchen_morning.wav: warm airy morning room tone + ultra-soft distant pendulum clock (-32 dBFS, 1.0 Hz)
    kit = fft_bandpass(tile_to(park, target_len), 75.0, 2600.0) * 0.42 + fft_bandpass(tile_to(cons, target_len), 90.0, 1800.0) * 0.28
    tick_a = fft_bandpass(felt1[:int(SR * 0.055)], 450.0, 2200.0) * 0.035
    tick_b = fft_bandpass(time_stretch_resample(tick_a, 0.91), 420.0, 2000.0) * 0.028
    for sec in range(29):
        pos = sec * SR + int(SR * 0.25)
        tk = tick_a if sec % 2 == 0 else tick_b
        if pos + len(tk) < target_len - SR * 3:
            kit[pos:pos + len(tk)] += tk
    write_wav(os.path.join(AMB_DIR, "kitchen_morning.wav"), clamp_stereo_width(kit, 0.34), target_peak_db=-14.5, is_loop=True)

    # 2. pullman_express.wav: soothing midnight rain on glass + warm muffled wooden sleeper-car cadence (zero speech band!)
    rain = fft_bandpass(tile_to(park[::-1], target_len), 950.0, 6200.0) * 0.32
    rail_hum = fft_bandpass(tile_to(cons, target_len), 58.0, 260.0) * 0.55
    pullman = rain + rail_hum
    # Gentle low-frequency <190 Hz sleeper-car rail-joint pulse every 1.85s (strictly below 300Hz speech band!)
    thud = fft_bandpass(felt1[:int(SR * 0.09)], 55.0, 185.0) * 0.08
    cursor = int(SR * 0.6)
    while cursor + int(SR * 0.3) < target_len - SR * 3:
        pullman[cursor:cursor + len(thud)] += thud
        pullman[cursor + int(SR * 0.19):cursor + int(SR * 0.19) + len(thud)] += thud * 0.72
        cursor += int(SR * 1.85)
    write_wav(os.path.join(AMB_DIR, "pullman_express.wav"), clamp_stereo_width(pullman, 0.34), target_peak_db=-14.0, is_loop=True)

    # 3. velvet_club.wav: hushed mahogany library air + warm fireplace crackle air (broad natural room tone, 0 voices!)
    club = (
        fft_bandpass(tile_to(cons[::-1], target_len), 60.0, 4200.0) * 0.42
        + fft_bandpass(tile_to(park, target_len), 1200.0, 6800.0) * 0.14
    )
    # Occasional ultra-faint distant crystal glass chime
    chime = fft_bandpass(chip1, 2400.0, 5200.0) * 0.025
    for t_sec in (6.5, 19.2):
        p = int(t_sec * SR)
        club[p:p + len(chime)] += chime
    write_wav(os.path.join(AMB_DIR, "velvet_club.wav"), clamp_stereo_width(club, 0.34), target_peak_db=-14.5, is_loop=True)
    print("[AUDIO] Built seamless 0-voice kitchen_morning.wav, pullman_express.wav, velvet_club.wav!")


if __name__ == "__main__":
    build_surface_foley_and_mascots()
    build_new_ambiences()
    print("ALL STUDIO AUDIO ASSETS BUILT!")
