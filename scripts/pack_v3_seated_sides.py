"""
Pack the 4 brand-new full-body seated 3/4 side plates (Gus, Hector, Sunny, Cleo)
into public/art/characters/<char>/west_3q.webp (768x1152 RGBA, hole-free, zero-halo)
AND extract razor-clean Layer-3 foreground grip caps (west_grip_cap.webp) + exact
normalized grip-center metadata so every rival's hooves/paws/trunk physically wrap
over their curved V3 card fan!
"""
import json
import os
from collections import deque
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ART_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914"
OUT_ROOT = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters"
QA_PATH = os.path.join(ART_DIR, "scratch", "qa_v3_seated_sides_contact.png")

# (char_dir, raw_filename, grip_roi_norm (x0, y0, x1, y1) in cropped/fitted 768x1152 space)
# Grip ROIs tightly isolate ONLY the foreground gripping hoof / paw / curled trunk-tip pixels
# that should sit IN FRONT of the bottom edge of the live 3D card fan!
SPECS = [
    (
        "sloppy_pig",
        "v3_seated_sloppy_pig_raw_v2_1797210186741.jpg",
        # Gus: foreground curled split hoof + far hoof tips holding cards at right-front chest
        [(0.48, 0.45, 0.86, 0.56)],
    ),
    (
        "elephant",
        "v3_seated_elephant_raw_1797210170087.jpg",
        # Hector: foreground cupped gray paw + curled trunk tip + far cupped paw cradling cards from underneath!
        [(0.38, 0.525, 0.93, 0.67)],
    ),
    (
        "golden_retriever",
        "v3_seated_golden_retriever_raw_1797210169871.jpg",
        # Sunny: foreground cupped golden paw + far paw with red wrist bracelet
        [(0.47, 0.43, 0.89, 0.56)],
    ),
    (
        "sly_cat",
        "v3_seated_sly_cat_raw_1797210170551.jpg",
        # Cleo: strictly her two foreground gray tabby paws (ZERO chest fur!)
        [(0.42, 0.465, 0.65, 0.565), (0.57, 0.405, 0.74, 0.515)],
    ),
]

OUT_W, OUT_H = 768, 1152


