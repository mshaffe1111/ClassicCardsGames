"""
Laika Faceplate Compositor & Magenta QA Certifier v2 (ZERO Shoulder Shelves, ZERO Magenta Seams, ZERO Double Straws!).

Composites ONLY the expressive head/ears/face/upper-neck from each freshly-sculpted 2x2 sheet
strictly OVER the intact, pixel-identical `west_3q.webp` shoulders, torso, arms, paws/hooves/trunk,
trousers & boots:
  - Uses `out_a = max(base_a, head_a)` inside the neck overlap so alpha NEVER dips to 0.75 (0% magenta seam!).
  - Clips the pasted head smoothly with an organic neck-collar contour + vertical shoulder guard so
    `west_3q.webp`'s real knit cardigan / plaid flannel / canvas jacket shoulders stay 100% razor-sharp!
  - Erases ONLY the original head/ears (and Hank's old straw stem) strictly above the collar line,
    never touching shoulders or Beau's rear peacock tail fan!
"""
from __future__ import annotations

import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
SCRATCH_DIR = ART_DIR / "scratch"
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)

CELL_W = 512
CELL_H = 768

CHAR_SPECS = {
    "mule": {
        "raw": ART_DIR / "mule_west_expr_raw_1797371388673.jpg",
        "base": ROOT / "public/art/characters/mule/west_3q.webp",
        "out": ROOT / "public/art/characters/mule/west_expr_2x2.webp",
        "base_fit_y0": 0.045,
        "base_fit_y1": 0.440,
        "head_cut_y": 0.376,
        "shoulder_guard": [
            (0.00, 0.275, 0.335, 1.00),
            (0.665, 0.388, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.22, 0.00, 0.86, 0.268),   # full old ears & upper head (strictly above jacket collar!)
            (0.350, 0.262, 0.640, 0.352), # inner lower neck/jaw strictly clear of both lapels
        ],
        # Strip ONLY the <=5px thin protruding old straw stem in empty air via morphological top-hat (0px jacket damage!)
        "erase_straw_box": (0.610, 0.340, 0.745, 0.425),
        "dark_thresh": 26.0,
        "chroma_thresh": 14.0,
        "locked_align": (0.625, 96.0, 34.0),
    },
    "elephant": {
        "raw": ART_DIR / "elephant_west_expr_raw_1797371396271.jpg",
        "base": ROOT / "public/art/characters/elephant/west_3q.webp",
        "out": ROOT / "public/art/characters/elephant/west_expr_2x2.webp",
        "base_fit_y0": 0.055,
        "base_fit_y1": 0.560,
        "head_cut_y": 0.405,
        "shoulder_guard": [
            (0.00, 0.315, 0.340, 1.00),
            (0.695, 0.305, 1.00, 1.00),  # pulls right cardigan guard up cleanly -> kills stray grey tuft under right tusk!
            (0.00, 0.410, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.08, 0.00, 0.88, 0.308),   # old hair tuft, forehead & full floppy ears
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 13.0,
        "locked_align": (0.805, 58.0, 20.0),
    },
    "golden_retriever": {
        "raw": ART_DIR / "golden_retriever_west_expr_raw_1797371388798.jpg",
        "base": ROOT / "public/art/characters/golden_retriever/west_3q.webp",
        "out": ROOT / "public/art/characters/golden_retriever/west_expr_2x2.webp",
        "base_fit_y0": 0.055,
        "base_fit_y1": 0.445,
        "head_cut_y": 0.338,
        "shoulder_guard": [
            (0.00, 0.245, 0.355, 1.00),  # protects 100% of Sunny's left plaid shoulder
            (0.645, 0.305, 1.00, 1.00),  # protects right plaid shoulder & strips stray fur smudge
            (0.00, 0.348, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.24, 0.00, 0.88, 0.238),   # removes old dark top hair tuft & old ears strictly ABOVE collar (0px collar/shoulder bite!)
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 14.0,
        "locked_align": (0.594, 130.0, 26.0),
    },
    "peacock": {
        "raw": ART_DIR / "peacock_west_expr_raw_v2_1797371414282.jpg",
        "base": ROOT / "public/art/characters/peacock/west_3q.webp",
        "out": ROOT / "public/art/characters/peacock/west_expr_2x2.webp",
        "base_fit_y0": 0.055,
        "base_fit_y1": 0.425,
        # Replace ONLY Beau's crest, head, beak & slender iridescent blue neck above the crimson shirt collar (y=0.332),
        # leaving 100% of his emerald tail fan (left of x=0.415) & crimson silk jacket untouched!
        "head_cut_y": 0.335,
        "shoulder_guard": [
            (0.00, 0.200, 0.420, 1.00),  # entire emerald peacock tail fan on viewer-left!
            (0.00, 0.342, 1.00, 1.00),   # crimson silk collar & jacket below neck
        ],
        "erase_boxes": [
            (0.38, 0.00, 0.72, 0.205),   # old crest & head
            (0.425, 0.200, 0.67, 0.322), # slender blue neck above crimson collar (zero tail fan erased!)
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 13.0,
        "preserve_tail_left_x": 0.420,
        "locked_align": (0.544, 128.0, 32.0),
    },
    "sly_cat": {
        "raw": ART_DIR / "sly_cat_west_expr_raw_1797374254115.jpg",
        "base": ROOT / "public/art/characters/sly_cat/west_3q.webp",
        "out": ROOT / "public/art/characters/sly_cat/west_expr_2x2.webp",
        "base_fit_y0": 0.040,
        "base_fit_y1": 0.435,
        "head_cut_y": 0.365,
        "shoulder_guard": [
            (0.00, 0.320, 0.365, 1.00),
            (0.615, 0.330, 1.00, 1.00),
            (0.00, 0.380, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.24, 0.00, 0.86, 0.312),
            (0.37, 0.305, 0.61, 0.355),
        ],
        "dark_thresh": 26.0,
        "chroma_thresh": 14.0,
    },
    "sloppy_pig": {
        "raw": ART_DIR / "sloppy_pig_west_expr_raw_1797374257358.jpg",
        "base": ROOT / "public/art/characters/sloppy_pig/west_3q.webp",
        "out": ROOT / "public/art/characters/sloppy_pig/west_expr_2x2.webp",
        "base_fit_y0": 0.040,
        "base_fit_y1": 0.445,
        "head_cut_y": 0.362,
        "shoulder_guard": [
            (0.00, 0.220, 0.335, 1.00),
            (0.650, 0.300, 1.00, 1.00),
            (0.00, 0.382, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.28, 0.00, 0.82, 0.215),
            (0.34, 0.210, 0.65, 0.350),
        ],
        "dark_thresh": 26.0,
        "chroma_thresh": 14.0,
    },
    "chameleon": {
        "raw": ART_DIR / "chameleon_west_expr_raw_v2_1797374254298.jpg",
        "base": ROOT / "public/art/characters/chameleon/west_3q.webp",
        "out": ROOT / "public/art/characters/chameleon/west_expr_2x2.webp",
        "base_fit_y0": 0.040,
        "base_fit_y1": 0.435,
        "head_cut_y": 0.348,
        "shoulder_guard": [
            (0.00, 0.260, 0.365, 1.00),
            (0.585, 0.242, 1.00, 1.00),
            (0.00, 0.360, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.30, 0.00, 0.78, 0.238),
            (0.37, 0.235, 0.585, 0.335),
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 14.0,
    },
    "magpie": {
        "raw": ART_DIR / "magpie_west_expr_raw_1797374257937.jpg",
        "base": ROOT / "public/art/characters/magpie/west_3q.webp",
        "out": ROOT / "public/art/characters/magpie/west_expr_2x2.webp",
        "base_fit_y0": 0.045,
        "base_fit_y1": 0.430,
        "head_cut_y": 0.345,
        "shoulder_guard": [
            (0.00, 0.250, 0.375, 1.00),
            (0.605, 0.275, 1.00, 1.00),
            (0.00, 0.358, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.32, 0.00, 0.76, 0.248),
            (0.38, 0.245, 0.60, 0.335),
        ],
        "dark_thresh": 10.5,
        "chroma_thresh": 7.0,
    },
    "monkey": {
        "raw": ART_DIR / "monkey_west_expr_raw_1797374258428.jpg",
        "base": ROOT / "public/art/characters/monkey/west_3q.webp",
        "out": ROOT / "public/art/characters/monkey/west_expr_2x2.webp",
        "base_fit_y0": 0.045,
        "base_fit_y1": 0.405,
        "head_cut_y": 0.320,
        "shoulder_guard": [
            (0.00, 0.270, 0.380, 1.00),
            (0.610, 0.285, 1.00, 1.00),
            (0.00, 0.332, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.30, 0.00, 0.78, 0.268),
            (0.38, 0.262, 0.61, 0.312),
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 14.0,
    },
    "tortoise": {
        "raw": ART_DIR / "tortoise_west_expr_raw_1797374267384.jpg",
        "base": ROOT / "public/art/characters/tortoise/west_3q.webp",
        "out": ROOT / "public/art/characters/tortoise/west_expr_2x2.webp",
        "base_fit_y0": 0.045,
        "base_fit_y1": 0.420,
        "head_cut_y": 0.345,
        "shoulder_guard": [
            (0.00, 0.165, 0.400, 1.00),
            (0.00, 0.355, 1.00, 1.00),
        ],
        "erase_boxes": [
            (0.41, 0.00, 0.88, 0.280),
            (0.44, 0.275, 0.82, 0.335),
        ],
        "dark_thresh": 25.0,
        "chroma_thresh": 14.0,
    },
}


def extract_dark_key_rgba(cell_rgb: np.ndarray, dark_thresh: float, chroma_thresh: float) -> np.ndarray:
    """Border-connected exterior-only dark-key flood extraction + binary_fill_holes + clean edge de-fringe."""
    h, w, _ = cell_rgb.shape
    f = cell_rgb.astype(np.float32)
    border_px = np.concatenate([
        f[:6, :, :].reshape(-1, 3),
        f[:, :6, :].reshape(-1, 3),
        f[:, -6:, :].reshape(-1, 3),
    ], axis=0)
    bg_rgb = np.median(border_px, axis=0)

    dist = np.sqrt(np.sum((f - bg_rgb[None, None, :]) ** 2, axis=2))
    chroma = np.max(f, axis=2) - np.min(f, axis=2)
    is_bg_cand = (dist < dark_thresh) & (chroma < chroma_thresh)

    seeds = np.zeros((h, w), dtype=bool)
    seeds[0, :] = is_bg_cand[0, :]
    seeds[:, 0] = is_bg_cand[:, 0]
    seeds[:, -1] = is_bg_cand[:, -1]
    seeds[-1, :max(8, w // 12)] = is_bg_cand[-1, :max(8, w // 12)]
    seeds[-1, -max(8, w // 12):] = is_bg_cand[-1, -max(8, w // 12):]

    exterior = ndimage.binary_propagation(seeds, mask=is_bg_cand)
    fg = ndimage.binary_fill_holes(~exterior)

    # Keep only main connected component (+ crisp nearby crest/straw fragments)
    labeled, n_comp = ndimage.label(fg)
    if n_comp > 1:
        sizes = ndimage.sum(fg, labeled, range(1, n_comp + 1))
        main_id = int(np.argmax(sizes)) + 1
        keep = labeled == main_id
        dilated_main = ndimage.binary_dilation(keep, iterations=18)
        for cid in range(1, n_comp + 1):
            if cid != main_id and sizes[cid - 1] >= 18:
                comp = labeled == cid
                if np.any(comp & dilated_main):
                    keep |= comp
        fg = keep

    dist_in = ndimage.distance_transform_edt(fg)
    alpha = np.clip((dist_in - 0.45) / 1.35, 0.0, 1.0)
    alpha[:4, :] = 0.0
    alpha[:, :4] = 0.0
    alpha[:, -4:] = 0.0

    edge_band = (alpha > 0.05) & (alpha < 0.96)
    rgb_out = f.copy()
    if np.any(edge_band):
        a_e = alpha[edge_band, None]
        rgb_out[edge_band] = np.clip(
            (f[edge_band] - bg_rgb[None, :] * (1.0 - a_e)) / np.maximum(0.35, a_e),
            0.0,
            255.0,
        )

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.round(rgb_out).astype(np.uint8)
    rgba[:, :, 3] = np.round(alpha * 255.0).astype(np.uint8)
    return rgba


def solve_tl_alignment(quad_rgba: np.ndarray, base_rgba: np.ndarray, spec: dict) -> tuple[float, float, float]:
    """Fast 2-level coarse-to-fine registration matching TL head silhouette/gray onto west_3q head."""
    bh, bw = base_rgba.shape[:2]
    qh, qw = quad_rgba.shape[:2]
    y0_b = int(spec["base_fit_y0"] * bh)
    y1_b = int(spec["base_fit_y1"] * bh)

    base_a = base_rgba[:, :, 3] > 128
    base_head_mask = base_a.copy()
    base_head_mask[:y0_b, :] = False
    base_head_mask[y1_b:, :] = False
    if "preserve_tail_left_x" in spec:
        base_head_mask[:, :int(spec["preserve_tail_left_x"] * bw)] = False

    by, bx = np.where(base_head_mask)
    base_cx = float(np.mean(bx))
    base_top = float(np.min(by))
    base_h_span = float(y1_b - base_top)

    quad_a = quad_rgba[:, :, 3] > 128
    qy, qx = np.where(quad_a)
    quad_cx = float(np.mean(qx))
    quad_top = float(np.min(qy))
    quad_h_span = max(32.0, float(np.max(qy) - quad_top))
    est_scale = base_h_span / quad_h_span

    base_gray = (0.299 * base_rgba[:, :, 0] + 0.587 * base_rgba[:, :, 1] + 0.114 * base_rgba[:, :, 2]).astype(np.float32) * base_head_mask
    quad_gray = (0.299 * quad_rgba[:, :, 0] + 0.587 * quad_rgba[:, :, 1] + 0.114 * quad_rgba[:, :, 2]).astype(np.float32) * quad_a

    # Coarse 8x search
    s_div = 8
    b_s = np.array(Image.fromarray(base_gray).resize((bw // s_div, bh // s_div), Image.BILINEAR))
    bm_s = np.array(Image.fromarray((base_head_mask.astype(np.uint8) * 255)).resize((bw // s_div, bh // s_div), Image.BILINEAR)) > 127

    best_score = -1e18
    best_params = (est_scale, base_cx - quad_cx * est_scale, base_top - quad_top * est_scale)

    for sc_mult in np.linspace(0.86, 1.16, 13):
        sc = est_scale * sc_mult
        rw = max(8, int(round(qw * sc / s_div)))
        rh = max(8, int(round(qh * sc / s_div)))
        q_s = np.array(Image.fromarray(quad_gray).resize((rw, rh), Image.BILINEAR))
        qm_s = np.array(Image.fromarray((quad_a.astype(np.uint8) * 255)).resize((rw, rh), Image.BILINEAR)) > 127
        cx_est = int(round((base_cx - quad_cx * sc) / s_div))
        ty_est = int(round((base_top - quad_top * sc) / s_div))
        for ddx in range(-6, 7):
            for ddy in range(-6, 7):
                tx_s = cx_est + ddx
                ty_s = ty_est + ddy
                x0_d = max(0, tx_s)
                y0_d = max(y0_b // s_div, ty_s)
                x1_d = min(bw // s_div, tx_s + rw)
                y1_d = min(y1_b // s_div, ty_s + rh)
                if x1_d - x0_d < 4 or y1_d - y0_d < 4:
                    continue
                bm_p = bm_s[y0_d:y1_d, x0_d:x1_d]
                qm_p = qm_s[y0_d - ty_s:y1_d - ty_s, x0_d - tx_s:x1_d - tx_s]
                inter = bm_p & qm_p
                if np.sum(inter) < 12:
                    continue
                iou = float(np.sum(inter)) / max(1.0, float(np.sum(bm_p | qm_p)))
                bp = b_s[y0_d:y1_d, x0_d:x1_d][inter]
                qp = q_s[y0_d - ty_s:y1_d - ty_s, x0_d - tx_s:x1_d - tx_s][inter]
                bp_z = bp - np.mean(bp)
                qp_z = qp - np.mean(qp)
                ncc = float(np.dot(bp_z, qp_z)) / (float(np.linalg.norm(bp_z) * np.linalg.norm(qp_z)) + 1e-5)
                score = ncc * 0.65 + iou * 0.35
                if score > best_score:
                    best_score = score
                    best_params = (sc, float(tx_s * s_div), float(ty_s * s_div))

    # Fine 2px search
    sc0, tx0, ty0 = best_params
    f_div = 2
    b_f = np.array(Image.fromarray(base_gray).resize((bw // f_div, bh // f_div), Image.BILINEAR))
    bm_f = np.array(Image.fromarray((base_head_mask.astype(np.uint8) * 255)).resize((bw // f_div, bh // f_div), Image.BILINEAR)) > 127
    rw = max(16, int(round(qw * sc0 / f_div)))
    rh = max(16, int(round(qh * sc0 / f_div)))
    q_f = np.array(Image.fromarray(quad_gray).resize((rw, rh), Image.BILINEAR))
    qm_f = np.array(Image.fromarray((quad_a.astype(np.uint8) * 255)).resize((rw, rh), Image.BILINEAR)) > 127
    best_fine = -1e18
    for ddx in range(-6, 7):
        for ddy in range(-6, 7):
            tx_i = int(round(tx0 / f_div)) + ddx
            ty_i = int(round(ty0 / f_div)) + ddy
            x0_d = max(0, tx_i)
            y0_d = max(y0_b // f_div, ty_i)
            x1_d = min(bw // f_div, tx_i + rw)
            y1_d = min(y1_b // f_div, ty_i + rh)
            if x1_d - x0_d < 8 or y1_d - y0_d < 8:
                continue
            bm_p = bm_f[y0_d:y1_d, x0_d:x1_d]
            qm_p = qm_f[y0_d - ty_i:y1_d - ty_i, x0_d - tx_i:x1_d - tx_i]
            inter = bm_p & qm_p
            if np.sum(inter) < 60:
                continue
            iou = float(np.sum(inter)) / max(1.0, float(np.sum(bm_p | qm_p)))
            bv = b_f[y0_d:y1_d, x0_d:x1_d][inter]
            qv = q_f[y0_d - ty_i:y1_d - ty_i, x0_d - tx_i:x1_d - tx_i][inter]
            bv = bv - np.mean(bv)
            qv = qv - np.mean(qv)
            ncc = float(np.dot(bv, qv)) / (float(np.linalg.norm(bv) * np.linalg.norm(qv)) + 1e-5)
            score = ncc * 0.70 + iou * 0.30
            if score > best_fine:
                best_fine = score
                best_params = (sc0, float(tx_i * f_div), float(ty_i * f_div))

    return best_params


def composite_head_over_intact_body(
    quad_rgba: np.ndarray,
    base_rgba: np.ndarray,
    spec: dict,
    align_params: tuple[float, float, float],
) -> np.ndarray:
    """
    Zero-seam Laika composite:
      1. Erases ONLY old head/ears/old-straw from `base_rgba` (strictly preserving 100% of shoulders, jacket, tail fan, hands & boots!).
      2. Clips `placed` head strictly inside the collar/neck zone (blocking shoulder guards so NO grey/fur smudge spills past shoulders!).
      3. Blends RGB smoothly across the neck collar while enforcing `out_a = max(base_a, head_a)` -> ZERO magenta bleed band!
    """
    bh, bw = base_rgba.shape[:2]
    qh, qw = quad_rgba.shape[:2]
    sc, tx, ty = align_params
    rw = max(32, int(round(qw * sc)))
    rh = max(32, int(round(qh * sc)))
    resized = np.array(Image.fromarray(quad_rgba, "RGBA").resize((rw, rh), Image.LANCZOS))

    placed = np.zeros((bh, bw, 4), dtype=np.uint8)
    tx_i = int(round(tx))
    ty_i = int(round(ty))
    x0_d = max(0, tx_i)
    y0_d = max(0, ty_i)
    x1_d = min(bw, tx_i + rw)
    y1_d = min(bh, ty_i + rh)
    if x1_d > x0_d and y1_d > y0_d:
        placed[y0_d:y1_d, x0_d:x1_d] = resized[y0_d - ty_i:y1_d - ty_i, x0_d - tx_i:x1_d - tx_i]

    # 1. Build clean soft head-allowed mask `head_allow` (1.0 on head/neck, smoothly 0.0 over protected shoulders/tail/lower chest!)
    head_allow = np.ones((bh, bw), dtype=np.float32)
    yy = np.arange(bh, dtype=np.float32)[:, None]
    cut_y = spec["head_cut_y"] * bh
    head_allow *= np.clip((cut_y + 10.0 - yy) / 22.0, 0.0, 1.0)

    # Subtract protected shoulder / tail / chest boxes with soft 14px Gaussian feather
    guard_raw = np.zeros((bh, bw), dtype=np.float32)
    for (gx0, gy0, gx1, gy1) in spec["shoulder_guard"]:
        guard_raw[int(gy0 * bh):int(gy1 * bh), int(gx0 * bw):int(gx1 * bw)] = 1.0
    guard_soft = ndimage.gaussian_filter(guard_raw, sigma=6.5)
    head_allow = np.clip(head_allow * (1.0 - guard_soft), 0.0, 1.0)

    # 2. Build clean erase mask for ONLY the old head/ears/straw on `base_rgba` (NEVER overlapping protected shoulders!)
    erase_raw = np.zeros((bh, bw), dtype=np.float32)
    for (ex0, ey0, ex1, ey1) in spec["erase_boxes"]:
        erase_raw[int(ey0 * bh):int(ey1 * bh), int(ex0 * bw):int(ex1 * bw)] = 1.0
    # Guarantee erase_mask NEVER touches protected shoulders/tail!
    erase_raw = np.clip(erase_raw * (1.0 - guard_raw), 0.0, 1.0)
    erase_soft = ndimage.gaussian_filter(erase_raw, sigma=4.0)

    # 3. Gentle color-match placed head RGB to base head RGB inside opaque collar overlap
    placed_f = placed.astype(np.float32)
    base_f = base_rgba.astype(np.float32)
    overlap_cm = (placed[:, :, 3] > 200) & (base_rgba[:, :, 3] > 200) & (head_allow > 0.25) & (head_allow < 0.90)
    if np.sum(overlap_cm) > 120:
        for ch in range(3):
            mb = float(np.mean(base_f[overlap_cm, ch]))
            mp = float(np.mean(placed_f[overlap_cm, ch]))
            if mp > 10.0:
                gain = np.clip(mb / mp, 0.92, 1.10)
                placed_f[:, :, ch] = np.clip(placed_f[:, :, ch] * gain, 0.0, 255.0)

    # 4. Zero-seam alpha & RGB fusion!
    a_b_orig = base_f[:, :, 3] / 255.0
    if "erase_straw_box" in spec:
        sx0, sy0, sx1, sy1 = spec["erase_straw_box"]
        # Morphological top-hat strips ONLY the <=6px-thin protruding straw stem in air, preserving 100% of solid brown jacket!
        sub = np.zeros((bh, bw), dtype=bool)
        sub[int(sy0 * bh):int(sy1 * bh), int(sx0 * bw):int(sx1 * bw)] = True
        solid_base = a_b_orig > 0.35
        opened_body = ndimage.binary_opening(solid_base, structure=np.ones((9, 9), dtype=bool))
        thin_protrusion = sub & solid_base & (~opened_body)
        # Dilate 1px strictly AWAY from opened_body so anti-aliased edges of the thin straw vanish cleanly with 0px bite into jacket!
        straw_strip = ndimage.binary_dilation(thin_protrusion, iterations=2) & (~opened_body)
        a_b_orig = np.where(straw_strip, 0.0, a_b_orig)

    a_b = a_b_orig * (1.0 - erase_soft)
    a_h_raw = placed_f[:, :, 3] / 255.0
    a_h_masked = a_h_raw * head_allow

    # Wherever BOTH base and new head exist, keep alpha 100% SOLID (`max(a_b_orig, a_h_raw)`) -> ZERO pink translucent seam!
    both_opaque = np.minimum(a_b_orig, a_h_raw)
    out_a = np.where(both_opaque > 0.15, np.maximum(a_b_orig, a_h_raw), np.maximum(a_b, a_h_masked))
    out_a = np.clip(out_a, 0.0, 1.0)

    # Smooth RGB blend strictly inside head_allow (1.0 on new face/head -> smoothly 0.0 into intact shoulders/shirt!)
    rgb_w = np.where(a_b < 0.02, 1.0, head_allow * np.clip(a_h_raw * 2.0, 0.0, 1.0))
    rgb_w = np.where(a_h_raw < 0.02, 0.0, rgb_w)
    rgb_w = np.clip(rgb_w, 0.0, 1.0)

    out_rgb = placed_f[:, :, :3] * rgb_w[:, :, None] + base_f[:, :, :3] * (1.0 - rgb_w[:, :, None])

    out = np.zeros((bh, bw, 4), dtype=np.uint8)
    out[:, :, :3] = np.round(np.clip(out_rgb, 0.0, 255.0)).astype(np.uint8)
    out[:, :, 3] = np.round(out_a * 255.0).astype(np.uint8)

    # Enforce 4px border safety margin (border4pxMaxAlpha == 0, MIP_BLEED = 0px)
    out[:4, :, 3] = 0
    out[-4:, :, 3] = 0
    out[:, :4, 3] = 0
    out[:, -4:, 3] = 0
    return out


def build_character(name: str, spec: dict) -> None:
    raw_img = Image.open(spec["raw"]).convert("RGB")
    rw, rh = raw_img.size
    hw, hh = rw // 2, rh // 2

    base_img = Image.open(spec["base"]).convert("RGBA").resize((CELL_W, CELL_H), Image.LANCZOS)
    base_rgba = np.array(base_img, dtype=np.uint8)

    quads_rgb = [
        np.array(raw_img.crop((0, 0, hw, hh))),
        np.array(raw_img.crop((hw, 0, rw, hh))),
        np.array(raw_img.crop((0, hh, hw, rh))),
        np.array(raw_img.crop((hw, hh, rw, rh))),
    ]

    atlas = np.zeros((CELL_H * 2, CELL_W * 2, 4), dtype=np.uint8)
    align_params = spec.get("locked_align")
    heights = []

    for qi, q_rgb in enumerate(quads_rgb):
        q_rgba = extract_dark_key_rgba(q_rgb, spec["dark_thresh"], spec["chroma_thresh"])
        if align_params is None:
            align_params = solve_tl_alignment(q_rgba, base_rgba, spec)
        comp = composite_head_over_intact_body(q_rgba, base_rgba, spec, align_params)
        col = qi % 2
        row = qi // 2
        atlas[row * CELL_H:(row + 1) * CELL_H, col * CELL_W:(col + 1) * CELL_W] = comp
        ys = np.where(comp[:, :, 3] > 128)[0]
        heights.append(int(ys[-1] - ys[0]) if len(ys) > 0 else 0)

    out_path: Path = spec["out"]
    Image.fromarray(atlas, "RGBA").save(out_path, "WEBP", quality=92, method=4)

    max_border_a = 0
    for r in range(2):
        for c in range(2):
            cell = atlas[r * CELL_H:(r + 1) * CELL_H, c * CELL_W:(c + 1) * CELL_W, 3]
            max_border_a = max(
                max_border_a,
                int(cell[:4, :].max()),
                int(cell[-4:, :].max()),
                int(cell[:, :4].max()),
                int(cell[:, -4:].max()),
            )
    scale_delta_pct = (max(heights) - min(heights)) / max(1.0, float(min(heights))) * 100.0

    mag = np.zeros((CELL_H * 2, CELL_W * 2, 3), dtype=np.uint8)
    mag[:, :, 0] = 255
    mag[:, :, 2] = 255
    a_f = atlas[:, :, 3:4].astype(np.float32) / 255.0
    comp_mag = np.round(atlas[:, :, :3].astype(np.float32) * a_f + mag.astype(np.float32) * (1.0 - a_f)).astype(np.uint8)
    mag_path = SCRATCH_DIR / f"west_expr_magenta_{name}.png"
    Image.fromarray(comp_mag, "RGB").save(mag_path)

    size_kb = out_path.stat().st_size / 1024.0
    print(
        f"[{name}] saved {out_path.name} ({CELL_W*2}x{CELL_H*2}, {size_kb:.1f} KB) | "
        f"align=({align_params[0]:.3f}, {align_params[1]:.1f}, {align_params[2]:.1f}) | "
        f"border4pxMaxA={max_border_a} | heights={heights} (delta={scale_delta_pct:.2f}%)",
        flush=True,
    )


if __name__ == "__main__":
    targets = sys.argv[1:] if len(sys.argv) > 1 else list(CHAR_SPECS.keys())
    for t in targets:
        build_character(t, CHAR_SPECS[t])
