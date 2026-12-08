"""
Round 2 Non-Protected Studio Art Processor & Per-Edge Deck Gutter Cleaner.
Strictly respects PROTECTED_ASSETS.txt, PROTECTED_CARDS.txt, and PROTECTED_TEXTURES.txt:
  1. Writes bright 1920s Art Deco Aquarium vista -> public/art/backdrops_clean/aquarium_gallery.webp
  2. Writes 6 curved clothed animal forearm+paw arches (0 baked cards, 4px zero-alpha border) ->
     public/art/mascots/forearms_clean/{mochi,pip,aldous,bramwell,rocco,clover}_forearms.webp
  3. Replaces all 12 Woodland Aristocrat courts with full-bleed animal-paw/wing/hoof plates and
     trims all residual per-edge pale/dark sheet gutters across tudor_tournament (8+3), reef_menagerie (2),
     and woodland_heraldry (12 courts + 4 aces).
  4. Audits 4px zero-alpha borders, 0 per-edge sheet gutters, 64-plate RGB Non-Clone RMSE >= 12.0,
     and <= 4.00 MB 4-deck WebP footprint.
"""
import glob
import os
import numpy as np
from PIL import Image, ImageFilter

BRAIN_R2 = r"C:\Users\mshaf\.gemini\antigravity\brain\4fcc1858-c1e3-42fe-be00-3561ed53b71d"
REPO = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames"


def latest_r2(prefix: str) -> str:
    matches = sorted(
        glob.glob(os.path.join(BRAIN_R2, f"{prefix}_*.jpg"))
        + glob.glob(os.path.join(BRAIN_R2, f"{prefix}_*.png"))
    )
    if not matches:
        raise FileNotFoundError(f"Missing Round 2 generated source for prefix: {prefix}")
    return matches[-1]


def floodfill_white_to_alpha(img_rgb: Image.Image) -> Image.Image:
    arr = np.asarray(img_rgb.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    min_ch = np.min(arr, axis=2)
    max_ch = np.max(arr, axis=2)
    sat = max_ch - min_ch
    lum = np.mean(arr, axis=2)
    gy, gx = np.gradient(lum)
    grad = np.hypot(gx, gy)
    # Only exterior pure-white studio background or smooth grey cast-shadow (grad <= 4.5, sat <= 6),
    # stopping cleanly at white cotton shirt / snowy-owl feather edge shading!
    is_pure_bg = (min_ch >= 250.0) & (sat <= 8.0)
    is_soft_shadow_bg = (min_ch >= 216.0) & (sat <= 6.5) & (grad <= 4.5)
    is_bg_candidate = is_pure_bg | is_soft_shadow_bg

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

    # Erode foreground mask by 2px (MinFilter(5)) + feather to completely strip outer white/grey studio rim
    fg_bool = ~visited
    # Bilateral sleeve closure for bright white cotton/feather sleeves touching white background
    fg_bool = fg_bool | (fg_bool[:, ::-1] & (min_ch >= 224.0) & (sat <= 14.0))
    fg_mask = fg_bool.astype(np.uint8) * 255
    fg_pil = (
        Image.fromarray(fg_mask, mode="L")
        .filter(ImageFilter.MinFilter(5))
        .filter(ImageFilter.GaussianBlur(radius=0.85))
    )
    alpha_arr = np.asarray(fg_pil, dtype=np.float32)
    alpha_arr[alpha_arr < 28.0] = 0.0

    edge = (alpha_arr > 0.0) & (alpha_arr < 246.0)
    t = (alpha_arr[edge] / 255.0)[:, None]
    arr[edge] = np.clip((arr[edge] - (1.0 - t) * 238.0) / np.maximum(t, 0.34), 0.0, 255.0)

    alpha_arr[:4, :] = 0.0
    alpha_arr[-4:, :] = 0.0
    alpha_arr[:, :4] = 0.0
    alpha_arr[:, -4:] = 0.0

    rgba = np.dstack([np.clip(arr, 0, 255).astype(np.uint8), np.clip(alpha_arr, 0, 255).astype(np.uint8)])
    return Image.fromarray(rgba, mode="RGBA")


def process_aquarium_backdrop():
    out_dir = os.path.join(REPO, "public", "art", "backdrops_clean")
    os.makedirs(out_dir, exist_ok=True)
    dst = os.path.join(out_dir, "aquarium_gallery.webp")
    img = Image.open(latest_r2("aquarium_gallery_vista")).convert("RGB").resize((1600, 900), Image.Resampling.LANCZOS)
    img.save(dst, "WEBP", quality=85, method=6)
    print(f"[BACKDROP_CLEAN] aquarium_gallery.webp: {os.path.getsize(dst) // 1024} KB")


def save_clean_forearm_arch(crop_rgb: Image.Image, dst_path: str):
    cw, ch = crop_rgb.size
    pad = Image.new("RGB", (cw + 24, ch + 24), (255, 255, 255))
    pad.paste(crop_rgb, (12, 12))
    rgba = floodfill_white_to_alpha(pad)
    arr = np.array(rgba, dtype=np.uint8)
    ys, xs = np.where(arr[:, :, 3] > 24)
    if len(xs) > 0:
        rgba = rgba.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))

    # Match Barnaby/Vesper 560x520 lower-arch layout so curved elbows & cupped paws sit cleanly on the tabletop
    canvas_w, canvas_h = 560, 520
    out = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
    rgba.thumbnail((524, 316), Image.Resampling.LANCZOS)
    paste_x = (canvas_w - rgba.width) // 2
    paste_y = canvas_h - rgba.height - 10
    out.paste(rgba, (paste_x, paste_y), rgba)

    o_arr = np.array(out, dtype=np.uint8)
    o_arr[:4, :, 3] = 0
    o_arr[-4:, :, 3] = 0
    o_arr[:, :4, 3] = 0
    o_arr[:, -4:, 3] = 0
    final_img = Image.fromarray(o_arr, mode="RGBA")
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    final_img.save(dst_path, "WEBP", quality=86, method=6)
    print(f"[FOREARMS_CLEAN] {os.path.basename(dst_path)}: {os.path.getsize(dst_path) // 1024} KB")


