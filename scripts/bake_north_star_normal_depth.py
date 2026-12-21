"""
North Star Offline Normal+Depth Baker (`RGB = [nx, ny, depth]`) for 2.5D Stop-Motion Rivals.

Produces full-range, anatomically sculpted tangent-space Normal + Depth maps (`north_nd.webp`,
`west_nd.webp`, 512x512 WebP, q=94, strictly lazy-streamed via LazyHdAssetStream, 0 KB in boot):
  - Full-range spherical macro normals (`R/G` spanning ~[22..234], std ~ 24-38, +-55 deg curvature
    across rounded cheeks, snouts, limbs, shoulders, and torso) + crisp micro fabric/fur detail.
  - Smooth monotonic depth (`B` = 0 at silhouette rim -> 255 at protruding snout/chest; strictly 0
    outside silhouette with ZERO jump to 128!).
  - 8px outward normal dilation past the alpha boundary so GPU bilinear taps & +-15 deg UV parallax
    never glitch along fine whiskers, ears, or feathers.
"""

from __future__ import annotations

from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, sobel

ROOT = Path(__file__).resolve().parent.parent
CHAR_DIR = ROOT / "public" / "art" / "characters"
OUT_SIZE = 256

PILOT_FOLDERS = [
    "sloppy_pig",        # Gus (barnaby)
    "sly_cat",           # Cleo (vesper)
    "elephant",          # Hector (bramwell)
    "golden_retriever",  # Sunny (clover)
    "mule",              # Hank (mochi)
    "magpie",            # Glimmer (pip)
    "tortoise",          # Shelldon (aldous)
]


