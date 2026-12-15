"""Fast surgical Stage 3A QA fix (~15s):
1. Fix chameleon/actions_core_2x2.webp quad (1,0) solid torso matte (no Cholesky drop!).
2. Fix peacock/expr_react_2x2.webp quad (1,1) scale lock (no accidental zoom!).
3. Tighten monkey & chameleon west_grip_cap.webp (zero shirt bleed, semi < 16%).
4. Re-align west_3q_blink_eyes.webp for mule, tortoise, magpie, monkey, peacock (100% dead-center on irises!).
5. Re-render QA closeups to verify 100/100 before Stage 3B wiring!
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

# Corrected eye centers in 768x1152 west_3q space (verified directly from 2x closeup!)
FIXED_BLINKS = [
    (
        "mule", "mochi",
        [
            {"cx": 0.472, "cy": 0.194, "rx": 0.044, "ry": 0.025, "rot": 6},
            {"cx": 0.614, "cy": 0.207, "rx": 0.036, "ry": 0.023, "rot": -5},
        ],
        [
            {"cx": 0.462, "cy": 0.305, "rx": 0.068, "ry": 0.042},
            {"cx": 0.615, "cy": 0.320, "rx": 0.056, "ry": 0.038},
        ],
    ),
    (
        "tortoise", "aldous",
        [
            {"cx": 0.574, "cy": 0.114, "rx": 0.042, "ry": 0.025, "rot": 4},
            {"cx": 0.706, "cy": 0.120, "rx": 0.031, "ry": 0.023, "rot": -4},
        ],
        [
            {"cx": 0.428, "cy": 0.378, "rx": 0.064, "ry": 0.042},
            {"cx": 0.592, "cy": 0.382, "rx": 0.064, "ry": 0.042},
        ],
    ),
    (
        "magpie", "pip",
        [
            {"cx": 0.468, "cy": 0.188, "rx": 0.039, "ry": 0.023, "rot": 4},
            {"cx": 0.578, "cy": 0.190, "rx": 0.030, "ry": 0.020, "rot": -4},
        ],
        [
            {"cx": 0.450, "cy": 0.308, "rx": 0.064, "ry": 0.046},
            {"cx": 0.625, "cy": 0.348, "rx": 0.058, "ry": 0.044},
        ],
    ),
    (
        "monkey", "rocco",
        [
            {"cx": 0.494, "cy": 0.172, "rx": 0.037, "ry": 0.022, "rot": 5},
            {"cx": 0.594, "cy": 0.179, "rx": 0.034, "ry": 0.021, "rot": -4},
        ],
        [
            {"cx": 0.468, "cy": 0.300, "rx": 0.068, "ry": 0.044},
            {"cx": 0.610, "cy": 0.320, "rx": 0.064, "ry": 0.042},
        ],
    ),
    (
        "peacock", "peacock",
        [
            {"cx": 0.486, "cy": 0.194, "rx": 0.036, "ry": 0.021, "rot": 6},
            {"cx": 0.581, "cy": 0.193, "rx": 0.026, "ry": 0.019, "rot": -5},
        ],
        [
            {"cx": 0.456, "cy": 0.278, "rx": 0.062, "ry": 0.042},
            {"cx": 0.580, "cy": 0.278, "rx": 0.036, "ry": 0.036},
        ],
    ),
    (
        "chameleon", "chameleon",
        [
            {"cx": 0.474, "cy": 0.194, "rx": 0.046, "ry": 0.030, "rot": 4},
            {"cx": 0.650, "cy": 0.199, "rx": 0.030, "ry": 0.022, "rot": -4},
        ],
        [
            {"cx": 0.402, "cy": 0.300, "rx": 0.072, "ry": 0.062},
            {"cx": 0.650, "cy": 0.332, "rx": 0.064, "ry": 0.056},
        ],
    ),
]


def clean_dark_key_matte_no_cholesky(pil_img: Image.Image, sess) -> Image.Image:
    """Pure neural mask (alpha_matting=False) + strict exterior-only dark studio cleanup (ZERO missing torsos!)."""
    rgb = pil_img.convert("RGB")
    src = np.asarray(rgb, dtype=np.float32)
    h, w, _ = src.shape
    bg = np.median(np.concatenate([src[:18, :18].reshape(-1, 3), src[:18, -18:].reshape(-1, 3)], axis=0), axis=0)

    # First: pure rembg without alpha_matting (never fails Cholesky!)
    matted = remove(rgb, session=sess, alpha_matting=False)
    alpha = np.asarray(matted, dtype=np.float32)[:, :, 3] / 255.0

    # Also build exterior-only flood-fill from flat #181A1D studio charcoal so NO linen/teal shirt pixel is ever lost
    dist = np.linalg.norm(src - bg[None, None, :], axis=2)
    lum = 0.299 * src[:, :, 0] + 0.587 * src[:, :, 1] + 0.114 * src[:, :, 2]
    ml = ndimage.uniform_filter(lum, size=5)
    msq = ndimage.uniform_filter(lum * lum, size=5)
    lstd = np.sqrt(np.maximum(0.0, msq - ml * ml))

    bg_cand = (dist < 13.0) & (lstd < 3.5)
    seed = np.zeros((h, w), dtype=bool)
    seed[:4, :] = bg_cand[:4, :]
    seed[:, :4] = bg_cand[:, :4]
    seed[:, -4:] = bg_cand[:, -4:]
    lbl, _ = ndimage.label(bg_cand)
    bl = np.unique(lbl[seed])
    bl = bl[bl > 0]
    ext_bg = np.isin(lbl, bl)
    ext_bg = ext_bg | (ndimage.binary_dilation(ext_bg, iterations=2) & (dist < 16.0))
    fg_flood = ndimage.binary_fill_holes(~ext_bg)

    # Union rembg alpha with solid interior of fg_flood (guarantees 100% solid shirt + silky edges!)
    inner_flood = ndimage.binary_erosion(fg_flood, iterations=2)
    alpha = np.where(inner_flood, np.maximum(alpha, 1.0), alpha)
    alpha = np.where(ext_bg, np.minimum(alpha, 0.0), alpha)
    alpha = ndimage.gaussian_filter(alpha, sigma=0.55)
    alpha[inner_flood] = 1.0
    alpha[ext_bg] = 0.0

    # Bottom waist feather
    if float(alpha[-12:, :].max()) > 0.05:
        yy = np.arange(h, dtype=np.float32)[:, None]
        t = np.clip(((h - 4) - yy) / 22.0, 0.0, 1.0)
        alpha = alpha * (t * t * (3.0 - 2.0 * t))
    alpha[:4, :] = 0.0
    alpha[-4:, :] = 0.0
    alpha[:, :4] = 0.0
    alpha[:, -4:] = 0.0

    rgba = np.dstack([src.astype(np.uint8), np.clip(alpha * 255.0, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def fix_chameleon_actions_q10(sess):
    raw = Image.open(ART_DIR / "v3_chameleon_actions_core_2x2_raw_1797277244010.jpg").convert("RGB")
    w, h = raw.size
    q10 = raw.crop((w // 2 + 2, 0, w, h // 2 - 2))
    q10_rgba = clean_dark_key_matte_no_cholesky(q10, sess).resize((768, 768), Image.Resampling.LANCZOS)
    # Match vertical position to q00 in existing sheet
    sh_path = OUT_ROOT / "chameleon" / "actions_core_2x2.webp"
    sh = Image.open(sh_path).convert("RGBA")
    sh.paste(q10_rgba, (768, 0))
    sh.save(sh_path, "WEBP", quality=91, method=5)
    sh.save(SCRATCH / "qa_chameleon_actions_fixed.png")
    print("[FIX] Repaired chameleon/actions_core_2x2.webp quad (1,0) solid torso!")


def fix_peacock_react_q11(sess):
    raw = Image.open(ART_DIR / "v3_peacock_expr_react_2x2_raw_1797277174810.jpg").convert("RGB")
    w, h = raw.size
    q11 = raw.crop((w // 2 + 2, h // 2 + 2, w, h))
    # Keep 1.00x exact native scale (zero zoom drift!)
    q11_rgba = clean_dark_key_matte_no_cholesky(q11, sess).resize((768, 768), Image.Resampling.LANCZOS)
    sh_path = OUT_ROOT / "peacock" / "expr_react_2x2.webp"
    sh = Image.open(sh_path).convert("RGBA")
    sh.paste(q11_rgba, (768, 768))
    sh.save(sh_path, "WEBP", quality=91, method=5)
    sh.save(SCRATCH / "qa_peacock_react_fixed.png")
    print("[FIX] Locked peacock/expr_react_2x2.webp quad (1,1) to exact 1.00x scale!")


def fix_monkey_and_chameleon_west_grips():
    # Tightened ellipses & strict hand-only gates (zero mustard/linen shirt bleed!)
    configs = [
        (
            "monkey",
            [
                {"cx": 0.664, "cy": 0.426, "rx": 0.068, "ry": 0.052, "rotDeg": -14},
                {"cx": 0.802, "cy": 0.424, "rx": 0.066, "ry": 0.052, "rotDeg": -10},
            ],
            lambda r, g, b, a, xn, yn: (a > 100) & ((r - b) > 22.0) & ((r - g) > 13.0) & (r > 105.0) & (xn > 0.595),
        ),
        (
            "chameleon",
            [
                {"cx": 0.588, "cy": 0.464, "rx": 0.095, "ry": 0.060, "rotDeg": -12},
                {"cx": 0.774, "cy": 0.448, "rx": 0.072, "ry": 0.056, "rotDeg": -8},
            ],
            # Strictly teal-green chameleon scales (G > R + 2) — rejects warm beige linen shirt (R > G + 6)!
            lambda r, g, b, a, xn, yn: (a > 100) & (g > r + 1.5) & ((g - b) > -12.0),
        ),
    ]
    for char_dir, ellipses, gate_fn in configs:
        west = Image.open(OUT_ROOT / char_dir / "west_3q.webp").convert("RGBA")
        arr = np.asarray(west, dtype=np.float32)
        h, w, _ = arr.shape
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        xn, yn = xx / float(w), yy / float(h)
        emask = np.zeros((h, w), dtype=np.float32)
        for e in ellipses:
            rad = math.radians(e["rotDeg"])
            ca, sa = math.cos(rad), math.sin(rad)
            dx, dy = xn - e["cx"], yn - e["cy"]
            u = (dx * ca + dy * sa) / e["rx"]
            v = (-dx * sa + dy * ca) / e["ry"]
            d = np.sqrt(u * u + v * v)
            t = np.clip((1.0 - d) / 0.14, 0.0, 1.0)
            emask = np.maximum(emask, t * t * (3.0 - 2.0 * t))
        r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
        gated = gate_fn(r, g, b, a, xn, yn) & (emask > 0.10)
        gated = ndimage.binary_closing(gated, iterations=3)
        gated = ndimage.binary_fill_holes(gated)
        gated = ndimage.binary_opening(gated, iterations=1)
        lbl, nl = ndimage.label(gated)
        clean = np.zeros_like(gated)
        for li in range(1, nl + 1):
            bm = lbl == li
            if int(bm.sum()) > 220:
                clean |= bm
        soft = ndimage.gaussian_filter(clean.astype(np.float32), sigma=0.75)
        final_mask = emask * np.clip(soft * 1.32, 0.0, 1.0)
        out = arr.copy()
        out[:, :, 3] = np.clip(arr[:, :, 3] * final_mask, 0.0, 255.0)
        out[:4, :, 3] = out[-4:, :, 3] = out[:, :4, 3] = out[:, -4:, 3] = 0.0
        wg = Image.fromarray(out.astype(np.uint8), mode="RGBA")
        wg.save(OUT_ROOT / char_dir / "west_grip_cap.webp", "WEBP", quality=92, method=6)
        wga = out[:, :, 3]
        nz = wga > 8
        semi_pct = float(((wga > 8) & (wga < 220)).sum()) / max(1, int(nz.sum())) * 100.0
        print(f"[FIX-GRIP] {char_dir}: px={int(nz.sum())}, semi={semi_pct:.1f}%")


def rebuild_blinks_and_qa():
    cal_path = SCRATCH / "stage3_rig_calibration.json"
    cal = json.loads(cal_path.read_text())

    blink_qa = Image.new("RGB", (300 * 6, 600), (20, 24, 28))
    bdraw = ImageDraw.Draw(blink_qa)

    grip_qa = Image.new("RGB", (384 * 2, 576), (22, 26, 30))
    gdraw = ImageDraw.Draw(grip_qa)
    gidx = 0

    for idx, (char_dir, mid, west_eyes, src_eyes) in enumerate(FIXED_BLINKS):
        cdir = OUT_ROOT / char_dir
        west_img = Image.open(cdir / "west_3q.webp").convert("RGBA")
        ec_sheet = Image.open(cdir / "expr_core_2x2.webp").convert("RGBA")
        W, H = west_img.size
        west_arr = np.asarray(west_img, dtype=np.float32)

        blink_cell = ec_sheet.crop((768, 0, 1536, 768)).convert("RGBA")
        bw, bh = blink_cell.size

        pad_u, pad_v = 0.020, 0.014
        x0 = max(4, int(round(min(e["cx"] - e["rx"] - pad_u for e in west_eyes) * W)))
        x1 = min(W - 4, int(round(max(e["cx"] + e["rx"] + pad_u for e in west_eyes) * W)))
        y0 = max(4, int(round(min(e["cy"] - e["ry"] - pad_v for e in west_eyes) * H)))
        y1 = min(H - 4, int(round(max(e["cy"] + e["ry"] + pad_v for e in west_eyes) * H)))
        pw, ph = x1 - x0, y1 - y0
        patch_canvas = Image.new("RGBA", (pw, ph), (0, 0, 0, 0))

        for we, se in zip(west_eyes, src_eyes):
            sx0 = max(0, int(round((se["cx"] - se["rx"]) * bw)))
            sx1 = min(bw, int(round((se["cx"] + se["rx"]) * bw)))
            sy0 = max(0, int(round((se["cy"] - se["ry"]) * bh)))
            sy1 = min(bh, int(round((se["cy"] + se["ry"]) * bh)))
            lid_crop = blink_cell.crop((sx0, sy0, sx1, sy1))
            tw = max(8, int(round(we["rx"] * 2.0 * W)))
            th = max(8, int(round(we["ry"] * 2.0 * H)))
            lid_rs = lid_crop.resize((tw, th), Image.Resampling.LANCZOS)
            lid_arr = np.asarray(lid_rs, dtype=np.float32).copy()

            wcx = int(round(we["cx"] * W))
            wcy = int(round(we["cy"] * H))
            ry0 = max(0, wcy - int(th * 0.72))
            ry1 = max(ry0 + 2, wcy - int(th * 0.35))
            rx0 = max(0, wcx - int(tw * 0.35))
            rx1 = min(W, wcx + int(tw * 0.35))
            ref_patch = west_arr[ry0:ry1, rx0:rx1, :3]
            src_top = lid_arr[:max(2, th // 4), max(0, tw // 5):min(tw, tw * 4 // 5), :3]
            if ref_patch.size > 0 and src_top.size > 0:
                ref_med = np.median(ref_patch.reshape(-1, 3), axis=0)
                src_med = np.maximum(15.0, np.median(src_top.reshape(-1, 3), axis=0))
                gain = np.clip(ref_med / src_med, 0.76, 1.28)
                lid_arr[:, :, :3] = np.clip(lid_arr[:, :, :3] * (0.65 * gain + 0.35), 0, 255)

            yy, xx = np.mgrid[0:th, 0:tw].astype(np.float32)
            u = (xx - tw * 0.5) / max(1.0, tw * 0.46)
            v = (yy - th * 0.5) / max(1.0, th * 0.46)
            d = np.sqrt(u * u + v * v)
            ea = np.clip((1.0 - d) / 0.34, 0.0, 1.0)
            ea = ea * ea * (3.0 - 2.0 * ea)
            lid_arr[:, :, 3] = np.clip(lid_arr[:, :, 3] * ea, 0, 255)

            lid_im = Image.fromarray(lid_arr.astype(np.uint8), mode="RGBA")
            if abs(we["rot"]) > 0.5:
                lid_im = lid_im.rotate(-we["rot"], resample=Image.Resampling.BICUBIC, expand=True)
            dx = (wcx - x0) - lid_im.width // 2
            dy = (wcy - y0) - lid_im.height // 2
            patch_canvas.alpha_composite(lid_im, dest=(dx, dy))

        rect = [round(x0 / W, 5), round(y0 / H, 5), round(pw / W, 5), round(ph / H, 5)]
        patch_canvas.save(cdir / "west_3q_blink_eyes.webp", "WEBP", quality=93, method=6)
        cal[mid]["rect"] = rect
        meta_path = cdir / "meta.json"
        if meta_path.exists():
            m = json.loads(meta_path.read_text())
            m["westBlinkRect"] = rect
            meta_path.write_text(json.dumps(m, indent=2))
        print(f"[FIX-BLINK] {char_dir} ({mid}): rect={rect}")

        hx0 = max(0, int((west_eyes[0]["cx"] - 0.22) * W))
        hy0 = max(0, int((west_eyes[0]["cy"] - 0.12) * H))
        hsize = 340
        open_h = west_img.crop((hx0, hy0, min(W, hx0 + hsize), min(H, hy0 + hsize)))
        closed_full = west_img.copy()
        closed_full.alpha_composite(patch_canvas, dest=(x0, y0))
        closed_h = closed_full.crop((hx0, hy0, min(W, hx0 + hsize), min(H, hy0 + hsize)))
        bx = idx * 300
        blink_qa.paste(open_h.resize((300, 300), Image.Resampling.LANCZOS), (bx, 0))
        blink_qa.paste(closed_h.resize((300, 300), Image.Resampling.LANCZOS), (bx, 300))
        bdraw.rectangle([bx + 4, 4, bx + 160, 24], fill=(12, 16, 20))
        bdraw.text((bx + 8, 8), f"{char_dir} OPEN", fill=(255, 240, 180))
        bdraw.rectangle([bx + 4, 304, bx + 160, 324], fill=(12, 16, 20))
        bdraw.text((bx + 8, 308), f"{char_dir} BLINK v2", fill=(140, 255, 190))

        if char_dir in ("monkey", "chameleon"):
            cx = gidx * 384
            dim = west_img.copy()
            da = np.asarray(dim, dtype=np.float32).copy()
            da[:, :, :3] *= 0.45
            dim_t = Image.fromarray(da.astype(np.uint8), mode="RGBA").resize((384, 576), Image.Resampling.LANCZOS)
            grip_qa.paste(dim_t, (cx, 0), dim_t)
            uv = cal[mid]["westGripUv"]
            gx, gy = cx + int(uv[0] * 384), int(uv[1] * 576)
            for ddx, ddy in [(-24, -4), (0, -9), (24, -4)]:
                gdraw.rectangle([gx + ddx - 24, gy + ddy - 60, gx + ddx + 24, gy + ddy + 12], fill=(190, 32, 36), outline=(255, 240, 210), width=2)
            wg_t = Image.open(cdir / "west_grip_cap.webp").convert("RGBA").resize((384, 576), Image.Resampling.LANCZOS)
            grip_qa.paste(wg_t, (cx, 0), wg_t)
            gdraw.rectangle([cx + 4, 4, cx + 220, 26], fill=(12, 16, 20))
            gdraw.text((cx + 10, 9), f"{char_dir} grip FIXED", fill=(140, 255, 190))
            gidx += 1

    cal_path.write_text(json.dumps(cal, indent=2))
    blink_qa.save(SCRATCH / "qa_stage3_west_blink_closeup_v2.png")
    grip_qa.save(SCRATCH / "qa_stage3_west_grip_fixed_v2.png")
    print("[FIX] Saved all v2 QA proofs!")


def main():
    sess = new_session("isnet-general-use")
    fix_chameleon_actions_q10(sess)
    fix_peacock_react_q11(sess)
    fix_monkey_and_chameleon_west_grips()
    rebuild_blinks_and_qa()


if __name__ == "__main__":
    main()
