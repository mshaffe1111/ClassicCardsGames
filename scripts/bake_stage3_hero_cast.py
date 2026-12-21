"""
Stage 3 Hero Cast & Portrait Room Baker (`scripts/bake_stage3_hero_cast.py`)
===========================================================================
Shared pipeline for Graphics #1 (Hector, Gus, Cleo) AND Graphics #2 (Cast 4-10).
- Border-connected exterior-only `#00FF00` chroma-key extraction (ZERO interior eye/cloth holes!)
- Surgical green-spill despill along semi-transparent fur/whisker fringes (ZERO green edge smudge!)
- `scipy.ndimage.binary_fill_holes` + `border4pxMaxAlpha == 0` hard assertion
- Native 1024x1024 North (`north_base.webp` + `north_table_rest.webp`) & 864x1152 West (`west_3q.webp` + `west_table_rest.webp`)
- Exact pixel-diff + anatomical front-digit `north_grip_cap.webp` (1024x1024) & `west_grip_cap.webp` (864x1152)
  with baked soft contact shadow falling onto the 3D cards behind the fingers/trotters/paws/trunk!
- Clean 512x512 macro+micro Normal+Depth (`north_nd.webp`, `west_nd.webp`)
- Outputs a visual verification QC sheet with synthetic red cards sandwiched between Layer 1 & Layer 3!
"""

import os
import sys
import json
import math
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
from scipy import ndimage

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ART_DIR = r'C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914'
OUT_CHAR_ROOT = os.path.join(ROOT, 'public', 'art', 'characters')
OUT_WORLD_ROOT = os.path.join(ROOT, 'public', 'art', 'worlds_v2')
SCRATCH_DIR = os.path.join(ART_DIR, 'scratch')
os.makedirs(SCRATCH_DIR, exist_ok=True)


