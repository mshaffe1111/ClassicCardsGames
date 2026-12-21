"""
Stage 3 Producer Emergency Rescue (`22:58 EST`) — Full Head-to-Boot Seated West Plates (`864x1152`)
for `sly_cat` (Cleo) and `elephant` (Hector), matching `golden_retriever/west_3q.webp` (`y=[0.07..0.95]`)!
Outputs:
  - public/art/characters/sly_cat/west_{3q,table_rest,grip_cap,nd}.webp
  - public/art/characters/elephant/west_{3q,table_rest,grip_cap,nd}.webp
  - scratch/stage3_cleo_hector_west_qc.png (2x4 Magenta Sandwich + Grip QC)
  - scratch/stage3_cleo_hector_west_halo_1to1.png (1:1 #0B111A Dark Halo QC)
  - Exact measured `headTopV`, `hipBottomV`, `feetBottomV`, and `V3_GRIP_RIGS` JSON!
"""
import json
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from bake_stage3_hero_cast import (  # noqa: E402
    OUT_CHAR_ROOT,
    bake_normal_depth,
    extract_chroma_green_rgba,
    make_qc_composite,
)

BRAIN_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\b01840e6-ce91-4d7d-b3af-bcc807b39bd4"
SCRATCH_DIR = os.path.join(BRAIN_DIR, "scratch")
os.makedirs(SCRATCH_DIR, exist_ok=True)


def decontaminate_lime_edge(im: Image.Image) -> Image.Image:
    """Nearest-interior edge color-bleed + targeted lime-green despill on outer 8px silhouette, border4pxMaxAlpha=0."""
    arr = np.asarray(im.convert("RGBA"), dtype=np.float32)
    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]

    solid = a >= 246.0
    deep = ndimage.binary_erosion(solid, iterations=3)
    if not np.any(deep):
        deep = solid
    dist_bg = ndimage.distance_transform_edt(a > 12.0)
    _, idx = ndimage.distance_transform_edt(~deep, return_indices=True)
    nr, ng, nb = r[idx[0], idx[1]], g[idx[0], idx[1]], b[idx[0], idx[1]]

    rim_w = np.clip((3.5 - dist_bg) / 3.5, 0.0, 1.0)
    semi_w = np.clip((242.0 - a) / 210.0, 0.0, 1.0)
    rw = np.maximum(rim_w * 0.76, semi_w * 0.90) * (a > 0.0)
    r = r * (1.0 - rw) + nr * rw
    g = g * (1.0 - rw) + ng * rw
    b = b * (1.0 - rw) + nb * rw

    outer = (a > 0.0) & (dist_bg <= 8.0)
    max_g = np.maximum(r, b) + 6.0
    lime_excess = np.maximum(0.0, g - max_g)
    spill_w = np.clip((8.0 - dist_bg) / 7.0, 0.35, 1.0)
    g = np.where(outer & (lime_excess > 0.0), g - lime_excess * spill_w, g)

    a[0:4, :] = 0.0
    a[-4:, :] = 0.0
    a[:, 0:4] = 0.0
    a[:, -4:] = 0.0
    a_u8 = np.clip(np.round(a), 0, 255).astype(np.uint8)
    out = np.dstack([
        np.clip(np.round(r), 0, 255).astype(np.uint8),
        np.clip(np.round(g), 0, 255).astype(np.uint8),
        np.clip(np.round(b), 0, 255).astype(np.uint8),
        a_u8,
    ])
    out[a_u8 == 0] = 0
    return Image.fromarray(out, mode="RGBA")


def rasterize_polys(w: int, h: int, polys_pct: list[list[tuple[float, float]]]) -> np.ndarray:
    mask_im = Image.new("L", (w, h), 0)
    dr = ImageDraw.Draw(mask_im)
    for poly in polys_pct:
        dr.polygon([(px * 0.01 * w, py * 0.01 * h) for (px, py) in poly], fill=255)
    return np.asarray(mask_im, dtype=np.float32) / 255.0


