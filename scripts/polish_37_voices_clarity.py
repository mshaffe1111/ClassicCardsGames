#!/usr/bin/env python3
"""Targeted mobile-intelligibility EQ pass on ONLY voice_*.mp3 files whose 300-6kHz energy < 48%."""

from __future__ import annotations

import numpy as np
from build_phase2_audio import (
    SFX_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    presence_peak,
    shelf_boost,
    sos_filter,
    transparent_limiter,
)
from polish_phase2_budget import write_mono_mp3_verified


def phone_band_pct(mono: np.ndarray) -> float:
    spec = np.abs(np.fft.rfft(mono)) ** 2
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    tot = float(np.sum(spec)) + 1e-12
    band = float(np.sum(spec[(freqs >= 300.0) & (freqs <= 6000.0)]))
    return 100.0 * band / tot


def main() -> None:
    fixed = 0
    for p in sorted(SFX_DIR.glob("voice_*.mp3")):
        st = decode_stereo_float(p)
        m = 0.5 * (st[:, 0] + st[:, 1])
        pct = phone_band_pct(m)
        if pct >= 48.0:
            continue
        x = st.copy()
        for step in range(4):
            # Warm highpass + broad speech formant boost (420 Hz - 3800 Hz) so deep voices sound rich AND clear on phones
            x = sos_filter(x, "highpass", 175.0 + step * 25.0, order=2)
            x = presence_peak(x, 420.0, 3800.0, 2.8 + step * 0.8)
            x = shelf_boost(x, 4200.0, 0.8, "high")
            cur = float(np.sqrt(np.mean(x * x)) + 1e-12)
            x *= db_to_lin(-15.5) / cur
            x = transparent_limiter(x, ceiling_db=-2.8)
            mono = 0.5 * (x[:, 0] + x[:, 1])
            mono -= float(np.mean(mono))
            new_pct = phone_band_pct(mono)
            if new_pct >= 50.0 or step == 3:
                write_mono_mp3_verified(p, mono, br=40, max_peak_db=-2.3)
                dec = decode_stereo_float(p)
                final_pct = phone_band_pct(0.5 * (dec[:, 0] + dec[:, 1]))
                print(f"  [CLARITY] {p.name:36s}: {pct:4.1f}% -> {final_pct:4.1f}%")
                fixed += 1
                break
    print(f"[CLARITY] Done: polished {fixed} voices.")


if __name__ == "__main__":
    main()