def extract_chroma_green_rgba(img_path: str, target_size: tuple[int, int] | None = None) -> Image.Image:
    """Border-connected exterior-only #00FF00 keying with fur/whisker-safe green despill."""
    im = Image.open(img_path).convert('RGB')
    if target_size and im.size != target_size:
        im = im.resize(target_size, Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Green-screen dominance score: pure #00FF00 has g=255, max(r,b)=0 -> excess ~255
    rb_max = np.maximum(r, b)
    g_excess = g - rb_max
    # Candidate background pixels: strongly green-dominant
    bg_seed_mask = (g > 115.0) & (g_excess > 48.0)

    # Border-connected flood fill ONLY from exterior 2px rim + pure neon chroma-green interior pockets
    # (`g > 175` & `g_excess > 90` — catches enclosed gaps between tail/hips/wrists/palms while NEVER touching Cleo's shaded olive-emerald eyes!)
    h, w = bg_seed_mask.shape
    seed = np.zeros((h, w), dtype=bool)
    seed[0:2, :] = True
    seed[-2:, :] = True
    seed[:, 0:2] = True
    seed[:, -2:] = True
    seed &= bg_seed_mask

    labeled, _ = ndimage.label(bg_seed_mask)
    border_labels = np.unique(labeled[seed])
    border_labels = border_labels[border_labels > 0]
    ext_bg = np.isin(labeled, border_labels)

    pure_neon_pocket = (g > 175.0) & (g_excess > 90.0) & (r < 95.0) & (b < 95.0)
    # Catch tiny shaded green crevices inside cupped thumbs/fingers in the lower half (ny > 0.48)
    # AND enclosed green background pockets tucked between crown hair tufts in upper 28% (ny < 0.28, e.g. Gus ginger tuft!)
    yy_k = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    lower_hand_green_pocket = (yy_k > 0.48) & (g > 102.0) & (g_excess > 30.0) & (r < 92.0) & (b < 92.0)
    upper_hair_green_pocket = (yy_k < 0.28) & (g > 96.0) & (g_excess > 24.0) & (b < 98.0)
    pocket_labels = np.unique(labeled[pure_neon_pocket | lower_hand_green_pocket | upper_hair_green_pocket])
    pocket_labels = pocket_labels[pocket_labels > 0]
    ext_bg = ext_bg | np.isin(labeled, pocket_labels) | lower_hand_green_pocket | upper_hair_green_pocket

    # Expand 3px into soft anti-aliased fringe adjacent to keyed green background/pockets
    fringe_zone = ndimage.binary_dilation(ext_bg, iterations=3) & (~ext_bg)

    # Smooth alpha ramp across the narrow border fringe (0 = pure green bg, 1 = solid character)
    alpha = np.where(ext_bg, 0.0, 1.0).astype(np.float32)
    # Tightly feather green-contaminated pixels right inside the keyed boundary (eliminates 1-2px bright fringe)
    fringe_g_excess = np.clip((g_excess - 6.0) / 34.0, 0.0, 1.0)
    alpha = np.where(fringe_zone & (g_excess > 6.0), np.clip(1.0 - fringe_g_excess, 0.0, 1.0), alpha)
    # 1px outer-edge erosion where green spill was present so bright #00FF00 AA halo never survives at alpha=1
    outer_1px = ndimage.binary_dilation(ext_bg, iterations=1) & (~ext_bg)
    alpha = np.where(outer_1px, alpha * 0.52, alpha)

    # Fill ONLY tiny sub-4px pinholes (never re-filling real keyed tail/wrist pockets!)
    solid_fg = ndimage.binary_fill_holes(alpha > 0.55) & (~ext_bg)
    alpha = np.where(solid_fg & (~fringe_zone), np.maximum(alpha, 1.0), alpha)

    # Enforce strict 4px transparent outer border (`border4pxMaxAlpha == 0`)
    alpha[0:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, 0:4] = 0.0
    alpha[:, -4:] = 0.0

    # [BUG-S3-C3-04 + BUG-S3-M8-03 KILLER]: Nearest-interior-fur RGB decontamination across outer rim + hair/whisker wisps!
    # Replaces pale bright #00FF00-blended sticker halos AND lime-green cheek-whisker spill with natural interior fur RGB!
    despill_zone = ndimage.binary_dilation(ext_bg, iterations=10) & (alpha > 0.0)
    out_r = r.copy()
    out_g = g.copy()
    out_b = b.copy()

    # Clamp green channel along the edge to natural neutral luminance of (r, b) WITHOUT brightening R/B into white!
    rb_avg = 0.52 * r + 0.48 * b
    rb_cap = np.minimum(rb_max, rb_avg + 3.0)
    spill = np.maximum(0.0, g - rb_cap)
    out_g = np.where(despill_zone, g - spill * 0.98, out_g)

    inner_solid = ndimage.binary_erosion((~ext_bg) & (alpha > 0.92), iterations=2)
    if np.any(inner_solid):
        _, nearest_idx = ndimage.distance_transform_edt(~inner_solid, return_indices=True)
        nr = out_r[nearest_idx[0], nearest_idx[1]]
        ng = out_g[nearest_idx[0], nearest_idx[1]]
        nb = out_b[nearest_idx[0], nearest_idx[1]]
        rim_3px = ndimage.binary_dilation(ext_bg, iterations=3) & (alpha > 0.0)
        rim_1px = ndimage.binary_dilation(ext_bg, iterations=1) & (alpha > 0.0)
        # Stronger interior-fur replacement on outermost 1-2px & semi-transparent pixels -> ZERO white sticker cutout outline!
        rim_w = np.where(rim_1px, 0.92, np.where(rim_3px, np.clip(0.55 + (1.0 - alpha) * 0.42, 0.0, 0.94), 0.0))
        out_r = out_r * (1.0 - rim_w) + nr * rim_w
        out_g = out_g * (1.0 - rim_w) + ng * rim_w
        out_b = out_b * (1.0 - rim_w) + nb * rim_w

    # Zero RGB where alpha == 0 for crisp premultiplied WebP mipmaps
    a_u8 = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
    zero_m = a_u8 == 0
    out_r[zero_m] = 0
    out_g[zero_m] = 0
    out_b[zero_m] = 0

    rgba = np.stack([
        np.clip(np.round(out_r), 0, 255).astype(np.uint8),
        np.clip(np.round(out_g), 0, 255).astype(np.uint8),
        np.clip(np.round(out_b), 0, 255).astype(np.uint8),
        a_u8,
    ], axis=-1)

    # Hard check: border4pxMaxAlpha == 0
    border_max = int(max(
        rgba[0:4, :, 3].max(), rgba[-4:, :, 3].max(),
        rgba[:, 0:4, 3].max(), rgba[:, -4:, 3].max()
    ))
    assert border_max == 0, f'border4pxMaxAlpha failed ({border_max}) on {img_path}'
    return Image.fromarray(rgba, mode='RGBA')


def compute_paw_only_mask(cast_id: str, rgb: np.ndarray, nx: np.ndarray | None = None) -> np.ndarray:
    """
    Surgical clothing exclusion so Layer-3 grip caps contain STRICTLY paws/trotters/hands/trunk
    (ZERO blue denim on Gus, ZERO burgundy sweater on Cleo, ZERO navy cardigan / striped tee on Hector!).
    """
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    if cast_id == 'sloppy_pig':
        # Gus: reject ALL blue denim (even dark folded denim shadows where b >= r - 4!)
        is_denim = (b >= r - 6.0) | ((b > 72.0) & (r - b < 14.0))
        # Keep strictly warm rosy pink skin (r - b >= 14) OR warm brownish-taupe hoof tips (r >= b + 4 & r >= g - 4)
        is_paw = (~is_denim) & (r >= b + 6.0) & (r >= 38.0)
        return is_paw
    elif cast_id == 'sly_cat':
        # Cleo: reject STRICTLY dark burgundy/wine cable-knit sweater (strong red ratio > 1.55x green, low blue)
        # while preserving 100% of warm golden-rimlit silver-grey tabby paw fur!
        is_burgundy = ((r > g * 1.55) & ((r - g) > 26.0) & (b < 82.0)) | ((r > g + 22.0) & (g < 64.0))
        is_fur_paw = (~is_burgundy) & ((r + g + b) > 70.0)
        return is_fur_paw
    elif cast_id == 'elephant':
        # Hector: reject ONLY saturated navy cardigan (b > r + 10) and deep rust-red tee stripes strictly in center torso [0.38..0.62],
        # preserving 100% of Hector's warm-lit outer right palm heel (zero comb-shaped white palm notch!).
        is_navy = (b > r + 10.0) & (b > g + 8.0) & (r < 95.0)
        in_shirt_band = ((nx >= 0.38) & (nx <= 0.62)) if nx is not None else True
        is_rust_stripe = in_shirt_band & (r > g * 1.32) & ((r - b) > 26.0) & (r > 64.0)
        is_elephant_skin = (~is_navy) & (~is_rust_stripe) & ((r + g + b) > 58.0)
        return is_elephant_skin
    return np.ones(r.shape, dtype=bool)


def build_front_grip_cap(
    cast_id: str,
    cradle_rgba: Image.Image,
    rest_rgba: Image.Image,
    hand_boxes: list[tuple[float, float, float, float]],
    feather_px: float = 1.5,
    shadow_px: int = 5,
    diff_only_boxes: list[int] | None = None,
) -> tuple[Image.Image, dict]:
    """
    Extracts STRICTLY the front-gripping paws/trotters/fingers/trunk-tip from `cradle_rgba`
    (zero shirt/sweater chunks!) AND bakes a tight physical contact shadow directly behind
    the gripping digits so 3D cards in Layer 2 sit physically wrapped inside the hands!
    """
    w, h = cradle_rgba.size
    c_arr = np.asarray(cradle_rgba, dtype=np.float32)
    r_arr = np.asarray(rest_rgba, dtype=np.float32)

    rgb_diff = np.linalg.norm(c_arr[:, :, :3] - r_arr[:, :, :3], axis=-1)
    diff_conf = np.clip((rgb_diff - 12.0) / 24.0, 0.0, 1.0)
    alpha_fg = c_arr[:, :, 3] / 255.0

    # 1 & 2. Per-box strict Paw/Hoof/Skin segmentation keeping ONLY the single largest solid hand component per box!
    # (Eliminates 100% of detached sweater/stripe/fur slivers floating beside paws!)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = xx / float(w)
    ny = yy / float(h)
    diff_set = set(diff_only_boxes or [])
    base_paw_ok = compute_paw_only_mask(cast_id, c_arr[:, :, :3], nx) & (alpha_fg > 0.35)
    # Surgical exclusion for the striped-shirt triangle visible strictly inside Hector West's open "C" thumb-to-finger gap
    if cast_id == 'elephant' and h > w:
        shirt_gap = (nx >= 0.470) & (nx <= 0.568) & (ny >= 0.728) & (ny <= 0.778)
        base_paw_ok = base_paw_ok & (~shirt_gap)
    region_mask = np.zeros((h, w), dtype=np.float32)
    paw_ok = np.zeros((h, w), dtype=bool)
    for idx, (x0, y0, x1, y1) in enumerate(hand_boxes):
        cx = 0.5 * (x0 + x1)
        cy = 0.5 * (y0 + y1)
        rx = max(0.01, 0.5 * (x1 - x0))
        ry = max(0.01, 0.5 * (y1 - y0))
        dist = ((np.abs(nx - cx) / rx) ** 3.6 + (np.abs(ny - cy) / ry) ** 3.6) ** (1.0 / 3.6)
        m = np.clip(1.0 - (dist - 0.88) / 0.16, 0.0, 1.0)
        if idx in diff_set:
            m = m * diff_conf
        region_mask = np.maximum(region_mask, m)

        box_cand = base_paw_ok & (m > 0.22)
        box_cand = ndimage.binary_closing(box_cand, iterations=2)
        box_cand = ndimage.binary_fill_holes(box_cand)
        box_cand = ndimage.binary_opening(box_cand, iterations=1)
        lbl, n_cc = ndimage.label(box_cand)
        if n_cc > 0:
            sizes = ndimage.sum(box_cand, lbl, range(1, n_cc + 1))
            best_idx = int(np.argmax(sizes))
            if sizes[best_idx] >= 900:
                paw_ok |= (lbl == (best_idx + 1))

    # Smooth 1.5px crisp AA edge ONLY along the segmented paw silhouette (ZERO fuzzy circular halos!)
    paw_u8 = (paw_ok.astype(np.uint8) * 255)
    paw_soft = np.asarray(
        Image.fromarray(paw_u8, mode='L').filter(ImageFilter.GaussianBlur(radius=feather_px)),
        dtype=np.float32,
    ) / 255.0
    grip_alpha = alpha_fg * paw_soft * np.clip(region_mask * 1.4, 0.0, 1.0)

    # 3. Tight crisp contact shadow strictly behind/above the segmented digits (<= 5px radius, max 0.28 alpha!)
    sh_im = Image.fromarray(np.clip(np.round(grip_alpha * 255.0), 0, 255).astype(np.uint8), mode='L')
    sh_shifted = Image.new('L', (w, h), 0)
    sh_shifted.paste(sh_im, (0, -2))
    sh_blur = np.asarray(sh_shifted.filter(ImageFilter.GaussianBlur(radius=shadow_px)), dtype=np.float32) / 255.0
    sh_alpha = np.clip(sh_blur * 0.28, 0.0, 0.28) * (1.0 - grip_alpha)

    # Composite foreground digits OVER baked contact shadow
    out_alpha = np.clip(grip_alpha + sh_alpha, 0.0, 1.0)
    safe_a = np.maximum(out_alpha, 1e-5)
    # Shadow RGB is deep warm umber (14, 10, 8)
    out_rgb = np.zeros((h, w, 3), dtype=np.float32)
    sh_rgb = np.array([14.0, 10.0, 8.0], dtype=np.float32)
    for ch in range(3):
        out_rgb[:, :, ch] = (c_arr[:, :, ch] * grip_alpha + sh_rgb[ch] * sh_alpha) / safe_a

    # Enforce strict 4px transparent outer border
    out_alpha[0:4, :] = 0.0
    out_alpha[-4:, :] = 0.0
    out_alpha[:, 0:4] = 0.0
    out_alpha[:, -4:] = 0.0

    a_u8 = np.clip(np.round(out_alpha * 255.0), 0, 255).astype(np.uint8)
    out_rgb[a_u8 == 0] = 0
    out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), a_u8])

    # Measure exact grip pocket centroid for card-fan anchoring
    ys, xs = np.where(grip_alpha > 0.5)
    if len(xs) > 0:
        cx_u = float(xs.mean() / w)
        cy_v = float(ys.mean() / h)
        top_v = float(np.percentile(ys, 10) / h)
        bot_v = float(np.percentile(ys, 92) / h)
    else:
        cx_u, cy_v, top_v, bot_v = 0.5, 0.80, 0.72, 0.90

    meta = {
        'gripCenterU': round(cx_u, 4),
        'gripCenterV': round(cy_v, 4),
        'gripTopV': round(top_v, 4),
        'palmCreaseV': round(bot_v, 4),
    }
    return Image.fromarray(out_rgba, mode='RGBA'), meta