def build_west_grip_cap(
    cast_id: str,
    cradle_rgba: Image.Image,
    hand_polys_pct: list[list[tuple[float, float]]],
) -> tuple[Image.Image, dict]:
    w, h = cradle_rgba.size
    c_arr = np.asarray(cradle_rgba, dtype=np.float32)
    r, g, b = c_arr[:, :, 0], c_arr[:, :, 1], c_arr[:, :, 2]
    alpha_fg = c_arr[:, :, 3] / 255.0
    poly_mask = rasterize_polys(w, h, hand_polys_pct) > 0.5

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx_pct = (xx / float(w)) * 100.0
    ny_pct = (yy / float(h)) * 100.0

    if cast_id == "sly_cat":
        # Carve out DARK deep-burgundy cardigan knit (`g < 82 & r > g + 28`) so sunlit warm-tan right paw pads stay 100% solid!
        is_cardigan = (r > g + 28.0) & (r > b + 26.0) & (g < 82.0)
        clean = poly_mask & (~is_cardigan)
    elif cast_id == "elephant":
        # Carve out dark navy cable cardigan (`B > R + 10 & R < 80`) & dark burgundy Breton stripes (`R > G + 26 & R > B + 22`)
        is_navy = (b > r + 10.0) & (r < 85.0)
        is_burgundy_stripe = (r > g + 26.0) & (r > b + 22.0) & (nx_pct < 64.0)
        is_watch_bottom = (r > b + 24.0) & (r < 115.0) & (nx_pct > 66.0) & (ny_pct > 45.2)
        clean = poly_mask & (~is_navy) & (~is_burgundy_stripe) & (~is_watch_bottom)
    else:
        clean = poly_mask

    clean = ndimage.binary_closing(clean, iterations=1)
    clean = ndimage.binary_fill_holes(clean)
    lbl, n_cc = ndimage.label(clean)
    kept = np.zeros_like(clean)
    for ci in range(1, n_cc + 1):
        comp = lbl == ci
        if int(comp.sum()) >= 900:
            kept |= comp

    poly_soft = np.asarray(
        Image.fromarray((kept.astype(np.uint8) * 255), mode="L").filter(ImageFilter.GaussianBlur(radius=1.3)),
        dtype=np.float32,
    ) / 255.0
    grip_alpha = alpha_fg * poly_soft

    # Soft 3mm contact shadow underneath gripping paws onto Layer-2 cards
    sh_im = Image.fromarray(np.clip(np.round(grip_alpha * 255.0), 0, 255).astype(np.uint8), mode="L")
    sh_shifted = Image.new("L", (w, h), 0)
    sh_shifted.paste(sh_im, (0, -2))
    sh_blur = np.asarray(sh_shifted.filter(ImageFilter.GaussianBlur(radius=5)), dtype=np.float32) / 255.0
    sh_alpha = np.clip(sh_blur * 0.26, 0.0, 0.26) * (1.0 - grip_alpha)

    out_alpha = np.clip(grip_alpha + sh_alpha, 0.0, 1.0)
    safe_a = np.maximum(out_alpha, 1e-5)
    out_rgb = np.zeros((h, w, 3), dtype=np.float32)
    sh_rgb = np.array([14.0, 10.0, 8.0], dtype=np.float32)
    for ch in range(3):
        out_rgb[:, :, ch] = (c_arr[:, :, ch] * grip_alpha + sh_rgb[ch] * sh_alpha) / safe_a

    out_alpha[0:4, :] = 0.0
    out_alpha[-4:, :] = 0.0
    out_alpha[:, 0:4] = 0.0
    out_alpha[:, -4:] = 0.0
    a_u8 = np.clip(np.round(out_alpha * 255.0), 0, 255).astype(np.uint8)
    out_rgb[a_u8 == 0] = 0
    out_rgba = np.dstack([np.clip(np.round(out_rgb), 0, 255).astype(np.uint8), a_u8])

    ys, xs = np.where(grip_alpha > 0.5)
    meta = {
        "gripCenterU": round(float(xs.mean() / w), 4),
        "gripCenterV": round(float(ys.mean() / h), 4),
        "gripTopV": round(float(np.percentile(ys, 10) / h), 4),
        "palmCreaseV": round(float(np.percentile(ys, 92) / h), 4),
    }
    return Image.fromarray(out_rgba, mode="RGBA"), meta


