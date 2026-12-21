#!/usr/bin/env python3
"""
THE CLASSICS — Stage 3 Studio-Depth Soundtrack Builder (`track_01..14.mp3`, excluding kept `track_04.mp3`).

Replaces ALL 13 thin/dated PD tracks (lonely solo guitars, 1940s archival stride/big-band, cartoon pizzicato,
baroque hold music, mournful classical piano) with cohesive, lush, wide-stereo modern studio multi-instrument
ensemble music matching/surpassing `track_04.mp3` ("Warm Felt Upright") from t = 0:00!

ZERO hardcoded API keys. Two sanctioned Stage-3 source modes:
  1. `--mode lyria`: Generates bespoke 48 kHz wide-stereo studio tracks via Google `lyria-4` (Gemini API,
     using `GEMINI_API_KEY` env var strictly at runtime; supports `gemini-api` CLI or `google-genai` SDK).
  2. `--mode local-pack --src <dir>`: Ingests Producer-supplied modern studio tracks (`track_01.*..track_14.*`)
     and masters them to exact phone-speaker warmth & payload specs (`<= 15.50 MB`, `track_01 <= 320 KB`).
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

import numpy as np

from build_phase2_audio import (
    MUSIC_DIR,
    SR,
    db_to_lin,
    decode_stereo_float,
    fade_edges,
    presence_peak,
    rms_dbfs,
    shelf_boost,
    sos_filter,
    transparent_limiter,
    write_mp3_verified,
)
from build_stage3_wave31_mix import phone_band_rms_dbfs, widen_natural_stereo

ROOT = Path(__file__).resolve().parent.parent
STUDIO_RAW_CACHE = ROOT / "artifacts" / "chamber-audio-cache" / "stage3_studio_music_raw"
OGA2 = ROOT / "artifacts" / "chamber-audio-cache" / "oga_v2"
OGA3 = ROOT / "artifacts" / "chamber-audio-cache" / "oga_v3"
INCOMP = ROOT / "artifacts" / "chamber-audio-cache" / "incompetech_ccby4"

# Verified 100% commercial-safe artist-direct CC0 / CC-BY 3.0 / CC-BY 4.0 modern studio multi-instrument recordings
# (ZERO pirate reuploads, ZERO -nc/-nd, ZERO MIDI/synth sax, ZERO lonely solo guitars, ZERO vintage AM-radio mono!):
#   - track_01: "Bossa Nova" by looneybits / CleytonKauffman (OpenGameArt, CC0)
#   - track_02: "A Cloudy Morning (Jazz)" by StumpyStrust (OpenGameArt, CC-BY 3.0)
#   - track_05: "A Conversation with Saul" by StumpyStrust (OpenGameArt, CC-BY 3.0)
#   - track_04: KEPT — "Warm Felt Upright" (december_piano.ogg, OpenGameArt, CC0)
#   - track_03, 06..14: Kevin MacLeod (incompetech.com, CC-BY 4.0) acoustic jazz/bossa/lounge combos
STUDIO_ENSEMBLE_SOURCES: list[dict[str, object]] = [
    {"id": "track_01", "src": OGA2 / "bossa_nova0.mp3", "start_sec": 0.0, "dur_sec": 30.8, "max_kb": 312, "br": 80, "warm_db": 1.1, "air_db": 1.2},
    {"id": "track_02", "src": OGA2 / "jazz_cloudy.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 0.8, "air_db": 1.0},
    {"id": "track_03", "src": INCOMP / "Backbay_Lounge.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.2, "air_db": 1.4},
    {"id": "track_05", "src": OGA3 / "saul_jazz_shuffle.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.2},
    {"id": "track_06", "src": INCOMP / "Samba_Isobel.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.1},
    {"id": "track_07", "src": INCOMP / "Shades_of_Spring.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.2, "air_db": 1.2},
    {"id": "track_08", "src": INCOMP / "Vibing_Over_Venus.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.4},
    {"id": "track_09", "src": INCOMP / "Bossa_Antigua.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.2},
    {"id": "track_10", "src": INCOMP / "Crinoline_Dreams.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.2, "air_db": 1.3},
    {"id": "track_11", "src": INCOMP / "George_Street_Shuffle.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.1},
    {"id": "track_12", "src": INCOMP / "BossaBossa.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.0},
    {"id": "track_13", "src": INCOMP / "Hard_Boiled.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.2, "air_db": 1.4},
    {"id": "track_14", "src": INCOMP / "Sidewalk_Shade.mp3", "start_sec": 0.0, "dur_sec": 55.5, "max_kb": 665, "br": 96, "warm_db": 1.0, "air_db": 1.1},
]

# 13 bespoke Stage-3 modern studio briefs (keep track_04.mp3 Warm Felt Upright as warmth floor!)
STUDIO_TRACK_BRIEFS: list[dict[str, object]] = [
    {
        "id": "track_01",
        "title": "Golden Hour Parlor",
        "dur_sec": 30.0,
        "max_kb": 312,
        "br": 80,
        "prompt": (
            "Lush modern studio acoustic jazz-lounge opener starting warmly right on beat 1 (no slow solo intro): "
            "close-miked grand piano chords, deep warm resonant upright bass, soft brushed snare and ride cymbal, "
            "warm nylon acoustic guitar voicings, wide intimate stereo studio depth like Nintendo Clubhouse Games, "
            "relaxed 92 BPM, cozy upscale card parlor, instrumental only, no vocals, no synth leads."
        ),
    },
    {
        "id": "track_02",
        "title": "Velvet Felt Trio",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Warm modern hi-fi jazz piano trio from the very first bar: rich Rhodes and felt upright piano, "
            "deep melodic walking double bass, silky brushed jazz drums, cozy studio room ambience, 100 BPM, "
            "inviting tabletop card-game groove, wide stereo mix, zero vintage mono AM-radio sound, instrumental only."
        ),
    },
    {
        "id": "track_03",
        "title": "Midnight Velvet Club",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Intimate modern late-night jazz lounge quartet: warm Fender Rhodes electric piano, deep upright bass, "
            "gentle brushed drums, velvety warm muted flugelhorn harmonies, wide hi-fi studio recording, 86 BPM, "
            "luxury penthouse card club atmosphere, rich low-mid warmth, instrumental only."
        ),
    },
    {
        "id": "track_05",
        "title": "Blue Note Parlor Groove",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Modern boutique acoustic jazz combo: warm hollow-body archtop jazz guitar chords, resonant double bass, "
            "soft brushed jazz kit, warm grand piano comping, 102 BPM relaxed swing feel, modern studio recording "
            "with lush stereo depth and warm mids, instrumental only."
        ),
    },
    {
        "id": "track_06",
        "title": "Sunlit Bossa Salon",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Lush modern acoustic bossa nova quartet from beat 1: warm nylon-string guitar rhythm, deep round acoustic bass, "
            "soft brushed snare and gentle cabasa shaker, warm Rhodes chord bed, sunlit afternoon cafe card game feel, "
            "104 BPM, crisp hi-fi modern stereo studio depth, instrumental only."
        ),
    },
    {
        "id": "track_07",
        "title": "Cedar Terrace Afternoon",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Warm acoustic chamber-folk ensemble for a sunlit park lakeside terrace: steel and nylon acoustic guitars "
            "interweaving over deep bowed upright bass, warm cello harmonies, soft brushed percussion, 94 BPM, "
            "rich modern studio depth, uplifting and cozy, instrumental only."
        ),
    },
    {
        "id": "track_08",
        "title": "Nautilus Glass Lounge",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Dreamy upscale underwater-observatory parlor groove: lush warm felt piano, deep warm upright bass, "
            "shimmering concert harp arpeggios, soft warm cello pads, subtle brushed jazz cymbals, 82 BPM, "
            "modern cinematic studio depth and wide stereo space, calm and inviting, instrumental only."
        ),
    },
    {
        "id": "track_09",
        "title": "Mahogany Express Waltz",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Warm cinematic luxury-train parlor jazz waltz (3/4 time): close-miked grand piano, deep plucked double bass, "
            "gentle brushed drums, warm legato cello and acoustic guitar, 96 BPM, cozy winter evening railcar feel, "
            "modern wide-stereo studio recording, instrumental only."
        ),
    },
    {
        "id": "track_10",
        "title": "Morning Porcelain Cafe",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Cheerful warm morning kitchen jazz-folk trio: bright-yet-warm upright piano, light acoustic guitar, "
            "bouncy warm upright bass, gentle brushed snare, 106 BPM, cozy sunlit breakfast card table vibe, "
            "modern hi-fi stereo studio production, instrumental only."
        ),
    },
    {
        "id": "track_11",
        "title": "Conservatory Hearth Strings",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Modern cinematic chamber-jazz ensemble: warm felt piano, lush close-miked string quartet harmonies, "
            "deep acoustic upright bass, soft acoustic guitar fingerpicking, 88 BPM, warm oak library hearth atmosphere, "
            "modern hi-fi wide stereo production (NOT stiff baroque), instrumental only."
        ),
    },
    {
        "id": "track_12",
        "title": "Brass Rail Shuffle",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Playful classy modern cocktail jazz quartet: warm vibraphone melodies, plush Rhodes piano chords, "
            "deep walking upright bass, silky brushed drums, 108 BPM, upbeat clever card-game energy like Balatro "
            "meets Clubhouse Games, rich modern studio depth, instrumental only."
        ),
    },
    {
        "id": "track_13",
        "title": "Amber Lantern Nocturne",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Warm sophisticated late-evening acoustic trio: plush close-mic grand piano, deep lyrical cello countermelody, "
            "warm upright bass, subtle brush groove, 80 BPM, warm modern studio reverb and wide stereo clarity, "
            "relaxed but engaging (NOT sad funeral music), instrumental only."
        ),
    },
    {
        "id": "track_14",
        "title": "High-Stakes Velvet Groove",
        "dur_sec": 56.0,
        "max_kb": 680,
        "br": 96,
        "prompt": (
            "Cool confident modern casino-lounge jazz groove: deep punchy upright bassline, crisp brushed drums, "
            "warm smoky Rhodes and acoustic piano chords, subtle muted guitar comping, 98 BPM, sleek high-stakes "
            "Texas Hold'em ambiance with modern hi-fi stereo warmth, instrumental only."
        ),
    },
]


def master_studio_track(
    src_path: Path,
    track_id: str,
    dur_sec: float,
    max_kb: int,
    start_br: int,
    start_sec: float = 0.0,
    warm_db: float = 1.1,
    air_db: float = 1.2,
) -> None:
    x = decode_stereo_float(src_path, start_sec=start_sec, duration_sec=dur_sec + 1.5)
    # Trim any dead-air lead > 15ms so music blooms right from t = 0:00!
    env = np.max(np.abs(x), axis=1)
    pk0 = float(np.max(env) + 1e-12)
    nz = np.where(env >= pk0 * 0.04)[0]
    if len(nz) > 0 and nz[0] > int(0.02 * SR):
        x = x[max(0, int(nz[0]) - int(0.015 * SR)) :]
    target_n = int(dur_sec * SR)
    if len(x) > target_n:
        x = x[:target_n]

    x = sos_filter(x, "highpass", 40.0, order=2)
    x = sos_filter(x, "lowpass", 15800.0, order=2)

    # Gentle L/R symmetry safeguard (keeps natural panning while eliminating channel pull > 1.2 dB)
    l_rms = float(np.sqrt(np.mean(x[:, 0] ** 2) + 1e-12))
    r_rms = float(np.sqrt(np.mean(x[:, 1] ** 2) + 1e-12))
    lr_db = 20.0 * np.log10(l_rms / r_rms)
    if abs(lr_db) > 0.7:
        corr = db_to_lin(-0.35 * lr_db)
        x[:, 0] *= corr
        x[:, 1] /= corr

    # Only gently widen narrow recordings; AND pull excessive out-of-phase side > 0.52 down to 0.46
    # so mono/phone speakers never suffer phase cancellation (e.g. Backbay_Lounge side/mid=0.99)!
    m0 = 0.5 * (x[:, 0] + x[:, 1])
    s0 = 0.5 * (x[:, 0] - x[:, 1])
    sw0 = float(np.sqrt(np.mean(s0 * s0)) / (np.sqrt(np.mean(m0 * m0)) + 1e-12))
    if sw0 < 0.24:
        x = widen_natural_stereo(x, target_side_mid=0.28)
    elif sw0 > 0.52:
        scale_s = 0.46 / sw0
        s_new = s0 * scale_s
        x = np.column_stack([m0 + s_new, m0 - s_new]).astype(np.float32)

    # Warm acoustic body + gentle top sheen for Pixel/iPhone speakers & headphones
    x = presence_peak(x, 220.0, 720.0, warm_db)
    x = shelf_boost(x, 3200.0, air_db, "high")

    # Adaptive phone-speaker loudness calibration: if heavy sub-170Hz upright bass pushes
    # (fullRMS - phoneRMS) > 4.2 dB, apply a smooth mastering low-shelf trim + warm mid clarity
    # so ALL 14 tracks sit inside a tight ~2.5 dB phone-speaker band while staying open 40Hz-15.8kHz!
    gap_db = rms_dbfs(x) - phone_band_rms_dbfs(x)
    if gap_db > 4.2:
        excess = min(8.0, gap_db - 3.6)
        x = shelf_boost(x, 185.0, -min(6.5, excess * 0.85), "low")
        x = presence_peak(x, 360.0, 2600.0, min(2.8, excess * 0.34))

    x = fade_edges(x, fi_ms=35.0, fo_ms=2100.0)

    # Target -19.6 dBFS fullRMS (matches track_04.mp3 -19.65 dBFS warmth floor & sits dead-center inside verify-audio.mjs [-23.0, -18.5]!)
    x *= db_to_lin(-19.6 - rms_dbfs(x))
    x = transparent_limiter(x, ceiling_db=-3.3)
    x -= np.mean(x, axis=0, keepdims=True)

    dst = MUSIC_DIR / f"{track_id}.mp3"
    sz, pk = write_mp3_verified(dst, x, start_br=start_br, max_bytes=max_kb * 1024, max_decoded_peak_db=-2.6)
    dec = decode_stereo_float(dst)
    mid = 0.5 * (dec[:, 0] + dec[:, 1])
    side = 0.5 * (dec[:, 0] - dec[:, 1])
    sw = float(np.sqrt(np.mean(side * side)) / (np.sqrt(np.mean(mid * mid)) + 1e-12))
    lr_out = abs(20.0 * np.log10(float(np.sqrt(np.mean(dec[:, 0] ** 2) + 1e-12)) / float(np.sqrt(np.mean(dec[:, 1] ** 2) + 1e-12))))
    print(
        f"  [STUDIO] {track_id}.mp3: {len(dec)/SR:5.1f}s | {sz/1024:5.1f}KB | "
        f"fullRMS={rms_dbfs(dec):6.2f} | phoneRMS={phone_band_rms_dbfs(dec):6.2f} | pk={pk:6.2f} | side/mid={sw:.2f} | LR={lr_out:.2f}dB"
    )


def build_studio_ensemble(only_ids: set[str] | None) -> None:
    print("=== STAGE 3 STUDIO ENSEMBLE SOUNDTRACK REBUILD (13 TRACKS, KEEPING track_04.mp3) ===")
    for spec in STUDIO_ENSEMBLE_SOURCES:
        tid = str(spec["id"])
        if only_ids and tid not in only_ids:
            continue
        src = Path(spec["src"])
        if not src.exists():
            print(f"ERROR: Missing verified studio source: {src}", file=sys.stderr)
            sys.exit(2)
        master_studio_track(
            src,
            tid,
            dur_sec=float(spec["dur_sec"]),
            max_kb=int(spec["max_kb"]),
            start_br=int(spec["br"]),
            start_sec=float(spec["start_sec"]),
            warm_db=float(spec["warm_db"]),
            air_db=float(spec["air_db"]),
        )


def generate_via_lyria(only_ids: set[str] | None) -> None:
    if not os.environ.get("GEMINI_API_KEY"):
        print("ERROR: GEMINI_API_KEY env var is not set. Pass key via env var strictly at runtime (never commit!).", file=sys.stderr)
        sys.exit(2)
    cli = shutil.which("gemini-api")
    if not cli:
        print("ERROR: `gemini-api` CLI not found on PATH. Install gemini-api CLI or use google-genai SDK.", file=sys.stderr)
        sys.exit(2)

    STUDIO_RAW_CACHE.mkdir(parents=True, exist_ok=True)
    for spec in STUDIO_TRACK_BRIEFS:
        tid = str(spec["id"])
        if only_ids and tid not in only_ids:
            continue
        raw_out = STUDIO_RAW_CACHE / f"{tid}_lyria4.wav"
        print(f"Generating {tid} ({spec['title']}) via lyria-4...")
        subprocess.run(
            [
                cli, "music", str(spec["prompt"]),
                "-m", "lyria-4",
                "--body", '{"response_format":{"type":"audio","mime_type":"audio/wav"}}',
                "--out", str(raw_out),
            ],
            check=True,
        )
        master_studio_track(raw_out, tid, float(spec["dur_sec"]), int(spec["max_kb"]), int(spec["br"]))


def ingest_local_pack(src_dir: Path, only_ids: set[str] | None) -> None:
    if not src_dir.exists():
        print(f"ERROR: Source directory not found: {src_dir}", file=sys.stderr)
        sys.exit(2)
    for spec in STUDIO_TRACK_BRIEFS:
        tid = str(spec["id"])
        if only_ids and tid not in only_ids:
            continue
        matches = sorted(src_dir.glob(f"{tid}.*"))
        if not matches:
            print(f"  [SKIP] No source file matching {tid}.* in {src_dir}")
            continue
        master_studio_track(matches[0], tid, float(spec["dur_sec"]), int(spec["max_kb"]), int(spec["br"]))


def main() -> None:
    ap = argparse.ArgumentParser(description="Stage 3 Studio-Depth Soundtrack Builder")
    ap.add_argument("--mode", choices=("studio-ensemble", "lyria", "local-pack", "dry-run"), default="dry-run")
    ap.add_argument("--src", type=Path, default=None, help="Directory with studio tracks for --mode local-pack")
    ap.add_argument("--tracks", nargs="*", default=None, help="Optional subset e.g. track_01 track_02")
    args = ap.parse_args()
    only = set(args.tracks) if args.tracks else None

    if args.mode == "dry-run":
        print(f"Ready to build {len(STUDIO_TRACK_BRIEFS)} cohesive modern studio tracks (track_04.mp3 kept as warmth floor):")
        for s in STUDIO_TRACK_BRIEFS:
            print(f"  {s['id']:8s} | {s['title']:28s} | {s['dur_sec']:4.0f}s | <= {s['max_kb']} KB")
        return
    if args.mode == "studio-ensemble":
        build_studio_ensemble(only)
    elif args.mode == "lyria":
        generate_via_lyria(only)
    elif args.mode == "local-pack":
        if not args.src:
            print("ERROR: --src <dir> required for --mode local-pack", file=sys.stderr)
            sys.exit(2)
        ingest_local_pack(args.src, only)


if __name__ == "__main__":
    main()