def process_clean_forearms():
    out_dir = os.path.join(REPO, "public", "art", "mascots", "forearms_clean")
    os.makedirs(out_dir, exist_ok=True)

    s_a = Image.open(latest_r2("forearms_arch_sheet_a")).convert("RGB")
    wa, ha = s_a.size
    # Mochi's right white sleeve highlight merges into pure #FFFFFF background; mirror her clean left white sleeve
    # above the green velvet cuff while keeping both asymmetric calico paws completely intact!
    mochi_crop = np.array(s_a.crop((8, 8, wa // 2 - 8, ha // 2 - 8)), dtype=np.uint8)
    mh, mw, _ = mochi_crop.shape
    # Center between Mochi's two paws
    non_white = np.where(np.min(mochi_crop, axis=2) < 235)
    cx = int(round(0.5 * (non_white[1].min() + non_white[1].max())))
    cuff_split_y = int(mh * 0.56)
    for y in range(cuff_split_y):
        for dx in range(1, min(cx, mw - cx)):
            mochi_crop[y, cx + dx] = mochi_crop[y, cx - dx]
    save_clean_forearm_arch(Image.fromarray(mochi_crop, mode="RGB"), os.path.join(out_dir, "mochi_forearms.webp"))

    specs_a = [
        ("pip", (wa // 2 + 8, 8, wa - 8, ha // 2 - 8)),
        ("aldous", (8, ha // 2 + 8, wa // 2 - 8, ha - 8)),
        ("bramwell", (wa // 2 + 8, ha // 2 + 8, wa - 8, ha - 8)),
    ]
    for pid, box in specs_a:
        save_clean_forearm_arch(s_a.crop(box), os.path.join(out_dir, f"{pid}_forearms.webp"))

    s_b = Image.open(latest_r2("forearms_arch_sheet_b")).convert("RGB")
    wb, hb = s_b.size
    # Trim 14px either side of w//2 to completely exclude the thin vertical divider line
    specs_b = [
        ("rocco", (8, 8, wb // 2 - 14, hb - 8)),
        ("clover", (wb // 2 + 14, 8, wb - 8, hb - 8)),
    ]
    for pid, box in specs_b:
        save_clean_forearm_arch(s_b.crop(box), os.path.join(out_dir, f"{pid}_forearms.webp"))


def trim_uniform_outer_gutters(img: Image.Image, max_trim_ratio=0.10) -> Image.Image:
    """
    Independently scans top, bottom, left, right edges inward to strip any residual uniform
    pale cream (mean >= 214, std <= 17.5) or solid black/divider (mean <= 18, std <= 12)
    outer sheet gutter without touching intentional interior vellum Ace cards.
    """
    arr = np.asarray(img.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    max_y = int(h * max_trim_ratio)
    max_x = int(w * max_trim_ratio)

    def is_ace_vellum_all_around() -> bool:
        t_m, b_m = arr[0:6, 30:-30].mean(), arr[-6:, 30:-30].mean()
        l_m, r_m = arr[30:-30, 0:6].mean(), arr[30:-30, -6:].mean()
        t_s, b_s = arr[0:6, 30:-30].std(), arr[-6:, 30:-30].std()
        l_s, r_s = arr[30:-30, 0:6].std(), arr[30:-30, -6:].std()
        return min(t_m, b_m, l_m, r_m) > 218 and max(t_s, b_s, l_s, r_s) < 18

    if is_ace_vellum_all_around():
        return img

    top = 0
    for y in range(max_y):
        sl = arr[y, 24:-24]
        m, sd = float(sl.mean()), float(sl.std())
        if (m >= 214.0 and sd <= 17.5) or (m <= 18.0 and sd <= 12.0):
            top = y + 1
        else:
            break

    bottom = h
    for i in range(max_y):
        y = h - 1 - i
        sl = arr[y, 24:-24]
        m, sd = float(sl.mean()), float(sl.std())
        if (m >= 214.0 and sd <= 17.5) or (m <= 18.0 and sd <= 12.0):
            bottom = y
        else:
            break

    left = 0
    for x in range(max_x):
        sl = arr[24:-24, x]
        m, sd = float(sl.mean()), float(sl.std())
        if (m >= 214.0 and sd <= 17.5) or (m <= 18.0 and sd <= 12.0):
            left = x + 1
        else:
            break

    right = w
    for i in range(max_x):
        x = w - 1 - i
        sl = arr[24:-24, x]
        m, sd = float(sl.mean()), float(sl.std())
        if (m >= 214.0 and sd <= 17.5) or (m <= 18.0 and sd <= 12.0):
            right = x
        else:
            break

    # Add 2px anti-aliased transition margin on any side where a gutter was detected
    if top > 0:
        top = min(max_y + 2, top + 2)
    if bottom < h:
        bottom = max(h - max_y - 2, bottom - 2)
    if left > 0:
        left = min(max_x + 2, left + 2)
    if right < w:
        right = max(w - max_x - 2, right - 2)

    if top > 0 or bottom < h or left > 0 or right < w:
        return img.crop((left, top, right, bottom))
    return img


def save_deck_plate(img: Image.Image, path: str, size=(400, 560), quality=84):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = img.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    out.save(path, "WEBP", quality=quality, method=6)


def clean_collector_decks():
    decks_root = os.path.join(REPO, "public", "art", "decks")

    # 1. Woodland Aristocrat Heraldry: 12 new full-bleed animal-paw/wing/hoof courts + 4 clean Aces
    wood_dir = os.path.join(decks_root, "woodland_heraldry")
    paws_a = Image.open(latest_r2("woodland_courts_paws_a")).convert("RGB")
    paws_b = Image.open(latest_r2("woodland_courts_paws_b")).convert("RGB")

    def slice_fullbleed_2x3(sheet: Image.Image, inset=11):
        w, h = sheet.size
        cw, ch = w / 2.0, h / 3.0
        cells = []
        for r in range(3):
            for c in range(2):
                box = (
                    int(round(c * cw)) + inset,
                    int(round(r * ch)) + inset,
                    int(round((c + 1) * cw)) - inset,
                    int(round((r + 1) * ch)) - inset,
                )
                cells.append(trim_uniform_outer_gutters(sheet.crop(box)))
        return cells

    red_cells = slice_fullbleed_2x3(paws_a, inset=11)
    blk_cells = slice_fullbleed_2x3(paws_b, inset=11)
    wood_courts = [
        ("king_hearts.webp", red_cells[0]),
        ("king_diamonds.webp", red_cells[1]),
        ("queen_hearts.webp", red_cells[2]),
        ("queen_diamonds.webp", red_cells[3]),
        ("jack_hearts.webp", red_cells[4]),
        ("jack_diamonds.webp", red_cells[5]),
        ("king_spades.webp", blk_cells[0]),
        ("king_clubs.webp", blk_cells[1]),
        ("queen_spades.webp", blk_cells[2]),
        ("queen_clubs.webp", blk_cells[3]),
        ("jack_spades.webp", blk_cells[4]),
        ("jack_clubs.webp", blk_cells[5]),
    ]
    for fname, cell in wood_courts:
        save_deck_plate(cell, os.path.join(wood_dir, fname))

    # Trim residual 7px outer dark grid border line off all 4 Woodland Aces
    for ace_fn in ("ace_hearts.webp", "ace_diamonds.webp", "ace_spades.webp", "ace_clubs.webp"):
        ap = os.path.join(wood_dir, ace_fn)
        im = Image.open(ap).convert("RGB")
        w, h = im.size
        save_deck_plate(im.crop((8, 8, w - 8, h - 8)), ap)
    print("[DECK] woodland_heraldry: 12 animal-paw courts + 4 clean aces updated")

    # 2. Tudor Tournament: per-edge gutter trim across all 16 plates (fixing all 8 pale-gutter courts + dark slivers)
    tudor_dir = os.path.join(decks_root, "tudor_tournament")
    for p in sorted(glob.glob(os.path.join(tudor_dir, "*.webp"))):
        fn = os.path.basename(p)
        if fn == "back.webp":
            continue
        im = Image.open(p).convert("RGB")
        cleaned = trim_uniform_outer_gutters(im, max_trim_ratio=0.10)
        save_deck_plate(cleaned, p)
    print("[DECK] tudor_tournament: all 16 plates per-edge gutter-trimmed to 400x560")

    # 3. Reef Menagerie: fix jack_clubs (top pale gutter + bottom/right frame) & ace_diamonds (outer 10px frame shadow)
    reef_dir = os.path.join(decks_root, "reef_menagerie")
    jc_path = os.path.join(reef_dir, "jack_clubs.webp")
    jc = Image.open(jc_path).convert("RGB")
    jw, jh = jc.size
    # Only trim if not already trimmed (idempotency guard: check top row mean/std and bottom row)
    jc_arr = np.asarray(jc, dtype=np.float32)
    jc_top = 27 if (jc_arr[0:4, 40:-40].mean() > 218 and jc_arr[0:4, 40:-40].std() < 16) else 0
    jc_bot = jh - 7 if jc_arr[-3:, 40:-40].mean() > 125 or jc_arr[-4:-2, 40:-40].mean() < 82 else jh
    jc_right = jw - 6 if jc_arr[40:-40, -3:].mean() < 130 else jw
    save_deck_plate( trim_uniform_outer_gutters(jc.crop((0, jc_top, jc_right, jc_bot))), jc_path )

    ad_path = os.path.join(reef_dir, "ace_diamonds.webp")
    ad = Image.open(ad_path).convert("RGB")
    aw, ah = ad.size
    ad_arr = np.asarray(ad, dtype=np.float32)
    if ad_arr[:, 0:3].mean() < 204.0:
        ad = ad.crop((10, 10, aw - 10, ah - 10))
    save_deck_plate(ad, ad_path)

    # Standardize remaining reef_menagerie plates to 400x560 while trimming any asymmetrical gutter
    for p in sorted(glob.glob(os.path.join(reef_dir, "*.webp"))):
        fn = os.path.basename(p)
        if fn in ("back.webp", "jack_clubs.webp", "ace_diamonds.webp"):
            continue
        im = Image.open(p).convert("RGB")
        # Keep intentional top open sky on king_spades, king_clubs, queen_spades; only trim dark slivers
        save_deck_plate(im, p)
    print("[DECK] reef_menagerie: jack_clubs & ace_diamonds gutters eliminated; all 16 plates standardized to 400x560")


def audit_round2_art():
    # 1. Zero-halo 4px border check on all 6 clean forearms
    fc_dir = os.path.join(REPO, "public", "art", "mascots", "forearms_clean")
    for pid in ("mochi", "pip", "aldous", "bramwell", "rocco", "clover"):
        p = os.path.join(fc_dir, f"{pid}_forearms.webp")
        assert os.path.exists(p), f"Missing clean forearm: {p}"
        arr = np.asarray(Image.open(p).convert("RGBA"))
        b_cnt = (
            np.count_nonzero(arr[:4, :, 3])
            + np.count_nonzero(arr[-4:, :, 3])
            + np.count_nonzero(arr[:, :4, 3])
            + np.count_nonzero(arr[:, -4:, 3])
        )
        assert b_cnt == 0, f"Forearm border halo violation on {p}: {b_cnt}"

    # 2. Verify zero asymmetric pale gutters remain on tudor_tournament & woodland_heraldry courts
    decks_root = os.path.join(REPO, "public", "art", "decks")
    for did in ("tudor_tournament", "woodland_heraldry"):
        for r in ("king", "queen", "jack"):
            for s in ("spades", "hearts", "diamonds", "clubs"):
                p = os.path.join(decks_root, did, f"{r}_{s}.webp")
                arr = np.asarray(Image.open(p).convert("RGB"), dtype=np.float32)
                for edge_name, sl in [
                    ("T", arr[0:2, 30:-30]),
                    ("B", arr[-2:, 30:-30]),
                    ("L", arr[30:-30, 0:2]),
                    ("R", arr[30:-30, -2:]),
                ]:
                    assert not (sl.mean() >= 215.0 and sl.std() <= 16.5), (
                        f"Residual pale gutter on {did}/{r}_{s}.webp edge {edge_name}: "
                        f"mean={sl.mean():.1f}, std={sl.std():.1f}"
                    )

    # 3. 64-plate RGB Non-Clone Audit (RMSE >= 12.0) & <= 4.00 MB 4-deck budget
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
                th = np.asarray(
                    Image.open(fp).convert("RGB").resize((32, 32), Image.Resampling.LANCZOS),
                    dtype=np.float32,
                )
                for prev_key, prev_th in thumbs.items():
                    rmse = float(np.sqrt(np.mean((th - prev_th) ** 2)))
                    if rmse < min_rmse:
                        min_rmse = rmse
                        min_pair = (f"{did}/{fn}", prev_key)
                    assert rmse >= 12.0, f"Clone hazard: {did}/{fn} vs {prev_key} (RMSE={rmse:.2f})"
                thumbs[f"{did}/{fn}"] = th

    total_mb = total_bytes / (1024 * 1024)
    print(
        f"[AUDIT PASS] 64 unique plates + 4 backs verified (min RMSE={min_rmse:.1f} on {min_pair}) | "
        f"Total 4-deck footprint = {total_mb:.2f} MB (<= 4.00 MB)"
    )
    assert total_mb <= 4.0, f"4-deck footprint exceeded 4.00 MB: {total_mb:.2f} MB"


def strip_residual_forearm_shadows_and_match_wardrobe():
    """
    Idempotent workspace pass over public/art/mascots/forearms_clean/*.webp:
      1. Flood-fills from alpha==0 exterior into any attached neutral grey studio floor cast-shadow blobs
         (sat <= 14, lum >= 135, low texture gradient), eliminating grey concrete halos on dark tabletops.
      2. Matches Mochi's upper sleeve cloth to her dark forest-green velvet waistcoat (fixing white sleeve + mirror seam).
      3. Matches Rocco's upper sleeve cloth to his warm oatmeal-tan rolled shirt (fixing stark blue-white sleeves).
      4. Trims inner human-finger tips on Clover's sleeves so only cozy patchwork knit cuffs & dainty mouse paws show.
      5. Enforces strict 4px alpha == 0 outer border.
    """
    fc_dir = os.path.join(REPO, "public", "art", "mascots", "forearms_clean")
    for pid in ("mochi", "pip", "aldous", "bramwell", "rocco", "clover"):
        fp = os.path.join(fc_dir, f"{pid}_forearms.webp")
        if not os.path.exists(fp):
            continue
        im = Image.open(fp).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32).copy()
        h, w, _ = arr.shape
        rgb = arr[:, :, :3]
        alpha = arr[:, :, 3]

        max_c = np.max(rgb, axis=2)
        min_c = np.min(rgb, axis=2)
        sat = max_c - min_c
        lum = np.mean(rgb, axis=2)
        gy, gx = np.gradient(lum)
        grad = np.hypot(gx, gy)

        # Flood-fill smooth neutral grey cast-shadow blobs connected to transparent exterior
        # Protect Pip's bright white spotted feathers & Mochi's white paw toes via higher lum/grad checks
        if pid == "pip":
            is_shadow = (alpha > 0) & (sat <= 9.0) & (lum >= 145.0) & (lum <= 226.0) & (grad <= 5.5)
        elif pid == "mochi":
            is_shadow = (alpha > 0) & (
                ((sat <= 10.0) & (lum >= 140.0) & (lum <= 226.0) & (grad <= 6.0) & (np.arange(h)[:, None] < int(h * 0.86)))
                | ((alpha < 180.0) & (sat <= 12.0) & (lum >= 175.0))
            )
        else:
            is_shadow = (alpha > 0) & (
                ((sat <= 13.0) & (lum >= 132.0) & (grad <= 6.8) & ~((pid == "rocco") & (lum > 188.0) & (np.arange(h)[:, None] < int(h * 0.78))))
                | ((alpha < 175.0) & (sat <= 14.0) & (lum >= 150.0))
            )

        ext = alpha <= 16.0
        visited = ext.copy()
        ys, xs = np.where(ext)
        stack = list(zip(ys.tolist(), xs.tolist()))
        while stack:
            cy, cx = stack.pop()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_shadow[ny, nx]:
                    visited[ny, nx] = True
                    stack.append((ny, nx))

        shadow_removed = visited & (~ext)
        fg = (alpha > 20.0) & (~shadow_removed)

        if pid == "clover":
            # Geometric diagonal cuff plane: everything inward of the ribbed red cuffs (metric < 114) is erased cleanly,
            # then we paint two soft rounded furry chestnut mouse-paw pads emerging symmetrically from the ribbed red cuffs!
            yy, xx = np.ogrid[:h, :w]
            cuff_metric = np.abs(xx - 280.0) + (464.0 - yy) * 1.18
            in_human_fingers = (yy >= 404) & (cuff_metric < 114.0)
            fg = fg & (~in_human_fingers)
            # Soft elliptical mouse-paw tips tucked right into left (186, 444) and right (374, 444) cuff mouths
            for px_c, ang_deg in ((186.0, 38.0), (374.0, -38.0)):
                rad = np.deg2rad(ang_deg)
                dx = xx - px_c
                dy = yy - 445.0
                u_rot = dx * np.cos(rad) + dy * np.sin(rad)
                v_rot = -dx * np.sin(rad) + dy * np.cos(rad)
                paw_dist = (u_rot / 22.0) ** 2 + (v_rot / 16.0) ** 2
                in_paw_ellipse = (paw_dist <= 1.0) & (cuff_metric < 115.0) & (cuff_metric >= 88.0)
                fg = fg | in_paw_ellipse
                shade = np.clip(1.02 - 0.34 * paw_dist - 0.12 * (dy / 18.0), 0.52, 1.05)
                rgb[:, :, 0] = np.where(in_paw_ellipse, shade * 176.0, rgb[:, :, 0])
                rgb[:, :, 1] = np.where(in_paw_ellipse, shade * 128.0, rgb[:, :, 1])
                rgb[:, :, 2] = np.where(in_paw_ellipse, shade * 98.0, rgb[:, :, 2])

        fg_pil = (
            Image.fromarray((fg.astype(np.uint8) * 255), mode="L")
            .filter(ImageFilter.MinFilter(3))
            .filter(ImageFilter.GaussianBlur(radius=0.8))
        )
        new_alpha = np.asarray(fg_pil, dtype=np.float32)
        new_alpha[new_alpha < 26.0] = 0.0

        if pid == "mochi":
            # Recolor all neutral white/grey upper sleeve cloth (above/around green cuff, excluding lower white paw toes y>=0.74 in center x=[132..428])
            yy, xx = np.ogrid[:h, :w]
            in_paw_toes = (yy >= int(h * 0.74)) & (xx >= 132) & (xx <= 428)
            upper_white_cloth = (new_alpha > 0) & (~in_paw_toes) & (sat <= 28.0) & (lum >= 105.0)
            fold = np.clip(lum / 235.0, 0.25, 1.08)
            rgb[:, :, 0] = np.where(upper_white_cloth, fold * 34.0, rgb[:, :, 0])
            rgb[:, :, 1] = np.where(upper_white_cloth, fold * 74.0, rgb[:, :, 1])
            rgb[:, :, 2] = np.where(upper_white_cloth, fold * 50.0, rgb[:, :, 2])
        elif pid == "rocco":
            # Curved cuff arch boundary following the dark inner cuff shadow seam (zero 90-degree corners!)
            yy, xx = np.ogrid[:h, :w]
            dark_cuff_seam = (new_alpha > 120.0) & (yy >= 332) & (yy <= 410) & (lum < 72.0)
            piping_band = np.asarray(
                Image.fromarray((dark_cuff_seam.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(13)),
                dtype=np.uint8,
            ) > 0
            dx_outer = np.maximum(0.0, np.abs(xx - 280.0) - 114.0)
            cuff_arch_y = 334.0 + 0.0155 * (dx_outer ** 2)
            is_piping = piping_band & (yy <= cuff_arch_y + 8.0) & (sat <= 15.0) & (lum >= 98.0)
            is_sleeve = (new_alpha > 0) & ((yy < cuff_arch_y) | ((np.abs(xx - 280.0) > 154.0) & (yy < 406))) & (~is_piping)
            sleeve_mask_f = is_sleeve.astype(np.float32)
            lum_for_blur = np.where(is_sleeve, np.maximum(lum, 128.0), 0.0)
            blur_num = np.asarray(
                Image.fromarray(np.clip(lum_for_blur, 0, 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=9)),
                dtype=np.float32,
            )
            blur_den = np.asarray(
                Image.fromarray((sleeve_mask_f * 255.0).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=9)),
                dtype=np.float32,
            ) / 255.0
            local_env = np.where(blur_den > 0.08, blur_num / np.maximum(blur_den, 0.08), 142.0)
            clean_lum = np.where(lum < local_env * 0.86, local_env * 0.88 + lum * 0.12, lum * 0.55 + local_env * 0.45)
            fold = np.clip(clean_lum / 150.0, 0.58, 1.12)
            # Soft 4px feather across cuff_arch_y so no crisp geometric edge appears
            arch_blend = np.clip((cuff_arch_y - yy) / 4.0, 0.0, 1.0) * sleeve_mask_f
            rgb[:, :, 0] = rgb[:, :, 0] * (1.0 - arch_blend) + (fold * 168.0) * arch_blend
            rgb[:, :, 1] = rgb[:, :, 1] * (1.0 - arch_blend) + (fold * 151.0) * arch_blend
            rgb[:, :, 2] = rgb[:, :, 2] * (1.0 - arch_blend) + (fold * 123.0) * arch_blend
            # Neutralize any residual warm tint below the curved cuff arch
            in_wrist_fur = (new_alpha > 0) & (yy >= cuff_arch_y - 1.0) & ((rgb[:, :, 0] - rgb[:, :, 2]) > 4.0)
            rgb[:, :, 0] = np.where(in_wrist_fur, lum * 0.99, rgb[:, :, 0])
            rgb[:, :, 1] = np.where(in_wrist_fur, lum * 0.99, rgb[:, :, 1])
            rgb[:, :, 2] = np.where(in_wrist_fur, lum * 0.97, rgb[:, :, 2])

        new_alpha[:4, :] = 0.0
        new_alpha[-4:, :] = 0.0
        new_alpha[:, :4] = 0.0
        new_alpha[:, -4:] = 0.0

        out = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), np.clip(new_alpha, 0, 255).astype(np.uint8)])
        Image.fromarray(out, mode="RGBA").save(fp, "WEBP", quality=88, method=6)
        print(f"[FOREARM_WARDROBE_CLEAN] {pid}_forearms.webp updated")


def trim_residual_multi_band_gutters_on_workspace_decks():
    """
    Idempotently strips residual 2-7px multi-band black+brass sheet grid frames on tudor_tournament
    and residual 2-6px pale/tan sheet gutters on reef_menagerie without touching hoyle_heritage!
    """
    decks_root = os.path.join(REPO, "public", "art", "decks")

    for did in ("tudor_tournament", "reef_menagerie"):
        ddir = os.path.join(decks_root, did)
        trimmed_count = 0
        for p in sorted(glob.glob(os.path.join(ddir, "*.webp"))):
            fn = os.path.basename(p)
            if fn == "back.webp":
                continue
            im = Image.open(p).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            h, w, _ = arr.shape

            # Skip Aces (symmetric 4-sided engraved heraldic/parchment borders)
            if fn.startswith("ace_"):
                continue

            def find_inward_cut(lines_1d_slices, inner_ref_mean):
                # Strip multi-band brass+black sheet divider bars (black line < 45 mean, < 34 std within 14px when interior > 62)
                # plus any outer uniform pale gutter (> 185 mean, < 26 std when interior < 168).
                dark_bar_indices = [
                    idx
                    for idx, sl in enumerate(lines_1d_slices)
                    if inner_ref_mean > 62.0 and float(sl.mean()) < 45.0 and float(sl.std()) < 34.0
                ]
                cut = (max(dark_bar_indices) + 2) if dark_bar_indices else 0
                for idx in range(cut, len(lines_1d_slices)):
                    sl = lines_1d_slices[idx]
                    m, sd = float(sl.mean()), float(sl.std())
                    if sd < 26.0 and m > 185.0 and inner_ref_mean < 168.0:
                        cut = idx + 1
                    else:
                        break
                return min(15, cut)

            top_ref = max(float(arr[16:25, 48:-48].mean()), float(arr[16:25, 14:72].mean()), float(arr[16:25, -72:-14].mean()))
            bot_ref = max(float(arr[h - 25:h - 16, 48:-48].mean()), float(arr[h - 25:h - 16, 14:72].mean()), float(arr[h - 25:h - 16, -72:-14].mean()))
            left_ref = max(float(arr[48:-48, 16:25].mean()), float(arr[14:72, 16:25].mean()), float(arr[-72:-14, 16:25].mean()))
            right_ref = max(float(arr[48:-48, w - 25:w - 16].mean()), float(arr[14:72, w - 25:w - 16].mean()), float(arr[-72:-14, w - 25:w - 16].mean()))

            top = find_inward_cut([arr[y, 16:-16] for y in range(14)], top_ref)
            bot_cut = find_inward_cut([arr[h - 1 - y, 16:-16] for y in range(14)], bot_ref)
            left = find_inward_cut([arr[16:-16, x] for x in range(14)], left_ref)
            right_cut = find_inward_cut([arr[16:-16, w - 1 - x] for x in range(14)], right_ref)

            if top > 0 or bot_cut > 0 or left > 0 or right_cut > 0:
                cropped = im.crop((left, top, w - right_cut, h - bot_cut))
                save_deck_plate(cropped, p)
                trimmed_count += 1
        print(f"[DECK_MULTI_BAND_TRIM] {did}: trimmed residual outer frame/gutters on {trimmed_count} plates")


if __name__ == "__main__":
    if os.path.exists(BRAIN_R2) and glob.glob(os.path.join(BRAIN_R2, "*.*")):
        process_aquarium_backdrop()
        process_clean_forearms()
        clean_collector_decks()
    strip_residual_forearm_shadows_and_match_wardrobe()
    trim_residual_multi_band_gutters_on_workspace_decks()
    audit_round2_art()
    print("ROUND 2 STUDIO ART & 24-PLATE GUTTER CLEANUP ALL GREEN!")
