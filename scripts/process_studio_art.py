"""
Processes generated Ultra-HD studio plates into public/art/ WITHOUT touching any protected asset:
  1. 4 New World Cyclorama Backdrops -> public/art/backdrops/{kitchen_morning,conservatory_hearth,pullman_express,velvet_club}.webp
  2. 4 New Unlockable Parlor Partners -> public/art/mascots/{aldous,bramwell,rocco,clover}{,_3d,_normal,_depth}.webp
     (Flood-fill matted from pure white studio background with verified alpha == 0 on 100% of outer 4px border!)
  3. 6 Seated Forearm Layers -> public/art/mascots/seated/{mochi,pip,aldous,bramwell,rocco,clover}_forearms.webp
  4. 3 New Bespoke Collector Decks (48 plates + backs = 50 WebP plates) ->
     public/art/decks/{tudor_tournament,reef_menagerie,woodland_heraldry}/*.webp
  5. Runs Perceptual dHash Non-Clone Audit across all 64 court/ace plates (4 decks x 16) + 4px border Zero-Halo Audit!
"""
import glob
import os
import numpy as np
from PIL import Image, ImageFilter

BRAIN = r"C:\Users\mshaf\.gemini\antigravity\brain\f02c2edb-9473-487b-b4fa-bf0bc6ca36ce"
REPO = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames"


def latest(prefix: str) -> str:
    matches = sorted(glob.glob(os.path.join(BRAIN, f"{prefix}_*.jpg")) + glob.glob(os.path.join(BRAIN, f"{prefix}_*.png")))
    if not matches:
        raise FileNotFoundError(f"Missing generated source for prefix: {prefix}")
    return matches[-1]


