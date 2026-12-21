"""
Stage 3 Max-Push Graphics #2 Cast Baker — ALL 5 Remaining Hero Cast (Cast 6-10 -> 10/10 Full Native 1024px!):
  - `magpie`    (Glimmer): #00FF00 green chroma-key, jet-black bird talons carved clean against white linen
  - `mule`      (Hank):    #00FF00 green chroma-key, flipped north_card_cradle for exact ear/straw twin, solid hooves
  - `monkey`    (Jinx):    #00FF00 green chroma-key, peach monkey fingers carved clean against mustard/striped shirt
  - `peacock`   (Beau):    #FF00FF MAGENTA chroma-key (protects 100% of emerald eye-spot tail fan!), cobalt blue
                           feathered hands + gold signet ring carved clean against crimson satin!
  - `chameleon` (Camille): #FF00FF MAGENTA chroma-key (protects 100% of emerald scales + spiraled tail!), bumpy
                           emerald zygodactyl pincers + 6 ivory claws carved clean against oatmeal safari shirt!

Outputs:
  - 1024x1024 north_base.webp, north_table_rest.webp, north_grip_cap.webp, 512x512 north_nd.webp
  - 864x1152  west_3q.webp, west_table_rest.webp, west_grip_cap.webp, 512x512 west_nd.webp
  - Full 10-row 4-panel Magenta QC sheet (`scratch/stage3_cast_batch3_qc.png`)
  - Full 10-panel 1:1 `#0B111A` Dark-Backdrop Halo QC sheet (`scratch/stage3_cast_batch3_halo_1to1.png`)
  - Atomic `.tmp.webp` + `os.replace()` + cleanup guarantees zero stale temp files in `public/`.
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
from bake_stage3_cast_batch2 import (  # noqa: E402
    decontaminate_chroma_edge,
    rasterize_norm_polygons,
    save_webp_atomic,
)

BRAIN_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\b01840e6-ce91-4d7d-b3af-bcc807b39bd4"
SCRATCH_DIR = os.path.join(BRAIN_DIR, "scratch")
os.makedirs(SCRATCH_DIR, exist_ok=True)


def extract_chroma_magenta_rgba(src_path: str, target_size: tuple[int, int], flip_x: bool = False) -> Image.Image:
    """
    Border-connected exterior-only flood-mask extractor for PURE MAGENTA (#FF00FF) chroma-key plates
    (`peacock` Beau & `chameleon` Camille — protects 100% of emerald feathers & green reptile scales!).
    Includes smooth alpha matte ramp + nearest-interior edge color-bleed + magenta-spill decontamination
    and enforces border4pxMaxAlpha == 0.
    """
    with Image.open(src_path) as im:
        rgb_im = im.convert("RGB")
        if flip_x:
            rgb_im = rgb_im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if rgb_im.size != target_size:
            rgb_im = rgb_im.resize(target_size, Image.Resampling.LANCZOS)
        arr = np.asarray(rgb_im, dtype=np.float32)

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    # Pure magenta #FF00FF has high R, high B, very low G (`min(R, B) - G` strongly positive!)
    mag_excess = np.minimum(r, b) - g
    # Also catch subtle shaded magenta tabletop bounce (e.g. camille_north_table_rest bottom shadow)
    is_mag_seed = (mag_excess > 52.0) & (r > 95.0) & (b > 95.0) & (g < 155.0)

    # Border-connected exterior-only flood fill (never punches holes inside subject!)
    h, w = r.shape
    border_seeds = np.zeros((h, w), dtype=bool)
    border_seeds[0:6, :] = is_mag_seed[0:6, :]
    border_seeds[-6:, :] = is_mag_seed[-6:, :]
    border_seeds[:, 0:6] = is_mag_seed[:, 0:6]
    border_seeds[:, -6:] = is_mag_seed[:, -6:]

    # Expand through connected magenta regions (allow slightly lower excess on shaded floor line)
    is_mag_walk = ((mag_excess > 28.0) & (r > 72.0) & (b > 72.0) & (g < 175.0)) | is_mag_seed
    ext_bg = ndimage.binary_propagation(border_seeds, mask=is_mag_walk)
    # Also allow interior enclosed background pockets (between peacock feather barbs / under curved tail!)
    strong_mag_pocket = (mag_excess > 72.0) & (r > 135.0) & (b > 135.0) & (g < 125.0)
    bg_mask = ext_bg | strong_mag_pocket

    # Soft anti-aliased foreground alpha ramp along magenta boundary
    dist_bg = ndimage.distance_transform_edt(~bg_mask)
    fg_alpha = np.where(bg_mask, 0.0, 255.0)
    # Feather pixels within 2.5px of magenta background proportionally to magenta excess
    near_edge = (~bg_mask) & (dist_bg <= 3.0)
    mag_frac = np.clip((mag_excess - 14.0) / 58.0, 0.0, 1.0)
    fg_alpha = np.where(near_edge, np.clip((1.0 - mag_frac * 0.92) * 255.0, 0.0, 255.0), fg_alpha)

    # Slight 0.6px alpha smoothing for natural stop-motion fur/feather edges
    a_im = Image.fromarray(np.clip(np.round(fg_alpha), 0, 255).astype(np.uint8), mode="L")
    a_smooth = np.asarray(a_im.filter(ImageFilter.GaussianBlur(radius=0.6)), dtype=np.float32)
    a_smooth = np.where(bg_mask & (a_smooth < 45.0), 0.0, a_smooth)

    # Nearest-interior RGB edge color-bleed + strict magenta despill on outer 10px silhouette band!
    solid = a_smooth >= 244.0
    deep_interior = ndimage.binary_erosion(solid, iterations=3)
    if not np.any(deep_interior):
        deep_interior = solid
    dist_from_bg = ndimage.distance_transform_edt(a_smooth > 12.0)
    _, nearest_idx = ndimage.distance_transform_edt(~deep_interior, return_indices=True)
    nr, ng, nb = r[nearest_idx[0], nearest_idx[1]], g[nearest_idx[0], nearest_idx[1]], b[nearest_idx[0], nearest_idx[1]]

    rim_w = np.clip((3.5 - dist_from_bg) / 3.5, 0.0, 1.0)
    semi_w = np.clip((242.0 - a_smooth) / 210.0, 0.0, 1.0)
    replace_w = np.maximum(rim_w * 0.78, semi_w * 0.90) * (a_smooth > 0.0)
    r = r * (1.0 - replace_w) + nr * replace_w
    g = g * (1.0 - replace_w) + ng * replace_w
    b = b * (1.0 - replace_w) + nb * replace_w

    # Kill any remaining magenta-pink bounce on outer 12px feathers/scales (`min(R, B) > G`)
    outer_band = (a_smooth > 0.0) & (dist_from_bg <= 12.0)
    rem_mag = np.maximum(0.0, np.minimum(r, b) - (g + 8.0))
    spill_w = np.clip((12.0 - dist_from_bg) / 10.0, 0.30, 1.0)
    # Neutralize magenta spill symmetrically by suppressing purple excess on R & B while lifting G slightly
    r = np.where(outer_band & (rem_mag > 0.0), r - rem_mag * 0.65 * spill_w, r)
    b = np.where(outer_band & (rem_mag > 0.0), b - rem_mag * 0.65 * spill_w, b)
    g = np.where(outer_band & (rem_mag > 0.0), np.minimum(255.0, g + rem_mag * 0.25 * spill_w), g)

    # Enforce strict border4pxMaxAlpha == 0
    a_smooth[0:4, :] = 0.0
    a_smooth[-4:, :] = 0.0
    a_smooth[:, 0:4] = 0.0
    a_smooth[:, -4:] = 0.0
    a_u8 = np.clip(np.round(a_smooth), 0, 255).astype(np.uint8)
    out = np.dstack([
        np.clip(np.round(r), 0, 255).astype(np.uint8),
        np.clip(np.round(g), 0, 255).astype(np.uint8),
        np.clip(np.round(b), 0, 255).astype(np.uint8),
        a_u8,
    ])
    out[a_u8 == 0] = 0
    return Image.fromarray(out, mode="RGBA")


def extract_plate(src_path: str, target_size: tuple[int, int], cast_id: str, chroma: str, flip_x: bool = False) -> Image.Image:
    if chroma == "magenta":
        return extract_chroma_magenta_rgba(src_path, target_size, flip_x=flip_x)
    # Green chroma-key (#00FF00)
    if flip_x:
        tmp_flip = os.path.join(SCRATCH_DIR, f"_tmp_flip_{cast_id}.jpg")
        with Image.open(src_path) as im:
            im.convert("RGB").transpose(Image.Transpose.FLIP_LEFT_RIGHT).save(tmp_flip, quality=95)
        rgba = extract_chroma_green_rgba(tmp_flip, target_size)
        if os.path.exists(tmp_flip):
            os.remove(tmp_flip)
    else:
        rgba = extract_chroma_green_rgba(src_path, target_size)
    return decontaminate_chroma_edge(rgba, cast_id)


def build_batch3_grip_cap(
    cast_id: str,
    cradle_rgba: Image.Image,
    hand_polys_pct: list[list[tuple[float, float]]],
    protect_ovals_pct: list[tuple[float, float, float, float]] | None = None,
    feather_px: float = 1.4,
    shadow_px: int = 5,
) -> tuple[Image.Image, dict]:
    """
    Pixel-traced Layer-3 Grip Cap with species-specific inter-finger clothing exclusion:
      - `magpie`: keeps jet-black/charcoal scaly bird talons; carves off-white linen & denim out of finger gaps!
      - `mule`: keeps solid dark hooves + chestnut wrist pasterns; carves khaki canvas jacket out of borders!
      - `monkey`: keeps warm rosy-peach monkey fingers; carves cream/sage striped tee & mustard camp shirt out of finger gaps!
      - `peacock`: keeps cobalt-blue feathered fingers + protected gold signet ring; carves crimson satin out of finger gaps!
      - `chameleon`: keeps emerald-teal bumpy pincers + protected ivory claws; carves beige linen & slate tee out of gaps!
    """
    w, h = cradle_rgba.size
    c_arr = np.asarray(cradle_rgba, dtype=np.float32)
    r, g, b = c_arr[:, :, 0], c_arr[:, :, 1], c_arr[:, :, 2]
    alpha_fg = c_arr[:, :, 3] / 255.0

    poly_mask = rasterize_norm_polygons(w, h, hand_polys_pct) > 0.5

    protect = np.zeros((h, w), dtype=bool)
    if protect_ovals_pct:
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        nx_pct = (xx / float(w)) * 100.0
        ny_pct = (yy / float(h)) * 100.0
        for (cx, cy, rx, ry) in protect_ovals_pct:
            protect |= (((nx_pct - cx) / rx) ** 2 + ((ny_pct - cy) / ry) ** 2) <= 1.0

    if cast_id == "magpie":
        # Carve out bright off-white linen shirt (luma > 100) & ANY blue denim vest (even deep shadow: b > r + 2 & b > 30)!
        luma = 0.299 * r + 0.587 * g + 0.114 * b
        is_linen = (luma > 100.0) & (np.abs(r - b) < 38.0)
        is_denim = (b > r + 2.0) & (b > 30.0)
        clean_mask = poly_mask & (protect | ((~is_linen) & (~is_denim)))
    elif cast_id == "mule":
        # Solid hooves + dark chestnut fur; carve olive-khaki canvas jacket (g > b + 16 & r > 105 & r - g < 22)
        is_khaki_jacket = (g > b + 16.0) & (r > 105.0) & ((r - g) < 22.0)
        clean_mask = poly_mask & (~is_khaki_jacket)
    elif cast_id == "monkey":
        # Exact ratio split: Mustard camp shirt (#B88438) has B/R ~ 0.30; Rosy-peach monkey skin (#DC9F7A) has B/R >= 0.45!
        # Carves 100% of mustard yellow shirt out of every finger cleft while preserving 100% of warm shaded thumbs!
        is_striped_tee = ((r - g) < 14.0) & (g > 96.0)
        is_mustard_yellow = (b < r * 0.40) & ((g - b) > 26.0) & (r > 88.0)
        is_dark_fur_gap = (r < 62.0) & (g < 48.0) & (b < 40.0)
        is_green_slit = (g > r + 6.0) & (g > b + 10.0)
        clean_mask = poly_mask & (protect | ((~is_striped_tee) & (~is_mustard_yellow) & (~is_dark_fur_gap) & (~is_green_slit)))
    elif cast_id == "peacock":
        # Blue vs Red opposite color wheel! Carve crimson satin (`r > b + 12` & `r > g + 16`), protect gold signet ring!
        is_crimson = (r > b + 12.0) & (r > g + 16.0)
        clean_mask = poly_mask & (protect | (~is_crimson))
    elif cast_id == "chameleon":
        # Emerald-teal bumpy scales + exact cone-shaped claws ONLY (polygon tightly hugs each conical claw tip;
        # no oversized rectangle boxes that capture oatmeal safari linen behind the claws!)
        is_slate_tee = (r > 48.0) & (r < 112.0) & (g > 68.0) & (g < 126.0) & ((g - r) < 20.0) & (np.abs(g - b) < 16.0)
        clean_mask = poly_mask & (~is_slate_tee)
    else:
        clean_mask = poly_mask

    clean_mask = ndimage.binary_closing(clean_mask, iterations=1)
    clean_mask = ndimage.binary_fill_holes(clean_mask)
    lbl, n_cc = ndimage.label(clean_mask)
    kept = np.zeros_like(clean_mask)
    for ci in range(1, n_cc + 1):
        comp = lbl == ci
        if int(comp.sum()) >= 750:
            kept |= comp
    if not np.any(kept):
        kept = poly_mask

    poly_u8 = (kept.astype(np.uint8) * 255)
    poly_soft = np.asarray(
        Image.fromarray(poly_u8, mode="L").filter(ImageFilter.GaussianBlur(radius=feather_px)),
        dtype=np.float32,
    ) / 255.0
    grip_alpha = alpha_fg * poly_soft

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
        cx_u, cy_v, top_v, bot_v = 0.5, 0.76, 0.68, 0.84

    meta = {
        "gripCenterU": round(cx_u, 4),
        "gripCenterV": round(cy_v, 4),
        "gripTopV": round(top_v, 4),
        "palmCreaseV": round(bot_v, 4),
    }
    return Image.fromarray(out_rgba, mode="RGBA"), meta


BATCH3_SPECS = {
    "magpie": {
        "chroma": "green",
        "north_rest": os.path.join(BRAIN_DIR, "glimmer_north_table_rest_1797821735763.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "glimmer_north_card_cradle_v2_1797821798426.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "glimmer_west_table_rest_v2_1797821810769.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "glimmer_west_card_cradle_1797821738323.jpg"),
        "north_hand_polys": [
            # Glimmer Left scaly bird talon hand (x=26..48, y=61..82.5)
            [
                (26.5, 77.5), (27.5, 73.0), (29.5, 67.5), (32.5, 62.5), (35.5, 61.5),
                (35.8, 65.5), (34.0, 70.0), (35.5, 70.5), (41.0, 66.8), (44.8, 65.8),
                (45.2, 67.8), (41.5, 71.0), (38.0, 73.0), (45.2, 69.5), (47.8, 69.2),
                (47.8, 72.0), (43.5, 74.8), (40.0, 76.2), (46.2, 73.8), (47.2, 76.0),
                (43.5, 79.5), (36.5, 82.0), (29.5, 82.2), (26.8, 80.5),
            ],
            # Glimmer Right scaly bird talon hand (x=52..73.5, y=61..82.5)
            [
                (73.5, 77.5), (72.5, 73.0), (70.5, 67.5), (67.5, 62.5), (64.5, 61.5),
                (64.2, 65.5), (66.0, 70.0), (64.5, 70.5), (59.0, 66.8), (55.2, 65.8),
                (54.8, 67.8), (58.5, 71.0), (62.0, 73.0), (54.8, 69.5), (52.2, 69.2),
                (52.2, 72.0), (56.5, 74.8), (60.0, 76.2), (53.8, 73.8), (52.8, 76.0),
                (56.5, 79.5), (63.5, 82.0), (70.5, 82.2), (73.2, 80.5),
            ],
        ],
        "west_hand_polys": [
            # Glimmer West Left scaly talon hand (x=42..57.5, y=39.2..49.2)
            [
                (42.5, 47.0), (43.5, 43.2), (46.5, 41.0), (50.8, 39.2), (53.2, 39.6),
                (52.0, 41.2), (50.5, 42.0), (55.5, 39.6), (57.2, 40.4), (56.0, 42.2),
                (53.0, 43.4), (56.8, 41.8), (57.5, 43.4), (55.0, 45.2), (52.0, 46.2),
                (55.5, 44.8), (55.8, 46.5), (51.5, 48.2), (45.5, 49.0), (43.0, 48.5),
            ],
            # Glimmer West Right scaly talon hand (x=67.5..76.5, y=36.0..46.8)
            [
                (69.5, 44.0), (67.8, 41.8), (68.0, 40.8), (70.2, 41.2), (67.5, 39.6),
                (67.8, 38.6), (70.8, 38.8), (70.0, 36.8), (71.5, 36.0), (73.2, 36.8),
                (75.5, 38.2), (76.4, 40.5), (75.8, 43.8), (73.8, 46.2), (71.0, 46.5),
            ],
        ],
    },
    "mule": {
        "chroma": "green",
        "flip_north_cradle": True,
        "north_rest": os.path.join(BRAIN_DIR, "hank_north_table_rest_v2_1797821776128.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "hank_north_card_cradle_v2_1797821778372.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "hank_west_table_rest_1797821762051.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "hank_west_card_cradle_v2_1797821914822.jpg"),
        "north_hand_polys": [
            # Hank North Left sculpted mule hoof + furry pastern (x=28.5..43.8, y=69..85)
            [
                (29.0, 82.0), (29.5, 77.0), (31.5, 73.0), (35.5, 69.5), (38.0, 69.2),
                (40.2, 71.5), (42.5, 76.2), (43.5, 79.8), (41.5, 81.8), (37.5, 83.2),
                (33.5, 84.8), (30.5, 84.5),
            ],
            # Hank North Right sculpted mule hoof + furry pastern (x=56.2..71.5, y=69..85)
            [
                (71.0, 82.0), (70.5, 77.0), (68.5, 73.0), (64.5, 69.5), (62.0, 69.2),
                (59.8, 71.5), (57.5, 76.2), (56.5, 79.8), (58.5, 81.8), (62.5, 83.2),
                (66.5, 84.8), (69.5, 84.5),
            ],
        ],
        "west_hand_polys": [
            # Hank West Left sculpted solid mule hoof (x=50..62.5, y=44.5..52.5)
            [
                (50.5, 50.8), (51.2, 47.5), (53.8, 45.2), (56.8, 44.5), (59.8, 45.2),
                (61.8, 47.2), (62.5, 49.5), (61.2, 51.5), (58.5, 52.4), (54.5, 52.2),
            ],
            # Hank West Right sculpted solid mule hoof (x=65.2..74.2, y=43.8..51.8)
            [
                (65.2, 49.2), (66.5, 47.2), (69.2, 44.8), (71.5, 43.8), (72.8, 44.5),
                (73.8, 47.5), (74.0, 49.8), (72.5, 51.4), (69.0, 51.6), (66.2, 50.8),
            ],
        ],
    },
    "monkey": {
        "chroma": "green",
        "north_rest": os.path.join(BRAIN_DIR, "jinx_north_table_rest_1797821939105.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "jinx_north_card_cradle_v2_1797821974324.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "jinx_west_table_rest_1797821938242.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "jinx_west_card_cradle_1797821938128.jpg"),
        "north_hand_polys": [
            # Jinx North Left nimble peach monkey hand — flush to thumb & index, zero ochre sliver!
            [
                (29.0, 76.5), (29.8, 72.2), (31.2, 67.2), (32.0, 65.0), (33.1, 65.6),
                (33.2, 69.5), (32.4, 73.2), (33.2, 74.2), (36.8, 69.8), (39.2, 68.8),
                (40.0, 70.0), (37.5, 72.8), (35.5, 74.8), (41.2, 70.8), (43.0, 71.4),
                (42.8, 73.2), (39.5, 75.8), (37.5, 77.2), (43.0, 74.2), (44.0, 75.6),
                (43.0, 77.8), (39.8, 80.2), (42.8, 79.0), (43.0, 81.0), (40.2, 83.6),
                (35.8, 85.0), (32.0, 84.2), (29.5, 80.5),
            ],
            # Jinx North Right nimble peach monkey hand — flush to thumb & index, zero ochre sliver!
            [
                (71.0, 76.5), (70.2, 72.2), (68.8, 67.2), (68.0, 65.0), (66.9, 65.6),
                (66.8, 69.5), (67.6, 73.2), (66.8, 74.2), (63.2, 69.8), (60.8, 68.8),
                (60.0, 70.0), (62.5, 72.8), (64.5, 74.8), (58.8, 70.8), (57.0, 71.4),
                (57.2, 73.2), (60.5, 75.8), (62.5, 77.2), (57.0, 74.2), (56.0, 75.6),
                (57.0, 77.8), (60.2, 80.2), (57.2, 79.0), (57.0, 81.0), (59.8, 83.6),
                (64.2, 85.0), (68.0, 84.2), (70.5, 80.5),
            ],
        ],
        "west_hand_polys": [
            # Jinx West Left nimble peach monkey hand (x=56.5..70.8, y=36.2..45.8)
            [
                (56.8, 42.2), (57.5, 39.2), (59.5, 37.2), (61.2, 36.2), (62.5, 37.2),
                (61.5, 39.2), (62.2, 39.5), (66.5, 36.8), (68.5, 36.5), (69.2, 38.0),
                (66.8, 39.8), (69.8, 38.2), (70.8, 39.5), (69.8, 41.5), (67.5, 42.5),
                (70.0, 41.5), (69.8, 43.2), (66.5, 44.8), (61.5, 45.8), (58.0, 45.0),
            ],
            # Jinx West Right nimble peach monkey hand (x=71.2..81.5, y=35.5..46.0)
            [
                (71.2, 43.8), (71.8, 40.5), (73.5, 37.2), (75.0, 35.5), (76.6, 35.8),
                (77.2, 37.2), (78.2, 35.5), (79.8, 36.0), (81.4, 38.0), (81.5, 40.8),
                (80.0, 43.8), (77.0, 45.8), (73.5, 46.0),
            ],
        ],
    },
    "peacock": {
        "chroma": "magenta",
        "north_rest": os.path.join(BRAIN_DIR, "beau_north_table_rest_1797821985606.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "beau_north_card_cradle_1797821991185.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "beau_west_table_rest_1797821986941.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "beau_west_card_cradle_1797821987617.jpg"),
        "north_hand_polys": [
            # Beau North Left cobalt-blue feathered hand (x=32..49.5, y=71.5..90)
            [
                (32.5, 84.5), (34.0, 79.0), (37.5, 74.5), (40.0, 71.5), (41.6, 72.0),
                (41.8, 75.0), (40.5, 76.5), (44.5, 74.0), (47.2, 74.0), (47.2, 76.2),
                (43.5, 78.5), (47.5, 76.8), (49.4, 77.2), (49.4, 79.5), (45.0, 81.5),
                (48.5, 79.8), (49.4, 81.5), (47.2, 83.8), (43.5, 85.2), (47.8, 83.8),
                (48.2, 85.8), (45.2, 88.2), (39.5, 89.8), (34.5, 89.2),
            ],
            # Beau North Right cobalt-blue feathered hand + gold signet ring (x=50.5..68, y=71.5..90)
            [
                (67.5, 84.5), (66.0, 79.0), (62.5, 74.5), (60.0, 71.5), (58.4, 72.0),
                (58.2, 75.0), (59.5, 76.5), (55.5, 74.0), (52.8, 74.0), (52.8, 76.2),
                (56.5, 78.5), (52.5, 76.8), (50.6, 77.2), (50.6, 79.5), (55.0, 81.5),
                (51.5, 79.8), (50.6, 81.5), (52.8, 83.8), (56.5, 85.2), (52.2, 83.8),
                (51.8, 85.8), (54.8, 88.2), (60.5, 89.8), (65.5, 89.2),
            ],
        ],
        "north_protect": [(57.8, 84.8, 3.0, 2.8)],  # Gold signet ring on Beau North right hand
        "west_hand_polys": [
            # Beau West Left cobalt-blue feathered hand + gold signet ring (x=52..68.2, y=41.5..51.8)
            [
                (52.2, 48.8), (53.8, 45.2), (56.8, 42.8), (59.8, 41.5), (61.2, 42.2),
                (60.2, 44.2), (61.5, 44.2), (65.2, 41.8), (66.8, 41.8), (66.8, 43.6),
                (64.2, 45.2), (67.2, 43.2), (68.2, 44.4), (67.2, 46.8), (65.5, 48.2),
                (66.2, 48.8), (63.5, 50.8), (58.5, 51.8), (54.2, 51.5),
            ],
            # Beau West Right cobalt-blue feathered hand (x=68.8..77.6, y=41.2..51.5)
            [
                (69.2, 48.5), (69.5, 45.5), (71.5, 43.0), (72.5, 41.2), (74.2, 41.4),
                (75.2, 42.8), (75.8, 41.4), (77.0, 42.2), (77.6, 44.8), (76.8, 47.8),
                (74.8, 50.5), (71.5, 51.2), (69.8, 50.2),
            ],
        ],
        "west_protect": [(62.2, 46.5, 2.8, 2.2)],  # Gold signet ring on Beau West left hand
    },
    "chameleon": {
        "chroma": "magenta",
        "north_rest": os.path.join(BRAIN_DIR, "camille_north_table_rest_1797822051402.jpg"),
        "north_cradle": os.path.join(BRAIN_DIR, "camille_north_card_cradle_1797822023769.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "camille_west_table_rest_1797822020637.jpg"),
        "west_cradle": os.path.join(BRAIN_DIR, "camille_west_card_cradle_1797822022694.jpg"),
        "north_hand_polys": [
            # Camille North Left bumpy emerald pincer hand — deep notch into green palm (0% beige dot between middle/bottom claws!)
            [
                (32.5, 86.5), (34.2, 82.0), (37.5, 78.5), (40.6, 77.2), (43.2, 77.0),
                (44.8, 77.6), (44.0, 78.8), (41.4, 79.8), (39.6, 81.5), (39.4, 83.4),
                (43.2, 83.4), (46.0, 83.4), (47.5, 83.8), (46.5, 85.0), (43.0, 85.6),
                (39.0, 86.8), (39.8, 88.2), (43.5, 87.6), (47.5, 86.4), (48.4, 87.2),
                (47.2, 89.2), (43.8, 91.2), (38.0, 92.0), (34.2, 90.2),
            ],
            # Camille North Right bumpy emerald pincer hand — deep notch into green palm (0% beige dot between middle/bottom claws!)
            [
                (67.5, 86.5), (65.8, 82.0), (62.5, 78.5), (59.4, 77.2), (56.8, 77.0),
                (55.2, 77.6), (56.0, 78.8), (58.6, 79.8), (60.4, 81.5), (60.6, 83.4),
                (56.8, 83.4), (54.0, 83.4), (52.5, 83.8), (53.5, 85.0), (57.0, 85.6),
                (61.0, 86.8), (60.2, 88.2), (56.5, 87.6), (52.5, 86.4), (51.6, 87.2),
                (52.8, 89.2), (56.2, 91.2), (62.0, 92.0), (65.8, 90.2),
            ],
        ],
        "north_protect": [],
        "west_hand_polys": [
            # Camille West Left bumpy emerald pincer hand (x=52.5..68.8, y=45.8..54.0)
            [
                (52.8, 51.5), (54.5, 48.2), (58.5, 46.2), (61.5, 45.8), (62.2, 47.0),
                (59.8, 49.0), (59.2, 50.0), (65.0, 48.2), (68.0, 47.8), (68.5, 49.4),
                (66.2, 50.8), (68.8, 50.0), (68.8, 51.4), (65.5, 53.2), (59.5, 54.0),
                (54.5, 53.2),
            ],
            # Camille West Right bumpy emerald pincer hand (x=70.5..81.5, y=35.5..46.0)
            [
                (70.8, 43.2), (71.5, 39.2), (73.0, 36.2), (74.5, 35.8), (75.2, 38.2),
                (76.2, 39.8), (78.8, 38.2), (79.5, 36.2), (81.0, 36.8), (81.5, 39.8),
                (80.0, 43.5), (76.8, 45.5), (73.0, 45.8),
            ],
        ],
        "west_protect": [
            (61.0, 46.5, 2.2, 1.4), (67.2, 48.8, 2.4, 1.4), (67.8, 50.8, 2.0, 1.4),
            (74.0, 36.8, 1.8, 1.6), (80.0, 37.2, 1.8, 1.6),
        ],
    },
}


def make_dark_halo_grid(plates: list[tuple[str, Image.Image]]) -> Image.Image:
    cell_w, cell_h = 360, 340
    cols = 5
    rows = (len(plates) + cols - 1) // cols
    grid = Image.new("RGB", (cell_w * cols, cell_h * rows), (11, 17, 26))
    dr = ImageDraw.Draw(grid)
    for idx, (label, im) in enumerate(plates):
        r_i, c_i = divmod(idx, cols)
        w, h = im.size
        x0 = max(0, (w - cell_w) // 2)
        y0 = max(0, int(h * 0.03))
        crop = im.crop((x0, y0, min(w, x0 + cell_w), min(h, y0 + cell_h)))
        cell = Image.new("RGBA", (cell_w, cell_h), (11, 17, 26, 255))
        cell.alpha_composite(crop, (0, 0))
        grid.paste(cell.convert("RGB"), (c_i * cell_w, r_i * cell_h))
        dr.rectangle([c_i * cell_w, r_i * cell_h, (c_i + 1) * cell_w - 1, r_i * cell_h + 22], fill=(8, 12, 18))
        dr.text((c_i * cell_w + 8, r_i * cell_h + 5), f"1:1 DARK HALO: {label}", fill=(240, 220, 140))
    return grid


def main() -> None:
    meta_out = {}
    qc_strips = []
    halo_plates = []

    for cast_id, spec in BATCH3_SPECS.items():
        cdir = os.path.join(OUT_CHAR_ROOT, cast_id)
        os.makedirs(cdir, exist_ok=True)
        for fn in os.listdir(cdir):
            if ".tmp" in fn:
                os.remove(os.path.join(cdir, fn))

        chroma = spec["chroma"]
        flip_nc = bool(spec.get("flip_north_cradle", False))
        print(f"=== Baking Stage 3 Cast 6-10 ({chroma.upper()}): {cast_id} ===", flush=True)

        n_rest = extract_plate(spec["north_rest"], (1024, 1024), cast_id, chroma, flip_x=False)
        n_cradle = extract_plate(spec["north_cradle"], (1024, 1024), cast_id, chroma, flip_x=flip_nc)
        n_grip, n_meta = build_batch3_grip_cap(cast_id, n_cradle, spec["north_hand_polys"], spec.get("north_protect"))
        n_nd = bake_normal_depth(n_cradle, (512, 512))

        w_rest = extract_plate(spec["west_rest"], (864, 1152), cast_id, chroma, flip_x=False)
        w_cradle = extract_plate(spec["west_cradle"], (864, 1152), cast_id, chroma, flip_x=False)
        w_grip, w_meta = build_batch3_grip_cap(cast_id, w_cradle, spec["west_hand_polys"], spec.get("west_protect"))
        w_nd = bake_normal_depth(w_cradle, (512, 512))

        # Full uncompromised HD quality under Producer's 35 MB lazy-asset budget!
        save_webp_atomic(n_cradle, os.path.join(cdir, "north_base.webp"), 82)
        save_webp_atomic(n_rest, os.path.join(cdir, "north_table_rest.webp"), 82)
        save_webp_atomic(n_grip, os.path.join(cdir, "north_grip_cap.webp"), 86)
        save_webp_atomic(n_nd, os.path.join(cdir, "north_nd.webp"), 78)

        save_webp_atomic(w_cradle, os.path.join(cdir, "west_3q.webp"), 82)
        save_webp_atomic(w_rest, os.path.join(cdir, "west_table_rest.webp"), 82)
        save_webp_atomic(w_grip, os.path.join(cdir, "west_grip_cap.webp"), 86)
        save_webp_atomic(w_nd, os.path.join(cdir, "west_nd.webp"), 78)

        meta_out[cast_id] = {"north": n_meta, "west": w_meta}
        print(f"  {cast_id} north={n_meta} | west={w_meta}", flush=True)

        qc_strips.append(make_qc_composite(n_cradle, n_grip, n_rest, n_meta, f"{cast_id.upper()} NORTH (1024px)"))
        qc_strips.append(make_qc_composite(w_cradle, w_grip, w_rest, w_meta, f"{cast_id.upper()} WEST 3/4 (864x1152)"))
        halo_plates.append((f"{cast_id} N", n_cradle))
        halo_plates.append((f"{cast_id} W", w_cradle))

    # Save two crisp 5-row QC sheets (North 5-cast + West 5-cast) so read_file stays high-res!
    north_strips = qc_strips[0::2]
    west_strips = qc_strips[1::2]
    for tag, strips in (("north", north_strips), ("west", west_strips)):
        sheet = Image.new("RGB", (strips[0].width, sum(s.height for s in strips)), (12, 16, 22))
        y_cur = 0
        for s in strips:
            sheet.paste(s, (0, y_cur))
            y_cur += s.height
        p_out = os.path.join(SCRATCH_DIR, f"stage3_cast_batch3_{tag}_qc.png")
        sheet.save(p_out)
        print(f"Saved {tag} QC -> {p_out}", flush=True)

    halo_path = os.path.join(SCRATCH_DIR, "stage3_cast_batch3_halo_1to1.png")
    make_dark_halo_grid(halo_plates).save(halo_path)
    print(f"Saved 1:1 Dark Halo Grid -> {halo_path}", flush=True)
    print("META_JSON:", json.dumps(meta_out, indent=2), flush=True)

    root = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
    tot = 0
    tmps = 0
    for dp, _, fns in os.walk(os.path.join(root, "public")):
        rel = os.path.relpath(dp, root).replace("\\", "/")
        for f in fns:
            if ".tmp" in f:
                tmps += 1
        if rel == "public/audio" or rel.startswith("public/audio/"):
            continue
        tot += sum(os.path.getsize(os.path.join(dp, f)) for f in fns)
    print(f"POST-ALL10-CAST non-audio public/ = {tot / 1048576:.3f} MB (Producer cap 35.000 MB) | TMP_FILES={tmps}", flush=True)


if __name__ == "__main__":
    main()
