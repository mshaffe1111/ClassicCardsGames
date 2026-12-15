"""
Packs our V3 True-Perspective Sunlit Park Bench assets under public/art/worlds_v2/park_bench/:
  - overlook_full.webp       (1600x900 golden-hour European lagoon overlook — flat level horizon, ZERO fishbowl!)
  - park_living_atlas.webp   (2048x1024 single-draw-call RGBA atlas: overhanging willow canopy, level-waterline
                              white mute swan, level-waterline mallard drake, oblique water-lily cluster,
                              golden pollen mote, and golden-amber monarch butterfly!)
  - Keeps cedar_planks_albedo/normal.webp and flagstone_albedo/normal.webp cleanly in place!
"""

from __future__ import annotations
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ART = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT = ROOT / "public" / "art" / "worlds_v2" / "park_bench"


def latest(prefix: str) -> Path:
    matches = sorted(ART.glob(f"{prefix}*.jpg"), key=lambda p: p.stat().st_mtime)
    if not matches:
        raise FileNotFoundError(f"Missing {prefix}*.jpg in {ART}")
    return matches[-1]


def matte_exterior_dark_key(
    im_rgb: Image.Image,
    key_rgb: np.ndarray,
    bg_dist_thresh: float = 24.0,
    soft_band: float = 20.0,
    fill_holes: bool = True,
    pad: int = 8,
) -> Image.Image:
    """Exterior-connected dark-key flood matte with binary_fill_holes (zero interior holes, zero dark fringe!)."""
    arr = np.asarray(im_rgb.convert("RGB"), dtype=np.float32)
    diff = np.sqrt(np.sum((arr - key_rgb[None, None, :]) ** 2, axis=-1))

    bg_cand = diff < bg_dist_thresh
    labeled, _ = ndimage.label(bg_cand)
    border_labels = set()
    border_labels.update(np.unique(labeled[0, :]).tolist())
    border_labels.update(np.unique(labeled[-1, :]).tolist())
    border_labels.update(np.unique(labeled[:, 0]).tolist())
    border_labels.update(np.unique(labeled[:, -1]).tolist())
    border_labels.discard(0)

    ext_bg = np.isin(labeled, list(border_labels))
    fg_mask = ~ext_bg
    if fill_holes:
        fg_mask = ndimage.binary_fill_holes(fg_mask)

    dist_from_bg = ndimage.distance_transform_edt(fg_mask)
    edge_zone = (dist_from_bg > 0) & (dist_from_bg <= 3.8)
    soft_alpha = np.clip((diff - bg_dist_thresh * 0.72) / soft_band, 0.0, 1.0)
    alpha = np.where(fg_mask, 1.0, 0.0)
    alpha = np.where(edge_zone, np.minimum(1.0, np.maximum(soft_alpha, (dist_from_bg - 0.7) / 2.8)), alpha)
    alpha = ndimage.gaussian_filter(alpha, sigma=0.45)
    alpha = np.where(ext_bg & (alpha < 0.14), 0.0, alpha)

    rgb = arr.copy()
    fringe = (alpha > 0.02) & (alpha < 0.96)
    a_safe = np.maximum(alpha, 0.18)
    for c in range(3):
        decontam = (arr[..., c] - (1.0 - alpha) * key_rgb[c]) / a_safe
        rgb[..., c] = np.where(fringe, np.clip(decontam, 0.0, 255.0), arr[..., c])

    rgba = np.dstack([rgb, np.clip(alpha * 255.0, 0, 255)]).astype(np.uint8)
    out = Image.fromarray(rgba, "RGBA")
    bbox = out.getbbox()
    if bbox:
        out = out.crop((
            max(0, bbox[0] - pad),
            max(0, bbox[1] - pad),
            min(out.width, bbox[2] + pad),
            min(out.height, bbox[3] + pad),
        ))
    return out