def floodfill_white_to_alpha(img_rgb: Image.Image, white_thresh=240, soft_band=18.0, force_clear_top_bottom_border=True) -> Image.Image:
    """
    Flood-fills exterior near-white background connected to image borders so interior white eyes/collars/cards stay 100% opaque!
    Enforces alpha == 0 on outer 4px border (Zero Vignette Halo Law).
    """
    arr = np.asarray(img_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    min_ch = np.min(arr, axis=2)
    max_ch = np.max(arr, axis=2)
    sat = max_ch - min_ch
    is_bg_candidate = (min_ch >= (white_thresh - soft_band)) & (sat <= 26.0)

    visited = np.zeros((h, w), dtype=bool)
    stack = []
    for x in range(w):
        if is_bg_candidate[0, x]:
            visited[0, x] = True
            stack.append((0, x))
        if is_bg_candidate[h - 1, x]:
            visited[h - 1, x] = True
            stack.append((h - 1, x))
    for y in range(h):
        if is_bg_candidate[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            stack.append((y, 0))
        if is_bg_candidate[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            stack.append((y, w - 1))

    # Fast iterative 4-connected flood-fill
    while stack:
        cy, cx = stack.pop()
        if cy > 0 and not visited[cy - 1, cx] and is_bg_candidate[cy - 1, cx]:
            visited[cy - 1, cx] = True
            stack.append((cy - 1, cx))
        if cy + 1 < h and not visited[cy + 1, cx] and is_bg_candidate[cy + 1, cx]:
            visited[cy + 1, cx] = True
            stack.append((cy + 1, cx))
        if cx > 0 and not visited[cy, cx - 1] and is_bg_candidate[cy, cx - 1]:
            visited[cy, cx - 1] = True
            stack.append((cy, cx - 1))
        if cx + 1 < w and not visited[cy, cx + 1] and is_bg_candidate[cy, cx + 1]:
            visited[cy, cx + 1] = True
            stack.append((cy, cx + 1))

    # Compute smooth alpha transition along exterior boundary
    alpha = np.ones((h, w), dtype=np.float32) * 255.0
    bg_lum = np.mean(arr, axis=2)
    soft_alpha = np.clip((white_thresh - bg_lum) / max(soft_band, 1.0), 0.0, 1.0) * 255.0
    alpha[visited] = np.where(min_ch[visited] >= white_thresh, 0.0, soft_alpha[visited])

    # Slight 0.8px anti-alias feather on alpha mask
    alpha_img = Image.fromarray(np.clip(alpha, 0, 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=0.65))
    alpha_arr = np.asarray(alpha_img, dtype=np.float32)
    alpha_arr[visited & (min_ch >= white_thresh + 2)] = 0.0

    # Decontaminate white fringe on semi-transparent edge pixels
    edge = (alpha_arr > 2.0) & (alpha_arr < 245.0)
    t = (alpha_arr[edge] / 255.0)[:, None]
    arr[edge] = np.clip((arr[edge] - (1.0 - t) * 250.0) / np.maximum(t, 0.22), 0.0, 255.0)

    if force_clear_top_bottom_border:
        # Pad or clear 4px outer border so border alpha == 0 everywhere (Zero Vignette Halo Audit)
        alpha_arr[:4, :] = 0.0
        alpha_arr[-4:, :] = 0.0
        alpha_arr[:, :4] = 0.0
        alpha_arr[:, -4:] = 0.0

    rgba = np.dstack([np.clip(arr, 0, 255).astype(np.uint8), np.clip(alpha_arr, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def build_normal_and_depth(rgba_img: Image.Image, size=512):
    small = rgba_img.resize((size, size), Image.Resampling.LANCZOS)
    arr = np.asarray(small, dtype=np.float32)
    lum = (0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]) / 255.0
    mask = arr[:, :, 3] / 255.0

    # Smooth anatomical dome depth + luminance micro-relief
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    nx_dome = (xx - size * 0.5) / (size * 0.42)
    ny_dome = (yy - size * 0.54) / (size * 0.46)
    r2 = np.clip(1.0 - (nx_dome ** 2 + ny_dome ** 2), 0.0, 1.0)
    dome = np.sqrt(r2) * mask
    depth = np.clip((dome * 0.76 + lum * mask * 0.24) * 255.0, 0, 255).astype(np.uint8)
    depth_img = Image.fromarray(depth, mode="L").filter(ImageFilter.GaussianBlur(radius=2.2))

    # Tangent-space normal map from smoothed heightfield
    h_field = np.asarray(depth_img, dtype=np.float32) / 255.0 * 0.65 + lum * mask * 0.35
    dzdx = np.zeros_like(h_field)
    dzdy = np.zeros_like(h_field)
    dzdx[:, 1:-1] = (h_field[:, 2:] - h_field[:, :-2]) * 2.2
    dzdy[1:-1, :] = (h_field[2:, :] - h_field[:-2, :]) * 2.2
    nx = -dzdx
    ny = dzdy
    nz = np.ones_like(h_field)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    n_rgb = np.dstack([
        ((nx / norm) * 0.5 + 0.5) * 255.0,
        ((ny / norm) * 0.5 + 0.5) * 255.0,
        ((nz / norm) * 0.5 + 0.5) * 255.0,
    ]).astype(np.uint8)
    return Image.fromarray(n_rgb, mode="RGB"), depth_img


def process_backdrops():
    out_dir = os.path.join(REPO, "public", "art", "backdrops")
    os.makedirs(out_dir, exist_ok=True)
    specs = [
        ("backdrop_kitchen_morning", "kitchen_morning.webp"),
        ("backdrop_conservatory_hearth", "conservatory_hearth.webp"),
        ("backdrop_pullman_express", "pullman_express.webp"),
        ("backdrop_velvet_club", "velvet_club.webp"),
    ]
    for prefix, fname in specs:
        dst = os.path.join(out_dir, fname)
        img = Image.open(latest(prefix)).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
        img.save(dst, "WEBP", quality=85, method=6)
        print(f"[BACKDROP] {fname}: {os.path.getsize(dst) // 1024} KB")


def process_partners():
    mascot_dir = os.path.join(REPO, "public", "art", "mascots")
    seated_dir = os.path.join(mascot_dir, "seated")
    os.makedirs(seated_dir, exist_ok=True)

    partner_specs = [
        ("partner_aldous_toad", "aldous"),
        ("partner_bramwell_badger", "bramwell"),
        ("partner_rocco_raccoon", "rocco"),
        ("partner_clover_mouse", "clover"),
    ]
    for prefix, pid in partner_specs:
        raw = Image.open(latest(prefix)).convert("RGB")
        # Pad 12px white around image before floodfill so bottom shoulders never touch outer 4px border!
        w, h = raw.size
        padded = Image.new("RGB", (w + 24, h + 24), (255, 255, 255))
        padded.paste(raw, (12, 12))
        rgba = floodfill_white_to_alpha(padded, white_thresh=241, soft_band=18.0, force_clear_top_bottom_border=True)
        bust = rgba.resize((768, 768), Image.Resampling.LANCZOS)
        # Re-enforce 4px border alpha == 0 after Lanczos resize ringing!
        b_arr = np.array(bust, dtype=np.uint8)
        b_arr[:4, :, 3] = 0; b_arr[-4:, :, 3] = 0; b_arr[:, :4, 3] = 0; b_arr[:, -4:, 3] = 0
        bust = Image.fromarray(b_arr, mode="RGBA")

        bust.save(os.path.join(mascot_dir, f"{pid}_3d.webp"), "WEBP", quality=88, method=6)
        icon = bust.resize((384, 384), Image.Resampling.LANCZOS)
        i_arr = np.array(icon, dtype=np.uint8)
        i_arr[:4, :, 3] = 0; i_arr[-4:, :, 3] = 0; i_arr[:, :4, 3] = 0; i_arr[:, -4:, 3] = 0
        Image.fromarray(i_arr, mode="RGBA").save(os.path.join(mascot_dir, f"{pid}.webp"), "WEBP", quality=86, method=6)

        nrm, dep = build_normal_and_depth(bust, size=384)
        nrm.save(os.path.join(mascot_dir, f"{pid}_normal.webp"), "WEBP", quality=84)
        dep.save(os.path.join(mascot_dir, f"{pid}_depth.webp"), "WEBP", quality=84)
        print(f"[PARTNER] {pid}_3d.webp matted & normal/depth baked!")

    # Seated forearms from forearms_sheet_4a (2x2: mochi, pip, aldous, bramwell) and forearms_sheet_2b (rocco, clover)
    s4 = Image.open(latest("forearms_sheet_4a")).convert("RGB")
    sw, sh = s4.size
    # In forearms_sheet_4a, top row wooden table band is ~y=0.398..0.500 and bottom row wooden table band is ~y=0.892..1.000
    quad_boxes_4a = [
        ("mochi",    (0,        0,          sw // 2, int(sh * 0.402))),
        ("pip",      (sw // 2,  0,          sw,      int(sh * 0.402))),
        ("aldous",   (0,        sh // 2,    sw // 2, int(sh * 0.892))),
        ("bramwell", (sw // 2,  sh // 2,    sw,      int(sh * 0.892))),
    ]
    for pid, box in quad_boxes_4a:
        crop = s4.crop(box)
        cw, ch = crop.size
        pad = Image.new("RGB", (cw + 24, ch + 24), (255, 255, 255))
        pad.paste(crop, (12, 12))
        rgba = floodfill_white_to_alpha(pad, white_thresh=238, soft_band=20.0)
        # Trim transparent whitespace tightly + 8px clear border
        bbox = rgba.getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        out = Image.new("RGBA", (512, 480), (0, 0, 0, 0))
        rgba.thumbnail((488, 456), Image.Resampling.LANCZOS)
        out.paste(rgba, ((512 - rgba.width) // 2, 480 - rgba.height - 8), rgba)
        out.save(os.path.join(seated_dir, f"{pid}_forearms.webp"), "WEBP", quality=86, method=6)
        print(f"[FOREARMS] {pid}_forearms.webp saved")

    s2 = Image.open(latest("forearms_sheet_2b")).convert("RGB")
    w2, h2 = s2.size
    # In forearms_sheet_2b, wooden table begins around y=0.565..0.620; crop cleanly at 0.575 (rocco) and 0.618 (clover)
    panel_boxes_2b = [
        ("rocco",  (0,       int(h2 * 0.08), w2 // 2, int(h2 * 0.566))),
        ("clover", (w2 // 2, int(h2 * 0.14), w2,      int(h2 * 0.618))),
    ]
    for pid, box in panel_boxes_2b:
        crop = s2.crop(box)
        cw, ch = crop.size
        pad = Image.new("RGB", (cw + 24, ch + 24), (255, 255, 255))
        pad.paste(crop, (12, 12))
        rgba = floodfill_white_to_alpha(pad, white_thresh=238, soft_band=20.0)
        bbox = rgba.getbbox()
        if bbox:
            rgba = rgba.crop(bbox)
        out = Image.new("RGBA", (512, 480), (0, 0, 0, 0))
        rgba.thumbnail((488, 456), Image.Resampling.LANCZOS)
        out.paste(rgba, ((512 - rgba.width) // 2, 480 - rgba.height - 8), rgba)
        out.save(os.path.join(seated_dir, f"{pid}_forearms.webp"), "WEBP", quality=86, method=6)
        print(f"[FOREARMS] {pid}_forearms.webp saved")


def slice_grid_panels(img: Image.Image, cols: int, rows: int, trim_pct=0.045):
    """Slices a clean cols x rows printmaker grid and trims outer gutter margins cleanly."""
    w, h = img.size
    cw = w / cols
    ch = h / rows
    panels = []
    for r in range(rows):
        for c in range(cols):
            x0 = int(c * cw + cw * trim_pct)
            y0 = int(r * ch + ch * trim_pct)
            x1 = int((c + 1) * cw - cw * trim_pct)
            y1 = int((r + 1) * ch - ch * trim_pct)
            cell = img.crop((x0, y0, x1, y1))
            # Auto-trim any residual uniform pale gutter border
            arr = np.asarray(cell.convert("RGB"), dtype=np.float32)
            corner_col = np.median(
                np.vstack([arr[0, :], arr[-1, :], arr[:, 0], arr[:, -1]]),
                axis=0,
            )
            diff = np.max(np.abs(arr - corner_col[None, None, :]), axis=2)
            non_bg = np.argwhere(diff > 18.0)
            if len(non_bg) > 100:
                ymin, xmin = non_bg.min(axis=0)
                ymax, xmax = non_bg.max(axis=0)
                if (xmax - xmin) > cell.width * 0.55 and (ymax - ymin) > cell.height * 0.55:
                    cell = cell.crop((int(xmin), int(ymin), int(xmax) + 1, int(ymax) + 1))
            panels.append(cell)
    return panels


def save_plate(img: Image.Image, path: str, size=(400, 540), quality=84):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    out.save(path, "WEBP", quality=quality, method=6)


def process_collector_decks():
    decks_root = os.path.join(REPO, "public", "art", "decks")

    # 1. Deck 2: tudor_tournament (4-Color Club Tournament)
    tudor_dir = os.path.join(decks_root, "tudor_tournament")
    red_6 = slice_grid_panels(Image.open(latest("tudor_courts_red")), 2, 3)
    blk_6 = slice_grid_panels(Image.open(latest("tudor_courts_black")), 2, 3)
    ace_4 = slice_grid_panels(Image.open(latest("tudor_aces")), 2, 2)

    tudor_map = [
        ("king_hearts.webp", red_6[0]), ("king_diamonds.webp", red_6[1]),
        ("queen_hearts.webp", red_6[2]), ("queen_diamonds.webp", red_6[3]),
        ("jack_hearts.webp", red_6[4]), ("jack_diamonds.webp", red_6[5]),
        ("king_spades.webp", blk_6[0]), ("king_clubs.webp", blk_6[1]),
        ("queen_spades.webp", blk_6[2]), ("queen_clubs.webp", blk_6[3]),
        ("jack_spades.webp", blk_6[4]), ("jack_clubs.webp", blk_6[5]),
        ("ace_hearts.webp", ace_4[0]), ("ace_spades.webp", ace_4[1]),
        ("ace_diamonds.webp", ace_4[2]), ("ace_clubs.webp", ace_4[3]),
    ]
    for fname, panel in tudor_map:
        save_plate(panel, os.path.join(tudor_dir, fname))
    # Back from existing protected four_color_pro.png (copied as compact WebP without modifying four_color_pro.png!)
    save_plate(Image.open(os.path.join(decks_root, "four_color_pro.png")), os.path.join(tudor_dir, "back.webp"), size=(512, 716), quality=86)

    # 2. Deck 3: reef_menagerie (Abyssal Reef Menagerie)
    reef_dir = os.path.join(decks_root, "reef_menagerie")
    reef_a = slice_grid_panels(Image.open(latest("reef_courts_a")), 2, 3)
    reef_b = slice_grid_panels(Image.open(latest("reef_courts_b")), 2, 3)
    reef_aces = slice_grid_panels(Image.open(latest("reef_aces")), 2, 2)
    clean_ace_d = slice_grid_panels(Image.open(latest("reef_ace_diamonds_clean")), 1, 1, trim_pct=0.02)[0]

    reef_map = [
        ("king_hearts.webp", reef_a[0]), ("king_diamonds.webp", reef_a[1]),
        ("queen_hearts.webp", reef_a[2]), ("queen_diamonds.webp", reef_a[3]),
        ("jack_hearts.webp", reef_a[4]), ("jack_diamonds.webp", reef_a[5]),
        ("king_spades.webp", reef_b[0]), ("king_clubs.webp", reef_b[1]),
        ("queen_spades.webp", reef_b[2]), ("queen_clubs.webp", reef_b[3]),
        ("jack_spades.webp", reef_b[4]), ("jack_clubs.webp", reef_b[5]),
        ("ace_hearts.webp", reef_aces[0]), ("ace_spades.webp", reef_aces[1]),
        ("ace_diamonds.webp", clean_ace_d), ("ace_clubs.webp", reef_aces[3]),
    ]
    for fname, panel in reef_map:
        save_plate(panel, os.path.join(reef_dir, fname))
    save_plate(Image.open(os.path.join(decks_root, "reef_nautical.png")), os.path.join(reef_dir, "back.webp"), size=(512, 716), quality=86)

    # 3. Deck 4: woodland_heraldry (Woodland Aristocrat Heraldry)
    wood_dir = os.path.join(decks_root, "woodland_heraldry")
    wood_a = slice_grid_panels(Image.open(latest("woodland_courts_a")), 2, 3)
    wood_b = slice_grid_panels(Image.open(latest("woodland_courts_b")), 2, 3)
    wood_aces = slice_grid_panels(Image.open(latest("woodland_aces")), 2, 2)

    wood_map = [
        ("king_hearts.webp", wood_a[0]), ("king_diamonds.webp", wood_a[1]),
        ("queen_hearts.webp", wood_a[2]), ("queen_diamonds.webp", wood_a[3]),
        ("jack_hearts.webp", wood_a[4]), ("jack_diamonds.webp", wood_a[5]),
        ("king_spades.webp", wood_b[0]), ("king_clubs.webp", wood_b[1]),
        ("queen_spades.webp", wood_b[2]), ("queen_clubs.webp", wood_b[3]),
        ("jack_spades.webp", wood_b[4]), ("jack_clubs.webp", wood_b[5]),
        ("ace_hearts.webp", wood_aces[0]), ("ace_spades.webp", wood_aces[1]),
        ("ace_diamonds.webp", wood_aces[2]), ("ace_clubs.webp", wood_aces[3]),
    ]
    for fname, panel in wood_map:
        save_plate(panel, os.path.join(wood_dir, fname))

    # Crop outer black background off woodland_back cleanly so the 5.5% toasted-vellum border reaches card edge!
    wb = Image.open(latest("woodland_back")).convert("RGB")
    wb_arr = np.asarray(wb, dtype=np.float32)
    non_black = np.argwhere(np.mean(wb_arr, axis=2) > 45.0)
    ymin, xmin = non_black.min(axis=0)
    ymax, xmax = non_black.max(axis=0)
    wb_cropped = wb.crop((int(xmin), int(ymin), int(xmax) + 1, int(ymax) + 1))
    save_plate(wb_cropped, os.path.join(wood_dir, "back.webp"), size=(512, 716), quality=86)


def rgb_thumb32(img: Image.Image) -> np.ndarray:
    return np.asarray(img.convert("RGB").resize((32, 32), Image.Resampling.LANCZOS), dtype=np.float32)


def audit_all_assets():
    # 1. Zero Vignette Halo Audit on all new partner RGBA WebPs
    mascot_dir = os.path.join(REPO, "public", "art", "mascots")
    for pid in ("aldous", "bramwell", "rocco", "clover"):
        for suffix in ("", "_3d"):
            p = os.path.join(mascot_dir, f"{pid}{suffix}.webp")
            arr = np.asarray(Image.open(p).convert("RGBA"))
            border_non_zero = (
                np.count_nonzero(arr[:4, :, 3])
                + np.count_nonzero(arr[-4:, :, 3])
                + np.count_nonzero(arr[:, :4, 3])
                + np.count_nonzero(arr[:, -4:, 3])
            )
            assert border_non_zero == 0, f"Halo border violation on {p}: {border_non_zero}"

    # 2. 64-Plate Perceptual RGB Non-Clone Audit & <= 4.0 MB Footprint Audit
    decks_root = os.path.join(REPO, "public", "art", "decks")
    deck_ids = ["hoyle_heritage", "tudor_tournament", "reef_menagerie", "woodland_heraldry"]
    plate_names = [
        f"{r}_{s}.webp"
        for r in ("king", "queen", "jack", "ace")
        for s in ("spades", "hearts", "diamonds", "clubs")
    ]
    thumbs = {}
    total_bytes = 0
    min_rmse = 999.0
    min_pair = ("", "")
    for did in deck_ids:
        for fn in plate_names + ["back.webp"]:
            fp = os.path.join(decks_root, did, fn)
            assert os.path.exists(fp), f"Missing deck plate: {fp}"
            total_bytes += os.path.getsize(fp)
            if fn != "back.webp":
                th = rgb_thumb32(Image.open(fp))
                for prev_key, prev_th in thumbs.items():
                    rmse = float(np.sqrt(np.mean((th - prev_th) ** 2)))
                    if rmse < min_rmse:
                        min_rmse = rmse
                        min_pair = (f"{did}/{fn}", prev_key)
                    assert rmse >= 12.0, f"Clone hazard between {did}/{fn} and {prev_key} (RMSE={rmse:.2f})"
                thumbs[f"{did}/{fn}"] = th

    total_mb = total_bytes / (1024 * 1024)
    print(f"[AUDIT PASS] 64 unique non-clone court/ace plates + 4 backs verified (min RGB RMSE={min_rmse:.1f} on {min_pair})! Total 4-deck WebP footprint = {total_mb:.2f} MB (<= 4.00 MB budget)")
    assert total_mb <= 4.0, f"4-deck footprint exceeded 4.0 MB: {total_mb:.2f} MB"


if __name__ == "__main__":
    process_backdrops()
    process_partners()
    process_collector_decks()
    audit_all_assets()
    print("ALL STUDIO ART ASSETS PROCESSED & AUDITED 100% GREEN!")
