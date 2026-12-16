"""
Build mathematically seamless 512x512 photographic PBR albedo + Sobel tangent-space normal
WebP textures for all 5 remaining Classic Card Games venues (matching Pullman's photographic PBR):
  1. velvet_baize_{albedo,normal}.webp       (Midnight Jazz & Velvet Parlor — worsted racing-emerald wool)
  2. kitchen_linen_{albedo,normal}.webp      (Grandma's Morning Kitchen — French sage herringbone flax linen)
  3. conservatory_mahogany_{albedo,normal}.webp (Sunlit Glass Conservatory — Regency burled oxblood-mahogany)
  4. aquarium_slate_{albedo,normal}.webp     (Abyssal Aquarium Gallery — honed Atlantic charcoal cleft slate)
  5. art/worlds_v2/park_bench/cedar_planks_{albedo,normal}.webp (Park Bench — oiled Western Red Cedar)

Preserves all protected sets in public/textures/PROTECTED_TEXTURES.txt untouched.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
TEX_DIR = ROOT / "public" / "textures"
PARK_DIR = ROOT / "public" / "art" / "worlds_v2" / "park_bench"

SOURCES = {
    "velvet_baize": ART_DIR / "velvet_baize_raw_1797379750947.jpg",
    "kitchen_linen": ART_DIR / "kitchen_linen_raw_1797379753721.jpg",
    "park_cedar": ART_DIR / "park_cedar_raw_1797379755291.jpg",
    "conservatory_mahogany": ART_DIR / "conservatory_mahogany_raw_1797379759165.jpg",
    "aquarium_slate": ART_DIR / "aquarium_slate_raw_1797379759646.jpg",
}


def make_seamless_tile(arr: np.ndarray, blend_frac: float = 0.16, seamless_y: bool = True) -> np.ndarray:
    """
    Create a 100% wrap-seamless square tile using half-period shift + cosine-feathered
    center-seam crossfade (zero wrap seam discontinuity, zero low-frequency vignette!).
    """
    h, w, c = arr.shape
    out = arr.astype(np.float32).copy()

    # Remove ultra-low-frequency lighting gradient (high-pass normalize gentle drift > 1/3 tile)
    pil_blur = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(radius=max(16, w // 7))
    )
    low = np.asarray(pil_blur, dtype=np.float32)
    mean_rgb = out.mean(axis=(0, 1), keepdims=True)
    out = np.clip(out - (low - mean_rgb) * 0.72, 0.0, 255.0)

    # Seamless X blend via half-shift
    shifted_x = np.roll(out, w // 2, axis=1)
    bx = max(8, int(w * blend_frac))
    xs = np.arange(w, dtype=np.float32)
    dist_center_x = np.abs(xs - (w * 0.5))
    mask_x = np.clip((dist_center_x - (w * 0.5 - bx)) / max(1.0, float(bx)), 0.0, 1.0)
    # Cosine weight: 1.0 near outer edges of shifted_x (= original seam), 0.0 in center
    # Wait: in shifted_x, the seam is at x = w/2! So blend shifted_x -> out near x = w/2!
    wx = np.clip(1.0 - dist_center_x / max(1.0, float(bx)), 0.0, 1.0)
    wx = 0.5 - 0.5 * np.cos(wx * np.pi)
    out_x = shifted_x * (1.0 - wx[None, :, None]) + out * wx[None, :, None]
    out = np.roll(out_x, -(w // 2), axis=1)

    if seamless_y:
        shifted_y = np.roll(out, h // 2, axis=0)
        by = max(8, int(h * blend_frac))
        ys = np.arange(h, dtype=np.float32)
        dist_center_y = np.abs(ys - (h * 0.5))
        wy = np.clip(1.0 - dist_center_y / max(1.0, float(by)), 0.0, 1.0)
        wy = 0.5 - 0.5 * np.cos(wy * np.pi)
        out_y = shifted_y * (1.0 - wy[:, None, None]) + out * wy[:, None, None]
        out = np.roll(out_y, -(h // 2), axis=0)

    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def extract_clean_cedar_planks(src_path: Path, target_mean_luma: float = 0.79) -> np.ndarray:
    """
    Park Bench's cedar_planks_albedo.webp is multiplied by dark oiled cedar vertex color in MasterPlayfieldPBR.
    Crop strictly from dark plank groove to dark plank groove across 5 horizontal planks (zero half-plank jump!),
    make X wrap-seamless, preserve crisp cathedral dark heartwood contrast, and calibrate working brightness
    to match the existing asset's safe linear range so cedar looks rich & photorealistic (never crushed black or washed yellow!).
    """
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32)
    h, w, _ = arr.shape
    row_luma = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]).mean(axis=1)

    # Detect local dark horizontal plank grooves
    grooves = []
    min_gap = h // 16
    for y in range(12, h - 12):
        window = row_luma[y - 6 : y + 7]
        if row_luma[y] <= window.min() + 0.25 and row_luma[y] < row_luma.mean() * 0.82:
            if not grooves or (y - grooves[-1]) >= min_gap:
                grooves.append(y)
            elif row_luma[y] < row_luma[grooves[-1]]:
                grooves[-1] = y

    if len(grooves) >= 6:
        y0 = grooves[1]
        y1 = grooves[6]
        cropped = arr[y0:y1, :, :]
    else:
        cropped = arr

    pil_crop = Image.fromarray(np.clip(cropped, 0, 255).astype(np.uint8)).resize(
        (512, 512), Image.Resampling.LANCZOS
    )
    tiled = make_seamless_tile(np.asarray(pil_crop), blend_frac=0.14, seamless_y=False).astype(np.float32)

    # Gentle 4px vertical wrap blend right on the groove seam
    edge_avg = 0.5 * (tiled[0:3] + tiled[-3:])
    tiled[0:3] = edge_avg
    tiled[-3:] = edge_avg

    # Gamma-lift raw cedar smoothly into rich warm walnut-cedar working albedo (preserves deep latewood
    # cathedral contrast & natural red-brown hue WITHOUT clipping R/G into yellow-peach!)
    norm = np.clip(tiled / 255.0, 1e-4, 1.0)
    # Neutralize slight chromatic excess before gamma so dark vertex color supplies rich oiled cedar warmth
    gray = 0.299 * norm[:, :, 0:1] + 0.587 * norm[:, :, 1:2] + 0.114 * norm[:, :, 2:3]
    balanced = gray * 0.48 + norm * 0.52
    lifted = np.power(balanced, 0.34)
    luma_after = (0.299 * lifted[:, :, 0] + 0.587 * lifted[:, :, 1] + 0.114 * lifted[:, :, 2]).mean()
    lifted = np.clip(lifted * (target_mean_luma / max(0.1, float(luma_after))), 0.0, 1.0)
    return np.clip(lifted * 255.0, 0.0, 255.0).astype(np.uint8)


def build_sobel_normal(rgb: np.ndarray, strength: float = 2.6, blur_px: float = 0.4) -> np.ndarray:
    """Compute a clean wrap-seamless tangent-space Sobel normal map from photographic luminance."""
    luma = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]).astype(np.float32) / 255.0
    if blur_px > 0.05:
        im_l = Image.fromarray(np.clip(luma * 255.0, 0, 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(radius=blur_px)
        )
        luma = np.asarray(im_l, dtype=np.float32) / 255.0

    # Periodic wrap padding for mathematically seamless normals across edges!
    p = np.pad(luma, 1, mode="wrap")
    tl, tc, tr = p[:-2, :-2], p[:-2, 1:-1], p[:-2, 2:]
    ml, mr = p[1:-1, :-2], p[1:-1, 2:]
    bl, bc, br = p[2:, :-2], p[2:, 1:-1], p[2:, 2:]

    dx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.25 * strength
    dy = ((bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)) * 0.25 * strength

    nx = -dx
    ny = dy
    nz = np.ones_like(nx)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    out = np.empty((rgb.shape[0], rgb.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return out


def save_webp(arr: np.ndarray, path: Path, quality: int = 84) -> int:
    Image.fromarray(arr).save(path, format="WEBP", quality=quality, method=6)
    return path.stat().st_size


def main() -> None:
    # Check existing cedar albedo brightness before overwriting (close handle explicitly for Windows!)
    old_cedar = PARK_DIR / "cedar_planks_albedo.webp"
    if old_cedar.exists():
        with Image.open(old_cedar) as im_oc:
            oc = np.asarray(im_oc.convert("RGB"), dtype=np.float32) / 255.0
        oc_luma = float((0.299 * oc[:, :, 0] + 0.587 * oc[:, :, 1] + 0.114 * oc[:, :, 2]).mean())
        print(f"Old cedar_planks_albedo.webp mean luma: {oc_luma:.3f}")

    # 1. Velvet Baize (512x512)
    with Image.open(SOURCES["velvet_baize"]) as im_v:
        arr_v = make_seamless_tile(
            np.asarray(im_v.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)),
            blend_frac=0.16,
            seamless_y=True,
        )
    norm_v = build_sobel_normal(arr_v, strength=3.4, blur_px=0.25)
    sv1 = save_webp(arr_v, TEX_DIR / "velvet_baize_albedo.webp", quality=76)
    sv2 = save_webp(norm_v, TEX_DIR / "velvet_baize_normal.webp", quality=72)
    print(f"velvet_baize: albedo={sv1/1024:.1f}KB, normal={sv2/1024:.1f}KB")

    # 2. Kitchen Herringbone Linen (512x512)
    with Image.open(SOURCES["kitchen_linen"]) as im_k:
        arr_k = make_seamless_tile(
            np.asarray(im_k.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)),
            blend_frac=0.14,
            seamless_y=True,
        )
    norm_k = build_sobel_normal(arr_k, strength=3.0, blur_px=0.25)
    sk1 = save_webp(arr_k, TEX_DIR / "kitchen_linen_albedo.webp", quality=74)
    sk2 = save_webp(norm_k, TEX_DIR / "kitchen_linen_normal.webp", quality=70)
    print(f"kitchen_linen: albedo={sk1/1024:.1f}KB, normal={sk2/1024:.1f}KB")

    # 3. Conservatory Burled Oxblood-Mahogany (512x512)
    with Image.open(SOURCES["conservatory_mahogany"]) as im_c:
        arr_c = make_seamless_tile(
            np.asarray(im_c.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)),
            blend_frac=0.18,
            seamless_y=True,
        )
    norm_c = build_sobel_normal(arr_c, strength=2.6, blur_px=0.35)
    sc1 = save_webp(arr_c, TEX_DIR / "conservatory_mahogany_albedo.webp", quality=84)
    sc2 = save_webp(norm_c, TEX_DIR / "conservatory_mahogany_normal.webp", quality=82)
    print(f"conservatory_mahogany: albedo={sc1/1024:.1f}KB, normal={sc2/1024:.1f}KB")

    # 4. Aquarium Honed Atlantic Cleft Slate (512x512)
    with Image.open(SOURCES["aquarium_slate"]) as im_a:
        arr_a = make_seamless_tile(
            np.asarray(im_a.convert("RGB").resize((512, 512), Image.Resampling.LANCZOS)),
            blend_frac=0.18,
            seamless_y=True,
        )
    norm_a = build_sobel_normal(arr_a, strength=2.9, blur_px=0.35)
    sa1 = save_webp(arr_a, TEX_DIR / "aquarium_slate_albedo.webp", quality=84)
    sa2 = save_webp(norm_a, TEX_DIR / "aquarium_slate_normal.webp", quality=82)
    print(f"aquarium_slate: albedo={sa1/1024:.1f}KB, normal={sa2/1024:.1f}KB")

    # 5. Park Bench Oiled Western Red Cedar Planks (in-place upgrade -> saves ~45KB vs old washed-out pine!)
    arr_p = extract_clean_cedar_planks(SOURCES["park_cedar"], target_mean_luma=0.83)
    norm_p = build_sobel_normal(arr_p, strength=2.8, blur_px=0.30)
    sp1 = save_webp(arr_p, PARK_DIR / "cedar_planks_albedo.webp", quality=80)
    sp2 = save_webp(norm_p, PARK_DIR / "cedar_planks_normal.webp", quality=76)
    print(f"park_cedar: albedo={sp1/1024:.1f}KB, normal={sp2/1024:.1f}KB")

    # Remove obsolete unreferenced marble_emerald_*.jpg (reclaiming 187.7 KB; NOT in PROTECTED_TEXTURES.txt)
    for name in ("marble_emerald_albedo.jpg", "marble_emerald_normal.jpg", "marble_emerald_roughness.jpg"):
        p = TEX_DIR / name
        if p.exists():
            sz = p.stat().st_size
            p.unlink()
            print(f"Removed obsolete {name} ({sz/1024:.1f}KB reclaimed)")


if __name__ == "__main__":
    main()
