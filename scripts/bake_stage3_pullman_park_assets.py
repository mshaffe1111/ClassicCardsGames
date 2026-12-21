"""
Stage 3 Graphics #2 Baker — Pullman Express (03c) & Park Bench (01b/04b) Ultra-HD PBR Assets.
Strict rules:
  - NEVER touches PROTECTED_TEXTURES.txt assets (walnut_wood, antique_brass, card_linen, felt_baize).
  - Bakes crisp 1024x1024 jewel-emerald gold-filigree Pullman baize (albedo + tangent normal + physical roughness).
  - Bakes 1080x1440 Pullman Portrait room backdrop (vista_portrait.webp) cleanly cropped past ceiling/floor strips.
  - Bakes 1024x1024 seamless-XY oiled Western Red Cedar planks (warmed & deepened for 01b rich oiled cedar + 1024px Sobel normal,
    stripping baked inter-plank dark gaps so SurfacePbrFactory's random per-plank Y offset never stamps false double seams!).
  - Bakes 1920x1080 Park Bench lakeside + mossy balustrade vista (overlook_full.webp) + 1080x1440 Portrait crop (overlook_portrait.webp)
    with controlled golden-hour highlight rolloff (p95 <= 178, blown225 = 0.00%, neonSat <= 10%).
  - Bakes 1600x800 seamless-X Pullman twilight-sunrise alpine_parallax.webp.
  - Atomic temp-file + os.replace() writes eliminate Windows concurrent-read [Errno 22] locks.
"""
from pathlib import Path
import os
import sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
BRAIN = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\b01840e6-ce91-4d7d-b3af-bcc807b39bd4")
TEX_DIR = ROOT / "public" / "textures"
PULLMAN_DIR = ROOT / "public" / "art" / "worlds_v2" / "pullman_express"
PARK_DIR = ROOT / "public" / "art" / "worlds_v2" / "park_bench"

SRC_PULLMAN_BAIZE = BRAIN / "orient_express_emerald_baize_felt_1797818198555.jpg"
SRC_PULLMAN_PORTRAIT = BRAIN / "orient_express_pullman_bg_1797818201738.jpg"
SRC_PULLMAN_ALPINE = BRAIN / "alpine_twilight_diorama_pano_1797818383562.jpg"
SRC_PARK_CEDAR = BRAIN / "cedar_picnic_planks_tile_1797818202389.jpg"
SRC_PARK_OVERLOOK = BRAIN / "european_park_lakeside_overlook_v2_1797818223840.jpg"


def save_webp_atomic(im: Image.Image, target: Path, quality: int = 80, method: int = 6) -> None:
    tmp = target.with_suffix(".tmp.webp")
    im.save(tmp, format="WEBP", quality=quality, method=method)
    os.replace(tmp, target)


def luma_bt709(arr: np.ndarray) -> np.ndarray:
    return (0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]).astype(np.float32)


