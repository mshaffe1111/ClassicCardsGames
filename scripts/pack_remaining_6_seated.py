"""
Stage 3A Packer:
1. Extract all 6 brand-new full-seated 3/4 stop-motion plates (Hank/mule, Shelldon/tortoise,
   Glimmer/magpie, Jinx/monkey, Beau/peacock, Camille/chameleon) into canonical 768x1152
   RGBA `west_3q.webp` (rembg isnet-general-use + hole-free interior fill + dark-key decon +
   feet/boots planted solidly at y = 0.970, border4pxMaxAlpha == 0).
2. Render a labeled 6-panel QA + UV-ruler contact sheet so we inspect silhouette matte quality
   at 1:1 AND read exact `west_grip_cap` ROIs, `westFeetUv`, and `westEye` coords with zero guesswork!
3. Also repair the 3 minor alpha flaws spotted on existing plates:
   - `sly_cat/actions_core_2x2.webp` quadrants (1,0) & (0,1) notched tank-top holes
   - `peacock/north_base.webp` two dark studio triangles trapped under elbows
   - `chameleon/north_base.webp` faint dark edge under spiral tail
"""
import os
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from rembg import remove, new_session

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)

OUT_W, OUT_H = 768, 1152

SEATED_6 = [
    ("mule", "v3_seated_mule_raw_1797276690070.jpg", 0.970),
    ("tortoise", "v3_seated_tortoise_raw_1797276687366.jpg", 0.970),
    ("magpie", "v3_seated_magpie_raw_1797276710904.jpg", 0.970),
    ("monkey", "v3_seated_monkey_raw_1797276686539.jpg", 0.970),
    ("peacock", "v3_seated_peacock_raw_1797276693477.jpg", 0.970),
    ("chameleon", "v3_seated_chameleon_raw_1797276704754.jpg", 0.970),
]


def sample_studio_bg(arr_rgb: np.ndarray) -> np.ndarray:
    corners = np.concatenate([
        arr_rgb[:24, :24].reshape(-1, 3),
        arr_rgb[:24, -24:].reshape(-1, 3),
        arr_rgb[-24:, :24].reshape(-1, 3),
        arr_rgb[-24:, -24:].reshape(-1, 3),
    ], axis=0)
    return np.median(corners, axis=0)