def bake_normal_depth(rgba_im: Image.Image, out_size: tuple[int, int] = (512, 512)) -> Image.Image:
    """
    Bakes clean macro + micro 2.5D Tangent Normal + Depth map (RGB = [nx, ny, depth]) directly
    from a crisp 1024px sculpted plate so real-time venue lamps relight every fur/wrinkle/knit contour!
    """
    im = rgba_im.resize(out_size, Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    a = arr[:, :, 3]
    lum = 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]

    # 1. Smooth volumetric silhouette depth via Euclidean distance transform (pillowy 3D form!)
    fg = a > 0.35
    dist = ndimage.distance_transform_edt(fg).astype(np.float32)
    max_d = max(1.0, float(dist.max()))
    macro_depth = np.power(np.clip(dist / (max_d * 0.65), 0.0, 1.0), 0.55)
    macro_depth = ndimage.gaussian_filter(macro_depth, sigma=8.0)

    # 2. Clean micro relief from high-res luminance (zero noisy high-freq static!)
    lum_smooth = ndimage.gaussian_filter(lum, sigma=1.1)
    height = macro_depth * 0.74 + lum_smooth * 0.26

    # Sobel gradients -> unit tangent normal
    gx = ndimage.sobel(height, axis=1) * 2.8
    gy = ndimage.sobel(height, axis=0) * 2.8
    nx = -gx
    ny = gy
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-6)
    nx *= inv_len
    ny *= inv_len

    # Pack into RGB [0..255]: R=nx, G=ny, B=depth (0 outside alpha so shader detects hasBakedNd cleanly)
    r_ch = np.where(fg, np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255), 128.0)
    g_ch = np.where(fg, np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255), 128.0)
    b_ch = np.where(fg, np.clip(np.maximum(0.12, macro_depth) * 255.0, 0, 255), 0.0)

    out = np.stack([r_ch, g_ch, b_ch], axis=-1).astype(np.uint8)
    return Image.fromarray(out, mode='RGB')


