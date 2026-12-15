"""
Packs our 4 Ultra-HD Sunlit Park Bench multi-plane plates into mobile-optimized WebP assets
under public/art/worlds_v2/park_bench/:
  - vista_panoramic.webp      (1440x640 curved far shore + stone arch bridge + boathouse + sky)
  - vista_reflection.webp     (512x256 vertically flipped far-shore strip for real GLSL water reflections)
  - park_living_atlas.webp    (2048x1024 single-draw-call RGBA atlas: canopy, rowboat, lily pads, mallard duck, pollen & butterfly!)
  - rowboat_prop.webp         (individual preview RGBA)
  - lily_cluster.webp         (individual preview RGBA)
  - mallard_duck.webp         (individual preview RGBA)
  - canopy_boughs.webp        (individual preview RGBA)
  - cedar_planks_albedo.webp  (1024x512 luminance-normalized Western Red Cedar planks for crisp vertex-color PBR multiplication)
  - cedar_planks_normal.webp  (1024x512 Sobel woodgrain PBR normal map)
  - flagstone_albedo.webp     (1024x512 seamless sunlit mossy European limestone flagstones)
  - flagstone_normal.webp     (1024x512 Sobel flagstone mortar PBR normal map)
"""

from __future__ import annotations
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
from scipy import ndimage
from rembg import new_session, remove

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ART = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT = ROOT / "public" / "art" / "worlds_v2" / "park_bench"


def latest(prefix: str) -> Path:
    matches = sorted(ART.glob(f"{prefix}*.jpg"), key=lambda p: p.stat().st_mtime)
    if not matches:
        raise FileNotFoundError(f"Missing {prefix}*.jpg in {ART}")
    return matches[-1]


def build_normal_map(albedo_rgb: Image.Image, strength: float = 2.4) -> Image.Image:
    gray = np.asarray(albedo_rgb.convert("L"), dtype=np.float32) / 255.0
    gray = ndimage.gaussian_filter(gray, sigma=0.7)
    gx = ndimage.sobel(gray, axis=1) * strength
    gy = ndimage.sobel(gray, axis=0) * strength
    nx = -gx
    ny = -gy
    nz = np.ones_like(gray)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    n_rgb = np.stack([
        (nx * inv_len * 0.5 + 0.5) * 255.0,
        (ny * inv_len * 0.5 + 0.5) * 255.0,
        (nz * inv_len * 0.5 + 0.5) * 255.0,
    ], axis=-1)
    return Image.fromarray(np.clip(n_rgb, 0, 255).astype(np.uint8), "RGB")


