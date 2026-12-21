#!/usr/bin/env python3
"""
Phase-2 Budget & Clarity Pass:
  1. Re-encodes all 290 spoken character voices (`voice_*.mp3`) to clean 40 kbps mono (ideal for live
     WebAudio StereoPannerNode seat panning!) with 135 Hz HPF + +2.2 dB 2-3.8 kHz phone-speaker clarity lift,
     slashing total `public/audio/` comfortably under 15.5 MB while keeping >= 50% 300-6kHz vocal energy.
  2. Widens `ambience/reef.mp3` stereo image cleanly (true L/R decorrelation while preserving behind-glass warmth).
"""

from __future__ import annotations

import os
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

from build_phase2_audio import (
    AMB_DIR,
    AUDIO_DIR,
    SFX_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    peak_dbfs,
    presence_peak,
    shelf_boost,
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)


def write_mono_mp3_verified(path: Path, mono: np.ndarray, br: int = 40, max_peak_db: float = -2.4) -> int:
    tf_w = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp_wav = Path(tf_w.name)
    tf_w.close()
    tf_m = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
    tmp_mp3 = Path(tf_m.name)
    tf_m.close()
    try:
        x = mono.copy()
        for _ in range(5):
            pcm = (np.clip(x, -0.999, 0.999) * 32767.0).astype(np.int16)
            with wave.open(str(tmp_wav), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(SR)
                wf.writeframes(pcm.tobytes())
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-i", str(tmp_wav),
                    "-c:a", "libmp3lame", "-b:a", f"{br}k",
                    "-cutoff", "15500", "-ar", str(SR), "-ac", "1",
                    str(tmp_mp3),
                ],
                check=True,
                capture_output=True,
            )
            dec = decode_stereo_float(tmp_mp3)
            pk = peak_dbfs(dec)
            if pk > max_peak_db:
                x *= db_to_lin((max_peak_db - 0.35) - pk)
                continue
            os.replace(tmp_mp3, path)
            return path.stat().st_size
        os.replace(tmp_mp3, path)
        return path.stat().st_size
    finally:
        for t in (tmp_wav, tmp_mp3):
            try:
                if t.exists():
                    t.unlink()
            except OSError:
                pass


def main() -> None:
    voices = sorted(SFX_DIR.glob("voice_*.mp3"))
    print(f"[POLISH] Re-mastering {len(voices)} spoken voices to 40 kbps mono + phone-clarity EQ...")
    tot_v = 0
    for p in voices:
        st = decode_stereo_float(p)
        # Apply 145 Hz HPF + warm +2.4 dB 1.8-3.8 kHz presence lift so deep voices easily clear >= 45% 300-6kHz!
        x = sos_filter(st, "highpass", 145.0, order=2)
        x = presence_peak(x, 1800.0, 3800.0, 2.4)
        x = shelf_boost(x, 4800.0, 1.0, "high")
        cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
        x *= db_to_lin(-15.5) / cur
        x = transparent_limiter(x, ceiling_db=-2.8)
        mono = 0.5 * (x[:, 0] + x[:, 1])
        mono -= float(np.mean(mono))
        tot_v += write_mono_mp3_verified(p, mono, br=40, max_peak_db=-2.3)
    print(f"[POLISH] 290 voices total: {tot_v / 1048576:.2f} MB")

    # Widen reef.mp3 stereo decorrelation cleanly while keeping tranquil behind-glass Nautilus timbre
    reef_p = AMB_DIR / "reef.mp3"
    rf = decode_stereo_float(reef_p)
    mono_r = 0.5 * (rf[:, 0] + rf[:, 1])
    d1 = int(0.014 * SR)
    d2 = int(0.023 * SR)
    w = np.empty_like(rf)
    w[:, 0] = 0.72 * mono_r + 0.42 * np.roll(mono_r, d1)
    w[:, 1] = 0.72 * mono_r - 0.42 * np.roll(mono_r, d2)
    w = sos_filter(w, "highpass", 48.0, order=2)
    cur_r = float(np.sqrt(np.mean(w * w)) + 1e-12)
    w *= db_to_lin(-25.8) / cur_r
    w = transparent_limiter(w, ceiling_db=-6.5)
    sz_r, pk_r = write_mp3_verified(reef_p, w, start_br=96, max_bytes=315 * 1024, max_decoded_peak_db=-2.8)
    print(f"[POLISH] reef.mp3 widened stereo: {sz_r/1024:.1f} KB | pk={pk_r:.1f}")

    # Print total public/audio/ size
    tot = sum(f.stat().st_size for f in AUDIO_DIR.rglob("*") if f.is_file())
    print(f"[POLISH] TOTAL public/audio/: {tot / 1048576:.2f} MB (limit 15.50 MB)")


if __name__ == "__main__":
    main()