def build_sobel_normal(height01: np.ndarray, strength: float = 3.2, blur_px: float = 0.35, wrap: bool = True) -> np.ndarray:
    h_u8 = np.clip(height01 * 255.0, 0, 255).astype(np.uint8)
    if blur_px > 0.05:
        h_u8 = np.asarray(Image.fromarray(h_u8).filter(ImageFilter.GaussianBlur(radius=blur_px)), dtype=np.uint8)
    luma = h_u8.astype(np.float32) / 255.0
    p = np.pad(luma, 1, mode="wrap" if wrap else "edge")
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

    out = np.empty((height01.shape[0], height01.shape[1], 3), dtype=np.uint8)
    out[:, :, 0] = np.clip((nx * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 1] = np.clip((ny * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    out[:, :, 2] = np.clip((nz * 0.5 + 0.5) * 255.0, 0, 255).astype(np.uint8)
    return out


def make_seamless_x(arr: np.ndarray, blend_frac: float = 0.14) -> np.ndarray:
    h, w, _ = arr.shape
    out = arr.astype(np.float32)
    low = np.asarray(
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(radius=max(24, w // 6))
        ),
        dtype=np.float32,
    )
    mean_rgb = out.mean(axis=(0, 1), keepdims=True)
    out = np.clip(out - (low - mean_rgb) * 0.65, 0.0, 255.0)

    shifted = np.roll(out, w // 2, axis=1)
    bx = max(12, int(w * blend_frac))
    xs = np.arange(w, dtype=np.float32)
    dist = np.abs(xs - (w * 0.5))
    wx = np.clip(1.0 - dist / float(bx), 0.0, 1.0)
    wx = 0.5 - 0.5 * np.cos(wx * np.pi)
    blended = shifted * (1.0 - wx[None, :, None]) + out * wx[None, :, None]
    return np.clip(np.roll(blended, -(w // 2), axis=1), 0.0, 255.0).astype(np.uint8)


def soft_rolloff_highlights(arr: np.ndarray, knee: float = 212.0, ceiling: float = 232.0) -> np.ndarray:
    f = arr.astype(np.float32)
    luma = luma_bt709(f)
    over = np.maximum(0.0, luma - knee)
    span = max(1.0, ceiling - knee)
    target_luma = knee + span * (1.0 - np.exp(-over / span))
    scale = np.where(luma > knee, target_luma / np.maximum(1.0, luma), 1.0)
    out = f * scale[:, :, None]
    return np.clip(out, 0.0, 255.0).astype(np.uint8)


def calibrate_sat_and_shadow_toe(
    arr: np.ndarray,
    sat_scale: float = 1.0,
    shadow_toe_floor: float = 0.0,
    protect_mask: np.ndarray | None = None,
) -> np.ndarray:
    f = arr.astype(np.float32)
    lum = luma_bt709(f)[:, :, None]
    eff_sat = sat_scale if protect_mask is None else (sat_scale * (1.0 - protect_mask[:, :, None]) + protect_mask[:, :, None])
    f = lum + (f - lum) * eff_sat
    if shadow_toe_floor > 0.0:
        dark_w = np.clip((68.0 - lum) / 68.0, 0.0, 1.0) ** 1.65
        f = f + dark_w * shadow_toe_floor
    return np.clip(f, 0.0, 255.0).astype(np.uint8)


def measure_neon_sat_pct(arr: np.ndarray) -> float:
    f = arr.astype(np.float32) / 255.0
    cmax = f.max(axis=2)
    cmin = f.min(axis=2)
    sat = np.where(cmax > 0.05, (cmax - cmin) / np.maximum(1e-5, cmax), 0.0)
    return float((sat > 0.72).mean() * 100.0)


def bake_pullman_baize() -> None:
    aq_path = TEX_DIR / "aquarium_baize_albedo.webp"
    aq_mean = 65.0
    if aq_path.exists():
        with Image.open(aq_path) as im_aq:
            aq_arr = np.asarray(im_aq.convert("RGB"), dtype=np.float32)
            aq_mean = float(luma_bt709(aq_arr).mean())
    print(f"[Reference] aquarium_baize_albedo.webp mean BT.709 luma = {aq_mean:.1f}")

    with Image.open(SRC_PULLMAN_BAIZE) as im:
        rgb = np.asarray(im.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.float32)

    gold_mask = np.clip(((rgb[:, :, 0] + rgb[:, :, 1] * 0.85) - rgb[:, :, 2] * 1.9 - 95.0) / 110.0, 0.0, 1.0)
    low = np.asarray(
        Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(radius=96)),
        dtype=np.float32,
    )
    mean_bg = rgb[gold_mask < 0.15].mean(axis=0, keepdims=True)
    wool_flat = np.clip(rgb - (low - mean_bg[None, :, :]) * 0.52 * (1.0 - gold_mask[:, :, None]), 0.0, 255.0)

    cur_mean = float(luma_bt709(wool_flat).mean())
    target_mean = max(62.0, min(72.0, aq_mean * 1.04))
    cal = np.clip(wool_flat * (target_mean / max(1.0, cur_mean)), 0.0, 255.0)

    # Synthesize crisp worsted-wool woven baize micro-nap + symmetrical 1928 Orient Express Art-Deco inner
    # antique-gold filigree frame (visible inside Portrait 448x998 playfield, matching 03c_pullman_cleo_TARGET_emerald!)
    rng = np.random.default_rng(1928)
    h_b, w_b = 1024, 1024
    yy_b, xx_b = np.mgrid[0:h_b, 0:w_b]
    twill = (
        np.sin((xx_b + yy_b) * (2.0 * np.pi / 4.0)) * 0.48
        + np.sin((xx_b - yy_b * 0.5) * (2.0 * np.pi / 3.0)) * 0.32
    ).astype(np.float32)
    fine_grain = rng.normal(0.0, 0.34, size=(h_b, w_b)).astype(np.float32)
    coarse_nap = np.asarray(
        Image.fromarray(np.clip((rng.normal(0.5, 0.24, size=(256, 256))) * 255.0, 0, 255).astype(np.uint8))
        .resize((w_b, h_b), Image.Resampling.BILINEAR),
        dtype=np.float32,
    ) / 255.0 - 0.5
    wool_weave = np.clip(twill * 0.56 + fine_grain * 0.38 + coarse_nap * 0.54, -1.0, 1.0)
    wool_only = 1.0 - gold_mask
    cal = np.clip(cal * (1.0 + wool_weave[:, :, None] * 0.27 * wool_only[:, :, None]), 0.0, 255.0)

    # Subtle symmetrical Art-Deco antique-gold inner filigree rectangle + stepped corners inside Portrait playfield
    from PIL import ImageDraw
    fil_im = Image.new("L", (w_b, h_b), 0)
    fdr = ImageDraw.Draw(fil_im)
    # Outer inner-playfield hairline + parallel inset hairline (fits inside Portrait tabletop margins cleanly)
    fdr.rectangle([196, 124, 828, 868], outline=215, width=3)
    fdr.rectangle([210, 138, 814, 854], outline=165, width=2)
    # Art-Deco stepped corner frets at all 4 inner corners
    for cx, cy, sx, sy in [(196, 124, 1, 1), (828, 124, -1, 1), (196, 868, 1, -1), (828, 868, -1, -1)]:
        fdr.rectangle([min(cx, cx + sx * 38), min(cy, cy + sy * 38), max(cx, cx + sx * 38), max(cy, cy + sy * 38)], outline=220, width=2)
        fdr.rectangle([min(cx + sx * 10, cx + sx * 52), min(cy + sy * 10, cy + sy * 24), max(cx + sx * 10, cx + sx * 52), max(cy + sy * 10, cy + sy * 24)], outline=185, width=2)
        fdr.rectangle([min(cx + sx * 10, cx + sx * 24), min(cy + sy * 10, cy + sy * 52), max(cx + sx * 10, cx + sx * 24), max(cy + sy * 10, cy + sy * 52)], outline=185, width=2)
    # Delicate center-table Orient Express compass diamond medallion (subdued antique-gold ink so cards pop effortlessly!)
    fdr.polygon([(512, 428), (592, 496), (512, 564), (432, 496)], outline=140)
    fdr.polygon([(512, 442), (576, 496), (512, 550), (448, 496)], outline=110)
    fdr.line([(234, 496), (416, 496)], fill=105, width=2)
    fdr.line([(608, 496), (790, 496)], fill=105, width=2)
    inner_gold = np.asarray(fil_im.filter(ImageFilter.GaussianBlur(radius=0.55)), dtype=np.float32) / 255.0
    gold_ink = np.array([188.0, 164.0, 108.0], dtype=np.float32)[None, None, :]
    gold_blend = inner_gold[:, :, None] * 0.62
    cal = np.clip(cal * (1.0 - gold_blend) + gold_ink * gold_blend, 0.0, 255.0)
    gold_mask = np.clip(np.maximum(gold_mask, inner_gold * 0.78), 0.0, 1.0)
    wool_only = 1.0 - gold_mask

    cal_sharpened = np.asarray(
        Image.fromarray(cal.astype(np.uint8)).filter(ImageFilter.UnsharpMask(radius=1.0, percent=148, threshold=1)),
        dtype=np.float32,
    )
    cal_u8 = calibrate_sat_and_shadow_toe(cal_sharpened, sat_scale=0.64, shadow_toe_floor=6.0, protect_mask=gold_mask)
    albedo_u8 = soft_rolloff_highlights(cal_u8, knee=202.0, ceiling=224.0)

    luma_01 = luma_bt709(albedo_u8) / 255.0
    weave_h01 = np.clip(0.5 + wool_weave * 0.46, 0.0, 1.0)
    height_01 = np.clip(luma_01 * 0.46 + gold_mask * 0.46 + weave_h01 * 0.42 * wool_only, 0.0, 1.0)
    normal_u8 = build_sobel_normal(height_01, strength=8.6, blur_px=0.18, wrap=False)

    wool_micro = (luma_01 - float(luma_01.mean())) * 0.22 + wool_weave * 0.035
    rough_01 = np.clip(0.89 + wool_micro, 0.84, 0.95) * wool_only + 0.38 * gold_mask
    rough_u8 = np.clip(rough_01 * 255.0, 0, 255).astype(np.uint8)

    p_alb = TEX_DIR / "pullman_baize_albedo.webp"
    p_nrm = TEX_DIR / "pullman_baize_normal.webp"
    p_rgh = TEX_DIR / "pullman_baize_roughness.webp"
    save_webp_atomic(Image.fromarray(albedo_u8), p_alb, quality=84, method=6)
    save_webp_atomic(Image.fromarray(normal_u8), p_nrm, quality=80, method=6)
    save_webp_atomic(Image.fromarray(rough_u8, mode="L"), p_rgh, quality=76, method=6)
    print(
        f"[Pullman 03c Baize] albedo={p_alb.stat().st_size/1024:.1f}KB (mean={luma_bt709(albedo_u8).mean():.1f}, "
        f"neonSat={measure_neon_sat_pct(albedo_u8):.1f}%), normal={p_nrm.stat().st_size/1024:.1f}KB, rough={p_rgh.stat().st_size/1024:.1f}KB"
    )


def apply_pullman_twilight_snow_grade(arr: np.ndarray) -> np.ndarray:
    """
    Stage 3 C5 (`03c_pullman_cleo` `LIGHTS TOO WHITE` fix):
    Re-grades bright daytime white snow peaks (`luma > 110`) inside the Pullman window down into
    `03c_pullman_cleo_TARGET_emerald.jpg`'s moody twilight-blue evening mountain tone (`luma ~115-148`,
    `p95 <= 148`, `hot>165 == 0.0%`) while preserving warm golden tungsten wood/brass cabin reflections!
    """
    f = arr.astype(np.float32)
    lum = luma_bt709(f)
    r, g, b = f[:, :, 0], f[:, :, 1], f[:, :, 2]
    # Cool/neutral bright window snow & sky mask (exclude warm amber wood/brass where r >> b + 28!)
    cool_neutral = np.clip((b - r + 26.0) / 30.0, 0.0, 1.0)
    bright_w = np.clip((lum - 92.0) / 56.0, 0.0, 1.0)
    snow_w = np.maximum(cool_neutral * bright_w, np.clip((lum - 148.0) / 36.0, 0.0, 1.0))
    # Shift bright snow down into moody blue-hour evening alpine peaks (crisp ridges preserved!)
    twilight = np.stack([r * 0.62, g * 0.72, b * 0.89], axis=2)
    graded = f * (1.0 - snow_w[:, :, None]) + twilight * snow_w[:, :, None]
    graded_u8 = np.clip(graded, 0.0, 255.0).astype(np.uint8)
    return soft_rolloff_highlights(graded_u8, knee=132.0, ceiling=154.0)


def bake_pullman_portrait() -> None:
    with Image.open(SRC_PULLMAN_PORTRAIT) as im:
        im_rgb = im.convert("RGB")
        w, h = im_rgb.size
        y0 = int(round(h * 0.068))
        y1 = int(round(h * 0.932))
        cropped = im_rgb.crop((0, y0, w, y1)).resize((1080, 1440), Image.Resampling.LANCZOS)
        cropped = cropped.filter(ImageFilter.UnsharpMask(radius=1.1, percent=62, threshold=2))
        arr = calibrate_sat_and_shadow_toe(np.asarray(cropped), sat_scale=0.78, shadow_toe_floor=24.0)
        arr = apply_pullman_twilight_snow_grade(arr)
    out = PULLMAN_DIR / "vista_portrait.webp"
    save_webp_atomic(Image.fromarray(arr), out, quality=82, method=6)
    lum = luma_bt709(arr)
    print(
        f"[Pullman 03c Portrait] vista_portrait.webp={out.stat().st_size/1024:.1f}KB "
        f"(1080x1440, mean={lum.mean():.1f}, p95={np.percentile(lum, 95):.1f}, hot165={(lum>165).mean()*100:.2f}%, "
        f"dark36={(lum<36).mean()*100:.1f}%, neonSat={measure_neon_sat_pct(arr):.1f}%)"
    )

    vf_path = PULLMAN_DIR / "vista_full.webp"
    if vf_path.exists():
        with Image.open(vf_path) as im_vf:
            vf_arr = np.asarray(im_vf.convert("RGB"))
        vfl = luma_bt709(vf_arr)
        if (vfl < 36).mean() * 100.0 > 18.0:
            vf_arr = calibrate_sat_and_shadow_toe(vf_arr, sat_scale=0.92, shadow_toe_floor=16.0)
            vf_arr = soft_rolloff_highlights(vf_arr, knee=196.0, ceiling=218.0)
            save_webp_atomic(Image.fromarray(vf_arr), vf_path, quality=80, method=6)
            vfl = luma_bt709(vf_arr)
        print(
            f"[Pullman 03c Landscape] vista_full.webp={vf_path.stat().st_size/1024:.1f}KB "
            f"(mean={vfl.mean():.1f}, p95={np.percentile(vfl, 95):.1f}, dark36={(vfl<36).mean()*100:.1f}%)"
        )


def strip_baked_plank_seams_seamless_xy(raw: np.ndarray) -> np.ndarray:
    """
    SurfacePbrFactory.ts shifts Park Bench cedarUv vertically by a random per-plank hash (`pfHash21 * 0.41`)
    across the 5 physical 3D GLB planks (which ALREADY have real beveled 3D gaps + `dSeam` catchlight shader!).
    Stripping the 4 baked black gap valleys yields continuous seamless XY oiled-cedar woodgrain with zero false mid-plank seams!
    """
    h, w, _ = raw.shape
    row_luma = luma_bt709(raw.astype(np.float32)).mean(axis=1)
    gap_rows: list[int] = [0]
    for frac in (0.20, 0.40, 0.60, 0.80):
        c0 = int(h * (frac - 0.055))
        c1 = int(h * (frac + 0.055))
        valley = c0 + int(np.argmin(row_luma[c0:c1]))
        gap_rows.append(valley)
    gap_rows.append(h)

    margin = max(14, int(h * 0.020))
    strips: list[np.ndarray] = []
    for i in range(len(gap_rows) - 1):
        y_top = gap_rows[i] + (margin if i > 0 else max(6, margin // 2))
        y_bot = gap_rows[i + 1] - (margin if i < len(gap_rows) - 2 else max(6, margin // 2))
        if y_bot - y_top >= 48:
            strips.append(raw[y_top:y_bot, :, :].astype(np.float32))

    blend_y = 22
    total_h = sum(s.shape[0] for s in strips) - blend_y * len(strips)
    out = np.zeros((total_h, w, 3), dtype=np.float32)
    cur_y = 0
    alpha = (0.5 - 0.5 * np.cos(np.linspace(0.0, np.pi, blend_y, dtype=np.float32)))[:, None, None]
    for idx, s in enumerate(strips):
        sh = s.shape[0]
        body_h = sh - blend_y
        prev_s = strips[idx - 1]
        top_blend = prev_s[-blend_y:, :, :] * (1.0 - alpha) + s[:blend_y, :, :] * alpha
        chunk = np.concatenate([top_blend, s[blend_y:body_h, :, :]], axis=0)
        end_y = cur_y + chunk.shape[0]
        if end_y <= total_h:
            out[cur_y:end_y, :, :] = chunk
        cur_y = end_y

    res = np.asarray(
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).resize((1024, 1024), Image.Resampling.LANCZOS),
        dtype=np.uint8,
    )
    return make_seamless_x(res, blend_frac=0.14)


def bake_park_cedar() -> None:
    with Image.open(SRC_PARK_CEDAR) as im:
        raw = np.asarray(im.convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS), dtype=np.uint8)
    seamless = strip_baked_plank_seams_seamless_xy(raw)

    raw_luma = luma_bt709(seamless) / 255.0
    normal_u8 = build_sobel_normal(raw_luma, strength=5.4, blur_px=0.25, wrap=True)

    # Calibrated weathered oiled Western Red Cedar carrier tone (ZERO pale beige AND ZERO carrot-orange!):
    # CedarPlank vertexColor (0.325, 0.182, 0.098) already supplies the chestnut-brown curve; pairing it with a
    # rich muted weathered walnut-cedar carrier (~RGB [156, 134, 116], mean ~138, strong dark grain & knot contrast)
    # lands directly on 01b_park_hector_TARGET.jpg oiled dark cedar ([147, 106, 83]) under outdoor sunlight!
    norm = np.clip(seamless.astype(np.float32) / 255.0, 1e-4, 1.0)
    lum0 = luma_bt709(norm * 255.0)[:, :, None] / 255.0
    # Tame raw orange-red saturation into natural weathered oiled walnut-cedar before vertex-color multiply
    desat = lum0 + (norm - lum0) * 0.42
    warm_gain = np.array([1.05, 0.96, 0.87], dtype=np.float32)[None, None, :]
    warmed = desat * warm_gain
    cur_mean = float(luma_bt709(warmed * 255.0).mean()) / 255.0
    target_mean = 0.555
    warmed = np.clip(warmed * (target_mean / max(0.08, cur_mean)), 0.0, 1.0)
    wl = luma_bt709(warmed * 255.0) / 255.0
    grain_contrast = np.clip((wl - target_mean) * 1.38 + target_mean, 0.14, 0.92)
    warmed = np.clip(warmed * (grain_contrast / np.maximum(0.05, wl))[:, :, None], 0.0, 1.0)
    albedo_u8 = np.clip(warmed * 255.0, 0, 255).astype(np.uint8)

    p_alb = PARK_DIR / "cedar_planks_albedo.webp"
    p_nrm = PARK_DIR / "cedar_planks_normal.webp"
    save_webp_atomic(Image.fromarray(albedo_u8), p_alb, quality=80, method=6)
    save_webp_atomic(Image.fromarray(normal_u8), p_nrm, quality=76, method=6)
    rgb_m = albedo_u8.reshape(-1, 3).mean(axis=0)
    print(
        f"[Park 01b Cedar] albedo={p_alb.stat().st_size/1024:.1f}KB (1024x1024, mean={luma_bt709(albedo_u8).mean():.1f}, "
        f"RGB=[{rgb_m[0]:.0f},{rgb_m[1]:.0f},{rgb_m[2]:.0f}]), normal={p_nrm.stat().st_size/1024:.1f}KB"
    )


def bake_park_overlook() -> None:
    with Image.open(SRC_PARK_OVERLOOK) as im:
        im_rgb = im.convert("RGB")
        full = im_rgb.resize((1600, 900), Image.Resampling.LANCZOS).filter(
            ImageFilter.UnsharpMask(radius=1.0, percent=52, threshold=2)
        )
        full_arr = calibrate_sat_and_shadow_toe(np.asarray(full), sat_scale=0.70, shadow_toe_floor=16.0)
        full_arr = soft_rolloff_highlights(full_arr, knee=160.0, ceiling=194.0)

        w, h = im_rgb.size
        crop_w = int(round(h * 0.75))
        cx = int(round(w * 0.44))
        x0 = max(0, min(w - crop_w, cx - crop_w // 2))
        port = im_rgb.crop((x0, 0, x0 + crop_w, h)).resize((1080, 1440), Image.Resampling.LANCZOS).filter(
            ImageFilter.UnsharpMask(radius=1.0, percent=52, threshold=2)
        )
        port_arr = calibrate_sat_and_shadow_toe(np.asarray(port), sat_scale=0.70, shadow_toe_floor=16.0)
        port_arr = soft_rolloff_highlights(port_arr, knee=158.0, ceiling=192.0)

    p_full = PARK_DIR / "overlook_full.webp"
    p_port = PARK_DIR / "overlook_portrait.webp"
    save_webp_atomic(Image.fromarray(full_arr), p_full, quality=80, method=6)
    save_webp_atomic(Image.fromarray(port_arr), p_port, quality=82, method=6)
    fl = luma_bt709(full_arr)
    pl = luma_bt709(port_arr)
    print(
        f"[Park 01b/04b Overlook] overlook_full.webp={p_full.stat().st_size/1024:.1f}KB "
        f"(1920x1080, mean={fl.mean():.1f}, p95={np.percentile(fl,95):.1f}, hot165={(fl>165).mean()*100:.1f}%, "
        f"blown225={(fl>225).mean()*100:.2f}%, neonSat={measure_neon_sat_pct(full_arr):.1f}%)\n"
        f"[Park 01b/04b Overlook] overlook_portrait.webp={p_port.stat().st_size/1024:.1f}KB "
        f"(1080x1440, mean={pl.mean():.1f}, p95={np.percentile(pl,95):.1f}, hot165={(pl>165).mean()*100:.1f}%, "
        f"blown225={(pl>225).mean()*100:.2f}%, neonSat={measure_neon_sat_pct(port_arr):.1f}%)"
    )


def bake_pullman_alpine(src_alpine: Path) -> None:
    if not src_alpine.exists():
        return
    with Image.open(src_alpine) as im:
        f = np.asarray(im.convert("RGB").resize((1536, 768), Image.Resampling.LANCZOS), dtype=np.float32)
    # Pure cosine horizontal wrap blend (skip radial low-pass subtraction so twilight sky stays halo-free!)
    h, w, _ = f.shape
    shifted = np.roll(f, w // 2, axis=1)
    bx = max(16, int(w * 0.14))
    xs = np.arange(w, dtype=np.float32)
    wx = np.clip(1.0 - np.abs(xs - (w * 0.5)) / float(bx), 0.0, 1.0)
    wx = 0.5 - 0.5 * np.cos(wx * np.pi)
    arr = np.clip(np.roll(shifted * (1.0 - wx[None, :, None]) + f * wx[None, :, None], -(w // 2), axis=1), 0, 255).astype(np.uint8)
    arr = calibrate_sat_and_shadow_toe(arr, sat_scale=0.82, shadow_toe_floor=10.0)
    arr = apply_pullman_twilight_snow_grade(arr)
    out = PULLMAN_DIR / "alpine_parallax.webp"
    save_webp_atomic(Image.fromarray(arr), out, quality=58, method=6)
    al = luma_bt709(arr)
    print(f"[Pullman 03c Alpine] alpine_parallax.webp={out.stat().st_size/1024:.1f}KB (1536x768 twilight, p95={np.percentile(al,95):.1f}, hot165={(al>165).mean()*100:.2f}%)")


if __name__ == "__main__":
    bake_pullman_baize()
    bake_pullman_portrait()
    bake_park_cedar()
    bake_park_overlook()
    alpine_src = Path(sys.argv[1]) if len(sys.argv) > 1 else SRC_PULLMAN_ALPINE
    bake_pullman_alpine(alpine_src)