def measure_seated_anchors(im: Image.Image) -> dict:
    a = np.asarray(im.convert("RGBA"))[:, :, 3]
    h, w = a.shape
    ys, _ = np.where(a > 24)
    head_top_v = float(ys.min() / h)
    feet_bot_v = float(ys.max() / h)
    # Seat/hip bottom: lowest row in [52%..74%] where horizontal seated width exceeds 26% of frame
    row_w = (a > 24).sum(axis=1) / float(w)
    hip_rows = np.where((np.arange(h) / h >= 0.52) & (np.arange(h) / h <= 0.74) & (row_w > 0.26))[0]
    hip_bot_v = float(hip_rows.max() / h) if len(hip_rows) else 0.65
    bmax = int(max(a[:4, :].max(), a[-4:, :].max(), a[:, :4].max(), a[:, -4:].max()))
    return {
        "headTopV": round(head_top_v, 4),
        "hipBottomV": round(hip_bot_v, 4),
        "feetBottomV": round(feet_bot_v, 4),
        "borderMaxA": bmax,
    }


def save_webp_atomic(im: Image.Image, path: str, quality: int = 80) -> None:
    tmp = path + ".tmp.webp"
    im.save(tmp, "WEBP", quality=quality, method=6)
    os.replace(tmp, path)