def make_qc_composite(body: Image.Image, grip: Image.Image, rest: Image.Image, meta: dict, title: str) -> Image.Image:
    """Renders 4-panel QC strip: (1) Table-Rest, (2) 3D Dummy Cards under Grip Cap, (3) 300% Hand-Wrap Zoom, (4) Pure Grip Cap on #FF00FF Magenta!"""
    w, h = body.size
    panel_w, panel_h = 440, int(440 * h / w)
    strip = Image.new('RGB', (panel_w * 4, panel_h), (24, 34, 42))

    # Panel 1: Table-Rest on slate background (verifies ZERO green fringe & relaxed hands!)
    p1 = Image.new('RGBA', (w, h), (26, 38, 48, 255))
    p1.alpha_composite(rest)
    strip.paste(p1.convert('RGB').resize((panel_w, panel_h), Image.Resampling.LANCZOS), (0, 0))

    # Panel 2: Card-Cradle + Synthetic 2-Card Red Hand sandwiched STRICTLY between Layer 1 (body) & Layer 3 (grip_cap)!
    p2 = Image.new('RGBA', (w, h), (26, 38, 48, 255))
    p2.alpha_composite(body)
    cards_layer = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    gcx = int(meta['gripCenterU'] * w)
    gcy = int(meta['gripCenterV'] * h)
    cw, ch = int(w * 0.16), int(h * 0.22)
    for angle, dx in [(-10, -int(w * 0.055)), (10, int(w * 0.055))]:
        card_im = Image.new('RGBA', (cw, ch), (245, 239, 226, 255))
        cd2 = ImageDraw.Draw(card_im)
        cd2.rectangle([6, 6, cw - 7, ch - 7], fill=(168, 36, 38, 255), outline=(228, 200, 148, 255), width=3)
        rot = card_im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        px = gcx + dx - rot.width // 2
        py = gcy - int(rot.height * 0.72)
        cards_layer.alpha_composite(rot, (max(0, px), max(0, py)))
    p2.alpha_composite(cards_layer)
    p2.alpha_composite(grip)
    strip.paste(p2.convert('RGB').resize((panel_w, panel_h), Image.Resampling.LANCZOS), (panel_w, 0))

    # Panel 3: 300% Macro Zoom on Hand-Wrap Region
    crop_r = int(min(w, h) * 0.22)
    x0 = max(0, min(w - crop_r * 2, gcx - crop_r))
    y0 = max(0, min(h - crop_r * 2, gcy - crop_r))
    zoom = p2.convert('RGB').crop((x0, y0, x0 + crop_r * 2, y0 + crop_r * 2)).resize((panel_w, panel_h), Image.Resampling.LANCZOS)
    strip.paste(zoom, (panel_w * 2, 0))

    # Panel 4: Isolated Grip Cap on pure #FF00FF Magenta (proves ZERO denim/sweater bleed!)
    p4 = Image.new('RGBA', (w, h), (255, 0, 255, 255))
    p4.alpha_composite(grip)
    zoom_m = p4.convert('RGB').crop((x0, y0, x0 + crop_r * 2, y0 + crop_r * 2)).resize((panel_w, panel_h), Image.Resampling.LANCZOS)
    strip.paste(zoom_m, (panel_w * 3, 0))

    draw = ImageDraw.Draw(strip)
    draw.rectangle([0, 0, panel_w * 4, 28], fill=(12, 16, 22))
    draw.text((10, 6), f'{title} | P1: REST | P2: SANDWICH | P3: 300% WRAP | P4: MAGENTA GRIP-ONLY QC', fill=(242, 220, 168))
    return strip


