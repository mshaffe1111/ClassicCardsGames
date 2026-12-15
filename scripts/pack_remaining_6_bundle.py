"""
Stage 3A Full Bundle Packer for Remaining 6 Stop-Motion Animals:
  mule (Hank), tortoise (Shelldon), magpie (Glimmer),
  monkey (Jinx), peacock (Beau), chameleon (Camille)
PLUS clean bottom-sealed re-pack of `sly_cat/actions_core_2x2.webp`.

Outputs for each of the 6:
  - expr_core_2x2.webp    (1536x1536 RGBA, scale-locked to north_base, border4MaxA == 0)
  - expr_react_2x2.webp   (1536x1536 RGBA, scale-locked to north_base, border4MaxA == 0)
  - actions_core_2x2.webp (1536x1536 RGBA, scale-locked to north_base, border4MaxA == 0)
  - west_grip_cap.webp    (768x1152  RGBA, Layer-3 hands/hooves/claws ONLY, zero shirt bleed)
  - west_3q_blink_eyes.webp (sculpted closed eyelids from each animal's own expr_core blink cell)
  - meta.json             (complete schemaVersion 3 manifest)
  - clean pixel-locked north_base.webp & north_grip_cap.webp for peacock & chameleon

Renders 3 1:1 QA proofs in scratch/:
  1. qa_stage3_west_grip_proof.png
  2. qa_stage3_west_blink_closeup.png
  3. qa_stage3_sheets_grid.png
"""
import json
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from rembg import remove, new_session

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)