def extract_dark_slate_rgba(img_rgb: Image.Image) -> Image.Image:
    """
    Border-connected exterior-only flood fill against uniform dark slate-charcoal (#141A1E)
    + scipy.ndimage.binary_fill_holes so interior dark clothes/boots/shadows NEVER get holes!
    """
    arr = np.asarray(img_rgb, dtype=np.float32)
    h, w, _ = arr.shape

    # Sample background color strictly from the 4 corners (median over 16x16 patches)
    corners = np.concatenate([
        arr[:16, :16].reshape(-1, 3),
        arr[:16, -16:].reshape(-1, 3),
        arr[-16:, :16].reshape(-1, 3),
        arr[-16:, -16:].reshape(-1, 3),
    ], axis=0)
    bg = np.median(corners, axis=0)

    # Color distance to dark slate studio key (p95 of true studio backdrop is 3.7..5.2 RGB!)
    dist = np.linalg.norm(arr - bg[None, None, :], axis=2)

    # Local texture smoothness (studio matte backdrop is glass-smooth; dark boots/jeans/fur have woven texture!)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    mean_lum = ndimage.uniform_filter(lum, size=5)
    mean_sq = ndimage.uniform_filter(lum * lum, size=5)
    local_std = np.sqrt(np.maximum(0.0, mean_sq - mean_lum * mean_lum))

    # Studio slate has a distinctive cool tint (B - R ≈ +8..+9); warm brown boots, fur & shadows have lower B - R
    cool_slate = (arr[:, :, 2] - arr[:, :, 0]) >= 2.5

    # Strict exterior flood-fill candidate: stops dead at dark denim, leather boots & neck fur!
    bg_cand = (dist < 10.5) & (local_std < 3.8) & cool_slate
    # Seed strictly from outer 3px border
    seed = np.zeros((h, w), dtype=bool)
    seed[:3, :] = bg_cand[:3, :]
    seed[-3:, :] = bg_cand[-3:, :]
    seed[:, :3] = bg_cand[:, :3]
    seed[:, -3:] = bg_cand[:, -3:]

    # Connected component propagation restricted to bg_cand
    labeled, _ = ndimage.label(bg_cand)
    border_labels = np.unique(labeled[seed])
    border_labels = border_labels[border_labels > 0]
    ext_bg = np.isin(labeled, border_labels)

    # Absorb only the immediate 2px anti-aliased JPEG silhouette fringe (strictly close to bg!)
    for _ in range(2):
        ext_bg = ext_bg | (ndimage.binary_dilation(ext_bg, iterations=1) & (dist < 14.5) & cool_slate)

    # Foreground binary mask + strict interior hole fill (ZERO interior blue/black clothing holes!)
    fg = ~ext_bg
    fg = ndimage.binary_fill_holes(fg)

    # Remove tiny isolated exterior dust specks (< 250 px)
    fg_lbl, n_fg = ndimage.label(fg)
    if n_fg > 1:
        sizes = np.bincount(fg_lbl.ravel())
        sizes[0] = 0
        main_lbl = sizes.argmax()
        fg = fg_lbl == main_lbl

    # Compute crisp anti-aliased alpha along the outer 1.5px silhouette edge (100% solid interior!)
    inner = ndimage.binary_erosion(fg, iterations=2)
    outer = ndimage.binary_dilation(fg, iterations=1)
    fringe = outer & ~inner

    alpha = np.where(fg, 1.0, 0.0).astype(np.float32)
    fringe_alpha = np.clip((dist - 7.5) / 14.0, 0.0, 1.0)
    alpha[fringe] = np.where(fg[fringe], np.maximum(0.35, fringe_alpha[fringe]), fringe_alpha[fringe] * 0.35)
    alpha = ndimage.gaussian_filter(alpha, sigma=0.65)
    alpha[inner] = 1.0
    alpha[~outer] = 0.0

    # Enforce strict border4pxMaxAlpha == 0
    alpha[:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, :4] = 0.0
    alpha[:, -4:] = 0.0

    # Gentle dark-slate spill decontamination on semi-transparent edge pixels
    rgb_out = arr.copy()
    semi = (alpha > 0.02) & (alpha < 0.98)
    a_safe = np.clip(alpha[semi], 0.28, 1.0)[:, None]
    decon = (rgb_out[semi] - bg[None, :] * (1.0 - a_safe)) / a_safe
    rgb_out[semi] = np.clip(0.55 * decon + 0.45 * rgb_out[semi], 0.0, 255.0)

    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(rgb_out, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def fit_full_seated_canvas(rgba_img: Image.Image) -> Image.Image:
    """
    Fit extracted seated character cleanly into 768x1152 with consistent anatomical scale:
    - Boots/feet planted consistently at bottom y = 0.972 * OUT_H (zero floating!)
    - Top of head/ears near y = 0.05..0.08 * OUT_H
    - Horizontally centered with generous right-side room for reaching paws/trunk.
    """
    a = np.asarray(rgba_img)[:, :, 3]
    ys, xs = np.where(a > 24)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    crop = rgba_img.crop((x0, y0, x1 + 1, y1 + 1))
    cw, ch = crop.size

    # Target height = 91.5% of OUT_H (from y = 5.7% to y = 97.2%), max width = 92% of OUT_W
    max_h = int(OUT_H * 0.915)
    max_w = int(OUT_W * 0.92)
    scale = min(max_h / ch, max_w / cw)
    nw, nh = max(8, int(round(cw * scale))), max(8, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    px = (OUT_W - nw) // 2
    py = int(OUT_H * 0.972) - nh  # Plant feet solidly at 97.2% down!
    canvas.paste(resized, (px, max(8, py)), resized)
    return canvas


def extract_grip_cap(fitted_rgba: Image.Image, rois: list) -> tuple[Image.Image, dict]:
    """
    Extract pixel-perfect foreground paws/hooves/trunk-tip cap aligned 1:1 with fitted_rgba!
    Uses smooth elliptical/box feathering inside the specified hand/trunk ROI so wrist/arm
    transitions blend invisibly onto the identical base plate underneath with ZERO cut seam!
    """
    arr = np.asarray(fitted_rgba, dtype=np.float32)
    h, w, _ = arr.shape
    mask = np.zeros((h, w), dtype=np.float32)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / w
    yn = yy / h

    for (rx0, ry0, rx1, ry1) in rois:
        # Soft-edged rounded box mask strictly isolating foreground hands/hooves/trunk
        feath_x = 0.032
        feath_y = 0.025
        mx = np.clip((xn - rx0) / feath_x, 0.0, 1.0) * np.clip((rx1 - xn) / feath_x, 0.0, 1.0)
        my = np.clip((yn - ry0) / feath_y, 0.0, 1.0) * np.clip((ry1 - yn) / feath_y, 0.0, 1.0)
        mask = np.maximum(mask, mx * my)

    # Multiply with character's own silhouette alpha (pixel-exact alignment!)
    out = arr.copy()
    out[:, :, 3] = np.clip(arr[:, :, 3] * mask, 0.0, 255.0)
    out[:4, :, 3] = 0
    out[-4:, :, 3] = 0
    out[:, :4, 3] = 0
    out[:, -4:, 3] = 0

    grip_img = Image.fromarray(out.astype(np.uint8), mode="RGBA")

    # Compute exact grip centroid & bounds for automatic card-fan placement!
    ga = out[:, :, 3]
    ys, xs = np.where(ga > 60)
    info = {
        "u_min": float(xs.min() / w) if len(xs) else 0.5,
        "u_max": float(xs.max() / w) if len(xs) else 0.8,
        "u_center": float(xs.mean() / w) if len(xs) else 0.65,
        "v_min": float(ys.min() / h) if len(ys) else 0.44,
        "v_max": float(ys.max() / h) if len(ys) else 0.56,
        "v_center": float(ys.mean() / h) if len(ys) else 0.50,
    }
    return grip_img, info


def main():
    os.makedirs(os.path.dirname(QA_PATH), exist_ok=True)
    # QA contact sheet: 4 columns x 2 rows (Top row: full seated on green/slate checker; Bottom row: grip cap on magenta-tinted base)
    cell_w, cell_h = 384, 576
    qa = Image.new("RGB", (cell_w * 4, cell_h * 2), (24, 30, 34))
    draw = ImageDraw.Draw(qa)

    # Subtle checkerboard background for Row 0 to expose any halos/holes immediately
    checker = Image.new("RGB", (cell_w, cell_h), (48, 128, 72))
    cd = ImageDraw.Draw(checker)
    for y in range(0, cell_h, 24):
        for x in range(0, cell_w, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                cd.rectangle([x, y, x + 23, y + 23], fill=(64, 152, 88))

    results = {}
    for idx, (char_dir, raw_fn, rois) in enumerate(SPECS):
        raw_path = os.path.join(ART_DIR, raw_fn)
        img_rgb = Image.open(raw_path).convert("RGB")
        rgba = extract_dark_slate_rgba(img_rgb)
        fitted = fit_full_seated_canvas(rgba)
        grip, grip_info = extract_grip_cap(fitted, rois)

        out_dir = os.path.join(OUT_ROOT, char_dir)
        west_path = os.path.join(out_dir, "west_3q.webp")
        grip_path = os.path.join(out_dir, "west_grip_cap.webp")
        fitted.save(west_path, "WEBP", quality=92, method=6)
        grip.save(grip_path, "WEBP", quality=92, method=6)

        a = np.asarray(fitted)[:, :, 3]
        border_max = int(max(a[:4, :].max(), a[-4:, :].max(), a[:, :4].max(), a[:, -4:].max()))
        results[char_dir] = {
            "west_bytes": os.path.getsize(west_path),
            "grip_bytes": os.path.getsize(grip_path),
            "border4pxMaxAlpha": border_max,
            "grip": grip_info,
        }
        print(f"[PACK-SEATED] {char_dir}: west={os.path.getsize(west_path)//1024}KB, grip={os.path.getsize(grip_path)//1024}KB, borderMaxA={border_max}, grip_center=({grip_info['u_center']:.3f}, {grip_info['v_center']:.3f})")

        # Paint QA column
        cx = idx * cell_w
        # Row 0: Full seated over bright emerald checker (exposes any holes or gray halos!)
        qa.paste(checker, (cx, 0))
        thumb = fitted.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
        qa.paste(thumb, (cx, 0), thumb)
        draw.rectangle([cx + 6, 6, cx + 190, 28], fill=(10, 14, 18))
        draw.text((cx + 12, 11), f"{char_dir} (768x1152)", fill=(255, 240, 190))

        # Row 1: Dimmed base + dummy red card fan + bright Layer-3 grip cap ON TOP (visual proof of Paw Sandwich!)
        dim_base = fitted.copy()
        ba = np.asarray(dim_base, dtype=np.float32)
        ba[:, :, :3] *= 0.45
        dim_thumb = Image.fromarray(ba.astype(np.uint8), mode="RGBA").resize((cell_w, cell_h), Image.Resampling.LANCZOS)
        qa.paste(dim_thumb, (cx, cell_h), dim_thumb)
        # Draw a simulated red playing-card fan right at grip_center BEFORE pasting grip cap!
        gx = cx + int(grip_info["u_center"] * cell_w)
        gy = cell_h + int((grip_info["v_center"] - 0.04) * cell_h)
        draw.rectangle([gx - 42, gy - 44, gx + 42, gy + 14], fill=(185, 34, 34), outline=(255, 235, 200), width=2)
        grip_thumb = grip.resize((cell_w, cell_h), Image.Resampling.LANCZOS)
        qa.paste(grip_thumb, (cx, cell_h), grip_thumb)
        draw.rectangle([cx + 6, cell_h + 6, cx + 230, cell_h + 28], fill=(10, 14, 18))
        draw.text((cx + 12, cell_h + 11), f"3-Layer Grip Proof (u={grip_info['u_center']:.2f},v={grip_info['v_center']:.2f})", fill=(140, 255, 190))

    qa.save(QA_PATH)
    print(f"[PACK-SEATED] Saved QA sheet -> {QA_PATH}")


if __name__ == "__main__":
    main()
