#!/usr/bin/env python3
"""
Permanent Studio-Wide Zonal Blur, Cloned-Monitor & Raw Asset-Resolution Gate
============================================================================
Catches localized blurs that global sharpness averages hide:
  1. 6x4 Zonal Laplacian + Half-Scale Upscale-Ratio (detects bilinearly upscaled
     backdrops/characters/floors on 3x DPR flagship phones, e.g. 1080p stretched
     onto 1344x2994, or 512px floor slabs stretched across Landscape!).
  2. Automatic Multi-Monitor Clone Detection (2-Up / 3-Up / 5-Up background NCC)
     so identical cloned backdrops behind rivals HARD-FAIL.
  3. Desktop/Portrait Start Screen Blank-Cover Detector (catches solid black
     unpainted game-cover boxes like C4 `12_start_d1280.png`).
  4. On-Disk Raw Asset Blur/Resolution Audit (`public/art/worlds_v2/**`,
     `public/textures/**`, `public/art/game_covers/**`) catching `<= 640px`
     stretched floors/baize and low-BPP WebP mush.
  5. Outputs red/amber color-coded `BLUR_MAP_*.png` overlays + JSON report.

Usage:
  python scripts/zonal_blur_and_broadcast_gate.py --in-dir <png_dir> --out-dir <out_dir> [--check-assets]
"""

import argparse
import glob
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw


def to_luma(rgb: np.ndarray) -> np.ndarray:
    return 0.2126 * rgb[:, :, 0] + 0.7152 * rgb[:, :, 1] + 0.0722 * rgb[:, :, 2]


def laplacian_var(gray: np.ndarray) -> float:
    if gray.shape[0] < 4 or gray.shape[1] < 4:
        return 0.0
    lap = (
        -4.0 * gray[1:-1, 1:-1]
        + gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
    )
    return float(np.var(lap))


def sobel_p90(gray: np.ndarray) -> float:
    if gray.shape[0] < 4 or gray.shape[1] < 4:
        return 0.0
    gx = (
        gray[:-2, 2:] + 2.0 * gray[1:-1, 2:] + gray[2:, 2:]
        - gray[:-2, :-2] - 2.0 * gray[1:-1, :-2] - gray[2:, :-2]
    )
    gy = (
        gray[2:, :-2] + 2.0 * gray[2:, 1:-1] + gray[2:, 2:]
        - gray[:-2, :-2] - 2.0 * gray[:-2, 1:-1] - gray[:-2, 2:]
    )
    mag = np.sqrt(gx * gx + gy * gy)
    return float(np.percentile(mag, 90))