SPECS = [
    {
        "dir": "mule",
        "mascotId": "mochi",
        "displayName": "Hank",
        "title": "Stubborn Mule",
        "species": "Missouri Mule",
        "badge": "Immovable",
        "homeWorldId": "kitchen_morning",
        "accentColor": "#9C6B43",
        "primaryTell": "pair_bounce",
        "expr_core_raw": None,  # Existing mule/expr_core_2x2.webp is already clean & verified!
        "expr_react_raw": "v3_mule_expr_react_2x2_raw_1797277114288.jpg",
        "actions_core_raw": "v3_mule_actions_core_2x2_raw_1797277275122.jpg",
        "replace_north_from_core": False,
        # Exact UV ellipses on 768x1152 west_3q.webp (front hoof + far hoof ONLY)
        "west_grip_ellipses": [
            {"cx": 0.545, "cy": 0.515, "rx": 0.088, "ry": 0.056, "rotDeg": 12},
            {"cx": 0.775, "cy": 0.468, "rx": 0.078, "ry": 0.052, "rotDeg": -16},
        ],
        "west_grip_uv": [0.672, 0.486],
        "west_feet_uv": [0.512, 0.964, 0.762, 0.922],
        # Eye centers (u,v,rx,ry,tiltDeg) in west_3q.webp (768x1152) and in expr_core blink cell (768x768)
        "west_eyes": [
            {"cx": 0.470, "cy": 0.206, "rx": 0.044, "ry": 0.023, "rot": 6},
            {"cx": 0.610, "cy": 0.219, "rx": 0.036, "ry": 0.020, "rot": -5},
        ],
        "blink_src_eyes": [
            {"cx": 0.462, "cy": 0.305, "rx": 0.068, "ry": 0.042},
            {"cx": 0.615, "cy": 0.320, "rx": 0.056, "ry": 0.038},
        ],
    },
    {
        "dir": "tortoise",
        "mascotId": "aldous",
        "displayName": "Shelldon",
        "title": "The Iron Rock",
        "species": "Galapagos Tortoise",
        "badge": "Cautious",
        "homeWorldId": "aquarium_slate",
        "accentColor": "#5B7542",
        "primaryTell": "glint_pulse",
        "expr_core_raw": "v3_tortoise_expr_core_2x2_raw_1797277036941.jpg",
        "expr_react_raw": "v3_tortoise_expr_react_2x2_raw_1797277115481.jpg",
        "actions_core_raw": "v3_tortoise_actions_core_2x2_raw_1797277230649.jpg",
        "replace_north_from_core": False,
        "west_grip_ellipses": [
            {"cx": 0.660, "cy": 0.452, "rx": 0.118, "ry": 0.072, "rotDeg": -10},
            {"cx": 0.858, "cy": 0.428, "rx": 0.078, "ry": 0.066, "rotDeg": 8},
        ],
        "west_grip_uv": [0.762, 0.436],
        "west_feet_uv": [0.523, 0.967, 0.822, 0.918],
        "west_eyes": [
            {"cx": 0.576, "cy": 0.156, "rx": 0.042, "ry": 0.024, "rot": 4},
            {"cx": 0.712, "cy": 0.163, "rx": 0.032, "ry": 0.022, "rot": -4},
        ],
        "blink_src_eyes": [
            {"cx": 0.428, "cy": 0.378, "rx": 0.064, "ry": 0.042},
            {"cx": 0.592, "cy": 0.382, "rx": 0.064, "ry": 0.042},
        ],
    },
    {
        "dir": "magpie",
        "mascotId": "pip",
        "displayName": "Glimmer",
        "title": "Royal-Card Hoarder",
        "species": "Eurasian Magpie",
        "badge": "Flashy",
        "homeWorldId": "velvet_club",
        "accentColor": "#2E6F8E",
        "primaryTell": "nervous_jitter",
        "expr_core_raw": "v3_magpie_expr_core_2x2_raw_1797277025932.jpg",
        "expr_react_raw": "v3_magpie_expr_react_2x2_raw_1797277138654.jpg",
        "actions_core_raw": "v3_magpie_actions_core_2x2_raw_1797277255221.jpg",
        "replace_north_from_core": False,
        "west_grip_ellipses": [
            {"cx": 0.545, "cy": 0.448, "rx": 0.112, "ry": 0.058, "rotDeg": -10},
            {"cx": 0.775, "cy": 0.432, "rx": 0.088, "ry": 0.058, "rotDeg": -12},
        ],
        "west_grip_uv": [0.662, 0.438],
        "west_feet_uv": [0.610, 0.966, 0.833, 0.930],
        "west_eyes": [
            {"cx": 0.470, "cy": 0.194, "rx": 0.038, "ry": 0.022, "rot": 4},
            {"cx": 0.580, "cy": 0.200, "rx": 0.028, "ry": 0.019, "rot": -4},
        ],
        "blink_src_eyes": [
            {"cx": 0.450, "cy": 0.308, "rx": 0.064, "ry": 0.046},
            {"cx": 0.625, "cy": 0.348, "rx": 0.058, "ry": 0.044},
        ],
    },
    {
        "dir": "monkey",
        "mascotId": "rocco",
        "displayName": "Jinx",
        "title": "Chaos Trickster",
        "species": "Capuchin Monkey",
        "badge": "Wild",
        "homeWorldId": "pullman_express",
        "accentColor": "#C46835",
        "primaryTell": "decoy_shift",
        "expr_core_raw": "v3_monkey_expr_core_2x2_raw_1797277027823.jpg",
        "expr_react_raw": "v3_monkey_expr_react_2x2_raw_1797277118451.jpg",
        "actions_core_raw": "v3_monkey_actions_core_2x2_raw_1797277264347.jpg",
        "replace_north_from_core": False,
        "west_grip_ellipses": [
            {"cx": 0.648, "cy": 0.428, "rx": 0.088, "ry": 0.056, "rotDeg": -14},
            {"cx": 0.798, "cy": 0.424, "rx": 0.072, "ry": 0.054, "rotDeg": -10},
        ],
        "west_grip_uv": [0.722, 0.424],
        "west_feet_uv": [0.665, 0.967, 0.863, 0.930],
        "west_eyes": [
            {"cx": 0.490, "cy": 0.188, "rx": 0.039, "ry": 0.023, "rot": 6},
            {"cx": 0.590, "cy": 0.194, "rx": 0.036, "ry": 0.022, "rot": -4},
        ],
        "blink_src_eyes": [
            {"cx": 0.468, "cy": 0.300, "rx": 0.068, "ry": 0.044},
            {"cx": 0.610, "cy": 0.320, "rx": 0.064, "ry": 0.042},
        ],
    },
    {
        "dir": "peacock",
        "mascotId": "peacock",
        "displayName": "Beau",
        "title": "The Vain Showboat",
        "species": "Indian Peacock",
        "badge": "Showboat",
        "homeWorldId": "velvet_club",
        "accentColor": "#1A6B8A",
        "primaryTell": "glint_pulse",
        "expr_core_raw": "v3_peacock_expr_core_2x2_raw_1797277026352.jpg",
        "expr_react_raw": "v3_peacock_expr_react_2x2_raw_1797277174810.jpg",
        "actions_core_raw": "v3_peacock_actions_core_2x2_raw_1797277256596.jpg",
        "replace_north_from_core": True,
        "north_grip_ellipses": [
            {"cx": 0.355, "cy": 0.835, "rx": 0.125, "ry": 0.075, "rotDeg": 12},
            {"cx": 0.655, "cy": 0.840, "rx": 0.125, "ry": 0.075, "rotDeg": -12},
        ],
        "west_grip_ellipses": [
            {"cx": 0.625, "cy": 0.456, "rx": 0.098, "ry": 0.056, "rotDeg": -14},
            {"cx": 0.785, "cy": 0.448, "rx": 0.074, "ry": 0.056, "rotDeg": -8},
        ],
        "west_grip_uv": [0.708, 0.448],
        "west_feet_uv": [0.656, 0.968, 0.835, 0.931],
        "west_eyes": [
            {"cx": 0.486, "cy": 0.197, "rx": 0.036, "ry": 0.020, "rot": 6},
            {"cx": 0.576, "cy": 0.197, "rx": 0.024, "ry": 0.017, "rot": -5},
        ],
        "blink_src_eyes": [
            {"cx": 0.456, "cy": 0.278, "rx": 0.062, "ry": 0.042},
            {"cx": 0.580, "cy": 0.278, "rx": 0.036, "ry": 0.036},
        ],
    },
    {
        "dir": "chameleon",
        "mascotId": "chameleon",
        "displayName": "Camille",
        "title": "The Shifty Opportunist",
        "species": "Veiled Chameleon",
        "badge": "Bluffer",
        "homeWorldId": "aquarium_slate",
        "accentColor": "#2F8B78",
        "primaryTell": "decoy_shift",
        "expr_core_raw": "v3_chameleon_expr_core_2x2_raw_1797277038415.jpg",
        "expr_react_raw": "v3_chameleon_expr_react_2x2_raw_1797277134303.jpg",
        "actions_core_raw": "v3_chameleon_actions_core_2x2_raw_1797277244010.jpg",
        "replace_north_from_core": True,
        "north_grip_ellipses": [
            {"cx": 0.355, "cy": 0.840, "rx": 0.120, "ry": 0.082, "rotDeg": 10},
            {"cx": 0.625, "cy": 0.845, "rx": 0.120, "ry": 0.082, "rotDeg": -10},
        ],
        "west_grip_ellipses": [
            {"cx": 0.585, "cy": 0.464, "rx": 0.102, "ry": 0.064, "rotDeg": -12},
            {"cx": 0.772, "cy": 0.448, "rx": 0.076, "ry": 0.060, "rotDeg": -8},
        ],
        "west_grip_uv": [0.680, 0.452],
        "west_feet_uv": [0.597, 0.966, 0.813, 0.928],
        "west_eyes": [
            {"cx": 0.474, "cy": 0.194, "rx": 0.046, "ry": 0.030, "rot": 4},
            {"cx": 0.650, "cy": 0.199, "rx": 0.030, "ry": 0.022, "rot": -4},
        ],
        "blink_src_eyes": [
            {"cx": 0.402, "cy": 0.300, "rx": 0.072, "ry": 0.062},
            {"cx": 0.650, "cy": 0.332, "rx": 0.064, "ry": 0.056},
        ],
    },
]