def matte_canopy_flood_key(im_rgb: Image.Image) -> Image.Image:
    """Lacy backlit weeping-willow & oak canopy matte (zero interior shadow holes, zero hard rectangles)."""
    arr = np.asarray(im_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    key = np.median(arr[int(h * 0.72):int(h * 0.92), int(w * 0.30):int(w * 0.70)], axis=(0, 1))
    diff = np.sqrt(np.sum((arr - key[None, None, :]) ** 2, axis=-1))

    cool_neutral = ((arr[..., 1] - arr[..., 2]) < 7.5) & ((arr[..., 0] - arr[..., 2]) < 7.5)
    sky_cand = (diff < 24.0) & cool_neutral

    labeled, _ = ndimage.label(sky_cand)
    sizes = np.bincount(labeled.ravel())
    sizes[0] = 0
    ext_sky = (sizes >= 18)[labeled]

    fg_mask = ~ext_sky
    dist_in = ndimage.distance_transform_edt(fg_mask)
    edge_band = (dist_in > 0) & (dist_in <= 3.0)
    soft_a = np.clip((diff - 12.0) / 24.0, 0.0, 1.0)
    alpha = np.where(fg_mask, 1.0, 0.0)
    alpha = np.where(edge_band, np.maximum(soft_a, np.clip((dist_in - 0.4) / 2.4, 0.0, 1.0)), alpha)
    alpha[int(h * 0.67):, :] = 0.0

    edge = np.clip(alpha * (1.0 - alpha) * 4.0, 0.0, 1.0)[..., None]
    rgb = np.clip(arr + edge * np.array([26.0, 32.0, 8.0], dtype=np.float32), 0, 255)
    crop_h = int(h * 0.64)
    rgba = np.dstack([rgb[:crop_h], np.clip(alpha[:crop_h] * 255.0, 0, 255)]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def make_pollen_mote_sprite(size: int = 128) -> Image.Image:
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    cx = (size - 1) * 0.5
    r = np.sqrt((x - cx) ** 2 + (y - cx) ** 2) / (size * 0.46)
    core = np.clip(1.0 - r, 0.0, 1.0)
    alpha = np.power(core, 2.2)
    rgb = np.zeros((size, size, 3), dtype=np.float32)
    rgb[..., 0] = 255.0
    rgb[..., 1] = 244.0 - 22.0 * np.clip(r, 0, 1)
    rgb[..., 2] = 196.0 - 70.0 * np.clip(r, 0, 1)
    rgba = np.dstack([rgb, np.clip(alpha * 255.0, 0, 255)]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def make_butterfly_sprite(size: int = 128) -> Image.Image:
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = size // 2, size // 2
    for s in (-1, 1):
        fore_outer = [
            (cx + s * 3, cy - 6),
            (cx + s * 22, cy - 38),
            (cx + s * 50, cy - 30),
            (cx + s * 52, cy - 10),
            (cx + s * 34, cy + 6),
            (cx + s * 4, cy + 4),
        ]
        hind_outer = [
            (cx + s * 3, cy + 2),
            (cx + s * 34, cy + 6),
            (cx + s * 30, cy + 30),
            (cx + s * 14, cy + 40),
            (cx + s * 4, cy + 22),
        ]
        d.polygon(fore_outer, fill=(84, 48, 22, 245))
        d.polygon(hind_outer, fill=(84, 48, 22, 238))
        fore_inner = [
            (cx + s * 5, cy - 5),
            (cx + s * 22, cy - 32),
            (cx + s * 43, cy - 25),
            (cx + s * 44, cy - 12),
            (cx + s * 30, cy + 2),
            (cx + s * 6, cy + 1),
        ]
        hind_inner = [
            (cx + s * 5, cy + 4),
            (cx + s * 28, cy + 8),
            (cx + s * 25, cy + 25),
            (cx + s * 14, cy + 33),
            (cx + s * 6, cy + 19),
        ]
        d.polygon(fore_inner, fill=(252, 186, 62, 250))
        d.polygon(hind_inner, fill=(248, 206, 96, 246))
        d.ellipse((cx + s * 36 - 4, cy - 22 - 3, cx + s * 36 + 4, cy - 22 + 3), fill=(255, 244, 210, 240))
    d.ellipse((cx - 3, cy - 15, cx + 3, cy + 22), fill=(52, 34, 18, 255))
    return im.filter(ImageFilter.GaussianBlur(radius=0.7))


def pack_into_slot(atlas: Image.Image, img: Image.Image, box: tuple[int, int, int, int]) -> dict:
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    resized = img.copy()
    resized.thumbnail((bw, bh), Image.Resampling.LANCZOS)
    px = x0 + (bw - resized.width) // 2
    py = y0 + (bh - resized.height) // 2
    atlas.paste(resized, (px, py), resized)
    aw, ah = atlas.size
    u0 = (px + 1.0) / aw
    u1 = (px + resized.width - 1.0) / aw
    v_top = 1.0 - (py + 1.0) / ah
    v_bot = 1.0 - (py + resized.height - 1.0) / ah
    return {
        "px": [px, py, resized.width, resized.height],
        "uv": [round(u0, 6), round(v_bot, 6), round(u1, 6), round(v_top, 6)],
        "aspect": round(resized.width / max(1, resized.height), 4),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)

    # 1. True-Perspective European Park Overlook (full 16:9 horizon-true composition!)
    overlook = Image.open(latest("park_v3_overlook_raw")).convert("RGB")
    overlook_1600 = overlook.resize((1600, 900), Image.Resampling.LANCZOS)
    overlook_1600.save(OUT / "overlook_full.webp", "WEBP", quality=91, method=4)

    # Remove superseded V2 distorted vista/reflection files if present
    for old_name in ("vista_panoramic.webp", "vista_reflection.webp"):
        old_p = OUT / old_name
        if old_p.exists():
            old_p.unlink()

    # 2. Strictly Level-Waterline White Mute Swan, Mallard Drake & Low-Angle Oblique Lily Cluster
    wild = Image.open(latest("park_v3_wildlife_raw")).convert("RGB")
    ww, wh = wild.size
    w_arr = np.asarray(wild, dtype=np.float32)
    key = np.median(w_arr[int(wh * 0.04):int(wh * 0.16), int(ww * 0.05):int(ww * 0.95)], axis=(0, 1))

    swan_rgba = matte_exterior_dark_key(wild.crop((0, int(wh * 0.14), int(ww * 0.365), int(wh * 0.80))), key)
    duck_rgba = matte_exterior_dark_key(wild.crop((int(ww * 0.37), int(wh * 0.24), int(ww * 0.69), int(wh * 0.80))), key)
    lily_rgba = matte_exterior_dark_key(wild.crop((int(ww * 0.70), int(wh * 0.30), ww, int(wh * 0.80))), key)

    # 3. Overhanging Backlit Weeping Willow & Oak Canopy Arch
    fol = Image.open(latest("park_v2_foliage_raw")).convert("RGB")
    fol_rgba = matte_canopy_flood_key(fol).resize((1536, 560), Image.Resampling.LANCZOS)

    # 4. Pack ALL 6 living park elements into ONE 2048x1024 RGBA Atlas (1 GPU draw call!)
    atlas = Image.new("RGBA", (2048, 1024), (0, 0, 0, 0))
    uv_manifest = {
        "canopy": pack_into_slot(atlas, fol_rgba, (16, 16, 2032, 592)),
        "swan": pack_into_slot(atlas, swan_rgba, (24, 624, 584, 1004)),
        "duck": pack_into_slot(atlas, duck_rgba, (616, 650, 1096, 996)),
        "lilies": pack_into_slot(atlas, lily_rgba, (1128, 668, 1548, 984)),
        "mote": pack_into_slot(atlas, make_pollen_mote_sprite(128), (1592, 680, 1752, 840)),
        "butterfly": pack_into_slot(atlas, make_butterfly_sprite(128), (1800, 680, 1976, 856)),
    }
    atlas.save(OUT / "park_living_atlas.webp", "WEBP", quality=90, method=4)

    total_kb = sum(p.stat().st_size for p in OUT.glob("*.webp")) / 1024.0
    print(f"Packed Park Bench V3 True-Perspective Living World ({total_kb:.1f} KB total):")
    for p in sorted(OUT.glob("*.webp")):
        im = Image.open(p)
        print(f"  {p.name:<28} {im.size[0]:4d}x{im.size[1]:<4d} {im.mode:<4} {p.stat().st_size/1024:6.1f} KB")
    print("\nAtlas UVs:")
    print(json.dumps(uv_manifest, indent=2))


if __name__ == "__main__":
    main()
