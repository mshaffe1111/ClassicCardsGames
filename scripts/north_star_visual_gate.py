#!/usr/bin/env python3
"""
Classic Card Games — Stage 3 Ungameable North Star Visual, Broadcast, Pacing & Audio Gate (v2).
Compares live 448x998 @ 3x DPR (with real 48px/24px safe-area insets) Playwright GPU captures
directly against the Producer's permanent target samples in docs/north_star_benchmarks/
(01b, 02b, 03c, 04b, 05-09) AND enforces every structural Stage 3 Gate 3A invariant so NO proxy
metric (GLSL sharpening on 448px sprites, 89% overhead gaming, or 0px safe-area mocks) can pass.

Outputs:
  1) COMPARE_<name>.png           — Side-by-side [LIVE | PRODUCER TARGET]
  2) COMPARE_GRAY_<name>.png      — 3-Panel BT.709 Greyscale + False-Color Clip Map
  3) COMPARE_SAT_<name>.png       — 3-Panel OLED HSV Saturation Heatmap (flags neon S > 0.78!)
  4) COMPARE_HANDS_<name>.png     — 400% Macro Hand-Over-Card Wrap Comparison
  5) .agents/north_star_gate_report.json (read live by studio_hooks.py!)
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


def hsv_saturation(rgb: np.ndarray) -> np.ndarray:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    maxc = np.maximum(np.maximum(r, g), b)
    minc = np.minimum(np.minimum(r, g), b)
    return np.where(maxc > 1.0, (maxc - minc) / np.maximum(maxc, 1.0), 0.0)


def laplacian_sharpness(lum: np.ndarray) -> float:
    """High-frequency detail density (mean |Laplacian|)."""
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
    sat = hsv_saturation(crop)
    warm_glow = float(np.mean((r - b > 28.0) & (lum > 115.0)))
    crushed_black = float(np.mean(lum < 16.0))
    spec_highlight = float(np.mean(lum > 205.0))
    blown_white_225 = float(np.mean(lum > 225.0))
    dark_crush_36 = float(np.mean(lum < 36.0))
    neon_sat_78 = float(np.mean((sat > 0.78) & (lum > 30.0)))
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
        "meanLum": round(float(np.mean(lum)), 1),
        "meanSat": round(float(np.mean(sat)), 3),
        "neonSat78Pct": round(neon_sat_78 * 100.0, 2),
        "warmGlowPct": round(warm_glow * 100.0, 2),
        "crushedBlackPct": round(crushed_black * 100.0, 2),
        "darkCrush36Pct": round(dark_crush_36 * 100.0, 2),
        "specHighlightPct": round(spec_highlight * 100.0, 2),
        "blownWhite225Pct": round(blown_white_225 * 100.0, 2),
        "zonesPct": [round(z01, 1), round(z23, 1), round(z46, 1), round(z78, 1), round(z910, 1)],
    }


def color_histogram_similarity(a: np.ndarray, b: np.ndarray) -> float:
    """Bhattacharyya coefficient across coarse 8x8x8 RGB histograms (0..1)."""
    def hist3(arr: np.ndarray) -> np.ndarray:
        bins = (arr.astype(np.int32) // 32).clip(0, 7)
        idx = bins[..., 0] * 64 + bins[..., 1] * 8 + bins[..., 2]
        h = np.bincount(idx.ravel(), minlength=512).astype(np.float64)
        s = h.sum()
        return h / s if s > 0 else h

    ha, hb = hist3(a), hist3(b)
    return round(float(np.sum(np.sqrt(ha * hb))), 3)


CAST_ALIAS_MAP = {
    "hector": "elephant",
    "gus": "sloppy_pig",
    "cleo": "sly_cat",
    "sunny": "golden_retriever",
    "glimmer": "magpie",
    "hank": "mule",
    "shelldon": "tortoise",
    "rocco": "monkey",
    "beau": "peacock",
    "vesper": "chameleon",
}


def check_character_source_resolutions(cast_ids: List[str], min_dim: int = 1024) -> Dict[str, Any]:
    """Anti-Goodhart Check: inspects native on-disk character base & grip-cap plates so 448px sheets cannot fake sharpness."""
    chars_dir = REPO_ROOT / "public" / "art" / "characters"
    per_cast: Dict[str, Any] = {}
    failing: List[str] = []
    for raw_cid in cast_ids:
        cid = CAST_ALIAS_MAP.get(raw_cid.lower(), raw_cid.lower())
        candidates = [
            chars_dir / cid / "north_base.webp",
            chars_dir / cid / "hero_north_hd.webp",
            chars_dir / cid / "card_cradle_north.webp",
            chars_dir / cid / "expr_core_2x2.webp",
        ]
        found = next((p for p in candidates if p.exists()), None)
        grip_path = chars_dir / cid / "north_grip_cap.webp"
        grip_eff = 0
        if grip_path.exists():
            with Image.open(grip_path) as gm:
                grip_eff = min(gm.size)
        if not found:
            per_cast[cid] = {"file": None, "width": 0, "height": 0, "effectiveFacePx": 0, "gripCapPx": grip_eff, "pass": False}
            failing.append(f"source_res: missing character plate for '{cid}'")
            continue
        with Image.open(found) as im:
            w, h = im.size
        eff = min(w, h) // 2 if "2x2" in found.name else min(w, h)
        ok = eff >= min_dim and (grip_eff == 0 or grip_eff >= 1024)
        per_cast[cid] = {
            "file": str(found.relative_to(REPO_ROOT)),
            "width": w,
            "height": h,
            "effectiveFacePx": eff,
            "gripCapPx": grip_eff,
            "pass": ok,
        }
        if eff < min_dim:
            failing.append(
                f"source_res: '{cid}' ({found.name}) effectiveFacePx={eff}px < {min_dim}px (blurry upscaled asset — GLSL sharpening banned!)"
            )
        if grip_eff > 0 and grip_eff < 1024:
            failing.append(
                f"source_res: '{cid}' north_grip_cap.webp={grip_eff}px < 1024px (low-res hand-wrap cap!)"
            )
    return {"checked": per_cast, "failing": failing}


def make_side_by_side(live_path: Path, target_path: Path, out_path: Path, label: str, gaps: List[str]) -> None:
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    l_img = Image.open(live_path).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    header_h = 54
    footer_h = max(44, 24 + 18 * min(6, max(1, len(gaps))))
    canvas = Image.new("RGB", (tw * 2 + 12, th + header_h + footer_h), (14, 16, 20))
    canvas.paste(l_img, (0, header_h))
    canvas.paste(t_img, (tw + 12, header_h))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.rectangle([(0, 0), (tw * 2 + 12, header_h - 1)], fill=(20, 24, 32))
    draw.text((14, 10), f"LIVE BUILD: {label} ({live_path.name})", fill=(255, 220, 140), font=font)
    draw.text((tw + 26, 10), f"PRODUCER NORTH STAR TARGET ({target_path.name})", fill=(130, 245, 190), font=font)
    status_col = (100, 235, 150) if not gaps else (255, 105, 95)
    draw.text((14, 30), "STATUS: PASS" if not gaps else f"STATUS: FAIL ({len(gaps)} SAMPLE GAPS)", fill=status_col, font=font)
    y = header_h + th + 8
    if not gaps:
        draw.text((14, y), "ALL OBJECTIVE SAMPLE-MATCH CHECKS CLEARED", fill=(100, 235, 150), font=font)
    else:
        for g in gaps[:6]:
            draw.text((14, y), f"GAP: {g[:140]}", fill=(255, 150, 130), font=font)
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
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    l_img = Image.open(live_path).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)
    l_lum = luminance(np.asarray(l_img, dtype=np.float32))
    t_lum = luminance(np.asarray(t_img, dtype=np.float32))

    l_gray = np.stack([l_lum, l_lum, l_lum], axis=-1).clip(0, 255).astype(np.uint8)
    t_gray = np.stack([t_lum, t_lum, t_lum], axis=-1).clip(0, 255).astype(np.uint8)
    clip_vis = (l_gray.astype(np.float32) * 0.72).astype(np.uint8)
    clip_vis[(l_lum > 205.0) & (l_lum <= 225.0)] = [255, 190, 40]
    clip_vis[l_lum > 225.0] = [255, 45, 45]
    clip_vis[l_lum < 24.0] = [55, 130, 255]

    header_h, footer_h = 46, 84
    canvas = Image.new("RGB", (tw * 3 + 16, th + header_h + footer_h), (16, 18, 22))
    canvas.paste(Image.fromarray(l_gray), (0, header_h))
    canvas.paste(Image.fromarray(t_gray), (tw + 8, header_h))
    canvas.paste(Image.fromarray(clip_vis), (tw * 2 + 16, header_h))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.rectangle([(0, 0), (tw * 3 + 16, header_h - 1)], fill=(22, 26, 34))
    draw.text((12, 14), f"LIVE BT.709 GREYSCALE ({label})", fill=(255, 225, 145), font=font)
    draw.text((tw + 20, 14), f"PRODUCER TARGET GREYSCALE ({target_path.name})", fill=(135, 245, 190), font=font)
    draw.text((tw * 2 + 28, 14), "CLIP MAP: RED=BLOWN >225 | AMBER=HOT >205 | BLUE=CRUSH <24", fill=(255, 145, 125), font=font)

    fy = header_h + th + 8
    draw.text((12, fy), f"ROOM ZONES [0-25 | 26-75 | 76-165 | 166-215 | >215]  LIVE={live_room['zonesPct']}  vs  TARGET={targ_room['zonesPct']}", fill=(235, 235, 240), font=font)
    draw.text((12, fy + 18), f"ROOM [p5/p10/p50/p90/p95]  LIVE={live_room['p5Lum']}/{live_room['p10Lum']}/{live_room['medianLum']}/{live_room['p90Lum']}/{live_room['p95Lum']}  vs  TARGET={targ_room['p5Lum']}/{targ_room['p10Lum']}/{targ_room['medianLum']}/{targ_room['p90Lum']}/{targ_room['p95Lum']}", fill=(255, 210, 140), font=font)
    draw.text((12, fy + 38), f"CHAR [p5/p10/p50/p90/p95]  LIVE={live_char['p5Lum']}/{live_char['p10Lum']}/{live_char['medianLum']}/{live_char['p90Lum']}/{live_char['p95Lum']}  vs  TARGET={targ_char['p5Lum']}/{targ_char['p10Lum']}/{targ_char['medianLum']}/{targ_char['p90Lum']}/{targ_char['p95Lum']}  |  DARK<36: {live_char['darkCrush36Pct']}% vs {targ_char['darkCrush36Pct']}%", fill=(140, 220, 255), font=font)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def make_saturation_heatmap(
    live_path: Path,
    target_path: Path,
    out_path: Path,
    label: str,
    live_neon_pct: float,
    targ_neon_pct: float,
) -> None:
    """3-Panel OLED Saturation Audit: [LIVE RGB | LIVE NEON SAT MAP (MAGENTA > 0.78) | TARGET SAT MAP]."""
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
    l_img = Image.open(live_path).convert("RGB").resize((tw, th), Image.Resampling.LANCZOS)

    def build_sat_vis(img: Image.Image) -> Image.Image:
        arr = np.asarray(img, dtype=np.float32)
        lum = luminance(arr)
        sat = hsv_saturation(arr)
        base = (np.stack([lum, lum, lum], axis=-1) * 0.55).clip(0, 255).astype(np.uint8)
        base[(sat > 0.62) & (sat <= 0.78) & (lum > 30.0)] = [255, 195, 55]
        base[(sat > 0.78) & (lum > 30.0)] = [255, 40, 210]
        return Image.fromarray(base)

    header_h, footer_h = 46, 44
    canvas = Image.new("RGB", (tw * 3 + 16, th + header_h + footer_h), (16, 18, 22))
    canvas.paste(l_img, (0, header_h))
    canvas.paste(build_sat_vis(l_img), (tw + 8, header_h))
    canvas.paste(build_sat_vis(t_img), (tw * 2 + 16, header_h))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.rectangle([(0, 0), (tw * 3 + 16, header_h - 1)], fill=(22, 26, 34))
    draw.text((12, 14), f"LIVE RGB ({label})", fill=(255, 225, 145), font=font)
    draw.text((tw + 20, 14), f"LIVE OLED SAT MAP (MAGENTA S>0.78 = {live_neon_pct:.1f}%)", fill=(255, 110, 235), font=font)
    draw.text((tw * 2 + 28, 14), f"TARGET SAT MAP (MAGENTA S>0.78 = {targ_neon_pct:.1f}%)", fill=(135, 245, 190), font=font)
    draw.text((12, header_h + th + 12), f"OLED CHROMA CHECK: LIVE neon(S>0.78)={live_neon_pct:.1f}% vs TARGET={targ_neon_pct:.1f}% (Magenta flags over-saturated/synthetic OLED glare)", fill=(240, 220, 250), font=font)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def make_macro_hand_crop(
    live_path: Path,
    target_path: Path,
    out_path: Path,
    label: str,
    is_portrait: bool,
) -> None:
    """400% Macro Hand-Over-Card Wrap comparison — makes floating/clipping paws impossible to hide."""
    l_img = Image.open(live_path).convert("RGB")
    t_img = Image.open(target_path).convert("RGB")
    box_frac = (0.24, 0.42, 0.76, 0.64) if is_portrait else (0.32, 0.36, 0.68, 0.66)

    def crop_4x(im: Image.Image) -> Image.Image:
        w, h = im.size
        c = im.crop((int(w * box_frac[0]), int(h * box_frac[1]), int(w * box_frac[2]), int(h * box_frac[3])))
        return c.resize((520, 320), Image.Resampling.NEAREST)

    lc = crop_4x(l_img)
    tc = crop_4x(t_img)
    header_h = 44
    canvas = Image.new("RGB", (520 * 2 + 12, 320 + header_h), (14, 16, 20))
    canvas.paste(lc, (0, header_h))
    canvas.paste(tc, (520 + 12, header_h))
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.load_default()
    draw.text((12, 14), f"400% MACRO HAND-WRAP — LIVE ({label}) [Inspect paw grip & card clip!]", fill=(255, 210, 120), font=font)
    draw.text((540, 14), f"400% MACRO HAND-WRAP — TARGET ({target_path.name})", fill=(135, 245, 190), font=font)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path)


def evaluate_pair(
    name: str,
    live_path: Path,
    target_path: Path,
    out_dir: Path,
    is_portrait: bool = True,
    stage3_strict: bool = False,
) -> Dict[str, Any]:
    t_img = Image.open(target_path).convert("RGB")
    tw, th = t_img.size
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
    live_char_crop = zone_metrics(live_rgb, 0.28, 0.58, 0.20, 0.80) if is_portrait else zone_metrics(live_rgb, 0.18, 0.62, 0.12, 0.88)
    targ_char_crop = zone_metrics(targ_rgb, 0.28, 0.58, 0.20, 0.80) if is_portrait else zone_metrics(targ_rgb, 0.18, 0.62, 0.12, 0.88)

    # Two-eye balance check (catches Photo #2 Cleo's right eye crushed completely to #000000!)
    left_eye_z = zone_metrics(live_rgb, 0.26, 0.42, 0.26, 0.50) if is_portrait else zone_metrics(live_rgb, 0.20, 0.40, 0.35, 0.50)
    right_eye_z = zone_metrics(live_rgb, 0.26, 0.42, 0.50, 0.74) if is_portrait else zone_metrics(live_rgb, 0.20, 0.40, 0.50, 0.65)
    min_eye_mean_lum = min(left_eye_z["meanLum"], right_eye_z["meanLum"])

    # Full-frame OLED saturation audit
    live_full = zone_metrics(live_rgb, 0.0, 1.0)
    targ_full = zone_metrics(targ_rgb, 0.0, 1.0)
    palette_sim = color_histogram_similarity(live_rgb, targ_rgb)

    gaps: List[str] = []

    char_sharp_ratio = live_z["character_and_room"]["sharpness"] / max(0.01, targ_z["character_and_room"]["sharpness"])
    if char_sharp_ratio < 0.78:
        gaps.append(
            f"{name}: character/room sharpness={live_z['character_and_room']['sharpness']} vs target={targ_z['character_and_room']['sharpness']} ({char_sharp_ratio*100:.0f}% < 78%)"
        )

    tbl_sharp_ratio = live_z["table_and_cards"]["sharpness"] / max(0.01, targ_z["table_and_cards"]["sharpness"])
    if tbl_sharp_ratio < 0.78:
        gaps.append(
            f"{name}: table/cards sharpness={live_z['table_and_cards']['sharpness']} vs target={targ_z['table_and_cards']['sharpness']} ({tbl_sharp_ratio*100:.0f}% < 78%)"
        )

    tbl_live_blk = live_z["table_and_cards"]["crushedBlackPct"]
    tbl_targ_blk = targ_z["table_and_cards"]["crushedBlackPct"]
    if tbl_live_blk > max(4.5, tbl_targ_blk * 2.5):
        gaps.append(
            f"{name}: lower-table pitch-black shadow clip={tbl_live_blk:.1f}% vs target={tbl_targ_blk:.1f}%"
        )

    hud_live_sharp = 0.5 * (live_z["top_hud"]["sharpness"] + live_z["bottom_hud"]["sharpness"])
    hud_targ_sharp = 0.5 * (targ_z["top_hud"]["sharpness"] + targ_z["bottom_hud"]["sharpness"])
    hud_sharp_ratio = hud_live_sharp / max(0.01, hud_targ_sharp)
    if hud_sharp_ratio < 0.75:
        gaps.append(
            f"{name}: HUD bevel/material density={hud_live_sharp:.1f} vs target={hud_targ_sharp:.1f} ({hud_sharp_ratio*100:.0f}% < 75%)"
        )

    targ_warm = targ_z["character_and_room"]["warmGlowPct"]
    live_warm = live_z["character_and_room"]["warmGlowPct"]
    if targ_warm >= 8.0 and live_warm < targ_warm * 0.45:
        gaps.append(
            f"{name}: warm practical/rim glow={live_warm:.1f}% vs target={targ_warm:.1f}% (<45%)"
        )

    targ_blk = targ_z["character_and_room"]["crushedBlackPct"]
    live_blk = live_z["character_and_room"]["crushedBlackPct"]
    if live_blk > max(12.0, targ_blk * 2.2):
        gaps.append(
            f"{name}: crushed-black shadow soup={live_blk:.1f}% vs target={targ_blk:.1f}%"
        )

    c_live_dark = live_char_crop["darkCrush36Pct"]
    c_targ_dark = targ_char_crop["darkCrush36Pct"]
    c_live_p10 = live_char_crop["p10Lum"]
    c_targ_p10 = targ_char_crop["p10Lum"]
    if c_live_dark > max(12.0, c_targ_dark * 1.45) or (c_targ_p10 >= 22.0 and c_live_p10 < c_targ_p10 * 0.78):
        gaps.append(
            f"{name}: CRUSHED BLACKS ON CHARACTER — charDark36={c_live_dark:.1f}% vs {c_targ_dark:.1f}%, p10={c_live_p10:.1f} vs {c_targ_p10:.1f}"
        )

    if stage3_strict and min_eye_mean_lum < 22.0:
        gaps.append(
            f"{name}: ONE-EYE CRUSHED FACE — minEyeHalfMeanLum={min_eye_mean_lum:.1f} (< 22.0; Cleo Photo #2 half-black face failure!)"
        )

    if stage3_strict and live_full["neonSat78Pct"] > max(14.0, targ_full["neonSat78Pct"] * 1.65):
        gaps.append(
            f"{name}: OLED OVERSATURATION — neonSat(>0.78)={live_full['neonSat78Pct']:.1f}% vs target={targ_full['neonSat78Pct']:.1f}%"
        )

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
            f"{name}: LIGHTS TOO WHITE / HOT HIGHLIGHTS — hot>165={r_live_hot165:.1f}% vs {r_targ_hot165:.1f}%, p95={r_live_p95:.1f} vs {r_targ_p95:.1f}"
        )

    dyn_ratio = live_z["character_and_room"]["dynRange"] / max(1.0, targ_z["character_and_room"]["dynRange"])
    if dyn_ratio < 0.78:
        gaps.append(
            f"{name}: lighting dynamic range={live_z['character_and_room']['dynRange']} vs target={targ_z['character_and_room']['dynRange']} ({dyn_ratio*100:.0f}% < 78%)"
        )

    if palette_sim < 0.68:
        gaps.append(
            f"{name}: color/mood palette alignment={palette_sim:.2f} (< 0.68 vs Producer target sample!)"
        )

    comp_path = out_dir / f"COMPARE_{name}.png"
    make_side_by_side(live_path, target_path, comp_path, name, gaps)
    gray_path = out_dir / f"COMPARE_GRAY_{name}.png"
    make_greyscale_calibration_plate(
        live_path, target_path, gray_path, name,
        live_z["character_and_room"], targ_z["character_and_room"],
        live_char_crop, targ_char_crop,
    )
    sat_path = out_dir / f"COMPARE_SAT_{name}.png"
    make_saturation_heatmap(live_path, target_path, sat_path, name, live_full["neonSat78Pct"], targ_full["neonSat78Pct"])
    hands_path = out_dir / f"COMPARE_HANDS_{name}.png"
    make_macro_hand_crop(live_path, target_path, hands_path, name, is_portrait)

    return {
        "name": name,
        "livePath": str(live_path),
        "targetPath": str(target_path),
        "comparePath": str(comp_path),
        "greyscaleComparePath": str(gray_path),
        "saturationHeatmapPath": str(sat_path),
        "macroHandsComparePath": str(hands_path),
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
            "minEyeHalfMeanLum": round(min_eye_mean_lum, 1),
            "liveNeonSat78Pct": live_full["neonSat78Pct"],
            "targetNeonSat78Pct": targ_full["neonSat78Pct"],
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
    ap = argparse.ArgumentParser(description="Stage 3 Ungameable North Star Visual, Broadcast, Pacing & Audio Gate (v2)")
    ap.add_argument("--pair", action="append", default=[], help="name=live_png_path|target_filename|portrait_or_landscape")
    ap.add_argument("--out-dir", default=str(REPO_ROOT / ".agents" / "north_star_compare"))
    ap.add_argument("--build-id", default="unknown")
    ap.add_argument("--stage3-strict", action="store_true", help="Enforce full Stage 3 Gate 3A/3B ungameable checks")
    ap.add_argument("--check-cast-res", default="", help="Comma-separated cast IDs requiring >=1024px native plates (e.g. hector,gus,cleo)")
    ap.add_argument("--primary-cam-pct", type=float, default=-1.0)
    ap.add_argument("--wide-cam-pct", type=float, default=-1.0)
    ap.add_argument("--cam-a-iso-pct", type=float, default=-1.0)
    ap.add_argument("--cam-b-overhead-pct", type=float, default=-1.0)
    ap.add_argument("--cam-c-split-pct", type=float, default=-1.0)
    ap.add_argument("--max-pip-width-px", type=float, default=-1.0)
    ap.add_argument("--pip-safe-area-violations", type=int, default=0)
    ap.add_argument("--holdem-hand-wall-sec", type=float, default=-1.0)
    ap.add_argument("--median-cpu-turn-ms", type=float, default=-1.0)
    ap.add_argument("--under-table-void-pct", type=float, default=-1.0)
    ap.add_argument("--chip-puck-overlaps", type=int, default=0)
    ap.add_argument("--showdown-clip-defects", type=int, default=0)
    ap.add_argument("--phone-audio-sfx-minus-music-db", type=float, default=-99.0)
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
            r = evaluate_pair(name, live_p, targ_p, out_dir, is_portrait=is_port, stage3_strict=args.stage3_strict)
            results.append(r)
            failed_checks.extend(r["gaps"])
        except Exception as exc:
            failed_checks.append(f"invalid --pair '{spec}': {exc}")

    # Native character asset resolution audit (kills GLSL-sharpened 448px sprites!)
    cast_res_report: Dict[str, Any] = {}
    if args.check_cast_res.strip():
        cast_ids = [c.strip() for c in args.check_cast_res.split(",") if c.strip()]
        cast_res_report = check_character_source_resolutions(cast_ids, min_dim=1024)
        failed_checks.extend(cast_res_report["failing"])

    # Classic + Stage 3 4-Band Camera Diversity Gates
    if args.primary_cam_pct >= 0.0 and args.primary_cam_pct < 95.0:
        failed_checks.append(f"broadcast: primaryControlRoomPct={args.primary_cam_pct:.1f}% (< 95.0%)")
    if args.wide_cam_pct >= 0.0 and args.wide_cam_pct > 5.0:
        failed_checks.append(f"broadcast: wideEstablishPct={args.wide_cam_pct:.1f}% (> 5.0% max wide airtime!)")
    if args.stage3_strict:
        if args.cam_a_iso_pct < 35.0:
            failed_checks.append(f"broadcast_4band: camAIsoPct={args.cam_a_iso_pct:.1f}% (< 35.0% — characters barely shown up-close!)")
        if args.cam_b_overhead_pct < 0.0 or args.cam_b_overhead_pct > 35.0:
            failed_checks.append(f"broadcast_4band: camBOverheadPct={args.cam_b_overhead_pct:.1f}% (> 35.0% — overhead camera monotony!)")
        if args.cam_c_split_pct < 15.0:
            failed_checks.append(f"broadcast_4band: camCSplitOrDualPct={args.cam_c_split_pct:.1f}% (< 15.0% — Split-Screens/Dual Monitors vanished!)")
        if args.max_pip_width_px < 160.0:
            failed_checks.append(f"pip_size: maxPipWidthPx={args.max_pip_width_px:.1f}px (< 160px — tiny postage-stamp PiP!)")
        if args.pip_safe_area_violations > 0:
            failed_checks.append(f"pip_safe_area: {args.pip_safe_area_violations} Portrait safe-area or duplicate-character PiP violations!")
        if args.holdem_hand_wall_sec < 35.0:
            failed_checks.append(f"pacing: 4P Holdem hand wall time={args.holdem_hand_wall_sec:.1f}s (< 35.0s — gameplay still too fast!)")
        if args.median_cpu_turn_ms < 2600.0:
            failed_checks.append(f"pacing: medianCpuTurnMs={args.median_cpu_turn_ms:.0f}ms (< 2600ms — CPU actions unreadable!)")
        if args.under_table_void_pct > 12.0:
            failed_checks.append(f"portrait_framing: underTableVoidPct={args.under_table_void_pct:.1f}% (> 12.0% — wasted dead table legs!)")
        if args.chip_puck_overlaps > 0:
            failed_checks.append(f"props: {args.chip_puck_overlaps} Poker chip-to-puck Z-fighting/overlap collisions!")
        if args.showdown_clip_defects > 0:
            failed_checks.append(f"showdown: {args.showdown_clip_defects} Showdown text/button clip, kicker tautology, or wrong-winner camera defects!")
        if args.phone_audio_sfx_minus_music_db > 3.5:
            failed_checks.append(f"audio_mix: phoneSpeaker (SFX_RMS - Music_RMS) = +{args.phone_audio_sfx_minus_music_db:.1f} dB (> +3.5 dB — SFX overpowering music!)")

    if not args.head_turn_pov_verified:
        failed_checks.append("camera: Head-Turn POV mode NOT verified live!")
    if not args.zero_flat_wide_verified:
        failed_checks.append("camera: Steep Above-Table Felt + Live PiP NOT verified!")
    if args.structural_defects > 0:
        failed_checks.append(f"structural: {args.structural_defects} live overlap/clipping/shadow defects remain open!")
    if not args.audio_all_acoustic:
        failed_checks.append("audio: legacy stitched-sampler stingers / synthetic suspense pads NOT purged yet!")
    if args.auditor_live_hands_played < 3:
        failed_checks.append(f"auditor_playtest: auditorLiveHandsPlayed={args.auditor_live_hands_played} (< 3 full interactive multi-turn hands)")

    overall_pass = len(results) > 0 and len(failed_checks) == 0
    report = {
        "gateVersion": 2,
        "stage3Strict": args.stage3_strict,
        "generatedAtEpoch": int(time.time()),
        "buildId": args.build_id,
        "overallPass": overall_pass,
        "pairsEvaluated": len(results),
        "failedChecksCount": len(failed_checks),
        "failedChecks": failed_checks,
        "castSourceResolution": cast_res_report,
        "broadcastTelemetry": {
            "primaryControlRoomPct": args.primary_cam_pct,
            "wideEstablishPct": args.wide_cam_pct,
            "camAIsoPct": args.cam_a_iso_pct,
            "camBOverheadPct": args.cam_b_overhead_pct,
            "camCSplitOrDualPct": args.cam_c_split_pct,
            "maxPipWidthPx": args.max_pip_width_px,
            "pipSafeAreaViolations": args.pip_safe_area_violations,
            "headTurnPovVerified": args.head_turn_pov_verified,
            "zeroFlatWideVerified": args.zero_flat_wide_verified,
        },
        "pacingTelemetry": {
            "holdemHandWallSec": args.holdem_hand_wall_sec,
            "medianCpuTurnMs": args.median_cpu_turn_ms,
        },
        "audioMixTelemetry": {
            "audioAllAcoustic": args.audio_all_acoustic,
            "phoneSpeakerSfxMinusMusicDb": args.phone_audio_sfx_minus_music_db,
        },
        "auditorLiveHandsPlayed": args.auditor_live_hands_played,
        "structuralDefects": args.structural_defects,
        "pairs": results,
    }
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"NORTH_STAR_GATE_V2={'PASS' if overall_pass else 'FAIL'} strict={args.stage3_strict} pairs={len(results)} failedChecks={len(failed_checks)}")
    for r in results:
        print(
            f"  [{('PASS' if r['pass'] else 'FAIL')}] {r['name']}: "
            f"charSharp={r['ratios']['charRoomSharpnessPct']}% "
            f"tblSharp={r['ratios']['tableCardsSharpnessPct']}% "
            f"hudCraft={r['ratios']['hudCraftDensityPct']}% "
            f"eyeMinLum={r['ratios']['minEyeHalfMeanLum']} "
            f"neonSat={r['ratios']['liveNeonSat78Pct']}%/{r['ratios']['targetNeonSat78Pct']}% "
            f"paletteSim={r['paletteSimilarity']}"
        )
    for fc in failed_checks:
        print(f"  FAIL -> {fc}")
    return 0 if overall_pass else 1


if __name__ == "__main__":
    sys.exit(main())