def sample_bg_key(arr_rgb: np.ndarray) -> np.ndarray:
    corners = np.concatenate([
        arr_rgb[:18, :18].reshape(-1, 3),
        arr_rgb[:18, -18:].reshape(-1, 3),
    ], axis=0)
    return np.median(corners, axis=0)


def neural_matte_bust(pil_img: Image.Image, sess, seal_bottom: bool = True) -> Image.Image:
    """Extract clean RGBA bust from #181A1D dark studio key with sealed waist hole fill."""
    rgb_img = pil_img.convert("RGB")
    src = np.asarray(rgb_img, dtype=np.float32)
    h, w, _ = src.shape
    bg = sample_bg_key(src)

    matted = remove(
        rgb_img,
        session=sess,
        alpha_matting=True,
        alpha_matting_foreground_threshold=238,
        alpha_matting_background_threshold=16,
        alpha_matting_erode_size=5,
    )
    alpha = np.asarray(matted, dtype=np.float32)[:, :, 3] / 255.0

    dist = np.linalg.norm(src - bg[None, None, :], axis=2)
    lum = 0.299 * src[:, :, 0] + 0.587 * src[:, :, 1] + 0.114 * src[:, :, 2]
    ml = ndimage.uniform_filter(lum, size=5)
    msq = ndimage.uniform_filter(lum * lum, size=5)
    lstd = np.sqrt(np.maximum(0.0, msq - ml * ml))

    # Strip any large trapped flat studio charcoal triangles (under arms, inside curled tails)
    flat_bg = (dist < 9.5) & (lstd < 2.2)
    fbl, nfb = ndimage.label(flat_bg)
    for fi in range(1, nfb + 1):
        fm = fbl == fi
        if int(fm.sum()) >= 140 and float(np.median(dist[fm])) < 6.8:
            alpha = np.where(fm, 0.0, alpha)

    # Keep main silhouette + nearby whiskers/feathers/straw
    fg_bin = alpha > 0.08
    lbl, nl = ndimage.label(fg_bin)
    if nl > 1:
        sizes = ndimage.sum(fg_bin, lbl, range(1, nl + 1))
        main_lbl = int(np.argmax(sizes)) + 1
        main_dil = ndimage.binary_dilation(lbl == main_lbl, iterations=16)
        keep = (lbl == main_lbl) | (fg_bin & main_dil)
        alpha = np.where(keep, alpha, 0.0)

    # Seal bottom waist span before binary_fill_holes so dark undershirts/tank-tops NEVER get eaten!
    solid = alpha > 0.45
    sealed = solid.copy()
    if seal_bottom:
        bot_cols = np.where(solid[max(0, h - 22):, :].any(axis=0))[0]
        if len(bot_cols) >= 2:
            # Seal ONLY the inner torso waist (middle 65% of bottom span) so we don't accidentally seal side elbow gaps
            c0, c1 = int(np.percentile(bot_cols, 12)), int(np.percentile(bot_cols, 88))
            sealed[-1, c0:c1 + 1] = True
            sealed[-2, c0:c1 + 1] = True
    filled = ndimage.binary_fill_holes(sealed)
    holes = filled & (~solid)
    if np.any(holes):
        hl, nh = ndimage.label(holes)
        for hi in range(1, nh + 1):
            hm = hl == hi
            area = int(hm.sum())
            med_d = float(np.median(dist[hm]))
            med_std = float(np.median(lstd[hm]))
            if (med_d > 11.5) or (med_std > 3.2 and med_d > 7.0) or (area < 120):
                alpha = np.where(hm, 1.0, alpha)

    alpha = np.where(alpha < 0.035, 0.0, alpha)

    # Dark studio spill decontamination
    semi = (alpha > 0.03) & (alpha < 0.96)
    safe_a = np.maximum(alpha, 0.16)[:, :, None]
    unmixed = np.clip((src - (1.0 - alpha[:, :, None]) * bg[None, None, :]) / safe_a, 0.0, 255.0)
    solid_core = alpha > 0.90
    if np.any(solid_core):
        _, idx_near = ndimage.distance_transform_edt(~solid_core, return_indices=True)
        nearest_rgb = src[idx_near[0], idx_near[1]]
        tip_w = np.clip((0.52 - alpha) / 0.44, 0.0, 1.0)[:, :, None]
        semi_rgb = unmixed * (1.0 - tip_w * 0.52) + nearest_rgb * (tip_w * 0.52)
    else:
        semi_rgb = unmixed
    rgb_out = np.where(semi[:, :, None], semi_rgb, src)

    # Gentle bottom waist feather if touching bottom edge
    if float(alpha[-12:, :].max()) > 0.05:
        yy = np.arange(h, dtype=np.float32)[:, None]
        t = np.clip(((h - 4) - yy) / 22.0, 0.0, 1.0)
        alpha = alpha * (t * t * (3.0 - 2.0 * t))

    alpha[:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, :4] = 0.0
    alpha[:, -4:] = 0.0

    rgba = np.dstack([
        np.clip(rgb_out, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    return Image.fromarray(rgba, mode="RGBA")


def split_2x2(img: Image.Image) -> list[Image.Image]:
    w, h = img.size
    hw, hh = w // 2, h // 2
    pad = 2
    return [
        img.crop((0, 0, hw - pad, hh - pad)),
        img.crop((hw + pad, 0, w, hh - pad)),
        img.crop((0, hh + pad, hw - pad, h)),
        img.crop((hw + pad, hh + pad, w, h)),
    ]


def measure_head_anchor(rgba: Image.Image) -> dict:
    a = np.asarray(rgba, dtype=np.uint8)[:, :, 3] > 60
    h, w = a.shape
    mid = a[:, int(w * 0.28):int(w * 0.72)]
    mys, _ = np.nonzero(mid)
    if len(mys) == 0:
        return {"top": 0.08, "cx": 0.50, "head_w": 0.42}
    top = int(mys.min())
    ya = min(h - 2, top + int(h * 0.08))
    yb = min(h - 1, top + int(h * 0.28))
    xpad = int(w * 0.12)
    hband = a[ya:max(ya + 4, yb), xpad:w - xpad]
    _, hx = np.nonzero(hband)
    if len(hx) == 0:
        cx, hw = 0.5, 0.42
    else:
        cx = (float(hx.mean()) + xpad) / float(w)
        hw = float(np.percentile(hx, 95) - np.percentile(hx, 5)) / float(w)
    return {"top": top / float(h), "cx": cx, "head_w": max(0.20, hw)}


def scale_lock_cell(cell_rgba: Image.Image, hero_anchor: dict, target: int = 768, is_expr: bool = True) -> Image.Image:
    src = cell_rgba.resize((target, target), Image.Resampling.LANCZOS)
    m = measure_head_anchor(src)
    ratio = hero_anchor["head_w"] / m["head_w"]
    if is_expr and abs(ratio - 1.0) > 0.055:
        sc = float(np.clip(ratio, 0.90, 1.14))
    elif (not is_expr) and abs(ratio - 1.0) > 0.085:
        sc = float(np.clip(ratio, 0.90, 1.15))
    else:
        sc = 1.0

    if abs(sc - 1.0) > 0.015:
        nw, nh = int(round(target * sc)), int(round(target * sc))
        src = src.resize((nw, nh), Image.Resampling.LANCZOS)
        tmp = Image.new("RGBA", (target, target), (0, 0, 0, 0))
        ox = (target - nw) // 2
        oy = int(round((hero_anchor["top"] - m["top"] * sc) * target))
        oy = max(-int(target * 0.14), min(int(target * 0.14), oy))
        tmp.alpha_composite(src, dest=(ox, oy))
        src = tmp
        m = measure_head_anchor(src)

    mx = 24 if is_expr else 32
    my = 22 if is_expr else 34
    dx = int(np.clip(round((hero_anchor["cx"] - m["cx"]) * target), -mx, mx))
    dy = int(np.clip(round((hero_anchor["top"] - m["top"]) * target), -my, my))

    out = Image.new("RGBA", (target, target), (0, 0, 0, 0))
    out.alpha_composite(src, dest=(dx, dy))
    arr = np.asarray(out, dtype=np.float32).copy()
    if float(arr[-12:, :, 3].max()) > 10.0:
        yy = np.arange(target, dtype=np.float32)[:, None]
        t = np.clip(((target - 4) - yy) / 22.0, 0.0, 1.0)
        arr[:, :, 3] *= (t * t * (3.0 - 2.0 * t))
    arr[:4, :, 3] = 0.0
    arr[-4:, :, 3] = 0.0
    arr[:, :4, 3] = 0.0
    arr[:, -4:, 3] = 0.0
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def pack_2x2_sheet(raw_path: Path, hero_anchor: dict, sess, is_expr: bool = True) -> Image.Image:
    raw = Image.open(raw_path).convert("RGB")
    quads = split_2x2(raw)
    sheet = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
    positions = [(0, 0), (768, 0), (0, 768), (768, 768)]
    for q, (px, py) in zip(quads, positions):
        matted = neural_matte_bust(q, sess, seal_bottom=True)
        locked = scale_lock_cell(matted, hero_anchor, target=768, is_expr=is_expr)
        sheet.paste(locked, (px, py))
    return sheet


def build_material_gated_grip_cap(base_rgba: Image.Image, ellipses: list[dict], char_dir: str) -> Image.Image:
    """
    Build clean opaque Layer-3 foreground paw/hoof/claw/talon cap from base_rgba.
    Uses smooth ellipses + tight per-character material gating so ZERO shirt/jacket/plastron
    bleeds over Layer-2 playing cards while keeping hands/hooves 100% solid opaque!
    """
    arr = np.asarray(base_rgba, dtype=np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn, yn = xx / float(w), yy / float(h)

    emask = np.zeros((h, w), dtype=np.float32)
    for e in ellipses:
        cx, cy = float(e["cx"]), float(e["cy"])
        rx, ry = float(e["rx"]), float(e["ry"])
        rad = math.radians(float(e.get("rotDeg", 0.0)))
        ca, sa = math.cos(rad), math.sin(rad)
        dx, dy = xn - cx, yn - cy
        u = (dx * ca + dy * sa) / max(1e-4, rx)
        v = (-dx * sa + dy * ca) / max(1e-4, ry)
        d = np.sqrt(u * u + v * v)
        # Crisp narrow feather (0.14) so semi% stays well below 18%!
        t = np.clip((1.0 - d) / 0.16, 0.0, 1.0)
        emask = np.maximum(emask, t * t * (3.0 - 2.0 * t))

    r, g, b, a_src = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Per-animal foreground hand/hoof/claw material gates (rejects shirt/jacket behind hands!)
    mat = None
    if char_dir == "mule":
        # Dark slate-brown hooves + warm chestnut wrist fur strictly inside ellipses; reject cool blue denim/charcoal shirt
        mat = (a_src > 80) & (((r - b) > 6.0) | ((lum < 92.0) & (xn > 0.49)))
    elif char_dir == "tortoise":
        # Mossy olive-green scaly hands & tan claws; reject warm orange-tan plastron (R - G > 24)
        mat = (a_src > 80) & ((r - g) < 22.0) & (g >= b + 4.0)
    elif char_dir == "magpie":
        # Iridescent dark blue-black talons strictly; reject bright cream linen shirt (lum > 115) & medium blue denim vest
        mat = (a_src > 80) & (lum < 102.0)
    elif char_dir == "monkey":
        # Warm peach-tan monkey hands/fingers; reject green/cream striped shirt and ochre jacket back
        mat = (a_src > 80) & ((r - b) > 18.0) & ((r - g) > 10.0) & (lum > 68.0)
    elif char_dir == "peacock":
        # Sapphire-teal blue feathered hands + gold signet ring; reject crimson silk shirt (R - B > 32 and G < 70)
        is_blue_hand = (b > r - 8.0) | ((g > r - 12.0) & (b > 55.0))
        is_gold_ring = (r > 135.0) & (g > 105.0) & (b < 80.0)
        mat = (a_src > 80) & (is_blue_hand | is_gold_ring)
    elif char_dir == "chameleon":
        # Vibrant teal-green scaly mitten-claws; reject beige linen shirt (R > G + 8 & lum > 115) & dull flat dark-slate tee
        is_scale = (g >= r - 6.0) & ((g - b) > -10.0) & (lum > 48.0)
        is_nail = (r > 105.0) & (g > 95.0) & (b > 75.0) & (xn > 0.56)
        mat = (a_src > 80) & (is_scale | is_nail)

    if mat is not None:
        gated = mat & (emask > 0.08)
        gated = ndimage.binary_closing(gated, iterations=3)
        gated = ndimage.binary_fill_holes(gated)
        gated = ndimage.binary_opening(gated, iterations=1)
        lbl, nl = ndimage.label(gated)
        clean = np.zeros_like(gated)
        for li in range(1, nl + 1):
            bm = lbl == li
            if int(bm.sum()) > 220:
                clean |= bm
        soft = ndimage.gaussian_filter(clean.astype(np.float32), sigma=0.85)
        final_mask = emask * np.clip(soft * 1.25, 0.0, 1.0)
    else:
        final_mask = emask

    out = arr.copy()
    out[:, :, 3] = np.clip(arr[:, :, 3] * final_mask, 0.0, 255.0)
    out[:4, :, 3] = 0.0
    out[-4:, :, 3] = 0.0
    out[:, :4, 3] = 0.0
    out[:, -4:, 3] = 0.0
    return Image.fromarray(out.astype(np.uint8), mode="RGBA")


def build_west_blink_patch(
    west_img: Image.Image,
    expr_core_sheet: Image.Image,
    west_eyes: list[dict],
    src_eyes: list[dict],
) -> tuple[Image.Image, list[float]]:
    """
    Extract authentic sculpted closed eyelids directly from expr_core_2x2 Quadrant (1,0),
    match color/luminance cleanly to the west_3q eye-surround skin/fur, and composite
    into a tight RGBA patch matching `V3_WEST_BLINK_PATCHES` [rx, ry, rw, rh]!
    """
    W, H = west_img.size  # 768 x 1152
    west_arr = np.asarray(west_img.convert("RGBA"), dtype=np.float32)

    # Quadrant (1,0) of expr_core_2x2 (1536x1536) is [768..1536, 0..768]
    blink_cell = expr_core_sheet.crop((768, 0, 1536, 768)).convert("RGBA")
    bw, bh = blink_cell.size
    blink_arr = np.asarray(blink_cell, dtype=np.float32)

    # Compute tight bounding box covering both west eyes with small margin
    pad_u, pad_v = 0.022, 0.014
    x0 = max(4, int(round(min(e["cx"] - e["rx"] - pad_u for e in west_eyes) * W)))
    x1 = min(W - 4, int(round(max(e["cx"] + e["rx"] + pad_u for e in west_eyes) * W)))
    y0 = max(4, int(round(min(e["cy"] - e["ry"] - pad_v for e in west_eyes) * H)))
    y1 = min(H - 4, int(round(max(e["cy"] + e["ry"] + pad_v for e in west_eyes) * H)))
    pw, ph = x1 - x0, y1 - y0

    patch_canvas = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))

    for we, se in zip(west_eyes, src_eyes):
        # Crop closed eyelid from blink_cell
        sx0 = max(0, int(round((se["cx"] - se["rx"]) * bw)))
        sx1 = min(bw, int(round((se["cx"] + se["rx"]) * bw)))
        sy0 = max(0, int(round((se["cy"] - se["ry"]) * bh)))
        sy1 = min(bh, int(round((se["cy"] + se["ry"]) * bh)))
        lid_crop = blink_cell.crop((sx0, sy0, sx1, sy1))

        # Target pixel size in west_3q space
        tw = max(8, int(round(we["rx"] * 2.0 * W)))
        th = max(8, int(round(we["ry"] * 2.0 * H)))
        lid_rs = lid_crop.resize((tw, th), Image.Resampling.LANCZOS)

        # Match local mean RGB to the upper brow rim right above this eye in west_3q
        # so lighting/exposure blends invisibly onto west_3q!
        lid_arr = np.asarray(lid_rs, dtype=np.float32).copy()
        wcx = int(round(we["cx"] * W))
        wcy = int(round(we["cy"] * H))
        ring_y0 = max(0, wcy - int(th * 0.72))
        ring_y1 = max(ring_y0 + 2, wcy - int(th * 0.35))
        ring_x0 = max(0, wcx - int(tw * 0.35))
        ring_x1 = min(W, wcx + int(tw * 0.35))
        ref_patch = west_arr[ring_y0:ring_y1, ring_x0:ring_x1, :3]
        src_top = lid_arr[:max(2, th // 4), max(0, tw // 5):min(tw, tw * 4 // 5), :3]
        if ref_patch.size > 0 and src_top.size > 0:
            ref_med = np.median(ref_patch.reshape(-1, 3), axis=0)
            src_med = np.maximum(15.0, np.median(src_top.reshape(-1, 3), axis=0))
            gain = np.clip(ref_med / src_med, 0.76, 1.28)
            lid_arr[:, :, :3] = np.clip(lid_arr[:, :, :3] * (0.65 * gain + 0.35), 0, 255)

        # Smooth elliptical alpha mask (solid interior over iris, silky soft rim)
        yy, xx = np.mgrid[0:th, 0:tw].astype(np.float32)
        u = (xx - tw * 0.5) / max(1.0, tw * 0.46)
        v = (yy - th * 0.5) / max(1.0, th * 0.46)
        d = np.sqrt(u * u + v * v)
        ea = np.clip((1.0 - d) / 0.36, 0.0, 1.0)
        ea = ea * ea * (3.0 - 2.0 * ea)
        lid_arr[:, :, 3] = np.clip(lid_arr[:, :, 3] * ea, 0, 255)

        lid_im = Image.fromarray(lid_arr.astype(np.uint8), mode="RGBA")
        if abs(we["rot"]) > 0.5:
            lid_im = lid_im.rotate(-we["rot"], resample=Image.Resampling.BICUBIC, expand=True)

        dx = (wcx - x0) - lid_im.width // 2
        dy = (wcy - y0) - lid_im.height // 2
        patch_canvas.alpha_composite(lid_im, dest=(dx, dy))

    rect = [
        round(x0 / float(W), 5),
        round(y0 / float(H), 5),
        round(pw / float(W), 5),
        round(ph / float(H), 5),
    ]
    return patch_canvas, rect


def repack_sly_cat_actions_clean(sess):
    """Cleanly re-pack sly_cat/actions_core_2x2.webp from original raw with bottom-waist sealed hole fill."""
    raw_path = ART_DIR / "cleo_v2_actions_core_2x2_v2_1797185914100.jpg"
    nb_path = OUT_ROOT / "sly_cat" / "north_base.webp"
    if not raw_path.exists() or not nb_path.exists():
        print("[SKIP] sly_cat raw missing")
        return None
    nb = Image.open(nb_path).convert("RGBA")
    hero_anchor = measure_head_anchor(nb)
    sheet = pack_2x2_sheet(raw_path, hero_anchor, sess, is_expr=False)
    out_path = OUT_ROOT / "sly_cat" / "actions_core_2x2.webp"
    sheet.save(out_path, "WEBP", quality=92, method=6)
    print(f"[SLY-CAT] Clean bottom-sealed re-pack of actions_core_2x2.webp ({out_path.stat().st_size // 1024}KB)")
    return sheet


def main():
    sess = new_session("isnet-general-use")

    repaired_cat = repack_sly_cat_actions_clean(sess)

    # QA canvases
    grip_qa = Image.new("RGB", (384 * 6, 576), (22, 26, 30))
    grip_draw = ImageDraw.Draw(grip_qa)

    blink_qa = Image.new("RGB", (300 * 6, 600), (20, 24, 28))
    blink_draw = ImageDraw.Draw(blink_qa)

    # Sheets overview: 7 rows (6 animals + repaired sly_cat) x 3 cols (expr_core, expr_react, actions_core) at 512px
    sheets_qa = Image.new("RGB", (512 * 3, 512 * 7), (180, 168, 146))
    sheets_draw = ImageDraw.Draw(sheets_qa)

    blink_rects_report = {}

    for idx, sp in enumerate(SPECS):
        cdir = OUT_ROOT / sp["dir"]
        cdir.mkdir(parents=True, exist_ok=True)
        print(f"\n=== PACKING {sp['dir']} ({sp['displayName']}) ===")

        # 1. Clean north_base & north_grip_cap for peacock/chameleon from fresh expr_core (0,0)
        if sp["replace_north_from_core"] and sp["expr_core_raw"]:
            raw_ec = Image.open(ART_DIR / sp["expr_core_raw"]).convert("RGB")
            q0 = split_2x2(raw_ec)[0]
            nb_matted = neural_matte_bust(q0, sess, seal_bottom=True)
            nb_1024 = nb_matted.resize((1024, 1024), Image.Resampling.LANCZOS)
            nb_1024.save(cdir / "north_base.webp", "WEBP", quality=92, method=6)
            ng_1024 = build_material_gated_grip_cap(nb_1024, sp["north_grip_ellipses"], sp["dir"])
            ng_1024.save(cdir / "north_grip_cap.webp", "WEBP", quality=92, method=6)
            print(f"  [NORTH] Replaced north_base & north_grip_cap cleanly from expr_core (0,0)")

        nb_img = Image.open(cdir / "north_base.webp").convert("RGBA")
        hero_anchor = measure_head_anchor(nb_img)

        # 2. expr_core_2x2.webp
        ec_path = cdir / "expr_core_2x2.webp"
        if sp["expr_core_raw"]:
            ec_sheet = pack_2x2_sheet(ART_DIR / sp["expr_core_raw"], hero_anchor, sess, is_expr=True)
            ec_sheet.save(ec_path, "WEBP", quality=91, method=5)
            print(f"  [EXPR_CORE] Packed {ec_path.stat().st_size // 1024}KB")
        else:
            ec_sheet = Image.open(ec_path).convert("RGBA")
            print(f"  [EXPR_CORE] Kept verified existing ({ec_path.stat().st_size // 1024}KB)")

        # 3. expr_react_2x2.webp
        er_path = cdir / "expr_react_2x2.webp"
        er_sheet = pack_2x2_sheet(ART_DIR / sp["expr_react_raw"], hero_anchor, sess, is_expr=True)
        er_sheet.save(er_path, "WEBP", quality=91, method=5)
        print(f"  [EXPR_REACT] Packed {er_path.stat().st_size // 1024}KB")

        # 4. actions_core_2x2.webp
        ac_path = cdir / "actions_core_2x2.webp"
        ac_sheet = pack_2x2_sheet(ART_DIR / sp["actions_core_raw"], hero_anchor, sess, is_expr=False)
        ac_sheet.save(ac_path, "WEBP", quality=91, method=5)
        print(f"  [ACTIONS_CORE] Packed {ac_path.stat().st_size // 1024}KB")

        # 5. west_grip_cap.webp (768x1152 Layer-3 hands/hooves/claws ONLY)
        west_img = Image.open(cdir / "west_3q.webp").convert("RGBA")
        wg_img = build_material_gated_grip_cap(west_img, sp["west_grip_ellipses"], sp["dir"])
        wg_path = cdir / "west_grip_cap.webp"
        wg_img.save(wg_path, "WEBP", quality=92, method=6)
        wga = np.asarray(wg_img)[:, :, 3]
        nz = wga > 8
        semi_pct = float(((wga > 8) & (wga < 220)).sum()) / max(1, int(nz.sum())) * 100.0
        print(f"  [WEST_GRIP] {wg_path.stat().st_size // 1024}KB, px={int(nz.sum())}, semi={semi_pct:.1f}%")

        # 6. west_3q_blink_eyes.webp (sculpted closed eyelids matched to west_3q!)
        blink_patch, blink_rect = build_west_blink_patch(
            west_img, ec_sheet, sp["west_eyes"], sp["blink_src_eyes"]
        )
        wb_path = cdir / "west_3q_blink_eyes.webp"
        blink_patch.save(wb_path, "WEBP", quality=93, method=6)
        blink_rects_report[sp["mascotId"]] = {
            "dir": sp["dir"],
            "rect": blink_rect,
            "westGripUv": sp["west_grip_uv"],
            "westFeetUv": sp["west_feet_uv"],
        }
        print(f"  [WEST_BLINK] {wb_path.stat().st_size // 1024}KB, size={blink_patch.size}, rect={blink_rect}")

        # 7. Write schema v3 meta.json
        meta = {
            "schemaVersion": 3,
            "id": sp["dir"],
            "mascotId": sp["mascotId"],
            "displayName": sp["displayName"],
            "title": sp["title"],
            "species": sp["species"],
            "badge": sp["badge"],
            "status": "game_ready",
            "homeWorldId": sp["homeWorldId"],
            "accentColor": sp["accentColor"],
            "primaryTell": sp["primaryTell"],
            "files": {
                "northBase": f"./art/characters/{sp['dir']}/north_base.webp",
                "northGripCap": f"./art/characters/{sp['dir']}/north_grip_cap.webp",
                "westSeat": f"./art/characters/{sp['dir']}/west_3q.webp",
                "westGripCap": f"./art/characters/{sp['dir']}/west_grip_cap.webp",
                "westBlinkEyes": f"./art/characters/{sp['dir']}/west_3q_blink_eyes.webp",
                "exprCoreAtlas": f"./art/characters/{sp['dir']}/expr_core_2x2.webp",
                "exprReactAtlas": f"./art/characters/{sp['dir']}/expr_react_2x2.webp",
                "actionsCoreAtlas": f"./art/characters/{sp['dir']}/actions_core_2x2.webp",
                "avatar": f"./art/characters/{sp['dir']}/avatar.webp",
            },
            "westBlinkRect": blink_rect,
            "westGripUv": sp["west_grip_uv"],
            "westFeetUv": sp["west_feet_uv"],
        }
        (cdir / "meta.json").write_text(json.dumps(meta, indent=2))

        # --- Paint QA 1: 3-Layer West Paw Sandwich Proof ---
        cx = idx * 384
        dim = west_img.copy()
        da = np.asarray(dim, dtype=np.float32).copy()
        da[:, :, :3] *= 0.45
        dim_t = Image.fromarray(da.astype(np.uint8), mode="RGBA").resize((384, 576), Image.Resampling.LANCZOS)
        grip_qa.paste(dim_t, (cx, 0), dim_t)
        gx = cx + int(sp["west_grip_uv"][0] * 384)
        gy = int(sp["west_grip_uv"][1] * 576)
        # Simulated 3-card fan slotted BEHIND Layer-3 grip cap
        for ddx, ddy in [(-24, -4), (0, -9), (24, -4)]:
            grip_draw.rectangle([gx + ddx - 24, gy + ddy - 60, gx + ddx + 24, gy + ddy + 12], fill=(190, 32, 36), outline=(255, 240, 210), width=2)
        wg_t = wg_img.resize((384, 576), Image.Resampling.LANCZOS)
        grip_qa.paste(wg_t, (cx, 0), wg_t)
        grip_draw.rectangle([cx + 4, 4, cx + 250, 26], fill=(12, 16, 20))
        grip_draw.text((cx + 10, 9), f"{sp['dir']} grip (semi={semi_pct:.1f}%)", fill=(150, 255, 190))

        # --- Paint QA 2: 2x Zoom Head Open vs. Blink Proof ---
        # Crop head box around eyes in west_3q
        hx0 = max(0, int((sp["west_eyes"][0]["cx"] - 0.22) * 768))
        hy0 = max(0, int((sp["west_eyes"][0]["cy"] - 0.14) * 1152))
        hsize = 360
        open_head = west_img.crop((hx0, hy0, min(768, hx0 + hsize), min(1152, hy0 + hsize)))
        closed_full = west_img.copy()
        bx0 = int(round(blink_rect[0] * 768))
        by0 = int(round(blink_rect[1] * 1152))
        closed_full.alpha_composite(blink_patch, dest=(bx0, by0))
        closed_head = closed_full.crop((hx0, hy0, min(768, hx0 + hsize), min(1152, hy0 + hsize)))

        bx = idx * 300
        open_rs = open_head.resize((300, 300), Image.Resampling.LANCZOS)
        closed_rs = closed_head.resize((300, 300), Image.Resampling.LANCZOS)
        blink_qa.paste(open_rs, (bx, 0), open_rs)
        blink_qa.paste(closed_rs, (bx, 300), closed_rs)
        blink_draw.rectangle([bx + 4, 4, bx + 160, 24], fill=(12, 16, 20))
        blink_draw.text((bx + 8, 8), f"{sp['dir']} OPEN", fill=(255, 240, 180))
        blink_draw.rectangle([bx + 4, 304, bx + 160, 324], fill=(12, 16, 20))
        blink_draw.text((bx + 8, 308), f"{sp['dir']} BLINK", fill=(140, 245, 255))

        # --- Paint QA 3: Sheets Overview ---
        ry = idx * 512
        for ci, (lbl_t, sh) in enumerate([("expr_core", ec_sheet), ("expr_react", er_sheet), ("actions_core", ac_sheet)]):
            t = sh.resize((512, 512), Image.Resampling.LANCZOS)
            sheets_qa.paste(t, (ci * 512, ry), t)
            sheets_draw.rectangle([ci * 512 + 4, ry + 4, ci * 512 + 210, ry + 26], fill=(14, 18, 22))
            sheets_draw.text((ci * 512 + 10, ry + 9), f"{sp['dir']} {lbl_t}", fill=(255, 240, 190))

    # Row 6 of sheets_qa: repaired sly_cat actions_core
    if repaired_cat is not None:
        t = repaired_cat.resize((512, 512), Image.Resampling.LANCZOS)
        sheets_qa.paste(t, (0, 6 * 512), t)
        sheets_draw.rectangle([4, 6 * 512 + 4, 280, 6 * 512 + 26], fill=(14, 18, 22))
        sheets_draw.text((10, 6 * 512 + 9), "sly_cat actions_core REPAIRED", fill=(140, 255, 190))

    grip_qa.save(SCRATCH / "qa_stage3_west_grip_proof.png")
    blink_qa.save(SCRATCH / "qa_stage3_west_blink_closeup.png")
    sheets_qa.save(SCRATCH / "qa_stage3_sheets_grid.png")
    (SCRATCH / "stage3_rig_calibration.json").write_text(json.dumps(blink_rects_report, indent=2))
    print("\n[STAGE 3A] ALL DONE! Saved 3 QA proofs + stage3_rig_calibration.json!")


if __name__ == "__main__":
    main()
