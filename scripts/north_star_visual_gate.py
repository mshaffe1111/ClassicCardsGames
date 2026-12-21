#!/usr/bin/env python3
"""
Classic Card Games — Hard Automated North Star Visual & Broadcast Sample-Match Gate.
Compares live Playwright GPU captures directly against the Producer's permanent target samples
in docs/north_star_benchmarks/ (01b, 02b, 03c, 04b, 05-09) so there is ZERO mistaking
whether a build hits the Producer's samples or is still 55/100 patchwork.

Outputs:
  1) Side-by-side [LIVE | PRODUCER TARGET] composite PNGs in the output directory.
  2) Machine-readable .agents/north_star_gate_report.json read live by studio_hooks.py!
"""

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
BENCH_DIR = REPO_ROOT / "docs" / "north_star_benchmarks"
REPORT_PATH = REPO_ROOT / ".agents" / "north_star_gate_report.json"


def load_rgb(path: Path, size: Tuple[int, int] | None = None) -> np.ndarray:
    img = Image.open(path).convert("RGB")
    if size is not None and img.size != size:
        img = img.resize(size, Image.Resampling.LANCZOS)
    return np.asarray(img, dtype=np.float32)


def luminance(rgb: np.ndarray) -> np.ndarray:
    return 0.2126 * rgb[..., 0] + 0.7152 * rgb[..., 1] + 0.0722 * rgb[..., 2]


def laplacian_sharpness(lum: np.ndarray) -> float:
    """High-frequency detail density (mean |Laplacian|). Low values catch blurry/mushy textures & cutouts."""
    if lum.shape[0] < 3 or lum.shape[1] < 3:
        return 0.0
    lap = (
        -4.0 * lum[1:-1, 1:-1]
        + lum[:-2, 1:-1]
        + lum[2:, 1:-1]
        + lum[1:-1, :-2]
        + lum[1:-1, 2:]
    )
    return float(np.mean(np.abs(lap)))