def extract_full_seated_rgba(img_rgb: Image.Image, sess) -> Image.Image:
    """
    Hybrid neural (isnet-general-use) + dark-studio exterior validation:
    - Uses rembg isnet-general-use for silky fine hair/feather/whisker edges.
    - Guarantees ZERO interior holes (dark boots, dark jeans, black magpie feathers)
      via enclosed-hole filling gated by color distance from flat studio backdrop.
    - Guarantees ZERO dark backdrop pockets left between legs/arms/tail!
    - Decontaminates dark studio fringe spill cleanly.
    """
    arr = np.asarray(img_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    bg = sample_studio_bg(arr)

    matted = remove(
        img_rgb.convert("RGB"),
        session=sess,
        alpha_matting=True,
        alpha_matting_foreground_threshold=238,
        alpha_matting_background_threshold=16,
        alpha_matting_erode_size=5,
    )
    m_arr = np.asarray(matted, dtype=np.float32)
    alpha = m_arr[:, :, 3] / 255.0

    # Measure flat studio backdrop similarity
    dist = np.linalg.norm(arr - bg[None, None, :], axis=2)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    ml = ndimage.uniform_filter(lum, size=5)
    msq = ndimage.uniform_filter(lum * lum, size=5)
    lstd = np.sqrt(np.maximum(0.0, msq - ml * ml))

    # Strip any residual flat studio charcoal patches that rembg left trapped (e.g. between boots/knees/tail)
    flat_bg = (dist < 10.0) & (lstd < 2.2)
    # Only punch out flat_bg regions that are reasonably sized (>120px) and NOT tiny pupils/buttons
    fb_lbl, n_fb = ndimage.label(flat_bg)
    for fi in range(1, n_fb + 1):
        fm = fb_lbl == fi
        if int(fm.sum()) >= 140:
            # Make sure it's genuinely near-bg median color
            med_d = float(np.median(dist[fm]))
            if med_d < 7.2:
                alpha = np.where(fm, 0.0, alpha)

    # Keep main silhouette + nearby fine feathers/fur/straw tips
    fg_bin = alpha > 0.08
    lbl, n_lbl = ndimage.label(fg_bin)
    if n_lbl > 1:
        sizes = ndimage.sum(fg_bin, lbl, range(1, n_lbl + 1))
        main_lbl = int(np.argmax(sizes)) + 1
        main_dil = ndimage.binary_dilation(lbl == main_lbl, iterations=18)
        keep = (lbl == main_lbl) | (fg_bin & main_dil)
        alpha = np.where(keep, alpha, 0.0)

    # Fill genuinely interior character holes (dark denim, black talons, leather laces)
    # while NEVER filling enclosed studio-bg gaps (like loop of monkey/chameleon tail or gap between legs!)
    solid = alpha > 0.45
    filled = ndimage.binary_fill_holes(solid)
    holes = filled & (~solid)
    if np.any(holes):
        hlbl, nh = ndimage.label(holes)
        for hi in range(1, nh + 1):
            hm = hlbl == hi
            area = int(hm.sum())
            med_d = float(np.median(dist[hm]))
            med_std = float(np.median(lstd[hm]))
            # If the enclosed region has real texture or differs strongly from flat studio charcoal, it's character material!
            if (med_d > 11.5) or (med_std > 3.5 and med_d > 7.5) or (area < 90):
                alpha = np.where(hm, 1.0, alpha)

    # Suppress faint < 3% alpha haze
    alpha = np.where(alpha < 0.035, 0.0, alpha)

    # Dark studio background decontamination on semi-transparent hair/feather fringe
    semi = (alpha > 0.03) & (alpha < 0.96)
    safe_a = np.maximum(alpha, 0.16)[:, :, None]
    unmixed = np.clip((arr - (1.0 - alpha[:, :, None]) * bg[None, None, :]) / safe_a, 0.0, 255.0)
    solid_core = alpha > 0.90
    if np.any(solid_core):
        _, idx_near = ndimage.distance_transform_edt(~solid_core, return_indices=True)
        nearest_rgb = arr[idx_near[0], idx_near[1]]
        tip_w = np.clip((0.52 - alpha) / 0.44, 0.0, 1.0)[:, :, None]
        semi_rgb = unmixed * (1.0 - tip_w * 0.52) + nearest_rgb * (tip_w * 0.52)
    else:
        semi_rgb = unmixed
    rgb_out = np.where(semi[:, :, None], semi_rgb, arr)

    # Strict border4pxMaxAlpha == 0
    alpha[:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, :4] = 0.0
    alpha[:, -4:] = 0.0

    rgba = np.dstack([
        np.clip(rgb_out, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    return Image.fromarray(rgba, mode="RGBA")


def fit_768x1152(rgba: Image.Image, foot_y_norm: float = 0.970) -> Image.Image:
    a = np.asarray(rgba)[:, :, 3]
    ys, xs = np.where(a > 24)
    y0, y1 = int(ys.min()), int(ys.max())
    x0, x1 = int(xs.min()), int(xs.max())
    crop = rgba.crop((x0, y0, x1 + 1, y1 + 1))
    cw, ch = crop.size

    # Target height ~91.2% of OUT_H (from y ~ 5.8% down to foot_y_norm = 97.0%), max width 92% of OUT_W
    max_h = int(OUT_H * 0.912)
    max_w = int(OUT_W * 0.920)
    scale = min(max_h / ch, max_w / cw)
    nw = max(8, int(round(cw * scale)))
    nh = max(8, int(round(ch * scale)))
    resized = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    px = (OUT_W - nw) // 2
    py = int(round(OUT_H * foot_y_norm)) - nh
    canvas.paste(resized, (px, max(8, py)), resized)

    # Enforce strict border4pxMaxAlpha == 0 after paste
    ca = np.asarray(canvas, dtype=np.uint8).copy()
    ca[:4, :, 3] = 0
    ca[-4:, :, 3] = 0
    ca[:, :4, 3] = 0
    ca[:, -4:, 3] = 0
    return Image.fromarray(ca, mode="RGBA")


def repair_existing_minor_alpha_flaws():
    """Fix the 3 small alpha artifacts noticed during 1:1 inspection."""
    # 1. sly_cat/actions_core_2x2.webp: repair missing tank-top notch in quad (1,0) & slit in quad (0,1)
    #    by compositing sly_cat/north_base.webp (resized to 768x768) cleanly BEHIND the bottom waist band
    #    STRICTLY where north_base torso pixels exist AND the action cell had an accidental transparent bite!
    cat_dir = OUT_ROOT / "sly_cat"
    act_path = cat_dir / "actions_core_2x2.webp"
    nb_path = cat_dir / "north_base.webp"
    if act_path.exists() and nb_path.exists():
        act = Image.open(act_path).convert("RGBA")
        nb = Image.open(nb_path).convert("RGBA").resize((768, 768), Image.Resampling.LANCZOS)
        nb_arr = np.asarray(nb, dtype=np.uint8)
        act_arr = np.asarray(act, dtype=np.uint8).copy()

        # Repair quadrant (1,0) [x:768..1536, y:0..768] and quadrant (0,1) [x:0..768, y:768..1536]
        for (qx, qy, y_band_start, y_band_end, x_band_start, x_band_end) in [
            (768, 0, 560, 745, 250, 540),    # top-right belly notch between paws
            (0, 768, 615, 745, 260, 520),    # bottom-left small slit under paws
        ]:
            cell = act_arr[qy:qy+768, qx:qx+768].copy()
            # Only fill transparent or semi-transparent interior gaps inside the torso ROI using north_base torso
            # Find where cell has alpha < 220 inside the torso box, where north_base is solid charcoal tank/cardigan
            roi_mask = np.zeros((768, 768), dtype=bool)
            roi_mask[y_band_start:y_band_end, x_band_start:x_band_end] = True
            # Keep soft bottom fade identical to north_base
            hole_px = roi_mask & (cell[:, :, 3] < 210) & (nb_arr[:, :, 3] > 20)
            # Blend north_base underneath cell (alpha-under compositing) strictly in torso ROI!
            fg_a = cell[:, :, 3:4].astype(np.float32) / 255.0
            bg_a = nb_arr[:, :, 3:4].astype(np.float32) / 255.0
            out_a = fg_a + bg_a * (1.0 - fg_a)
            safe_a = np.maximum(out_a, 1e-5)
            out_rgb = (cell[:, :, :3].astype(np.float32) * fg_a + nb_arr[:, :, :3].astype(np.float32) * bg_a * (1.0 - fg_a)) / safe_a
            comp = np.dstack([np.clip(out_rgb, 0, 255), np.clip(out_a * 255.0, 0, 255)]).astype(np.uint8)
            cell = np.where(hole_px[:, :, None], comp, cell)
            act_arr[qy:qy+768, qx:qx+768] = cell

        repaired_cat = Image.fromarray(act_arr, mode="RGBA")
        repaired_cat.save(act_path, "WEBP", quality=92, method=6)
        repaired_cat.save(SCRATCH / "qa_sly_cat_actions_repaired.png")
        print("[REPAIR] Fixed sly_cat/actions_core_2x2.webp torso notches!")

    # 2. peacock/north_base.webp: strip the two trapped dark studio charcoal triangles between arms and crimson shirt
    pc_path = OUT_ROOT / "peacock" / "north_base.webp"
    if pc_path.exists():
        im = Image.open(pc_path).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32).copy()
        h, w, _ = arr.shape
        yy, xx = np.mgrid[0:h, 0:w]
        # Under-arm triangle pockets sit strictly in y in [0.70..0.88]*h, x in [0.22..0.34]*w and [0.64..0.78]*w
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        sat = np.max(arr[:, :, :3], axis=2) - np.min(arr[:, :, :3], axis=2)
        in_pockets = (
            (yy > int(h * 0.69)) & (yy < int(h * 0.87)) &
            (((xx > int(w * 0.21)) & (xx < int(w * 0.35))) | ((xx > int(w * 0.64)) & (xx < int(w * 0.79))))
        )
        # Studio charcoal triangle is very dark (lum < 38) and low saturation (sat < 16) — unlike crimson silk (high R-G) or teal feathers!
        dark_bg = in_pockets & (arr[:, :, 3] > 10) & (lum < 38.0) & (sat < 16.0)
        lbl, n = ndimage.label(dark_bg)
        clean = np.zeros_like(dark_bg)
        for li in range(1, n + 1):
            m = lbl == li
            if int(m.sum()) >= 80:
                clean |= m
        if np.any(clean):
            clean_dil = ndimage.binary_dilation(clean, iterations=1)
            arr[:, :, 3] = np.where(clean, 0.0, np.where(clean_dil, arr[:, :, 3] * 0.35, arr[:, :, 3]))
            out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
            out.save(pc_path, "WEBP", quality=92, method=6)
            print(f"[REPAIR] Stripped {int(clean.sum())} trapped underarm bg px from peacock/north_base.webp")

    # 3. chameleon/north_base.webp: strip dark charcoal haze tucked under spiral tail at bottom-right
    ch_path = OUT_ROOT / "chameleon" / "north_base.webp"
    if ch_path.exists():
        im = Image.open(ch_path).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32).copy()
        h, w, _ = arr.shape
        yy, xx = np.mgrid[0:h, 0:w]
        lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        sat = np.max(arr[:, :, :3], axis=2) - np.min(arr[:, :, :3], axis=2)
        tail_pocket = (yy > int(h * 0.74)) & (xx > int(w * 0.68)) & (arr[:, :, 3] > 10) & (lum < 42.0) & (sat < 18.0)
        lbl, n = ndimage.label(tail_pocket)
        clean = np.zeros_like(tail_pocket)
        for li in range(1, n + 1):
            m = lbl == li
            if int(m.sum()) >= 60:
                clean |= m
        if np.any(clean):
            arr[:, :, 3] = np.where(clean, 0.0, arr[:, :, 3])
            out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")
            out.save(ch_path, "WEBP", quality=92, method=6)
            print(f"[REPAIR] Stripped {int(clean.sum())} trapped tail-pocket bg px from chameleon/north_base.webp")


def main():
    sess = new_session("isnet-general-use")
    repair_existing_minor_alpha_flaws()

    cell_w, cell_h = 384, 576
    qa = Image.new("RGB", (cell_w * 6, cell_h * 2), (24, 30, 34))
    draw = ImageDraw.Draw(qa)

    # Warm sunlit sandstone checkerboard to instantly expose any dark fringe or holes!
    checker = Image.new("RGB", (cell_w, cell_h), (196, 180, 152))
    cd = ImageDraw.Draw(checker)
    for y in range(0, cell_h, 24):
        for x in range(0, cell_w, 24):
            if ((x // 24) + (y // 24)) % 2 == 0:
                cd.rectangle([x, y, x + 23, y + 23], fill=(172, 156, 130))

    metrics = {}
    for idx, (char_dir, raw_fn, foot_y) in enumerate(SEATED_6):
        raw_path = ART_DIR / raw_fn
        img_rgb = Image.open(raw_path).convert("RGB")
        rgba = extract_full_seated_rgba(img_rgb, sess)
        fitted = fit_768x1152(rgba, foot_y_norm=foot_y)

        out_dir = OUT_ROOT / char_dir
        out_dir.mkdir(parents=True, exist_ok=True)
        west_path = out_dir / "west_3q.webp"
        fitted.save(west_path, "WEBP", quality=92, method=6)

        # Measure foot bottom coordinates automatically from bottom 6% alpha pixels
        a = np.asarray(fitted)[:, :, 3]
        border_max = int(max(a[:4, :].max(), a[-4:, :].max(), a[:, :4].max(), a[:, -4:].max()))
        foot_band = a[int(OUT_H * 0.90):, :] > 120
        flbl, nf = ndimage.label(foot_band)
        foot_pts = []
        for fi in range(1, nf + 1):
            fm = flbl == fi
            if int(fm.sum()) > 250:
                fys, fxs = np.where(fm)
                foot_pts.append((float(fxs.mean() / OUT_W), float((fys.max() + int(OUT_H * 0.90)) / OUT_H)))
        foot_pts.sort(key=lambda p: p[0])

        metrics[char_dir] = {
            "bytes": west_path.stat().st_size,
            "border4pxMaxAlpha": border_max,
            "footPoints": foot_pts,
        }
        print(f"[PACK-6] {char_dir}: {west_path.stat().st_size // 1024}KB, border4MaxA={border_max}, feet={[(round(u,3), round(v,3)) for u,v in foot_pts]}")

        cx = idx * cell_w
        thumb = fitted.resize((cell_w, cell_h), Image.Resampling.LANCZOS)

        # Row 0: over sunlit sandstone checker
        qa.paste(checker, (cx, 0))
        qa.paste(thumb, (cx, 0), thumb)
        draw.rectangle([cx + 6, 6, cx + 220, 28], fill=(14, 18, 22))
        draw.text((cx + 12, 11), f"{char_dir} (768x1152)", fill=(255, 240, 190))

        # Row 1: dark studio + crisp 0.10 UV ruler grid for exact grip/eye/foot measurement!
        qa.paste(thumb, (cx, cell_h), thumb)
        for step in range(1, 10):
            gx = cx + int(cell_w * step / 10.0)
            gy = cell_h + int(cell_h * step / 10.0)
            draw.line([(gx, cell_h), (gx, cell_h * 2)], fill=(80, 220, 255), width=1)
            draw.line([(cx, gy), (cx + cell_w, gy)], fill=(80, 220, 255), width=1)
            draw.text((gx + 2, cell_h + 4), f".{step}", fill=(140, 245, 255))
            draw.text((cx + 4, gy + 2), f".{step}", fill=(255, 230, 120))

    qa_path = SCRATCH / "qa_remaining_6_seated_uv.png"
    qa.save(qa_path)
    (SCRATCH / "remaining_6_seated_metrics.json").write_text(json.dumps(metrics, indent=2))
    print(f"[PACK-6] Saved QA + UV ruler -> {qa_path}")


if __name__ == "__main__":
    main()