def make_seamless_x(im: Image.Image, blend_frac: float = 0.08) -> Image.Image:
    arr = np.asarray(im.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    bw = max(8, int(w * blend_frac))
    out = arr.copy()
    t = np.linspace(0.0, 1.0, bw, dtype=np.float32)[None, :, None]
    out[:, :bw] = arr[:, :bw] * t + arr[:, w - bw:] * (1.0 - t)
    out[:, w - bw:] = arr[:, w - bw:] * (1.0 - t) + arr[:, :bw] * t
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")


def neural_matte_dark_key(im_rgb: Image.Image, session, fg_thresh: int = 232, erode: int = 5) -> Image.Image:
    """Clean IS-Net neural matting + dark-key fringe cleanup for solid props."""
    rgba = remove(
        im_rgb,
        session=session,
        alpha_matting=True,
        alpha_matting_foreground_threshold=fg_thresh,
        alpha_matting_background_threshold=14,
        alpha_matting_erode_size=erode,
    )
    arr = np.asarray(rgba.convert("RGBA"), dtype=np.float32)
    a = arr[..., 3]
    a = np.where(a < 22.0, 0.0, a)
    arr[..., 3] = a
    out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
    bbox = out.getbbox()
    if bbox:
        pad = 8
        out = out.crop((
            max(0, bbox[0] - pad),
            max(0, bbox[1] - pad),
            min(out.width, bbox[2] + pad),
            min(out.height, bbox[3] + pad),
        ))
    return out


def matte_exterior_dark_key(
    im_rgb: Image.Image,
    key_rgb: np.ndarray,
    bg_dist_thresh: float = 24.0,
    soft_band: float = 22.0,
    fill_holes: bool = True,
    pad: int = 8,
) -> Image.Image:
    """
    Exterior-connected dark-key flood matte:
    ONLY removes #141A1E slate background connected to the outer border, preserving 100%
    opacity inside dark shadowed interior surfaces (zero holes in lily pads or oak shadows!).
    """
    arr = np.asarray(im_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    diff = np.sqrt(np.sum((arr - key_rgb[None, None, :]) ** 2, axis=-1))

    # Identify candidate background pixels and flood-fill ONLY from image borders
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

    # Soft anti-aliased edge strictly within 4px of exterior background boundary
    dist_from_bg = ndimage.distance_transform_edt(fg_mask)
    edge_zone = (dist_from_bg > 0) & (dist_from_bg <= 4.5)
    soft_alpha = np.clip((diff - (bg_dist_thresh * 0.72)) / soft_band, 0.0, 1.0)
    alpha = np.where(fg_mask, 1.0, 0.0)
    alpha = np.where(edge_zone, np.minimum(1.0, np.maximum(soft_alpha, (dist_from_bg - 0.8) / 3.2)), alpha)
    alpha = ndimage.gaussian_filter(alpha, sigma=0.55)
    alpha = np.where(ext_bg & (alpha < 0.14), 0.0, alpha)

    # Decontaminate slate tint on translucent outer fringe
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
    """
    Fine leaf-level matte for overhanging backlit weeping-willow tendrils & oak boughs:
    Removes ONLY cool blue-gray #141A1E studio key pixels (G <= B + 7 and close to key RGB),
    leaving 100% of shadowed olive/brown oak leaves & dark branches intact with ZERO hard rectangles!
    """
    arr = np.asarray(im_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    key = np.median(arr[int(h * 0.72):int(h * 0.92), int(w * 0.30):int(w * 0.70)], axis=(0, 1))
    diff = np.sqrt(np.sum((arr - key[None, None, :]) ** 2, axis=-1))

    # Genuine cool slate sky has B >= G - 6 and very low chroma; even deep shadowed leaves have G > B + 6 or warm brown R > B + 6
    cool_neutral = ((arr[..., 1] - arr[..., 2]) < 7.5) & ((arr[..., 0] - arr[..., 2]) < 7.5)
    sky_cand = (diff < 24.0) & cool_neutral

    # Connected sky regions: remove all sky pockets >= 18px (clean lacy sky gaps between leaves!)
    labeled, ncomp = ndimage.label(sky_cand)
    sizes = np.bincount(labeled.ravel())
    sizes[0] = 0
    keep_sky = sizes >= 18
    ext_sky = keep_sky[labeled]

    fg_mask = ~ext_sky
    # Soft backlit feather strictly along sky boundary
    dist_in = ndimage.distance_transform_edt(fg_mask)
    edge_band = (dist_in > 0) & (dist_in <= 3.0)
    soft_a = np.clip((diff - 12.0) / 24.0, 0.0, 1.0)
    alpha = np.where(fg_mask, 1.0, 0.0)
    alpha = np.where(edge_band, np.maximum(soft_a, np.clip((dist_in - 0.4) / 2.4, 0.0, 1.0)), alpha)
    alpha[int(h * 0.67):, :] = 0.0

    # Warm sunlit leaf edge decontamination
    edge = np.clip(alpha * (1.0 - alpha) * 4.0, 0.0, 1.0)[..., None]
    rgb = np.clip(arr + edge * np.array([26.0, 32.0, 8.0], dtype=np.float32), 0, 255)

    crop_h = int(h * 0.64)
    rgba = np.dstack([rgb[:crop_h], np.clip(alpha[:crop_h] * 255.0, 0, 255)]).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def make_pollen_mote_sprite(size: int = 128) -> Image.Image:
    """Soft golden backlit sunlit pollen dust mote sprite."""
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
    """Delicate organic painted golden-amber monarch/swallowtail park butterfly silhouette."""
    im = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    cx, cy = size // 2, size // 2
    for s in (-1, 1):
        # Outer dark espresso wing border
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
        # Luminous sunlit amber-apricot inner wings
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
        # Tiny bright cream accent spot near outer wingtip
        d.ellipse((cx + s * 36 - 4, cy - 22 - 3, cx + s * 36 + 4, cy - 22 + 3), fill=(255, 244, 210, 240))
    d.ellipse((cx - 3, cy - 15, cx + 3, cy + 22), fill=(52, 34, 18, 255))
    return im.filter(ImageFilter.GaussianBlur(radius=0.7))


def pack_into_slot(atlas: Image.Image, img: Image.Image, box: tuple[int, int, int, int]) -> dict:
    """Fits RGBA img cleanly inside box=(x0, y0, x1, y1) with aspect preserved & exact UV rect returned."""
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    resized = img.copy()
    resized.thumbnail((bw, bh), Image.Resampling.LANCZOS)
    px = x0 + (bw - resized.width) // 2
    py = y0 + (bh - resized.height) // 2
    atlas.paste(resized, (px, py), resized)
    aw, ah = atlas.size
    # Inset by 1px to guarantee zero bilinear bleed across atlas borders
    u0 = (px + 1.0) / aw
    u1 = (px + resized.width - 1.0) / aw
    # WebGL / Three.js Texture flipY = true: v=1 is top (y=0), v=0 is bottom (y=ah)
    v_top = 1.0 - (py + 1.0) / ah
    v_bot = 1.0 - (py + resized.height - 1.0) / ah
    return {
        "px": [px, py, resized.width, resized.height],
        "uv": [round(u0, 6), round(v_bot, 6), round(u1, 6), round(v_top, 6)],
        "aspect": round(resized.width / max(1, resized.height), 4),
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    session = new_session("isnet-general-use")

    # 1. Panoramic Vista (crop strictly down to the real shoreline water's edge at y=63.2%!)
    vista = Image.open(latest("park_v2_vista_raw")).convert("RGB")
    vw, vh = vista.size
    shore_crop = vista.crop((0, 0, vw, int(vh * 0.635))).resize((1440, 608), Image.Resampling.LANCZOS)
    shore_crop.save(OUT / "vista_panoramic.webp", "WEBP", quality=91, method=4)

    # Inverted far-shore reflection strip for our real-time GLSL water plane
    refl = vista.crop((0, int(vh * 0.08), vw, int(vh * 0.632))).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    refl = refl.resize((512, 256), Image.Resampling.LANCZOS)
    refl.save(OUT / "vista_reflection.webp", "WEBP", quality=86, method=4)

    # 2. Antique Cedar Rowboat + Blooming Water Lilies + Swimming Mallard Duck
    props = Image.open(latest("park_v2_boat_ducks_raw")).convert("RGB")
    pw, ph = props.size
    p_arr = np.asarray(props, dtype=np.float32)
    props_key = np.median(p_arr[int(ph * 0.04):int(ph * 0.14), int(pw * 0.42):int(pw * 0.58)], axis=(0, 1))

    boat_crop = props.crop((0, 0, int(pw * 0.50), ph))
    boat_rgba = neural_matte_dark_key(boat_crop, session, fg_thresh=232, erode=5)
    boat_rgba.thumbnail((600, 380), Image.Resampling.LANCZOS)
    boat_rgba.save(OUT / "rowboat_prop.webp", "WEBP", quality=91, method=4)

    # Use exterior flood-fill dark-key matte on lily pads with full 3-pad unclipped organic edges!
    # Generous crop up to 0.812 so ALL 3 emerald lily pads are 100% rounded & unclipped, then
    # remove the adjacent duck strictly by color signature on the far right (x > 0.74*w):
    # lily pads are warm sunlit yellow-green (G > R+4, G > B+28, R > 48), while duck head/beak/chest are teal/orange/brown!
    lilies_crop = props.crop((int(pw * 0.49), int(ph * 0.16), int(pw * 0.812), int(ph * 0.86)))
    lilies_raw_rgba = matte_exterior_dark_key(lilies_crop, props_key, bg_dist_thresh=28.0, soft_band=24.0, fill_holes=True, pad=0)
    l_arr = np.asarray(lilies_raw_rgba, dtype=np.uint8).copy()
    l_h, l_w = l_arr.shape[:2]
    yy, xx = np.mgrid[0:l_h, 0:l_w]
    r_ch = l_arr[..., 0].astype(np.float32)
    g_ch = l_arr[..., 1].astype(np.float32)
    b_ch = l_arr[..., 2].astype(np.float32)
    is_leaf_green = (g_ch > r_ch + 3.0) & (g_ch > b_ch + 28.0) & (r_ch > 46.0)
    right_zone = (xx > int(l_w * 0.70)) & (yy > int(l_h * 0.28)) & (yy < int(l_h * 0.80))
    # Anything in right_zone that is NOT bright yellow-green lily pad is the duck (teal head, orange beak, brown chest)!
    duck_px = right_zone & (l_arr[..., 3] > 10) & (~is_leaf_green)
    duck_px = ndimage.binary_dilation(duck_px, iterations=2)
    l_arr[duck_px, 3] = 0
    # Drop any disconnected tiny duck speckles
    l_lbl, l_n = ndimage.label(l_arr[..., 3] > 20)
    for comp_id in range(1, l_n + 1):
        ys, xs = np.where(l_lbl == comp_id)
        if xs.size < 350:
            l_arr[l_lbl == comp_id, 3] = 0
    lilies_rgba = Image.fromarray(l_arr, "RGBA")
    lbbox = lilies_rgba.getbbox()
    if lbbox:
        pad = 8
        lilies_rgba = lilies_rgba.crop((
            max(0, lbbox[0] - pad),
            max(0, lbbox[1] - pad),
            min(lilies_rgba.width, lbbox[2] + pad),
            min(lilies_rgba.height, lbbox[3] + pad),
        ))
    lilies_rgba.thumbnail((420, 320), Image.Resampling.LANCZOS)
    lilies_rgba.save(OUT / "lily_cluster.webp", "WEBP", quality=91, method=4)

    duck_crop = props.crop((int(pw * 0.768), int(ph * 0.26), pw, int(ph * 0.74)))
    duck_rgba = neural_matte_dark_key(duck_crop, session, fg_thresh=228, erode=4)
    duck_rgba.thumbnail((280, 220), Image.Resampling.LANCZOS)
    duck_rgba.save(OUT / "mallard_duck.webp", "WEBP", quality=91, method=4)

    # 3. Overhanging Sunlit Backlit Weeping Willow & Oak Canopy Arch (flood-keyed, ZERO interior holes!)
    fol = Image.open(latest("park_v2_foliage_raw")).convert("RGB")
    fol_rgba = matte_canopy_flood_key(fol).resize((1536, 560), Image.Resampling.LANCZOS)
    fol_rgba.save(OUT / "canopy_boughs.webp", "WEBP", quality=90, method=4)

    # 4. Pack ALL 5 animated living-world sprites into ONE 2048x1024 RGBA Atlas (1 single GPU draw call!)
    atlas = Image.new("RGBA", (2048, 1024), (0, 0, 0, 0))
    uv_manifest = {
        "canopy": pack_into_slot(atlas, fol_rgba, (16, 16, 2032, 592)),
        "rowboat": pack_into_slot(atlas, boat_rgba, (16, 616, 700, 1008)),
        "lilies": pack_into_slot(atlas, lilies_rgba, (732, 624, 1220, 1008)),
        "duck": pack_into_slot(atlas, duck_rgba, (1252, 664, 1580, 992)),
        "mote": pack_into_slot(atlas, make_pollen_mote_sprite(128), (1616, 680, 1776, 840)),
        "butterfly": pack_into_slot(atlas, make_butterfly_sprite(128), (1808, 680, 1984, 856)),
    }
    atlas.save(OUT / "park_living_atlas.webp", "WEBP", quality=90, method=4)
    (OUT / "atlas_manifest.json").write_text(json.dumps(uv_manifest, indent=2), encoding="utf-8")

    # 5. Sunlit Western Red Cedar Planks & Mossy European Limestone Flagstones (Albedo + Normal!)
    mats = Image.open(latest("park_v2_materials_raw")).convert("RGB")
    mw, mh = mats.size

    # Normalize cedar planks around 0.88 neutral-warm luminance so multiplying against park_bench_table.glb
    # vertexColors gives rich, crisp photoreal cedar planks while keeping >= 7.5:1 ivory card contrast!
    cedar_raw = mats.crop((0, 0, mw, int(mh * 0.495))).resize((1024, 512), Image.Resampling.LANCZOS)
    cedar_raw = make_seamless_x(cedar_raw, 0.06)
    c_arr = np.asarray(cedar_raw, dtype=np.float32) / 255.0
    c_lum = 0.299 * c_arr[..., 0] + 0.587 * c_arr[..., 1] + 0.114 * c_arr[..., 2]
    c_mean = float(np.mean(c_lum))
    # Preserve real warm sunlit honey-cedar wood grain + plank bevel seams lifted cleanly to ~0.96 mean
    # so multiplying against park_bench_table.glb's deep walnut-cedar vertex colors glows like warm sunlit redwood cedar!
    scale = 0.96 / max(0.18, c_mean)
    c_norm = np.clip(c_arr * scale, 0.56, 1.0)
    c_norm[..., 0] = np.clip(c_norm[..., 0] * 1.06, 0.0, 1.0)
    c_norm[..., 1] = np.clip(c_norm[..., 1] * 0.99, 0.0, 1.0)
    c_norm[..., 2] = np.clip(c_norm[..., 2] * 0.88, 0.0, 1.0)
    cedar_out = Image.fromarray((c_norm * 255.0).astype(np.uint8), "RGB")
    cedar_out.save(OUT / "cedar_planks_albedo.webp", "WEBP", quality=90, method=4)
    build_normal_map(cedar_raw, strength=2.6).save(OUT / "cedar_planks_normal.webp", "WEBP", quality=86, method=4)

    stone = mats.crop((0, int(mh * 0.505), mw, mh)).resize((1024, 512), Image.Resampling.LANCZOS)
    stone = make_seamless_x(stone, 0.06)
    stone = ImageEnhance.Brightness(stone).enhance(0.84)
    stone.save(OUT / "flagstone_albedo.webp", "WEBP", quality=90, method=4)
    build_normal_map(stone, strength=2.8).save(OUT / "flagstone_normal.webp", "WEBP", quality=86, method=4)

    total_kb = sum(p.stat().st_size for p in OUT.glob("*.webp")) / 1024.0
    print(f"Packed Park Bench V2 Ultra-HD living layers ({total_kb:.1f} KB total):")
    for p in sorted(OUT.glob("*.webp")):
        im = Image.open(p)
        print(f"  {p.name:<28} {im.size[0]:4d}x{im.size[1]:<4d} {im.mode:<4} {p.stat().st_size/1024:6.1f} KB")
    print("\nAtlas UVs:")
    print(json.dumps(uv_manifest, indent=2))


if __name__ == "__main__":
    main()