SPECS = {
    "sly_cat": {
        "west_cradle": os.path.join(BRAIN_DIR, "cleo_west_card_cradle_fullbody_1797825624241.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "cleo_west_table_rest_fullbody_1797825620481.jpg"),
        "west_hand_polys": [
            # Left striped tabby paw (x=46.8..62.0, y=37.6..47.4), stopping cleanly at burgundy knit cuff!
            [
                (46.8, 43.0), (48.4, 41.2), (51.2, 39.2), (53.6, 37.6), (55.6, 37.8),
                (56.2, 39.2), (55.0, 40.2), (57.8, 39.2), (60.4, 39.2), (61.6, 40.8),
                (62.0, 42.6), (61.4, 44.6), (59.8, 46.2), (55.0, 47.0), (50.0, 47.4),
                (47.8, 46.2),
            ],
            # Right striped tabby paw (x=67.2..75.6, y=37.2..47.0), zero burgundy cuff bleed!
            [
                (67.2, 44.4), (67.6, 41.8), (68.8, 39.8), (69.6, 37.8), (71.2, 37.2),
                (72.6, 38.0), (72.4, 39.0), (74.0, 38.8), (75.2, 40.0), (75.6, 42.2),
                (74.8, 44.8), (73.0, 46.4), (70.4, 47.0), (68.2, 46.2),
            ],
        ],
    },
    "elephant": {
        "west_cradle": os.path.join(BRAIN_DIR, "hector_west_card_cradle_fullbody_v2_1797825654311.jpg"),
        "west_rest": os.path.join(BRAIN_DIR, "hector_west_table_rest_fullbody_1797825637783.jpg"),
        "west_hand_polys": [
            # Left grey elephant hand (x=46.2..62.4, y=37.4..48.2), cleanly below trunk tip & clear of navy knit!
            [
                (46.2, 42.4), (47.8, 40.8), (50.8, 38.6), (53.6, 37.4), (55.4, 37.6),
                (55.4, 39.2), (53.8, 40.4), (57.8, 39.2), (60.2, 39.0), (61.4, 39.8),
                (60.6, 41.4), (58.2, 42.2), (61.4, 41.4), (62.4, 42.4), (61.6, 44.2),
                (58.8, 45.2), (61.2, 44.8), (61.2, 46.2), (59.2, 47.4), (55.2, 48.2),
                (50.2, 48.0), (47.4, 46.8), (46.6, 45.0),
            ],
            # Right grey elephant hand (x=67.6..76.6, y=37.2..47.4), clear of brown leather watch strap!
            [
                (67.6, 44.2), (68.0, 41.6), (69.2, 39.6), (69.8, 37.8), (71.2, 37.2),
                (72.4, 37.8), (72.6, 39.0), (74.2, 38.6), (75.8, 39.6), (76.6, 41.6),
                (76.4, 44.0), (74.8, 45.8), (72.8, 47.2), (70.0, 47.4), (68.2, 46.0),
            ],
        ],
    },
}


def main() -> None:
    qc_strips = []
    halo_plates = []
    report = {}

    only_set = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    for cast_id, spec in SPECS.items():
        if only_set and cast_id not in only_set:
            continue
        cdir = os.path.join(OUT_CHAR_ROOT, cast_id)
        os.makedirs(cdir, exist_ok=True)
        for fn in os.listdir(cdir):
            if fn.endswith(".tmp.webp"):
                os.remove(os.path.join(cdir, fn))

        print(f"=== Baking Full Head-to-Boot West Seated Plates: {cast_id} ===", flush=True)
        w_rest = decontaminate_lime_edge(extract_chroma_green_rgba(spec["west_rest"], (864, 1152)))
        w_cradle = decontaminate_lime_edge(extract_chroma_green_rgba(spec["west_cradle"], (864, 1152)))
        w_grip, w_grip_meta = build_west_grip_cap(cast_id, w_cradle, spec["west_hand_polys"])
        w_nd = bake_normal_depth(w_cradle, (512, 512))

        save_webp_atomic(w_cradle, os.path.join(cdir, "west_3q.webp"), 80)
        save_webp_atomic(w_rest, os.path.join(cdir, "west_table_rest.webp"), 80)
        save_webp_atomic(w_grip, os.path.join(cdir, "west_grip_cap.webp"), 86)
        save_webp_atomic(w_nd, os.path.join(cdir, "west_nd.webp"), 74)

        anchors = measure_seated_anchors(w_cradle)
        anchors_rest = measure_seated_anchors(w_rest)
        report[cast_id] = {
            "westGripUv": w_grip_meta,
            "westAnchorsCradle": anchors,
            "westAnchorsRest": anchors_rest,
        }
        print(f"  {cast_id} grip={w_grip_meta} | cradle={anchors} | rest={anchors_rest}", flush=True)

        qc_strips.append(make_qc_composite(w_cradle, w_grip, w_rest, w_grip_meta, f"{cast_id.upper()} WEST FULL-BODY (864x1152)"))
        halo_plates.append((f"{cast_id} WEST CRADLE", w_cradle))
        halo_plates.append((f"{cast_id} WEST REST", w_rest))

    # Save 2x4 QC Sheet
    qc_sheet = Image.new("RGB", (qc_strips[0].width, sum(s.height for s in qc_strips)), (12, 16, 22))
    y_cur = 0
    for s in qc_strips:
        qc_sheet.paste(s, (0, y_cur))
        y_cur += s.height
    qc_path = os.path.join(SCRATCH_DIR, "stage3_cleo_hector_west_qc.png")
    qc_sheet.save(qc_path)

    # Save 1:1 Dark Halo QC Strip (#0B111A)
    cell_w, cell_h = 460, 420
    strip = Image.new("RGB", (cell_w * len(halo_plates), cell_h), (11, 17, 26))
    dr = ImageDraw.Draw(strip)
    for idx, (label, im) in enumerate(halo_plates):
        w, h = im.size
        x0 = max(0, (w - cell_w) // 2)
        y0 = max(0, int(h * 0.04))
        crop = im.crop((x0, y0, min(w, x0 + cell_w), min(h, y0 + cell_h)))
        cell = Image.new("RGBA", (cell_w, cell_h), (11, 17, 26, 255))
        cell.alpha_composite(crop, (0, 0))
        strip.paste(cell.convert("RGB"), (idx * cell_w, 0))
        dr.rectangle([idx * cell_w, 0, (idx + 1) * cell_w - 1, 22], fill=(8, 12, 18))
        dr.text((idx * cell_w + 8, 5), f"1:1 DARK HALO: {label}", fill=(240, 220, 140))
    halo_path = os.path.join(SCRATCH_DIR, "stage3_cleo_hector_west_halo_1to1.png")
    strip.save(halo_path)

    print("REPORT_JSON:", json.dumps(report, indent=2), flush=True)

    root = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
    total = 0
    for dp, _, fn in os.walk(os.path.join(root, "public")):
        rel = os.path.relpath(dp, root).replace("\\", "/")
        if rel == "public/audio" or rel.startswith("public/audio/"):
            continue
        total += sum(os.path.getsize(os.path.join(dp, f)) for f in fn)
    print(f"POST-CLEO-HECTOR non-audio public/ = {total / 1048576:.3f} MB (cap 35.000 MB)", flush=True)


if __name__ == "__main__":
    main()
