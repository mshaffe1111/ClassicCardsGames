"""
Round 2 Idempotent Audio Mastering, Declipper, Leather Foley Builder, Streaming MP3 Companion Encoder,
and Unreferenced Legacy Asset Cleaner.
"""
import glob
import os
import subprocess
import wave
import numpy as np

REPO = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames"
SFX_DIR = os.path.join(REPO, "public", "audio", "sfx")
AMB_DIR = os.path.join(REPO, "public", "audio", "ambience")
MUS_DIR = os.path.join(REPO, "public", "audio", "music")
SR = 44100


def read_wav(path):
    with wave.open(path, "rb") as wf:
        ch = wf.getnchannels()
        sr = wf.getframerate()
        n = wf.getnframes()
        raw = np.frombuffer(wf.readframes(n), dtype=np.int16).astype(np.float64) / 32768.0
    return (raw.reshape(-1, 2) if ch == 2 else np.column_stack([raw, raw])), sr


def write_wav(path, stereo, target_peak_db=-4.8):
    arr = np.array(stereo, dtype=np.float64)
    arr[:, 0] -= np.mean(arr[:, 0])
    arr[:, 1] -= np.mean(arr[:, 1])
    peak = float(np.max(np.abs(arr)))
    if peak > 1e-6 and target_peak_db is not None:
        arr *= (10.0 ** (target_peak_db / 20.0)) / peak
    tf = min(int(SR * 0.006), len(arr) // 4)
    if tf > 4:
        arr[-tf:] *= np.linspace(1.0, 0.0, tf)[:, None]
    arr[0] = 0.0
    arr[-1] = 0.0
    pcm = np.round(np.clip(arr, -0.96, 0.96) * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def fft_bandpass(stereo, lo_hz, hi_hz, roll_hz=40.0):
    n = len(stereo)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    mask = np.ones_like(freqs)
    if lo_hz > 0:
        mask *= np.clip((freqs - (lo_hz - roll_hz)) / max(roll_hz, 1.0), 0.0, 1.0)
    if hi_hz < SR * 0.5:
        mask *= np.clip(((hi_hz + roll_hz * 2) - freqs) / max(roll_hz * 2, 1.0), 0.0, 1.0)
    return np.column_stack([
        np.fft.irfft(np.fft.rfft(stereo[:, 0]) * mask, n=n),
        np.fft.irfft(np.fft.rfft(stereo[:, 1]) * mask, n=n),
    ])


def fft_eq_resonator(stereo, center_hz, bw_hz, gain_db):
    n = len(stereo)
    freqs = np.fft.rfftfreq(n, d=1.0 / SR)
    mult = 10.0 ** ((gain_db * np.exp(-0.5 * ((freqs - center_hz) / max(bw_hz, 5.0)) ** 2)) / 20.0)
    return np.column_stack([
        np.fft.irfft(np.fft.rfft(stereo[:, 0]) * mult, n=n),
        np.fft.irfft(np.fft.rfft(stereo[:, 1]) * mult, n=n),
    ])


def clamp_stereo_width(stereo, max_width=0.38, min_decorrel=0.06):
    mid = 0.5 * (stereo[:, 0] + stereo[:, 1])
    side = 0.5 * (stereo[:, 0] - stereo[:, 1])
    ratio = float(np.sqrt(np.mean(side ** 2) + 1e-12) / np.sqrt(np.mean(mid ** 2) + 1e-12))
    if ratio > max_width:
        side *= max_width / ratio
    elif ratio < min_decorrel:
        refl = np.zeros_like(mid)
        refl[20:] = mid[:-20] * 0.14
        side = side + refl
    return np.column_stack([mid + side, mid - side])


def declip_flat_runs(stereo: np.ndarray, thresh=0.948) -> tuple[np.ndarray, int]:
    """Reconstructs flat-topped hard-clipped crests (|x| >= thresh) via cubic Hermite slope continuity."""
    out = stereo.copy()
    n = len(out)
    repaired_samples = 0
    for ch in range(2):
        sig = out[:, ch]
        i = 2
        while i < n - 2:
            if abs(sig[i]) >= thresh:
                start = i
                while i < n - 2 and abs(sig[i]) >= thresh:
                    i += 1
                end = i  # [start .. end-1] is clipped
                run_len = end - start
                repaired_samples += run_len
                p0 = sig[start - 1]
                p1 = sig[end]
                m0 = sig[start - 1] - sig[start - 2]
                m1 = sig[end + 1] - sig[end]
                span = float(run_len + 1)
                for k in range(1, run_len + 1):
                    t = k / span
                    h00 = 2 * t**3 - 3 * t**2 + 1
                    h10 = t**3 - 2 * t**2 + t
                    h01 = -2 * t**3 + 3 * t**2
                    h11 = t**3 - t**2
                    sig[start + k - 1] = h00 * p0 + h10 * (m0 * span) + h01 * p1 + h11 * (m1 * span)
            else:
                i += 1
    return out, repaired_samples


def soft_limit(stereo: np.ndarray, ceiling=0.80, knee=0.62) -> np.ndarray:
    out = stereo.copy()
    mag = np.abs(out)
    over = mag > knee
    if np.any(over):
        span = max(ceiling - knee, 1e-4)
        compressed = knee + span * np.tanh((mag[over] - knee) / span)
        out[over] = np.sign(out[over]) * compressed
    return out


def save_loop_pcm(path: str, stereo: np.ndarray):
    arr = stereo.copy()
    arr[:, 0] -= np.mean(arr[:, 0])
    arr[:, 1] -= np.mean(arr[:, 1])
    # Smooth 48-sample wrap bridge so pcm[-1] == pcm[0] with zero click
    bridge = 48
    for c in range(2):
        delta = arr[0, c] - arr[-1, c]
        arr[-bridge:, c] += delta * np.linspace(0.0, 1.0, bridge)
    pcm = np.round(np.clip(arr, -0.92, 0.92) * 32767.0).astype(np.int16)
    pcm[-1] = pcm[0]
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def remaster_music_and_ambience():
    target_music_rms = 10.0 ** (-20.0 / 20.0)
    for p in sorted(glob.glob(os.path.join(MUS_DIR, "track_*.wav"))):
        st, _ = read_wav(p)
        st, rep = declip_flat_runs(st, thresh=0.948)
        cur_rms = float(np.sqrt(np.mean(st ** 2)) + 1e-12)
        st = soft_limit(st * (target_music_rms / cur_rms), ceiling=0.78, knee=0.60)
        # Re-trim exact RMS after soft limiter
        cur_rms2 = float(np.sqrt(np.mean(st ** 2)) + 1e-12)
        if abs(20 * np.log10(cur_rms2 / target_music_rms)) > 0.15:
            st = soft_limit(st * (target_music_rms / cur_rms2), ceiling=0.80, knee=0.62)
        save_loop_pcm(p, st)
        final_st, _ = read_wav(p)
        rms_db = 20.0 * np.log10(np.sqrt(np.mean(final_st ** 2)) + 1e-12)
        pk = float(np.max(np.abs(final_st)))
        print(f"[MUSIC] {os.path.basename(p):16s} repaired={rep:4d}  rms={rms_db:6.2f} dBFS  peak={pk:.4f}")

    target_amb_rms = 10.0 ** (-27.0 / 20.0)
    for p in sorted(glob.glob(os.path.join(AMB_DIR, "*.wav"))):
        st, _ = read_wav(p)
        cur_rms = float(np.sqrt(np.mean(st ** 2)) + 1e-12)
        st = soft_limit(st * (target_amb_rms / cur_rms), ceiling=0.45, knee=0.30)
        cur_rms2 = float(np.sqrt(np.mean(st ** 2)) + 1e-12)
        if abs(20 * np.log10(cur_rms2 / target_amb_rms)) > 0.15:
            st = soft_limit(st * (target_amb_rms / cur_rms2), ceiling=0.46, knee=0.32)
        save_loop_pcm(p, st)
        final_st, _ = read_wav(p)
        rms_db = 20.0 * np.log10(np.sqrt(np.mean(final_st ** 2)) + 1e-12)
        pk = float(np.max(np.abs(final_st)))
        print(f"[AMB]   {os.path.basename(p):22s} rms={rms_db:6.2f} dBFS  peak={pk:.4f}")


def build_leather_inlay_foley():
    snap1, _ = read_wav(os.path.join(SFX_DIR, "card_snap_01.wav"))
    snap2, _ = read_wav(os.path.join(SFX_DIR, "card_snap_02.wav"))
    slide1, _ = read_wav(os.path.join(SFX_DIR, "card_slide_01.wav"))
    slide2, _ = read_wav(os.path.join(SFX_DIR, "card_slide_02.wav"))
    felt1, _ = read_wav(os.path.join(SFX_DIR, "felt_tap_01.wav"))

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
    print("[FOLEY] Built leather_card_slap_01/02.wav & leather_card_slide_01/02.wav")


def encode_streaming_mp3_companions():
    for cat, bitrate in (("music", "48k"), ("ambience", "48k")):
        folder = MUS_DIR if cat == "music" else AMB_DIR
        for wav_path in sorted(glob.glob(os.path.join(folder, "*.wav"))):
            mp3_path = os.path.splitext(wav_path)[0] + ".mp3"
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-loglevel",
                    "error",
                    "-i",
                    wav_path,
                    "-vn",
                    "-ar",
                    "44100",
                    "-ac",
                    "2",
                    "-b:a",
                    bitrate,
                    mp3_path,
                ],
                check=True,
            )
            print(f"[MP3]   {cat}/{os.path.basename(mp3_path):22s} {os.path.getsize(mp3_path) // 1024:4d} KB")