def half_scale_lap_var(gray: np.ndarray) -> float:
    h, w = gray.shape
    if h < 8 or w < 8:
        return 0.0
    im = Image.fromarray(np.clip(gray, 0, 255).astype(np.uint8), mode="L")
    half = np.asarray(im.resize((max(4, w // 2), max(4, h // 2)), Image.Resampling.BILINEAR), dtype=np.float32)
    return laplacian_var(half)


def ncc_similarity(a: np.ndarray, b: np.ndarray) -> float:
    ha, wa = a.shape[:2]
    hb, wb = b.shape[:2]
    h = min(ha, hb)
    w = min(wa, wb)
    if h < 12 or w < 12:
        return 0.0
    va = to_luma(a[:h, :w]).ravel()
    vb = to_luma(b[:h, :w]).ravel()
    va = va - va.mean()
    vb = vb - vb.mean()
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom < 1e-6:
        return 0.0
    return float(np.dot(va, vb) / denom)


def check_cloned_monitors(arr: np.ndarray, fname: str):
    """Compare upper background margins of 2-Up/3-Up Portrait OR 5-Up Landscape/Desktop monitors to catch cloned or grey-fog walls."""
    h, w, _ = arr.shape
    name_l = fname.lower()
    if w >= h:
        # Landscape / Desktop 5-Up 6-Max TV Mode (`6max` + `tv`, excluding `classic`)
        if "6max" in name_l and "tv" in name_l and "classic" not in name_l:
            mode, count = "5-up-wide", 5
            if (w / max(1, h)) < 1.85:
                # Desktop 1280x800 (1.6:1): 5-Up monitors video aperture (`y=0.088..0.185`)
                y0, y1 = int(h * 0.088), int(h * 0.185)
                pad_x = int(w * 0.058)
            else:
                # Landscape 998x448 (2.2:1): strictly inside live 3D video aperture ABOVE the dark caption strip (`y=0.095..0.178`)
                y0, y1 = int(h * 0.095), int(h * 0.178)
                pad_x = int(w * 0.095)
        else:
            return None
    else:
        if any(k in name_l for k in ("gofish", "oldmaid", "old_maid")):
            mode, count = "2-up", 2
        elif any(k in name_l for k in ("poker", "holdem", "hearts", "crazy8", "crazy_8", "cast_showcase")):
            mode, count = "3-up", 3
        else:
            return None
        y0, y1 = int(h * 0.115), int(h * 0.205)
        pad_x = int(w * 0.025)

    # Sample outer left/right background margins inside each monitor (avoids centered animal head)
    crops = []
    bg_laps = []
    bg_stds = []
    barcode_ratios = []
    barcode_monitors = 0
    slot_w = max(20, (w - pad_x * 2) // count)
    for i in range(count):
        base_x = pad_x + i * slot_w
        left_strip = arr[y0:y1, base_x + int(slot_w * 0.05):base_x + int(slot_w * 0.27)]
        right_strip = arr[y0:y1, base_x + int(slot_w * 0.73):base_x + int(slot_w * 0.95)]
        bg_concat = np.concatenate([left_strip, right_strip], axis=1)
        crops.append(bg_concat)
        bg_gray = to_luma(bg_concat)
        bg_laps.append(round(laplacian_var(bg_gray), 2))
        bg_stds.append(round(float(np.std(bg_gray)), 2))
        # Detect vertical clamped-UV barcode stripes (e.g. C7 Park 5-Up hard 0.76 clamp!):
        # High horizontal column-to-column contrast paired with near-zero vertical row-to-row change!
        top_half = bg_gray[:max(8, bg_gray.shape[0] // 2), :]
        if top_half.shape[0] >= 4 and top_half.shape[1] >= 4:
            gh = float(np.mean(np.abs(top_half[:, 1:] - top_half[:, :-1])))
            gv = float(np.mean(np.abs(top_half[1:, :] - top_half[:-1, :])))
            aniso = gh / max(0.25, gv)
        else:
            gh, gv, aniso = 0.0, 1.0, 0.0
        barcode_ratios.append(round(aniso, 2))
        if aniso >= 3.2 and gh >= 2.2:
            barcode_monitors += 1

    pairs = []
    max_ncc = -1.0
    for i in range(count):
        for j in range(i + 1, count):
            sim = ncc_similarity(crops[i], crops[j])
            pairs.append({"pair": f"mon{i+1}_vs_mon{j+1}", "ncc": round(sim, 3)})
            if sim > max_ncc:
                max_ncc = sim
    # Detect uniformly foggy/flat monitor backgrounds (e.g., C5 Park 5-Up battleship-grey mist!)
    fog_monitors = sum(1 for l, s in zip(bg_laps, bg_stds) if l < 18.0 and s < 26.0)
    return {
        "mode": mode,
        "pairs": pairs,
        "maxNcc": round(max_ncc, 3),
        "bgLaps": bg_laps,
        "bgStds": bg_stds,
        "fogMonitors": fog_monitors,
        "barcodeRatios": barcode_ratios,
        "barcodeMonitors": barcode_monitors,
        "clonedFail": bool(max_ncc >= 0.78 or fog_monitors >= max(2, count - 1) or barcode_monitors >= 2),
    }


def check_start_blank_covers(arr: np.ndarray, fname: str):
    """Catch Desktop/Portrait Start Screen unpainted solid-black game cover boxes (C4 regression)."""
    name_l = fname.lower()
    if "start" not in name_l:
        return None
    h, w, _ = arr.shape
    if w > h:
        # Desktop 1280x800: 8 game cards sit in y=[0.70..0.86], x=[0.07..0.87]
        band = arr[int(h * 0.71):int(h * 0.83), int(w * 0.08):int(w * 0.85)]
        slots = 8
    else:
        # Portrait 448x998: center 3 visible cards in y=[0.71..0.81], x=[0.18..0.82]
        band = arr[int(h * 0.72):int(h * 0.80), int(w * 0.19):int(w * 0.81)]
        slots = 3
    bh, bw, _ = band.shape
    sw = max(1, bw // slots)
    blank_slots = 0
    slot_stds = []
    for i in range(slots):
        patch = band[int(bh * 0.15):int(bh * 0.78), i * sw + int(sw * 0.15):(i + 1) * sw - int(sw * 0.15)]
        luma = to_luma(patch)
        std = float(np.std(luma))
        mean = float(np.mean(luma))
        slot_stds.append(round(std, 1))
        if std < 9.5 and mean < 36.0:
            blank_slots += 1
    return {
        "checkedSlots": slots,
        "blankBlackSlots": blank_slots,
        "slotLumaStds": slot_stds,
        "blankCoverFail": bool(blank_slots >= 2),
    }


def check_top_black_band(arr: np.ndarray, fname: str):
    """Detect solid/flat dark top-band slabs (y=0..4.8% frame height) blocking the 3D room ceiling/sky.
    Calibrated against North Star Plates 12-16 (all <=3.1% flat rows) vs opaque CSS top bars (100% flat rows).
    """
    low = fname.lower()
    if any(k in low for k in ("setup", "career", "folio", "modal", "radio", "start")):
        return None
    h, w, _ = arr.shape
    if h < w:  # Portrait-first top cornice / safe-area band check (also catches full-width black letterbox bars)
        return None
    strip_h = max(8, int(h * 0.048))
    x0, x1 = int(w * 0.04), int(w * 0.96)
    strip = to_luma(arr[:strip_h, x0:x1])
    mean_luma = float(strip.mean())
    row_stds = strip.std(axis=1)
    flat_row_frac = float(np.mean(row_stds < 6.0))
    dark_frac = float(np.mean(strip < 24.0))
    # Fail when >=85% of top-band rows are horizontally flat/solid AND truly dark (meanLuma < 42, darkPct >= 45%)
    # Requiring dark_frac >= 0.45 prevents textured dark wood floors (e.g. Conservatory walnut darkPct=1.8%) from false-failing
    # while still catching opaque black safe-area bands (C2 real fails had darkPct >= 75% and meanLuma < 22).
    top_band_fail = bool(flat_row_frac >= 0.85 and mean_luma < 42.0 and dark_frac >= 0.45)
    return {
        "meanLuma": round(mean_luma, 1),
        "flatRowPct": round(flat_row_frac * 100.0, 1),
        "darkPct": round(dark_frac * 100.0, 1),
        "topBlackBandFail": top_band_fail,
    }


def analyze_frame(img_path: Path, out_dir: Path):
    im = Image.open(img_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)
    h, w, _ = arr.shape
    gray = to_luma(arr)

    rows, cols = 6, 4
    y_top = int(h * 0.09)
    y_bot = int(h * 0.91)
    tile_h = (y_bot - y_top) // rows
    tile_w = w // cols

    overlay = im.copy()
    draw = ImageDraw.Draw(overlay, "RGBA")

    tiles = []
    blur_fails = 0
    soft_warns = 0
    zone_buckets = {"TOP_BG": [], "MID_TBL": [], "BOT_HAND_FLR": []}

    for r in range(rows):
        zone = "TOP_BG" if r < 2 else ("MID_TBL" if r < 4 else "BOT_HAND_FLR")
        for c in range(cols):
            y0 = y_top + r * tile_h
            y1 = y0 + tile_h
            x0 = c * tile_w
            x1 = x0 + tile_w
            sub = gray[y0:y1, x0:x1]
            mean_luma = float(np.mean(sub))
            nat_lap = laplacian_var(sub)
            half_lap = half_scale_lap_var(sub)
            ratio = nat_lap / max(1.0, half_lap)
            s90 = sobel_p90(sub)

            # Skip near-black UI/void borders
            if mean_luma < 14.0:
                flag = "DARK_SKIP"
            elif nat_lap < 12.0 or (nat_lap < 85.0 and ratio < 0.22):
                flag = "BLUR_FAIL"
                blur_fails += 1
                draw.rectangle([x0 + 2, y0 + 2, x1 - 2, y1 - 2], fill=(235, 38, 48, 72), outline=(255, 65, 65, 235), width=3)
            elif nat_lap < 140.0 and ratio < 0.30:
                flag = "SOFT_WARN"
                soft_warns += 1
                draw.rectangle([x0 + 2, y0 + 2, x1 - 2, y1 - 2], fill=(245, 178, 35, 42), outline=(250, 200, 50, 210), width=2)
            else:
                flag = "CRISP"

            label = f"r{r}c{c} L={nat_lap:.0f} r={ratio:.2f}"
            draw.rectangle([x0 + 4, y0 + 4, min(x1 - 4, x0 + 132), y0 + 20], fill=(10, 10, 14, 185))
            draw.text((x0 + 7, y0 + 6), label, fill=(255, 248, 224, 245))

            rec = {
                "rc": f"r{r}c{c}",
                "zone": zone,
                "natLap": round(nat_lap, 2),
                "halfLap": round(half_lap, 2),
                "upscaleRatio": round(ratio, 3),
                "sobelP90": round(s90, 2),
                "meanLuma": round(mean_luma, 1),
                "flag": flag,
            }
            tiles.append(rec)
            if flag != "DARK_SKIP":
                zone_buckets[zone].append(rec)

    out_dir.mkdir(parents=True, exist_ok=True)
    map_path = out_dir / f"BLUR_MAP_{img_path.name}"
    overlay.save(map_path)

    valid_tiles = [t for t in tiles if t["flag"] != "DARK_SKIP"]
    worst_tile = min(valid_tiles, key=lambda t: t["natLap"]) if valid_tiles else None
    zones_summary = {}
    for z, items in zone_buckets.items():
        if not items:
            zones_summary[z] = {"meanNatLap": 0.0, "minNatLap": 0.0, "blurFailTiles": 0}
        else:
            zones_summary[z] = {
                "meanNatLap": round(float(np.mean([i["natLap"] for i in items])), 2),
                "minNatLap": round(float(min(i["natLap"] for i in items)), 2),
                "blurFailTiles": sum(1 for i in items if i["flag"] == "BLUR_FAIL"),
            }

    clone_res = check_cloned_monitors(arr, img_path.name)
    cover_res = check_start_blank_covers(arr, img_path.name)
    top_band_res = check_top_black_band(arr, img_path.name)
    return {
        "file": img_path.name,
        "size": [w, h],
        "blurFailCount": blur_fails,
        "softWarnCount": soft_warns,
        "worstTile": worst_tile,
        "zones": zones_summary,
        "monitorCloneCheck": clone_res,
        "startBlankCoverCheck": cover_res,
        "topBlackBandCheck": top_band_res,
        "blurMap": str(map_path),
    }


def audit_raw_disk_assets(root: Path):
    """Flag stretched <=640px textures and ultra-low-BPP blurry backdrops on disk."""
    offenders = []
    # Check worlds_v2 backdrops & floors
    for pat in ("public/art/worlds_v2/**/*.*", "public/textures/**/*.*", "public/art/game_covers/*.webp"):
        for p_str in sorted(glob.glob(str(root / pat), recursive=True)):
            p = Path(p_str)
            if p.suffix.lower() not in (".webp", ".png", ".jpg", ".jpeg"):
                continue
            rel = str(p.relative_to(root)).replace("\\", "/")
            if "roughness" in rel or "card_linen" in rel:
                continue
            im = Image.open(p)
            w, h = im.size
            size_b = p.stat().st_size
            bpp = size_b / max(1, w * h)
            reasons = []
            if rel.startswith("public/textures/") and min(w, h) < 768:
                reasons.append(f"LOW_RES_TEXTURE({w}x{h}<768)")
            if "flagstone" in rel and min(w, h) < 512:
                reasons.append(f"LOW_RES_FLAGSTONE({w}x{h})")
            if rel.startswith("public/art/worlds_v2/") and ("vista_" in rel or "overlook_" in rel) and bpp < 0.11:
                reasons.append(f"LOW_BPP_VISTA(bpp={bpp:.3f})")
            if rel.startswith("public/art/worlds_v2/") and "flank_" in rel and size_b < 105_000:
                reasons.append(f"SOFT_COMPRESSED_FLANK({size_b/1024:.1f}KB<105KB)")
            if reasons:
                offenders.append({
                    "path": rel,
                    "size": [w, h],
                    "kb": round(size_b / 1024.0, 1),
                    "bpp": round(bpp, 3),
                    "reasons": reasons,
                })
    return offenders


def main():
    ap = argparse.ArgumentParser(description="Studio Zonal Blur, Clone-Monitor & Asset-Resolution Gate")
    ap.add_argument("--in-dir", required=True, help="Directory of live PNG screenshots")
    ap.add_argument("--out-dir", required=True, help="Directory to save BLUR_MAP_*.png and JSON report")
    ap.add_argument("--check-assets", action="store_true", help="Also scan public/ textures & backdrops for <=640px/low-BPP offenders")
    ap.add_argument("--check-top-band", action="store_true", help="Fail gate if any Portrait gameplay frame shows an opaque flat dark top band (Plates 12-16)")
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any hard fail is found")
    args = ap.parse_args()

    in_dir = Path(args.in_dir)
    out_dir = Path(args.out_dir)
    pngs = sorted([p for p in in_dir.glob("*.png") if not p.name.startswith(("BLUR_MAP_", "COMPARE_"))])

    results = [analyze_frame(p, out_dir) for p in pngs]
    results.sort(key=lambda r: (-r["blurFailCount"], r["worstTile"]["natLap"] if r["worstTile"] else 999999))

    frames_blur = sum(1 for r in results if r["blurFailCount"] > 0)
    frames_cloned = sum(1 for r in results if r["monitorCloneCheck"] and r["monitorCloneCheck"]["clonedFail"])
    frames_blank_covers = sum(1 for r in results if r["startBlankCoverCheck"] and r["startBlankCoverCheck"]["blankCoverFail"])
    frames_top_band = sum(1 for r in results if r["topBlackBandCheck"] and r["topBlackBandCheck"]["topBlackBandFail"])
    asset_offenders = audit_raw_disk_assets(Path.cwd()) if args.check_assets else []

    report = {
        "inDir": str(in_dir),
        "totalFrames": len(results),
        "framesWithBlurFails": frames_blur,
        "framesWithClonedMonitors": frames_cloned,
        "framesWithBlankStartCovers": frames_blank_covers,
        "framesWithTopBlackBand": frames_top_band,
        "rawAssetOffendersCount": len(asset_offenders),
        "rawAssetOffenders": asset_offenders,
        "rankedWorstFirst": results,
        "gatePass": (
            frames_blur == 0
            and frames_cloned == 0
            and frames_blank_covers == 0
            and len(asset_offenders) == 0
            and (not args.check_top_band or frames_top_band == 0)
        ),
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    rep_path = out_dir / "zonal_blur_gate_report.json"
    rep_path.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(
        f"ZONAL_BLUR_GATE={'PASS' if report['gatePass'] else 'FAIL'} | "
        f"frames={len(results)} blurFailFrames={frames_blur} clonedMon={frames_cloned} "
        f"blankCovers={frames_blank_covers} topBlackBand={frames_top_band} rawAssetOffenders={len(asset_offenders)}"
    )
    for r in results[:8]:
        wt = r["worstTile"]
        extra = []
        if r["monitorCloneCheck"] and r["monitorCloneCheck"]["clonedFail"]:
            extra.append(f"CLONED(ncc={r['monitorCloneCheck']['maxNcc']})")
        if r["startBlankCoverCheck"] and r["startBlankCoverCheck"]["blankCoverFail"]:
            extra.append(f"BLANK_COVERS({r['startBlankCoverCheck']['blankBlackSlots']})")
        if r["topBlackBandCheck"] and r["topBlackBandCheck"]["topBlackBandFail"]:
            extra.append(f"TOP_BLACK_BAND(L={r['topBlackBandCheck']['meanLuma']},flat={r['topBlackBandCheck']['flatRowPct']}%)")
        ex_str = (" | " + " ".join(extra)) if extra else ""
        wt_str = f"{wt['rc']}({wt['zone']}) lap={wt['natLap']} ratio={wt['upscaleRatio']}" if wt else "n/a"
        print(f"  {r['file']:34s} | fails={r['blurFailCount']:2d} warns={r['softWarnCount']:2d} | worst={wt_str}{ex_str}")
    if asset_offenders:
        print("  RAW ASSET OFFENDERS:")
        for ao in asset_offenders:
            print(f"    - {ao['path']} ({ao['size'][0]}x{ao['size'][1]}, {ao['kb']}KB): {', '.join(ao['reasons'])}")

    if args.strict and not report["gatePass"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
