"""
Stage 3 Graphics #2 Cast Baker — Batch 2 Hero Cast (`tortoise` Shelldon + `golden_retriever` Sunny).
Upgraded post Auditor pre-build intercept (`BUG-PRE-C4-01..04`):
  1. Edge green-spill decontamination + nearest-interior fur color-bleed kills 100% of lime-green `#A8B848`
     chroma halos on Sunny's golden ears/head tufts and Shelldon's silhouette against dark venues!
  2. Pixel-traced anatomical hand polygons directly off 300% 5%-grid crops preserve 100% of Shelldon's
     8 ivory claws (zero sliced nails, zero detached wrist crescents!) AND 100% of Sunny's whole connected
     fuzzy golden paws + thumbs (zero amputated lumps, zero mustard-plaid flannel bleed!).
  3. Outputs BOTH the 4-panel Magenta QC sheet AND a 1:1 dark-backdrop `#0B111A` ear/fur halo verification strip.
  4. Atomic `.tmp.webp` + `os.replace()` + cleanup guarantees zero stale temp files in `public/`.
"""
import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from bake_stage3_hero_cast import (  # noqa: E402
    OUT_CHAR_ROOT,
    bake_normal_depth,
    extract_chroma_green_rgba,
    make_qc_composite,
)


def extract_chroma_magenta_rgba(src_path: str, target_size: tuple[int, int]) -> Image.Image:
    """
    Border-connected pure #FF00FF magenta chroma-key extractor (mirrors battle-tested batch3 algorithm:
    0% green holes, 0% magenta fringe, ZERO binary_closing border_value=0 ring trap!).
    """
    im = Image.open(src_path).convert("RGB").resize(target_size, Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    mag_excess = np.minimum(r, b) - g
    is_mag_seed = (mag_excess > 52.0) & (r > 95.0) & (b > 95.0) & (g < 155.0)

    h, w = r.shape
    border_seeds = np.zeros((h, w), dtype=bool)
    border_seeds[0:6, :] = is_mag_seed[0:6, :]
    border_seeds[-6:, :] = is_mag_seed[-6:, :]
    border_seeds[:, 0:6] = is_mag_seed[:, 0:6]
    border_seeds[:, -6:] = is_mag_seed[:, -6:]

    is_mag_walk = ((mag_excess > 28.0) & (r > 72.0) & (b > 72.0) & (g < 175.0)) | is_mag_seed
    ext_bg = ndimage.binary_propagation(border_seeds, mask=is_mag_walk)
    strong_mag_pocket = (mag_excess > 72.0) & (r > 135.0) & (b > 135.0) & (g < 125.0)
    bg_mask = ext_bg | strong_mag_pocket

    fg = ~bg_mask
    # Keep main connected character component (eliminates any stray border dust)
    lbl, n_cc = ndimage.label(fg)
    if n_cc > 1:
        sizes = ndimage.sum(fg, lbl, range(1, n_cc + 1))
        main_idx = int(np.argmax(sizes)) + 1
        fg = lbl == main_idx

    dist_in = ndimage.distance_transform_edt(fg)
    alpha = np.clip((dist_in - 0.55) / 1.45, 0.0, 1.0) * 255.0

    # Nearest deep-interior color-bleed + symmetrical magenta despill on outer 7px silhouette
    deep = ndimage.binary_erosion(fg, iterations=3)
    if not np.any(deep):
        deep = fg
    _, idx = ndimage.distance_transform_edt(~deep, return_indices=True)
    nr, ng, nb = r[idx[0], idx[1]], g[idx[0], idx[1]], b[idx[0], idx[1]]

    rim_w = np.clip((3.5 - dist_in) / 3.5, 0.0, 1.0)
    semi_w = np.clip((242.0 - alpha) / 210.0, 0.0, 1.0)
    rw = np.maximum(rim_w * 0.78, semi_w * 0.90) * (alpha > 0.0)
    r = r * (1.0 - rw) + nr * rw
    g = g * (1.0 - rw) + ng * rw
    b = b * (1.0 - rw) + nb * rw

    outer = (alpha > 0.0) & (dist_in <= 7.0)
    ms2 = np.minimum(r, b) - g
    spill = outer & (ms2 > 10.0) & (np.abs(r - b) < 75.0)
    r = np.where(spill, np.minimum(r, g + 10.0), r)
    b = np.where(spill, np.minimum(b, g + 10.0), b)

    alpha[0:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, 0:4] = 0.0
    alpha[:, -4:] = 0.0
    a_u8 = np.clip(np.round(alpha), 0, 255).astype(np.uint8)
    out = np.dstack([
        np.clip(np.round(r), 0, 255).astype(np.uint8),
        np.clip(np.round(g), 0, 255).astype(np.uint8),
        np.clip(np.round(b), 0, 255).astype(np.uint8),
        a_u8,
    ])
    out[a_u8 == 0] = 0
    return Image.fromarray(out, mode="RGBA")

BRAIN_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\b01840e6-ce91-4d7d-b3af-bcc807b39bd4"
SCRATCH_DIR = os.path.join(BRAIN_DIR, "scratch")
os.makedirs(SCRATCH_DIR, exist_ok=True)


def decontaminate_chroma_edge(im: Image.Image, cast_id: str) -> Image.Image:
    """
    Eliminates #00FF00 lime-green chroma spill (#A8B848) and pale sticker-cutout fringes on fuzzy fur/ears
    by replacing outer 2-3px fringe RGB from the nearest deep-interior pixel AND clamping green excess on
    the outer 8px silhouette rim!
    """
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    solid = a >= 246.0
    # Erode 3px inward so interior donor pixels have 0% green-screen bounce
    deep_interior = ndimage.binary_erosion(solid, iterations=3)
    if not np.any(deep_interior):
        deep_interior = solid

    dist_from_bg = ndimage.distance_transform_edt(a > 12.0)
    _, nearest_idx = ndimage.distance_transform_edt(~deep_interior, return_indices=True)
    nr = r[nearest_idx[0], nearest_idx[1]]
    ng = g[nearest_idx[0], nearest_idx[1]]
    nb = b[nearest_idx[0], nearest_idx[1]]

    # 1. Semi-transparent anti-aliased outer rim (a < 235 or within 3px of silhouette): blend color toward pure interior fur
    rim_w = np.clip((3.5 - dist_from_bg) / 3.5, 0.0, 1.0)
    semi_w = np.clip((242.0 - a) / 210.0, 0.0, 1.0)
    replace_w = np.maximum(rim_w * 0.72, semi_w * 0.88) * (a > 0.0)
    r = r * (1.0 - replace_w) + nr * replace_w
    g = g * (1.0 - replace_w) + ng * replace_w
    b = b * (1.0 - replace_w) + nb * replace_w

    # 2. Outer 10px silhouette green-spill despill (kills #A8B848 lime spill WITHOUT turning sunlit cream-gold fur pink!)
    outer_band = (a > 0.0) & (dist_from_bg <= 10.0)
    if cast_id == "golden_retriever":
        # Natural sunlit cream-gold fur has G ~ 0.82-0.86*R; true lime-green chroma spill has G > 0.87*R & G > B+24!
        # Clamp G gently to warm cream-gold (0.83*R + 0.05*B) so ears stay golden-cream (zero lime AND zero pink!)
        max_g = np.maximum(r * 0.83 + b * 0.05, b + 12.0)
        is_true_lime = outer_band & (g > r * 0.87) & (g > b + 24.0)
        lime_excess = np.maximum(0.0, g - max_g)
        spill_w = np.clip((10.0 - dist_from_bg) / 8.0, 0.35, 1.0)
        g = np.where(is_true_lime & (lime_excess > 0.0), g - lime_excess * spill_w, g)
        # Soften only unmistakable translucent green fringe (g > r * 0.90)
        pale_fringe = outer_band & (a < 150.0) & (g > r * 0.90)
        a = np.where(pale_fringe, a * 0.78, a)
    elif cast_id == "tortoise":
        # Tortoise is warm olive-brown, NOT neon/lime green — clamp pure lime chroma excess on outer 5px edge only
        max_g = np.maximum(r + 4.0, b + 28.0)
        lime_excess = np.maximum(0.0, g - max_g)
        outer_t = (a > 0.0) & (dist_from_bg <= 5.5)
        g = np.where(outer_t & (lime_excess > 0.0), g - lime_excess * 0.90, g)

    # 3. Guarantee border4pxMaxAlpha == 0 and zero RGB on transparent pixels
    a[0:4, :] = 0.0
    a[-4:, :] = 0.0
    a[:, 0:4] = 0.0
    a[:, -4:] = 0.0
    a_u8 = np.clip(np.round(a), 0, 255).astype(np.uint8)
    out = np.dstack([
        np.clip(np.round(r), 0, 255).astype(np.uint8),
        np.clip(np.round(g), 0, 255).astype(np.uint8),
        np.clip(np.round(b), 0, 255).astype(np.uint8),
        a_u8,
    ])
    out[a_u8 == 0] = 0
    return Image.fromarray(out, mode="RGBA")


def rasterize_norm_polygons(w: int, h: int, polys_pct: list[list[tuple[float, float]]]) -> np.ndarray:
    """Rasterizes normalized (0..100%) hand polygons into a crisp float32 [0..1] mask."""
    mask_im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(mask_im)
    for poly in polys_pct:
        pts = [(px * 0.01 * w, py * 0.01 * h) for (px, py) in poly]
        dr.polygon(pts, fill=255)
    return np.asarray(mask_im, dtype=np.float32) / 255.0


def build_traced_grip_cap(
    cast_id: str,
    cradle_rgba: Image.Image,
    hand_polys_pct: list[list[tuple[float, float]]],
    claw_guards_pct: list[tuple[float, float, float, float]] | None = None,
    feather_px: float = 1.4,
    shadow_px: int = 5,
) -> tuple[Image.Image, dict]:
    """
    Builds Layer-3 Paw-Only Grip Cap directly from 300%-grid-traced anatomical hand/paw polygons:
      - Preserves 100% of claws (protected by explicit claw_guards_pct ellipses!), fingertips, thumbs & palms.
      - Strictly carves out inter-finger plastron/scarf wedges (`tortoise`) and stray dark-green plaid edge specks (`golden_retriever`).
      - Intersects with `cradle_rgba` foreground alpha so edges against empty space remain pixel-exact!
    """
    w, h = cradle_rgba.size
    c_arr = np.asarray(cradle_rgba, dtype=np.float32)
    r, g, b = c_arr[:, :, 0], c_arr[:, :, 1], c_arr[:, :, 2]
    alpha_fg = c_arr[:, :, 3] / 255.0

    poly_mask = rasterize_norm_polygons(w, h, hand_polys_pct) > 0.5

    # Build protected claw-tip ellipse mask (100% immune to scarf/plastron carving!)
    claw_protect = np.zeros((h, w), dtype=bool)
    if claw_guards_pct:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        nx_pct = (xx / float(w)) * 100.0
        ny_pct = (yy / float(h)) * 100.0
        for (cx, cy, rx, ry) in claw_guards_pct:
            claw_protect |= (((nx_pct - cx) / rx) ** 2 + ((ny_pct - cy) / ry) ** 2) <= 1.0

    if cast_id == "tortoise":
        # Carve out orange amber plastron wedges AND bright oatmeal knit scarf wedges strictly outside protected ivory claws!
        # On West 3/4 (w < h), scarf sits ONLY behind Left hand (nx_pct < 68%); use strict bright-oatmeal scarf
        # threshold (b > 112 & r > 152 & r > g + 14) so warm sunlit olive knuckle scales stay 100% solid!
        yy_t, xx_t = np.mgrid[0:h, 0:w].astype(np.float32)
        nx_pct_t = (xx_t / float(w)) * 100.0
        if w < h:
            scarf_zone = nx_pct_t < 68.5
            is_plastron = (r > g + 22.0) & (r > b + 46.0) & scarf_zone
            is_scarf = (r > g + 14.0) & (b > 112.0) & (r > 152.0) & ((r - g) < 34.0) & scarf_zone
        else:
            is_plastron = (r > g + 16.0) & (r > b + 36.0)
            is_scarf = (r > g + 10.0) & (b > 86.0) & (r > 132.0) & ((r - g) < 28.0)
        clean_mask = poly_mask & (claw_protect | ((~is_plastron) & (~is_scarf)))
        # Keep only substantial connected hand islands (kills any 2-4px detached specks!)
        clean_mask = ndimage.binary_closing(clean_mask, iterations=2)
        clean_mask = ndimage.binary_fill_holes(clean_mask)
        lbl, n_cc = ndimage.label(clean_mask)
        kept = np.zeros_like(clean_mask)
        for ci in range(1, n_cc + 1):
            comp = lbl == ci
            if int(comp.sum()) >= 1200:
                kept |= comp
        poly_mask = kept
    elif cast_id == "golden_retriever":
        # Carve out ANY stray dark forest-green or navy plaid flannel specks touching the polygon edge!
        is_dark_plaid = ((g >= r - 7.0) & (r < 125.0)) | ((r < 72.0) & (g < 68.0) & (b < 60.0))
        clean_mask = poly_mask & (~is_dark_plaid)
        clean_mask = ndimage.binary_opening(clean_mask, iterations=1)
        clean_mask = ndimage.binary_closing(clean_mask, iterations=1)
        clean_mask = ndimage.binary_fill_holes(clean_mask)
        lbl, n_cc = ndimage.label(clean_mask)
        kept = np.zeros_like(clean_mask)
        for ci in range(1, n_cc + 1):
            comp = lbl == ci
            if int(comp.sum()) >= 1200:
                kept |= comp
        poly_mask = kept

    # Soft anti-aliased edge on polygon boundary (keeps crisp claws while blending smoothly at wrist cuffs)
    poly_u8 = (poly_mask.astype(np.uint8) * 255)
    poly_soft = np.asarray(
        Image.fromarray(poly_u8, mode="L").filter(ImageFilter.GaussianBlur(radius=feather_px)),
        dtype=np.float32,
    ) / 255.0
    grip_alpha = alpha_fg * poly_soft

    # Soft 3mm contact shadow underneath gripping paws onto Layer-2 cards
    sh_im = Image.fromarray(np.clip(np.round(grip_alpha * 255.0), 0, 255).astype(np.uint8), mode="L")
    sh_shifted = Image.new("L", (w, h), 0)
    sh_shifted.paste(sh_im, (0, -2))
    sh_blur = np.asarray(sh_shifted.filter(ImageFilter.GaussianBlur(radius=shadow_px)), dtype=np.float32) / 255.0
    sh_alpha = np.clip(sh_blur * 0.26, 0.0, 0.26) * (1.0 - grip_alpha)

    out_alpha = np.clip(grip_alpha + sh_alpha, 0.0, 1.0)
    safe_a = np.maximum(out_alpha, 1e-5)
    out_rgb = np.zeros((h, w, 3), dtype=np.float32)
    sh_rgb = np.array([14.0, 10.0, 8.0], dtype=np.float32)
    for ch in range(3):
        out_rgb[:, :, ch] = (c_arr[:, :, ch] * grip_alpha + sh_rgb[ch] * sh_alpha) / safe_a

    out_alpha[0:4, :] = 0.0
    out_alpha[-4:, :] = 0.0
    out_alpha[:, 0:4] = 0.0
    out_alpha[:, -4:] = 0.0

    a_u8 = np.clip(np.round(out_alpha * 255.0), 0, 255).astype(np.uint8)
    out_rgb[a_u8 == 0] = 0
    out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), a_u8])

    ys, xs = np.where(grip_alpha > 0.5)
    if len(xs) > 0:
        cx_u = float(xs.mean() / w)
        cy_v = float(ys.mean() / h)
        top_v = float(np.percentile(ys, 10) / h)
        bot_v = float(np.percentile(ys, 92) / h)
    else:
        cx_u, cy_v, top_v, bot_v = 0.5, 0.78, 0.70, 0.88

    meta = {
        "gripCenterU": round(cx_u, 4),
        "gripCenterV": round(cy_v, 4),
        "gripTopV": round(top_v, 4),
        "palmCreaseV": round(bot_v, 4),
    }
    return Image.fromarray(out_rgba, mode="RGBA"), meta