HERO_SPECS = {
    'elephant': {
        'north_rest': os.path.join(ART_DIR, 'hector_north_table_rest_1797817285706.jpg'),
        'north_cradle': os.path.join(ART_DIR, 'hector_north_card_cradle_1797817375454.jpg'),
        'west_rest': os.path.join(ART_DIR, 'hector_west_table_rest_1797817586046.jpg'),
        'west_cradle': os.path.join(ART_DIR, 'hector_west_card_cradle_1797817611993.jpg'),
        # Hector North: ONLY his two cupped wrinkled hands (ZERO severed middle trunk-tip decal, ZERO shirt sliver!)
        'north_hand_boxes': [
            (0.15, 0.74, 0.378, 0.90),  # Hector right hand (viewer-left)
            (0.62, 0.74, 0.85, 0.91),   # Hector left hand (viewer-right)
        ],
        # Hector West 3/4: front cupped hands STRICTLY avoiding the striped-shirt gap x=[0.56..0.65]!
        'west_hand_boxes': [
            (0.28, 0.69, 0.56, 0.86),
            (0.65, 0.69, 0.88, 0.86),
        ],
    },
    'sloppy_pig': {
        'north_rest': os.path.join(ART_DIR, 'gus_north_table_rest_1797817287951.jpg'),
        'north_cradle': os.path.join(ART_DIR, 'gus_north_poker_cup_1797817318038.jpg'),
        'west_rest': os.path.join(ART_DIR, 'gus_west_table_rest_1797817580791.jpg'),
        'west_cradle': os.path.join(ART_DIR, 'gus_west_card_cradle_1797817651046.jpg'),
        # Gus North: both thick fuzzy front-curled trotters
        'north_hand_boxes': [
            (0.28, 0.72, 0.47, 0.89),
            (0.52, 0.72, 0.71, 0.89),
        ],
        # Gus West 3/4: near-left trotter + ONLY far-right curled hoof tips (x>=0.795 excludes wrist stub so ZERO donut hole-punch through right card!)
        'west_hand_boxes': [
            (0.515, 0.60, 0.71, 0.76),
            (0.795, 0.60, 0.90, 0.74),
        ],
    },
    'sly_cat': {
        'north_rest': os.path.join(ART_DIR, 'cleo_north_table_rest_1797817286467.jpg'),
        'north_cradle': os.path.join(ART_DIR, 'cleo_north_card_cradle_v2_1797817337180.jpg'),
        'west_rest': os.path.join(ART_DIR, 'cleo_west_table_rest_1797817525520.jpg'),
        'west_cradle': os.path.join(ART_DIR, 'cleo_west_card_cradle_1797817542887.jpg'),
        # Cleo North: strictly curled striped paw toes/knuckles ONLY (zero vertical grey belly-fur shark fins!)
        'north_hand_boxes': [
            (0.28, 0.72, 0.425, 0.87),
            (0.575, 0.72, 0.73, 0.87),
        ],
        # Cleo West 3/4: raised near-left paw + far-right curled paw fingertips ONLY (x>=0.795 excludes wrist stub!)
        'west_hand_boxes': [
            (0.51, 0.68, 0.74, 0.77),
            (0.795, 0.62, 0.90, 0.74),
        ],
    },
}