def zone_metrics(rgb: np.ndarray, y0: float, y1: float, x0: float = 0.0, x1: float = 1.0) -> Dict[str, float]:
    h, w, _ = rgb.shape
    crop = rgb[int(h * y0):max(int(h * y0) + 2, int(h * y1)), int(w * x0):max(int(w * x0) + 2, int(w * x1))]
    lum = luminance(crop)
    r, g, b = crop[..., 0], crop[..., 1], crop[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    sat = np.where(maxc > 1.0, (maxc - minc) / np.maximum(maxc, 1.0), 0.0)
    # Warm practical glow fraction (lanterns, backlit skin/ears, antique brass highlights: R > B + 28 and lum > 115)
    warm_glow = float(np.mean((r - b > 28.0) & (lum > 115.0)))
    # Deep crushed shadow fraction (murky dead black soup: lum < 16)
    crushed_black = float(np.mean(lum < 16.0))
    # Bright specular highlight presence (lum > 205) & Blown pure-white clip (lum > 225)
    spec_highlight = float(np.mean(lum > 205.0))
    blown_white_225 = float(np.mean(lum > 225.0))
    # Crushed dark shadow fraction (catches charcoal-crushed character chins/clothes even when bg floor > 16!)
    dark_crush_36 = float(np.mean(lum < 36.0))
    p5, p10, p50, p90, p95 = np.percentile(lum, [5, 10, 50, 90, 95])
    z01 = float(np.mean(lum <= 25.0)) * 100.0
    z23 = float(np.mean((lum > 25.0) & (lum <= 75.0))) * 100.0
    z46 = float(np.mean((lum > 75.0) & (lum <= 165.0))) * 100.0
    z78 = float(np.mean((lum > 165.0) & (lum <= 215.0))) * 100.0
    z910 = float(np.mean(lum > 215.0)) * 100.0
    return {
        "sharpness": round(laplacian_sharpness(lum), 2),
        "dynRange": round(float(p95 - p5), 1),
        "p5Lum": round(float(p5), 1),
        "p10Lum": round(float(p10), 1),
        "medianLum": round(float(p50), 1),
        "p90Lum": round(float(p90), 1),
        "p95Lum": round(float(p95), 1),
        "meanSat": round(float(np.mean(sat)), 3),
        "warmGlowPct": round(warm_glow * 100.0, 2),
        "crushedBlackPct": round(crushed_black * 100.0, 2),
        "darkCrush36Pct": round(dark_crush_36 * 100.0, 2),
        "specHighlightPct": round(spec_highlight * 100.0, 2),
        "blownWhite225Pct": round(blown_white_225 * 100.0, 2),
        "zonesPct": [round(z01, 1), round(z23, 1), round(z46, 1), round(z78, 1), round(z910, 1)],
    }


def color_histogram_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """Bhattacharyya coefficient across coarse 8x8x8 RGB histograms (0..1, 1 = identical mood/palette)."""
    def hist3(arr: np.ndarray) -> np.ndarray:
        bins = (arr.astype(np.int32) // 32).clip(0, 7)
        idx = bins[..., 0] * 64 + bins[..., 1] * 8 + bins[..., 2]
        h = np.bincount(idx.ravel(), minlength=512).astype(np.float64)
        s = h.sum()
        return h / s if s > 0 else h

    ha, hb = hist3(a), hist3(b)
    return round(float(np.sum(np.sqrt(ha * hb))), 3)


def make_side_by_side(live_path: Path, target_path: Path, out_path: Path, label: str, gaps: List[str]) -> None:
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    l_img = Image.open(live_path).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    header_h = 54
    footer_h = max(44, 24 + 18 * min(5, max(1, len(gaps))))
    canvas = Image.new("RGB", (tw * 2 + 12, th + header_h + footer_h), (14, 16, 20))
    canvas.paste(l_img, (0, header_h))
    canvas.paste(t_img, (tw + 12, header_h))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None
    draw.rectangle([(0, 0), (tw * 2 + 12, header_h - 1)], fill=(20, 24, 32))
    draw.text((14, 10), f"LIVE BUILD: {label} ({live_path.name})", fill=(255, 220, 140), font=font)
    draw.text((tw + 26, 10), f"PRODUCER NORTH STAR TARGET ({target_path.name})", fill=(130, 245, 190), font=font)
    status_col = (100, 235, 150) if not gaps else (255, 105, 95)
    draw.text((14, 30), "STATUS: PASS" if not gaps else f"STATUS: FAIL ({len(gaps)} SAMPLE GAPS)", fill=status_col, font=font)
    y = header_h + th + 8
    if not gaps:
        draw.text((14, y), "ALL OBJECTIVE SAMPLE-MATCH CHECKS CLEARED", fill=(100, 235, 150), font=font)
    else:
        for g in gaps[:5]:
            draw.text((14, y), f"GAP: {g[:135]}", fill=(255, 150, 130), font=font)
            y += 18
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def make_greyscale_calibration_plate(
    live_path: Path,
    target_path: Path,
    out_path: Path,
    label: str,
    live_room: Dict[str, Any],
    targ_room: Dict[str, Any],
    live_char: Dict[str, Any],
    targ_char: Dict[str, Any],
) -> None:
    """Generates a 3-panel Greyscale Calibration Plate: [LIVE GREYSCALE | TARGET GREYSCALE | LIVE CLIP MAP (Red>225 White, Blue<24 Black)]."""
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    l_img = Image.open(live_path).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    l_lum = luminance(np.asarray(l_img, dtype=np.float32))
    t_lum = luminance(np.asarray(t_img, dtype=np.float32))

    l_gray = np.stack([l_lum, l_lum, l_lum], axis=-1).clip(0, 255).astype(np.uint8)
    t_gray = np.stack([t_lum, t_lum, t_lum], axis=-1).clip(0, 255).astype(np.uint8)
    # False-color clipping map over muted greyscale: RED = blown white (>225), AMBER = hot (>205), BLUE = crushed (<24)
    clip_vis = (l_gray.astype(np.float32) * 0.72).astype(np.uint8)
    hot_mask = (l_lum > 205.0) & (l_lum <= 225.0)
    blown_mask = l_lum > 225.0
    crush_mask = l_lum < 24.0
    clip_vis[hot_mask] = [255, 190, 40]
    clip_vis[blown_mask] = [255, 45, 45]
    clip_vis[crush_mask] = [55, 130, 255]

    header_h = 46
    footer_h = 84
    canvas = Image.new("RGB", (tw * 3 + 16, th + header_h + footer_h), (16, 18, 22))
    canvas.paste(Image.fromarray(l_gray), (0, header_h))
    canvas.paste(Image.fromarray(t_gray), (tw + 8, header_h))
    canvas.paste(Image.fromarray(clip_vis), (tw * 2 + 16, header_h))
    draw = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.load_default()
    except Exception:
        font = None
    draw.rectangle([(0, 0), (tw * 3 + 16, header_h - 1)], fill=(22, 26, 34))
    draw.text((12, 14), f"LIVE BT.709 GREYSCALE ({label})", fill=(255, 225, 145), font=font)
    draw.text((tw + 20, 14), f"PRODUCER TARGET GREYSCALE ({target_path.name})", fill=(135, 245, 190), font=font)
    draw.text((tw * 2 + 28, 14), "CLIP MAP: RED=BLOWN >225 | AMBER=HOT >205 | BLUE=CRUSH <24", fill=(255, 145, 125), font=font)

    fy = header_h + th + 8
    draw.text(
        (12, fy),
        f"ROOM ZONES [0-25 | 26-75 | 76-165 | 166-215 | >215]  LIVE={live_room['zonesPct']}  vs  TARGET={targ_room['zonesPct']}",
        fill=(235, 235, 240),
        font=font,
    )
    draw.text(
        (12, fy + 18),
        f"ROOM PERCENTILES [p5/p10/p50/p90/p95]  LIVE={live_room['p5Lum']}/{live_room['p10Lum']}/{live_room['medianLum']}/{live_room['p90Lum']}/{live_room['p95Lum']}  vs  TARGET={targ_room['p5Lum']}/{targ_room['p10Lum']}/{targ_room['medianLum']}/{targ_room['p90Lum']}/{targ_room['p95Lum']}  |  BLOWN>225: LIVE={live_room['blownWhite225Pct']}% vs TARGET={targ_room['blownWhite225Pct']}%",
        fill=(255, 210, 140),
        font=font,
    )
    draw.text(
        (12, fy + 38),
        f"CHAR CROP [p5/p10/p50/p90/p95]  LIVE={live_char['p5Lum']}/{live_char['p10Lum']}/{live_char['medianLum']}/{live_char['p90Lum']}/{live_char['p95Lum']}  vs  TARGET={targ_char['p5Lum']}/{targ_char['p10Lum']}/{targ_char['medianLum']}/{targ_char['p90Lum']}/{targ_char['p95Lum']}  |  CHAR DARK<36: LIVE={live_char['darkCrush36Pct']}% vs TARGET={targ_char['darkCrush36Pct']}%",
        fill=(140, 220, 255),
        font=font,
    )
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def evaluate_pair(
    name: str,
    live_path: Path,
    target_path: Path,
    out_dir: Path,
    is_portrait: bool = True,
) -> Dict[str, Any]:
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    # Normalize evaluation at 480px width for fast, deterministic cross-resolution sharpness comparison
    ew = 480
    eh = max(120, int(round(th * (ew / max(1, tw)))))
    live_rgb = load_rgb(live_path, (ew, eh))
    targ_rgb = load_rgb(target_path, (ew, eh))

    zones = {
        "top_hud": (0.00, 0.14),
        "character_and_room": (0.14, 0.56) if is_portrait else (0.12, 0.62),
        "table_and_cards": (0.52, 0.86) if is_portrait else (0.45, 0.86),
        "bottom_hud": (0.86, 1.00),
    }
    live_z = {k: zone_metrics(live_rgb, y0, y1) for k, (y0, y1) in zones.items()}
    targ_z = {k: zone_metrics(targ_rgb, y0, y1) for k, (y0, y1) in zones.items()}
    # Dedicated center character-body/face crop (catches crushed blacks on chins/fur/denim/sweaters directly!)
    live_char_crop = zone_metrics(live_rgb, 0.28, 0.58, 0.20, 0.80) if is_portrait else zone_metrics(live_rgb, 0.18, 0.62, 0.12, 0.88)
    targ_char_crop = zone_metrics(targ_rgb, 0.28, 0.58, 0.20, 0.80) if is_portrait else zone_metrics(targ_rgb, 0.18, 0.62, 0.12, 0.88)
    palette_sim = color_histogram_similarity(live_rgb, targ_rgb)

    gaps: List[str] = []

    # 1. Character & Room texture crispness vs target sample (catches blurry 2D cutouts & flat blank walls!)
    char_sharp_ratio = live_z["character_and_room"]["sharpness"] / max(0.01, targ_z["character_and_room"]["sharpness"])
    if char_sharp_ratio < 0.78:
        gaps.append(
            f"{name}: character/room sharpness={live_z['character_and_room']['sharpness']} vs target={targ_z['character_and_room']['sharpness']} ({char_sharp_ratio*100:.0f}% < 78% — flat/blurry backdrop or cutout!)"
        )

    # 2. Table & Cards tactile micro-detail vs target sample (catches flat plastic felt & dull cards!)
    tbl_sharp_ratio = live_z["table_and_cards"]["sharpness"] / max(0.01, targ_z["table_and_cards"]["sharpness"])
    if tbl_sharp_ratio < 0.78:
        gaps.append(
            f"{name}: table/cards sharpness={live_z['table_and_cards']['sharpness']} vs target={targ_z['table_and_cards']['sharpness']} ({tbl_sharp_ratio*100:.0f}% < 78% — weak wood/baize/card relief!)"
        )

    # 2b. Pitch-black shadow triangle detector on lower table/hole-card zone (catches #050505 card-curl clip!)
    tbl_live_blk = live_z["table_and_cards"]["crushedBlackPct"]
    tbl_targ_blk = targ_z["table_and_cards"]["crushedBlackPct"]
    if tbl_live_blk > max(4.5, tbl_targ_blk * 2.5):
        gaps.append(
            f"{name}: lower-table pitch-black shadow clip={tbl_live_blk:.1f}% vs target={tbl_targ_blk:.1f}% (harsh black card-curl/floor void!)"
        )

    # 3. Top & Bottom Sculpted Brass HUD craft density vs target sample (catches flat 1px CSS black boxes!)
    hud_live_sharp = 0.5 * (live_z["top_hud"]["sharpness"] + live_z["bottom_hud"]["sharpness"])
    hud_targ_sharp = 0.5 * (targ_z["top_hud"]["sharpness"] + targ_z["bottom_hud"]["sharpness"])
    hud_sharp_ratio = hud_live_sharp / max(0.01, hud_targ_sharp)
    if hud_sharp_ratio < 0.75:
        gaps.append(
            f"{name}: HUD bevel/material density={hud_live_sharp:.1f} vs target={hud_targ_sharp:.1f} ({hud_sharp_ratio*100:.0f}% < 75% — flat CSS boxes instead of sculpted brass/enamel!)"
        )

    # 4. Warm practical lighting & rim highlight match (02b bulkhead lanterns / 03c table lamp / 01b golden sun!)
    targ_warm = targ_z["character_and_room"]["warmGlowPct"]
    live_warm = live_z["character_and_room"]["warmGlowPct"]
    if targ_warm >= 8.0 and live_warm < targ_warm * 0.45:
        gaps.append(
            f"{name}: warm practical/rim glow={live_warm:.1f}% vs target={targ_warm:.1f}% (<45% of target — missing warm lantern/sun key & backlit rim!)"
        )

    # 5. Crushed murky dark soup check (rejects >2.2x target crushed black in character/room zone!)
    targ_blk = targ_z["character_and_room"]["crushedBlackPct"]
    live_blk = live_z["character_and_room"]["crushedBlackPct"]
    if live_blk > max(12.0, targ_blk * 2.2):
        gaps.append(
            f"{name}: crushed-black shadow soup={live_blk:.1f}% vs target={targ_blk:.1f}% (murky/underlit room or torso!)"
        )

    # 5b. Dedicated Character Crushed-Black Detector (Producer direct catch: "blacks are crushed on characters")
    # Measures dark charcoal shadows (`lum < 36`) and shadow-toe `p10Lum` strictly on the character face/torso crop!
    c_live_dark = live_char_crop["darkCrush36Pct"]
    c_targ_dark = targ_char_crop["darkCrush36Pct"]
    c_live_p10 = live_char_crop["p10Lum"]
    c_targ_p10 = targ_char_crop["p10Lum"]
    if c_live_dark > max(12.0, c_targ_dark * 1.45) or (c_targ_p10 >= 22.0 and c_live_p10 < c_targ_p10 * 0.78):
        gaps.append(
            f"{name}: CRUSHED BLACKS ON CHARACTER — charDark36={c_live_dark:.1f}% vs target={c_targ_dark:.1f}%, charShadowP10={c_live_p10:.1f} vs target={c_targ_p10:.1f} (lift character fill/wrap-diffuse!)"
        )

    # 5c. Blown/Hot White Highlight & Greyscale Zone Calibration Detector
    # (Producer direct catch: "now lights are too white. need to do a greyscale calibration")
    # Catches BOTH clipped pure-white (`>225`) AND over-bright white glare/windows/foreheads (`Z7-10 > 165`, `p90Lum`)!
    r_live_blown = live_z["character_and_room"]["blownWhite225Pct"]
    r_targ_blown = targ_z["character_and_room"]["blownWhite225Pct"]
    r_live_p90 = live_z["character_and_room"]["p90Lum"]
    r_targ_p90 = targ_z["character_and_room"]["p90Lum"]
    r_live_p95 = live_z["character_and_room"]["p95Lum"]
    r_targ_p95 = targ_z["character_and_room"]["p95Lum"]
    r_live_hot165 = live_z["character_and_room"]["zonesPct"][3] + live_z["character_and_room"]["zonesPct"][4]
    r_targ_hot165 = targ_z["character_and_room"]["zonesPct"][3] + targ_z["character_and_room"]["zonesPct"][4]
    if (
        r_live_blown > max(3.0, r_targ_blown * 1.65)
        or (r_live_p95 > r_targ_p95 + 18.0 and r_live_p95 > 195.0)
        or (r_live_hot165 > max(13.5, r_targ_hot165 * 1.45) and r_live_p90 > r_targ_p90 + 12.0)
    ):
        gaps.append(
            f"{name}: LIGHTS TOO WHITE / HOT HIGHLIGHTS — hot>165={r_live_hot165:.1f}% vs target={r_targ_hot165:.1f}%, p90={r_live_p90:.1f} vs {r_targ_p90:.1f}, p95={r_live_p95:.1f} vs {r_targ_p95:.1f} (greyscale calibrate highlight rolloff!)"
        )

    # 6. Dynamic range / punch check (catches flat muddy lighting)
    dyn_ratio = live_z["character_and_room"]["dynRange"] / max(1.0, targ_z["character_and_room"]["dynRange"])
    if dyn_ratio < 0.78:
        gaps.append(
            f"{name}: lighting dynamic range={live_z['character_and_room']['dynRange']} vs target={targ_z['character_and_room']['dynRange']} ({dyn_ratio*100:.0f}% < 78% — flat lighting!)"
        )

    # 7. Overall mood/palette alignment
    if palette_sim < 0.68:
        gaps.append(
            f"{name}: color/mood palette alignment={palette_sim:.2f} (< 0.68 vs Producer target sample!)"
        )

    comp_path = out_dir / f"COMPARE_{name}.png"
    make_side_by_side(live_path, target_path, comp_path, name, gaps)
    gray_path = out_dir / f"COMPARE_GRAY_{name}.png"
    make_greyscale_calibration_plate(
        live_path,
        target_path,
        gray_path,
        name,
        live_z["character_and_room"],
        targ_z["character_and_room"],
        live_char_crop,
        targ_char_crop,
    )

    return {
        "name": name,
        "livePath": str(live_path),
        "targetPath": str(target_path),
        "comparePath": str(comp_path),
        "greyscaleComparePath": str(gray_path),
        "pass": len(gaps) == 0,
        "paletteSimilarity": palette_sim,
        "ratios": {
            "charRoomSharpnessPct": round(char_sharp_ratio * 100.0, 1),
            "tableCardsSharpnessPct": round(tbl_sharp_ratio * 100.0, 1),
            "hudCraftDensityPct": round(hud_sharp_ratio * 100.0, 1),
            "lightingDynRangePct": round(dyn_ratio * 100.0, 1),
            "liveWarmGlowPct": live_warm,
            "targetWarmGlowPct": targ_warm,
            "liveCrushedBlackPct": live_blk,
            "targetCrushedBlackPct": targ_blk,
            "charDark36Pct": c_live_dark,
            "targetCharDark36Pct": c_targ_dark,
            "charShadowP10": c_live_p10,
            "targetCharShadowP10": c_targ_p10,
            "roomBlownWhite225Pct": r_live_blown,
            "targetRoomBlownWhite225Pct": r_targ_blown,
            "roomP95Lum": r_live_p95,
            "targetRoomP95Lum": r_targ_p95,
            "roomZonesLive": live_z["character_and_room"]["zonesPct"],
            "roomZonesTarget": targ_z["character_and_room"]["zonesPct"],
        },
        "gaps": gaps,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Automated North Star Visual & Broadcast Sample-Match Gate")
    ap.add_argument("--pair", action="append", default=[], help="name=live_png_path|target_filename|portrait_or_landscape")
    ap.add_argument("--out-dir", default=str(REPO_ROOT / ".agents" / "north_star_compare"))
    ap.add_argument("--build-id", default="unknown")
    ap.add_argument("--primary-cam-pct", type=float, default=-1.0)
    ap.add_argument("--wide-cam-pct", type=float, default=-1.0)
    ap.add_argument("--head-turn-pov-verified", action="store_true")
    ap.add_argument("--zero-flat-wide-verified", action="store_true")
    ap.add_argument("--structural-defects", type=int, default=0)
    ap.add_argument("--audio-all-acoustic", action="store_true")
    ap.add_argument("--auditor-live-hands-played", type=int, default=0)
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    results = []
    failed_checks: List[str] = []

    for spec in args.pair:
        try:
            name, rest = spec.split("=", 1)
            parts = rest.split("|")
            live_p = Path(parts[0])
            targ_p = BENCH_DIR / parts[1] if not Path(parts[1]).is_absolute() else Path(parts[1])
            is_port = (parts[2].lower() != "landscape") if len(parts) > 2 else True
            if not live_p.exists():
                failed_checks.append(f"{name}: missing live PNG {live_p}")
                continue
            if not targ_p.exists():
                failed_checks.append(f"{name}: missing target sample {targ_p}")
                continue
            r = evaluate_pair(name, live_p, targ_p, out_dir, is_portrait=is_port)
            results.append(r)
            failed_checks.extend(r["gaps"])
        except Exception as exc:
            failed_checks.append(f"invalid --pair '{spec}': {exc}")

    # Hard Broadcast / Camera / Structural / Audio Remake Gates
    if args.primary_cam_pct >= 0.0 and args.primary_cam_pct < 95.0:
        failed_checks.append(f"broadcast: primaryControlRoomPct={args.primary_cam_pct:.1f}% (< 95.0% Producer anti-flat-full-table mandate!)")
    if args.wide_cam_pct >= 0.0 and args.wide_cam_pct > 5.0:
        failed_checks.append(f"broadcast: wideEstablishPct={args.wide_cam_pct:.1f}% (> 5.0% max wide table airtime!)")
    if not args.head_turn_pov_verified:
        failed_checks.append("camera: Head-Turn POV mode (fixed seated eye + natural head rotation, zero clunky orbit) NOT verified live!")
    if not args.zero_flat_wide_verified:
        failed_checks.append("camera: Steep Above-Table Felt (ZERO flat background animal row) + Live PiP NOT verified across Portrait/Landscape/Desktop!")
    if args.structural_defects > 0:
        failed_checks.append(f"structural: {args.structural_defects} live overlap/clipping/shadow defects remain open!")
    if not args.audio_all_acoustic:
        failed_checks.append("audio: legacy stitched-sampler stingers / synthetic suspense pads NOT purged yet!")
    if args.auditor_live_hands_played < 3:
        failed_checks.append(
            f"auditor_playtest: auditorLiveHandsPlayed={args.auditor_live_hands_played} (< 3 full interactive multi-turn hands played end-to-end as a real human player — static screenshots are NOT playtesting!)"
        )

    overall_pass = len(results) > 0 and len(failed_checks) == 0
    report = {
        "generatedAtEpoch": int(time.time()),
        "buildId": args.build_id,
        "overallPass": overall_pass,
        "pairsEvaluated": len(results),
        "failedChecksCount": len(failed_checks),
        "failedChecks": failed_checks,
        "broadcastTelemetry": {
            "primaryControlRoomPct": args.primary_cam_pct,
            "wideEstablishPct": args.wide_cam_pct,
            "headTurnPovVerified": args.head_turn_pov_verified,
            "zeroFlatWideVerified": args.zero_flat_wide_verified,
        },
        "audioAllAcoustic": args.audio_all_acoustic,
        "auditorLiveHandsPlayed": args.auditor_live_hands_played,
        "structuralDefects": args.structural_defects,
        "pairs": results,
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"NORTH_STAR_GATE={'PASS' if overall_pass else 'FAIL'} pairs={len(results)} failedChecks={len(failed_checks)}")
    for r in results:
        print(
            f"  [{('PASS' if r['pass'] else 'FAIL')}] {r['name']}: "
            f"charSharp={r['ratios']['charRoomSharpnessPct']}% "
            f"tblSharp={r['ratios']['tableCardsSharpnessPct']}% "
            f"hudCraft={r['ratios']['hudCraftDensityPct']}% "
            f"dynRange={r['ratios']['lightingDynRangePct']}% "
            f"warmGlow={r['ratios']['liveWarmGlowPct']}%/{r['ratios']['targetWarmGlowPct']}% "
            f"paletteSim={r['paletteSimilarity']}"
        )
    for fc in failed_checks:
        print(f"  FAIL -> {fc}")
    return 0 if overall_pass else 1


if __name__ == "__main__":
    sys.exit(main())