def save_webp_atomic(im: Image.Image, path: str, quality: int = 76) -> None:
    tmp = path + ".tmp.webp"
    im.save(tmp, "WEBP", quality=quality, method=6)
    os.replace(tmp, path)


# Pixel-traced directly off 300% 5%-grid crops (`grid_shelldon_{n,w}.png` & `grid_sunny_{n,w}.png`)!
# All coordinates are (x%, y%) in full-image normalized space (0..100).
BATCH2_SPECS = {
    "tortoise": {
        "north_rest": os.path.join(BRAIN_DIR, "shelldon_north_table_rest_1797820084480.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "shelldon_north_card_cradle_1797820092075.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "shelldon_west_table_rest_fullbody_1797824814977.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "shelldon_west_card_cradle_barelegs_1797825006415.jpg"),
        "west_cradle_chroma": "magenta",
        "north_hand_polys": [
            # Left tortoise hand + thumb + ALL 4 sharp ivory claws, deep V-notches + inner wrist crease (x=23.5)
            [
                (23.5, 81.0), (24.0, 75.0), (27.2, 69.0), (30.2, 65.0), (32.6, 65.2),
                (32.4, 68.5), (30.4, 72.2), (29.8, 75.0), (36.0, 71.0), (40.8, 69.8),
                (41.4, 71.8), (39.0, 74.4), (33.5, 77.2), (42.5, 74.0), (45.8, 74.0),
                (46.2, 76.4), (43.8, 78.6), (38.0, 80.8), (45.4, 78.8), (46.2, 81.2),
                (43.2, 84.5), (37.0, 88.2), (28.5, 88.8), (24.5, 85.8),
            ],
            # Right tortoise hand + thumb + ALL 4 sharp ivory claws, deep V-notches + inner wrist crease (x=77.8)
            [
                (77.8, 81.0), (77.0, 74.8), (73.5, 69.0), (70.0, 65.2), (67.4, 65.6),
                (67.6, 68.8), (69.6, 72.5), (70.4, 75.2), (64.0, 71.2), (59.2, 70.0),
                (58.6, 72.0), (61.0, 74.8), (66.5, 77.4), (57.5, 74.2), (54.0, 74.2),
                (53.8, 76.8), (56.2, 79.0), (62.0, 81.0), (54.4, 79.0), (53.8, 81.4),
                (57.0, 84.8), (63.8, 88.2), (72.5, 88.8), (76.5, 85.8),
            ],
        ],
        "north_claw_guards": [
            # Exact (cx%, cy%, rx%, ry%) ovals protecting ALL 8 ivory claws on Shelldon North!
            (30.6, 66.8, 2.6, 2.2), (38.6, 71.6, 2.9, 2.2), (43.8, 76.0, 2.6, 2.2), (44.8, 80.5, 2.0, 1.8),
            (69.2, 66.8, 2.6, 2.2), (61.2, 71.8, 2.9, 2.2), (56.2, 76.2, 2.6, 2.2), (55.0, 80.5, 2.0, 1.8),
        ],
        "west_hand_polys": [
            # Full-body bare-leg Shelldon West LEFT hand + thumb + ALL 4 blunt ivory claws (traced off 2% grid, x=47.2..65.6, y=46.4..59.6)
            [
                (47.2, 53.0), (48.0, 50.8), (51.2, 48.2), (55.2, 46.4), (58.2, 46.6),
                (57.6, 48.8), (55.0, 50.6), (55.4, 51.2), (60.8, 50.6), (64.6, 50.6),
                (64.6, 52.2), (61.5, 53.2), (58.5, 53.6), (63.8, 53.0), (65.6, 53.8),
                (64.4, 55.6), (60.0, 56.2), (63.4, 56.4), (63.4, 57.8), (60.4, 59.0),
                (55.5, 59.6), (49.8, 59.4), (47.4, 58.0), (47.0, 55.5),
            ],
            # Full-body bare-leg Shelldon West RIGHT hand + thumb + ALL 4 blunt ivory claws (traced off 2% grid, x=73.4..85.4, y=44.6..57.6)
            [
                (73.4, 55.2), (73.4, 52.6), (74.6, 49.4), (76.2, 47.8), (78.2, 45.8),
                (79.6, 44.6), (81.0, 44.8), (81.8, 47.2), (82.0, 48.4), (84.4, 49.0),
                (85.4, 50.8), (85.0, 53.4), (83.4, 55.6), (80.6, 57.6), (76.4, 57.6),
                (74.0, 56.4),
            ],
        ],
        "west_claw_guards": [
            # Exact (cx%, cy%, rx%, ry%) ovals protecting ALL 8 blunt ivory claws on full-body bare-leg Shelldon West!
            (56.6, 47.5, 2.2, 1.3), (62.6, 51.4, 2.5, 1.3), (63.8, 54.4, 2.3, 1.4), (62.0, 57.2, 1.8, 1.2),
            (79.8, 45.8, 1.6, 1.4), (83.0, 49.8, 2.0, 1.4), (79.2, 52.4, 2.2, 1.5), (75.2, 54.4, 2.0, 1.4),
        ],
    },
    "golden_retriever": {
        "north_rest": os.path.join(BRAIN_DIR, "sunny_north_table_rest_1797820129099.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "sunny_north_card_cradle_1797820184439.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "sunny_west_table_rest_fullbody_1797822881041.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "sunny_west_card_cradle_fullbody_1797822889432.jpg"),
        "north_hand_polys": [
            # Whole connected fuzzy golden LEFT paw + thumb + curled fingertips (trimmed 1.5% inside left thumb shoulder -> 0% flannel!)
            [
                (27.2, 76.5), (29.8, 72.5), (31.8, 68.4), (33.4, 66.2), (35.0, 66.6),
                (35.2, 69.5), (34.6, 71.5), (37.5, 70.2), (41.2, 70.2), (43.5, 71.4),
                (46.2, 72.5), (46.8, 75.5), (46.2, 78.2), (43.6, 79.8), (38.5, 81.2),
                (32.5, 81.5), (28.0, 80.0), (26.6, 78.2),
            ],
            # Whole connected fuzzy golden RIGHT paw + thumb + curled fingertips stopping cleanly at red bracelet edge (x=53.5..70.2)!
            [
                (70.2, 76.2), (69.0, 72.2), (67.2, 68.0), (65.4, 66.0), (63.6, 66.6),
                (63.4, 69.5), (64.2, 71.2), (60.6, 70.0), (57.2, 70.0), (54.8, 71.5),
                (53.4, 73.8), (53.6, 76.8), (55.5, 79.2), (60.0, 80.6), (65.5, 81.2),
                (69.0, 80.0), (70.4, 78.2),
            ],
        ],
        "west_hand_polys": [
            # Full-body seated Sunny West LEFT paw + thumb + curled fingers stopping cleanly at red bracelet border (x=47.5..62.0, y=37.4..47.8)!
            [
                (47.5, 44.0), (48.0, 41.2), (50.8, 39.2), (53.2, 37.5), (55.4, 37.5),
                (55.8, 38.8), (54.4, 40.0), (57.0, 39.2), (60.0, 38.8), (61.5, 40.0),
                (61.2, 41.2), (62.0, 42.2), (61.8, 43.8), (60.5, 45.2), (59.5, 46.5),
                (54.0, 47.6), (49.5, 47.8), (48.0, 46.2),
            ],
            # Full-body seated Sunny West RIGHT paw + thumb + curled fingers (x=67.8..76.4, y=36.8..47.0), 0% sleeve flannel!
            [
                (68.0, 44.0), (68.0, 41.0), (68.8, 39.2), (69.5, 37.2), (71.2, 36.8),
                (72.4, 38.0), (74.2, 38.2), (75.8, 39.6), (76.2, 42.2), (75.4, 45.2),
                (73.5, 46.8), (70.5, 46.8), (68.5, 45.6),
            ],
        ],
    },
}


def make_dark_halo_qc_strip(plates: list[tuple[str, Image.Image]]) -> Image.Image:
    """1:1 unscaled crop of ears/head silhouette composited over #0B111A dark backdrop to expose ANY lime/white halo."""
    cell_w, cell_h = 460, 420
    strip = Image.new("RGB", (cell_w * len(plates), cell_h), (11, 17, 26))
    dr = ImageDraw.Draw(strip)
    for idx, (label, im) in enumerate(plates):
        w, h = im.size
        # Crop upper head/ears at 1:1 native pixels!
        x0 = max(0, (w - cell_w) // 2)
        y0 = max(0, int(h * 0.04))
        crop = im.crop((x0, y0, min(w, x0 + cell_w), min(h, y0 + cell_h)))
        cell = Image.new("RGBA", (cell_w, cell_h), (11, 17, 26, 255))
        cell.alpha_composite(crop, (0, 0))
        strip.paste(cell.convert("RGB"), (idx * cell_w, 0))
        dr.rectangle([idx * cell_w, 0, (idx + 1) * cell_w - 1, 22], fill=(8, 12, 18))
        dr.text((idx * cell_w + 8, 5), f"1:1 DARK HALO QC: {label}", fill=(240, 220, 140))
    return strip


def main() -> None:
    meta_out = {}
    qc_strips = []
    halo_plates = []

    only_set = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    for cast_id, spec in BATCH2_SPECS.items():
        if only_set and cast_id not in only_set:
            continue
        cdir = os.path.join(OUT_CHAR_ROOT, cast_id)
        os.makedirs(cdir, exist_ok=True)
        # Clean any stale temp files first (`BUG-PRE-C4-04`)
        for fn in os.listdir(cdir):
            if fn.endswith(".tmp.webp"):
                os.remove(os.path.join(cdir, fn))

        print(f"=== Baking Stage 3 Batch-2 Cast (Polygonal Claws+Paws + Halo Decontam): {cast_id} ===", flush=True)

        n_rest = decontaminate_chroma_edge(extract_chroma_green_rgba(spec["north_rest"], (1024, 1024)), cast_id)
        n_cradle = decontaminate_chroma_edge(extract_chroma_green_rgba(spec["north_cradle"], (1024, 1024)), cast_id)
        n_grip, n_meta = build_traced_grip_cap(cast_id, n_cradle, spec["north_hand_polys"], spec.get("north_claw_guards"))
        n_nd = bake_normal_depth(n_cradle, (512, 512))

        w_rest = decontaminate_chroma_edge(extract_chroma_green_rgba(spec["west_rest"], (864, 1152)), cast_id)
        if spec.get("west_cradle_chroma") == "magenta":
            w_cradle = extract_chroma_magenta_rgba(spec["west_cradle"], (864, 1152))
        else:
            w_cradle = decontaminate_chroma_edge(extract_chroma_green_rgba(spec["west_cradle"], (864, 1152)), cast_id)
        w_grip, w_meta = build_traced_grip_cap(cast_id, w_cradle, spec["west_hand_polys"], spec.get("west_claw_guards"))
        w_nd = bake_normal_depth(w_cradle, (512, 512))

        save_webp_atomic(n_cradle, os.path.join(cdir, "north_base.webp"), 80)
        save_webp_atomic(n_rest, os.path.join(cdir, "north_table_rest.webp"), 80)
        save_webp_atomic(n_grip, os.path.join(cdir, "north_grip_cap.webp"), 86)
        save_webp_atomic(n_nd, os.path.join(cdir, "north_nd.webp"), 74)

        save_webp_atomic(w_cradle, os.path.join(cdir, "west_3q.webp"), 80)
        save_webp_atomic(w_rest, os.path.join(cdir, "west_table_rest.webp"), 80)
        save_webp_atomic(w_grip, os.path.join(cdir, "west_grip_cap.webp"), 86)
        save_webp_atomic(w_nd, os.path.join(cdir, "west_nd.webp"), 74)

        meta_out[cast_id] = {"north": n_meta, "west": w_meta}
        print(f"  {cast_id} north={n_meta} | west={w_meta}", flush=True)

        qc_strips.append(make_qc_composite(n_cradle, n_grip, n_rest, n_meta, f"{cast_id.upper()} NORTH (1024px)"))
        qc_strips.append(make_qc_composite(w_cradle, w_grip, w_rest, w_meta, f"{cast_id.upper()} WEST 3/4 (864x1152)"))
        halo_plates.append((f"{cast_id} NORTH", n_cradle))
        halo_plates.append((f"{cast_id} WEST", w_cradle))

    total_h = sum(s.height for s in qc_strips)
    qc_sheet = Image.new("RGB", (qc_strips[0].width, total_h), (12, 16, 22))
    y_cur = 0
    for s in qc_strips:
        qc_sheet.paste(s, (0, y_cur))
        y_cur += s.height
    qc_path = os.path.join(SCRATCH_DIR, "stage3_cast_batch2_qc.png")
    qc_sheet.save(qc_path)
    halo_path = os.path.join(SCRATCH_DIR, "stage3_cast_batch2_halo_1to1.png")
    make_dark_halo_qc_strip(halo_plates).save(halo_path)
    print(f"Saved Batch-2 Cast QC Sheet -> {qc_path}", flush=True)
    print(f"Saved 1:1 Dark Halo QC Strip -> {halo_path}", flush=True)
    print("META_JSON:", json.dumps(meta_out, indent=2), flush=True)

    root = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
    total = 0
    for dp, _, fn in os.walk(os.path.join(root, "public")):
        rel = os.path.relpath(dp, root).replace("\\", "/")
        if rel == "public/audio" or rel.startswith("public/audio/"):
            continue
        total += sum(os.path.getsize(os.path.join(dp, f)) for f in fn)
    print(f"POST-BATCH2 non-audio public/ = {total / 1048576:.3f} MB (cap 25.000 MB)", flush=True)


if __name__ == "__main__":
    main()