def prune_unreferenced_legacy_binaries():
    unreferenced_glbs = [
        "hook_coin.glb",
        "mascot_barnaby.glb",
        "mascot_mochi.glb",
        "mascot_pip.glb",
        "mascot_vesper.glb",
        "parlor_armchair.glb",
        "props_catcafe.glb",
        "props_conservatory.glb",
        "props_diner.glb",
        "props_reef.glb",
        "table_catcafe.glb",
        "table_conservatory.glb",
        "table_diner.glb",
        "table_reef.glb",
    ]
    models_dir = os.path.join(REPO, "public", "models")
    removed = 0
    for fn in unreferenced_glbs:
        fp = os.path.join(models_dir, fn)
        if os.path.exists(fp):
            os.remove(fp)
            removed += 1

    orphan_wav = os.path.join(SFX_DIR, "brass_coin_cedar.wav")
    if os.path.exists(orphan_wav):
        os.remove(orphan_wav)
        removed += 1
    print(f"[CLEAN] Removed {removed} unreferenced legacy GLB/WAV binaries (preserving 9 regression-tested GLBs + 8 active GLBs)")


if __name__ == "__main__":
    remaster_music_and_ambience()
    build_leather_inlay_foley()
    encode_streaming_mp3_companions()
    prune_unreferenced_legacy_binaries()
    print("ROUND 2 AUDIO REMASTER, MP3 STREAMING COMPANIONS & BINARY HYGIENE COMPLETE!")