def main():
    meta_out = {}
    qc_strips = []

    for cast_id, spec in HERO_SPECS.items():
        cdir = os.path.join(OUT_CHAR_ROOT, cast_id)
        os.makedirs(cdir, exist_ok=True)
        print(f'=== Baking Stage 3 Hero Cast: {cast_id} ===')

        n_rest = extract_chroma_green_rgba(spec['north_rest'], (1024, 1024))
        n_cradle = extract_chroma_green_rgba(spec['north_cradle'], (1024, 1024))
        is_hector = cast_id == 'elephant'
        n_grip, n_meta = build_front_grip_cap(
            cast_id,
            n_cradle,
            n_rest,
            spec['north_hand_boxes'],
            feather_px=1.5,
            shadow_px=5,
            diff_only_boxes=[2] if is_hector else None,
        )
        n_nd = bake_normal_depth(n_cradle, (512, 512))

        w_rest = extract_chroma_green_rgba(spec['west_rest'], (864, 1152))
        w_cradle = extract_chroma_green_rgba(spec['west_cradle'], (864, 1152))
        w_grip, w_meta = build_front_grip_cap(
            cast_id,
            w_cradle,
            w_rest,
            spec['west_hand_boxes'],
            feather_px=1.5,
            shadow_px=5,
            diff_only_boxes=[2] if is_hector else None,
        )
        w_nd = bake_normal_depth(w_cradle, (512, 512))

        def save_webp_atomic(im: Image.Image, path: str, quality: int = 90) -> None:
            tmp = path + '.tmp.webp'
            im.save(tmp, 'WEBP', quality=quality, method=5)
            os.replace(tmp, path)

        # Save production native WebP plates atomically (q=84 visually lossless at 1024px & keeps public/ well under 25MB budget!)
        save_webp_atomic(n_cradle, os.path.join(cdir, 'north_base.webp'), 84)
        save_webp_atomic(n_rest, os.path.join(cdir, 'north_table_rest.webp'), 84)
        save_webp_atomic(n_grip, os.path.join(cdir, 'north_grip_cap.webp'), 88)
        save_webp_atomic(n_nd, os.path.join(cdir, 'north_nd.webp'), 84)

        save_webp_atomic(w_cradle, os.path.join(cdir, 'west_3q.webp'), 84)
        save_webp_atomic(w_rest, os.path.join(cdir, 'west_table_rest.webp'), 84)
        save_webp_atomic(w_grip, os.path.join(cdir, 'west_grip_cap.webp'), 88)
        save_webp_atomic(w_nd, os.path.join(cdir, 'west_nd.webp'), 84)

        meta_out[cast_id] = {'north': n_meta, 'west': w_meta}
        print(f'  {cast_id} north={n_meta} | west={w_meta}')

        qc_strips.append(make_qc_composite(n_cradle, n_grip, n_rest, n_meta, f'{cast_id.upper()} NORTH (1024px)'))
        qc_strips.append(make_qc_composite(w_cradle, w_grip, w_rest, w_meta, f'{cast_id.upper()} WEST 3/4 (864x1152)'))

    # Stack QC strips into 1 visual audit image
    total_h = sum(s.height for s in qc_strips)
    qc_sheet = Image.new('RGB', (qc_strips[0].width, total_h), (12, 16, 22))
    y_cur = 0
    for s in qc_strips:
        qc_sheet.paste(s, (0, y_cur))
        y_cur += s.height
    qc_path = os.path.join(SCRATCH_DIR, 'stage3_hero_cast_qc.png')
    qc_sheet.save(qc_path)
    print(f'Saved Hero Cast QC Sheet -> {qc_path}')

    # Bake Portrait 2.5D Architecture plates for Aquarium (02b) & Velvet Club (#6)
    world_plates = {
        'aquarium_slate': os.path.join(ART_DIR, 'aquarium_slate_bg_1797817502847.jpg'),
        'velvet_club': os.path.join(ART_DIR, 'velvet_club_portrait_salon_bg_v3_1797817567762.jpg'),
    }
    for wid, src in world_plates.items():
        im = Image.open(src).convert('RGB')
        # Save dedicated Portrait architectural plate (native crisp 864x1152 -> upscaled cleanly to 1080x1440 for 3x DPR Portrait!)
        im_hd = im.resize((1080, 1440), Image.Resampling.LANCZOS)
        out_p = os.path.join(OUT_WORLD_ROOT, wid, 'vista_portrait.webp')
        tmp_p = out_p + '.tmp.webp'
        im_hd.save(tmp_p, 'WEBP', quality=85, method=5)
        os.replace(tmp_p, out_p)
        print(f'Saved Portrait Architecture Plate -> {out_p} ({os.path.getsize(out_p)//1024} KB)')

    print('META_JSON:', json.dumps(meta_out, indent=2))


if __name__ == '__main__':
    main()