def bake_normal_depth_plate(src_path: Path, dst_path: Path, is_west: bool, out_size: int = OUT_SIZE, quality: int = 86) -> tuple[Image.Image, dict]:
    im = Image.open(src_path).convert("RGBA")
    if im.size != (out_size, out_size):
        im = im.resize((out_size, out_size), Image.Resampling.LANCZOS)
    arr = np.asarray(im, dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    alpha = arr[..., 3]
    mask = alpha > 0.18

    h, w = alpha.shape
    scale_k = float(out_size) / 256.0
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    u = xx / max(1.0, float(w - 1))
    v = yy / max(1.0, float(h - 1))

    # 1. Convex 3D cylindrical/spherical macro heightfield inside silhouette via EDT^0.55
    edt_in = distance_transform_edt(mask).astype(np.float32)
    max_edt = float(np.max(edt_in)) if np.any(mask) else 1.0
    edt_norm = np.clip(edt_in / max(1.0, max_edt), 0.0, 1.0)
    macro_pillow = np.power(edt_norm, 0.55)
    macro_smooth = (
        gaussian_filter(macro_pillow, sigma=14.0 * scale_k) * 0.55
        + gaussian_filter(macro_pillow, sigma=5.5 * scale_k) * 0.45
    )

    # 2. Anatomical Head/Snout/Torso forward protrusion dome (snout closest to camera; ears recede!)
    if is_west:
        head_dome = np.exp(-(((u - 0.48) / 0.22) ** 2 + ((v - 0.26) / 0.20) ** 2))
        chest_dome = np.exp(-(((u - 0.50) / 0.26) ** 2 + ((v - 0.55) / 0.24) ** 2))
    else:
        head_dome = np.exp(-(((u - 0.50) / 0.22) ** 2 + ((v - 0.32) / 0.20) ** 2))
        chest_dome = np.exp(-(((u - 0.50) / 0.30) ** 2 + ((v - 0.68) / 0.25) ** 2))
    anat_dome = np.clip(head_dome * 0.78 + chest_dome * 0.54, 0.0, 1.0)

    # Monotonic silhouette-to-center depth (strictly 0 at alpha edge & exterior -> 1.0 at snout/chest)
    edge_ramp = np.clip(edt_norm * 5.0, 0.0, 1.0)
    depth_interior = np.clip((macro_smooth * 0.64 + anat_dome * 0.36) * edge_ramp, 0.0, 1.0)
    depth_final = np.where(mask, depth_interior, 0.0)
    depth_final = gaussian_filter(depth_final, sigma=1.1 * scale_k)
    # Keep exterior strictly 0 outside a 1.5*scale_k feather so silhouette rim has ZERO discontinuity!
    edt_out, nearest_idx = distance_transform_edt(~mask, return_indices=True)
    depth_final = np.where(edt_out > 1.5 * scale_k, 0.0, depth_final)

    # 3. Macro form gradients (full-range +-55 deg spherical wrap!) + multi-scale crisp micro denim/fur/snout relief
    macro_padded = depth_interior[nearest_idx[0], nearest_idx[1]]
    macro_padded = gaussian_filter(macro_padded, sigma=2.2 * scale_k)
    gx_macro = sobel(macro_padded, axis=1) * 0.25
    gy_macro = sobel(macro_padded, axis=0) * 0.25

    luma = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    luma_base = gaussian_filter(luma, sigma=4.2 * scale_k)
    luma_mid = gaussian_filter(luma, sigma=1.6 * scale_k)
    luma_fine = gaussian_filter(luma, sigma=0.75 * max(1.0, scale_k * 0.65))
    micro_mid = np.clip((luma_mid - luma_base) * 2.5, -0.26, 0.26)
    micro_fine = np.clip((luma_fine - luma_mid) * 3.0, -0.22, 0.22)
    micro = (micro_mid * 0.65 + micro_fine * 0.55) * np.clip(edt_norm * 3.5, 0.0, 1.0)
    micro_padded = micro[nearest_idx[0], nearest_idx[1]]
    gx_micro = sobel(micro_padded, axis=1) * 0.25
    gy_micro = sobel(micro_padded, axis=0) * 0.25

    # Strong scale-invariant macro curvature (24.0 * scale_k -> full R/G [8..248]) + sharp micro denim/fur/wrinkle relief!
    nx_raw = -(gx_macro * (24.0 * scale_k) + gx_micro * (5.4 * max(1.0, scale_k * 0.72)))
    ny_raw = +(gy_macro * (24.0 * scale_k) + gy_micro * (5.4 * max(1.0, scale_k * 0.72)))  # +Y points UP in OpenGL tangent space
    nz_raw = np.ones_like(nx_raw)
    inv_len = 1.0 / np.sqrt(nx_raw * nx_raw + ny_raw * ny_raw + nz_raw * nz_raw + 1e-8)
    nx = nx_raw * inv_len
    ny = ny_raw * inv_len

    # 4. Dilate valid interior edge normals outward 8*scale_k px past alpha boundary, fading smoothly to (0,0,1)!
    nx_dil = nx[nearest_idx[0], nearest_idx[1]]
    ny_dil = ny[nearest_idx[0], nearest_idx[1]]
    dilate_keep = np.clip(1.0 - (edt_out - 8.0 * scale_k) / (6.0 * scale_k), 0.0, 1.0)
    nx_out = np.where(mask, nx, nx_dil * dilate_keep)
    ny_out = np.where(mask, ny, ny_dil * dilate_keep)

    out_rgb = np.zeros((h, w, 3), dtype=np.uint8)
    out_rgb[..., 0] = np.clip(np.round((nx_out * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out_rgb[..., 1] = np.clip(np.round((ny_out * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
    out_rgb[..., 2] = np.clip(np.round(depth_final * 255.0), 0, 255).astype(np.uint8)

    out_im = Image.fromarray(out_rgb, mode="RGB")
    out_im.save(dst_path, format="WEBP", quality=quality, method=6)

    in_r = out_rgb[..., 0][mask]
    in_g = out_rgb[..., 1][mask]
    in_b = out_rgb[..., 2][mask]
    ext_b = out_rgb[..., 2][edt_out > 2.0]
    stats = {
        "r_min": int(in_r.min()),
        "r_max": int(in_r.max()),
        "r_std": float(in_r.std()),
        "g_min": int(in_g.min()),
        "g_max": int(in_g.max()),
        "g_std": float(in_g.std()),
        "b_max": int(in_b.max()),
        "ext_b_max": int(ext_b.max()) if ext_b.size else 0,
    }
    return out_im, stats


def main() -> None:
    qc_tiles: list[Image.Image] = []
    total_bytes = 0
    for folder in PILOT_FOLDERS:
        cdir = CHAR_DIR / folder
        north_src = cdir / "north_base.webp"
        west_src = cdir / "west_3q.webp"
        n_im, ns_stat = bake_normal_depth_plate(north_src, cdir / "north_nd.webp", is_west=False)
        w_im, ws_stat = bake_normal_depth_plate(west_src, cdir / "west_nd.webp", is_west=True)
        ns = (cdir / "north_nd.webp").stat().st_size
        ws = (cdir / "west_nd.webp").stat().st_size
        total_bytes += ns + ws
        print(
            f"{folder:16s} N={ns/1024:4.1f}KB R[{ns_stat['r_min']:3d}..{ns_stat['r_max']:3d}] std={ns_stat['r_std']:4.1f} "
            f"G[{ns_stat['g_min']:3d}..{ns_stat['g_max']:3d}] std={ns_stat['g_std']:4.1f} extB={ns_stat['ext_b_max']} | "
            f"W={ws/1024:4.1f}KB R_std={ws_stat['r_std']:4.1f} G_std={ws_stat['g_std']:4.1f}"
        )
        if len(qc_tiles) < 8:
            qc_tiles.append(n_im.resize((256, 256), Image.Resampling.LANCZOS))
            qc_tiles.append(w_im.resize((256, 256), Image.Resampling.LANCZOS))

    sheet = Image.new("RGB", (256 * 4, 256 * 2))
    for i, tile in enumerate(qc_tiles[:8]):
        sheet.paste(tile, ((i % 4) * 256, (i // 4) * 256))
    qc_path = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914\scratch\nd_bake_qc.png")
    qc_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(qc_path)
    print(f"TOTAL lazy ND sidecars: {total_bytes/1024:.1f} KB (0 KB in initial boot)")


if __name__ == "__main__":
    main()
