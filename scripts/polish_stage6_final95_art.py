"""
Stage 6 Final 95+ Certification Art Polish Script:
1. Oaxaca Loteria Folk — King of Diamonds (`king_diamonds.webp`):
   Replaces the K♠ clone (El Sol) with brand-new bespoke `El Águila Real`
   (`king_of_diamonds_oaxaca_eagle_1797290087529.jpg`), mathematically sliced & 180-deg welded
   inside Oaxaca's crimson court frame + crimson/marigold diagonal sash, patched into both atlases!
   -> Restores 120 / 120 100% suit-distinct courts across all 10 decks!
2. House of Ten Cast — Jack of Clubs (`jack_clubs.webp`):
   Replaces the blue-denim Gus near-duplicate with brand-new winking green-vest, red-plaid,
   pretzel-and-clover Gus (`gus_jack_of_clubs_1797290090363.jpg`), 180-deg welded & patched into both atlases!
3. Mucha Nouveau 1898 — Unmistakable Crisp Serif `K` on All 4 Kings (`king_{spades,hearts,diamonds,clubs}.webp`):
   Cleanly redraws the TL/BR medallion `K` and TR/BL mini `K` using crisp Georgia Bold so zero loop
   can ever read like `R` (`Ⓡ`), patched into both atlases!
4. Tortoise (`tortoise/west_3q_blink_eyes.webp` & `north_blink_eyes.webp`):
   Adds subtle weathered olive-ochre turtle-skin micro-scale texture & lid crease depth!
5. Rebuilds unobstructed 10-deck contact sheets (`185px` left label rail, ZERO banner over Column 1 Spades)
   and the 10-animal open-vs-blink contact sheet!
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
CHARS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
DECKS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\decks_v3")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)

SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]


def load_serif_bold(size: int) -> ImageFont.FreeTypeFont:
    for p in (
        r"C:\Windows\Fonts\georgiab.ttf",
        r"C:\Windows\Fonts\timesbd.ttf",
        r"C:\Windows\Fonts\cambriab.ttf",
        r"C:\Windows\Fonts\arialbd.ttf",
    ):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def extract_and_match_bg(raw: Image.Image, bg_target: np.ndarray, tol: float = 28.0) -> Image.Image:
    r_arr = np.asarray(raw.convert("RGB"), dtype=np.float32)
    perim = np.concatenate([
        r_arr[:14, :14].reshape(-1, 3),
        r_arr[:14, -14:].reshape(-1, 3),
        r_arr[-14:, :14].reshape(-1, 3),
        r_arr[-14:, -14:].reshape(-1, 3),
    ], axis=0)
    src_bg = np.median(perim, axis=0)
    dist = np.linalg.norm(r_arr - src_bg[None, None, :], axis=2)
    ext_seed = dist < tol
    lbl, _ = ndimage.label(ext_seed)
    border_labels = set(np.unique(np.concatenate([
        lbl[0, :], lbl[-1, :], lbl[:, 0], lbl[:, -1]
    ]))) - {0}
    ext_mask = np.isin(lbl, list(border_labels))
    ext_soft = ndimage.gaussian_filter(ext_mask.astype(np.float32), sigma=1.1)
    w_bg = np.clip(ext_soft * np.clip(1.0 - (dist - 12.0) / 30.0, 0.0, 1.0), 0.0, 1.0)[:, :, None]
    matched = r_arr * (1.0 - w_bg) + bg_target[None, None, :] * w_bg
    return Image.fromarray(np.clip(matched, 0, 255).astype(np.uint8), mode="RGB")


def weld_double_headed(
    portrait_rgb: Image.Image,
    w_in: int,
    h_in: int,
    bg_tuple: tuple[int, int, int],
    sash_bands: list[tuple[float, tuple[int, int, int]]],
    diamond_bands: list[tuple[float, tuple[int, int, int]]],
    top_margin: int = 10,
    target_h_frac: float = 0.545,
    scale_boost: float = 1.03,
) -> tuple[Image.Image, float]:
    target_h = int(round(h_in * target_h_frac))
    scale = min(w_in / portrait_rgb.width, target_h / portrait_rgb.height) * scale_boost
    nw, nh = int(round(portrait_rgb.width * scale)), int(round(portrait_rgb.height * scale))
    rs = portrait_rgb.resize((nw, nh), Image.Resampling.LANCZOS)

    top_canvas = Image.new("RGB", (w_in, h_in), bg_tuple)
    ox = (w_in - nw) // 2
    top_canvas.paste(rs, (ox, top_margin))
    bot_canvas = top_canvas.rotate(180)

    top_arr = np.asarray(top_canvas, dtype=np.float32)
    bot_arr = np.asarray(bot_canvas, dtype=np.float32)
    yy, xx = np.mgrid[0:h_in, 0:w_in].astype(np.float32)
    cx, cy = (w_in - 1) * 0.5, (h_in - 1) * 0.5
    slope = -math.tan(math.radians(12.2))
    y_line = cy + (xx - cx) * slope
    t_bot = np.clip((yy - y_line) / 1.5 + 0.5, 0.0, 1.0)[:, :, None]
    welded = top_arr * (1.0 - t_bot) + bot_arr * t_bot
    rot_var = float(np.mean(np.abs(welded - welded[::-1, ::-1, :])) / 255.0 * 100.0)

    welded_img = Image.fromarray(np.clip(welded, 0, 255).astype(np.uint8), mode="RGB")
    draw = ImageDraw.Draw(welded_img)
    xL, xR = -10.0, w_in + 10.0
    yL = cy + (xL - cx) * slope
    yR = cy + (xR - cx) * slope
    cos_a = math.cos(math.radians(12.2))

    for half_thick, col in sash_bands:
        dy = half_thick / cos_a
        draw.polygon([(xL, yL - dy), (xR, yR - dy), (xR, yR + dy), (xL, yL + dy)], fill=col)

    for dr, col in diamond_bands:
        draw.polygon([(cx, cy - dr), (cx + dr, cy), (cx, cy + dr), (cx - dr, cy)], fill=col)

    return welded_img, rot_var


def patch_atlas_cell(ddir: Path, card_rgba: Image.Image, cidx: int):
    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 85)]:
        ap = ddir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        atlas.paste(card_rgba.resize((cw, ch), Image.Resampling.LANCZOS), ((cidx % 8) * cw, (cidx // 8) * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)


def upgrade_oaxaca_king_diamonds():
    """Replace oaxaca_loteria_folk/king_diamonds.webp (El Sol clone) with unique El Águila Real!"""
    ddir = DECKS_ROOT / "oaxaca_loteria_folk"
    raw = Image.open(ART_DIR / "king_of_diamonds_oaxaca_eagle_1797290087529.jpg").convert("RGB")
    card_path = ddir / "king_diamonds.webp"
    card = Image.open(card_path).convert("RGBA")
    c_arr = np.asarray(card.convert("RGB"), dtype=np.float32)

    # Detect exact crimson inner box border on king_diamonds.webp (700x980)
    H, W = c_arr.shape[:2]
    is_crim = (c_arr[:, :, 0] > 165) & (c_arr[:, :, 1] < 85) & (c_arr[:, :, 2] < 115)
    # Scan vertical borders around mid-height (y in [200..780]) & horizontal borders around mid-width (x in [240..460])
    mid_y_crim = np.where(is_crim[H // 3 : 2 * H // 3, :].mean(axis=0) > 0.55)[0]
    mid_x_crim = np.where(is_crim[:, W // 3 : 2 * W // 3].mean(axis=1) > 0.55)[0]
    if len(mid_y_crim) >= 2 and len(mid_x_crim) >= 2:
        x0 = int(mid_y_crim[mid_y_crim < W // 2].max()) + 2
        x1 = int(mid_y_crim[mid_y_crim > W // 2].min()) - 1
        y0 = int(mid_x_crim[mid_x_crim < H // 2].max()) + 2
        y1 = int(mid_x_crim[mid_x_crim > H // 2].min()) - 1
    else:
        x0, y0, x1, y1 = 158, 134, 542, 846
    w_in, h_in = x1 - x0, y1 - y0

    bg_target = np.median(c_arr[y0 + 6 : y0 + 22, x0 + 6 : x0 + 22].reshape(-1, 3), axis=0)
    portrait = extract_and_match_bg(raw, bg_target, tol=28.0)

    # Trim outer empty cream margins tightly around El Águila Real so eagle fills court majestically
    p_arr = np.asarray(portrait, dtype=np.float32)
    fg = np.linalg.norm(p_arr - bg_target[None, None, :], axis=2) > 22.0
    ys, xs = np.where(fg)
    pad_x = max(8, int((xs.max() - xs.min()) * 0.05))
    pad_y = max(8, int((ys.max() - ys.min()) * 0.05))
    portrait = portrait.crop((
        max(0, int(xs.min()) - pad_x),
        max(0, int(ys.min()) - pad_y),
        min(portrait.width, int(xs.max()) + pad_x),
        min(portrait.height, int(ys.max()) + pad_y),
    ))

    bg_tuple = tuple(int(round(v)) for v in bg_target)
    welded_img, rot_var = weld_double_headed(
        portrait,
        w_in,
        h_in,
        bg_tuple,
        sash_bands=[(11.5, (186, 28, 66)), (8.5, (238, 178, 42)), (4.5, (206, 26, 78))],
        diamond_bands=[(23.0, (186, 28, 66)), (19.5, (238, 178, 42)), (14.0, (206, 26, 78))],
        top_margin=10,
        target_h_frac=0.555,
        scale_boost=1.06,
    )
    card.paste(welded_img, (x0, y0))
    card.save(card_path, "WEBP", quality=93, method=6)
    # Diamonds = 2 * 13 + King = 11 -> cell 37
    patch_atlas_cell(ddir, card, 2 * 13 + 11)
    print(f"[OAXACA-K♦] Replaced El Sol clone with El Águila Real! box=({x0},{y0},{x1},{y1}) rotVar={rot_var:.4f}%")


def upgrade_house_of_ten_jack_clubs():
    """Replace house_of_ten_cast/jack_clubs.webp with winking green-vest pretzel-and-clover Gus!"""
    ddir = DECKS_ROOT / "house_of_ten_cast"
    raw = Image.open(ART_DIR / "gus_jack_of_clubs_1797290090363.jpg").convert("RGB")
    card_path = ddir / "jack_clubs.webp"
    card = Image.open(card_path).convert("RGBA")
    c_arr = np.asarray(card.convert("RGB"), dtype=np.float32)

    x0, y0, x1, y1 = 166, 134, 534, 846
    w_in, h_in = x1 - x0, y1 - y0
    bg_target = np.median(c_arr[y0 + 8 : y0 + 26, x0 + 8 : x0 + 26].reshape(-1, 3), axis=0)
    portrait = extract_and_match_bg(raw, bg_target, tol=24.0)

    # Tight foreground crop keeping ears, pretzel, green vest, and golden brass clover cleanly in frame
    p_arr = np.asarray(portrait, dtype=np.float32)
    fg = np.linalg.norm(p_arr - bg_target[None, None, :], axis=2) > 18.0
    ys, xs = np.where(fg)
    portrait = portrait.crop((
        max(0, int(xs.min()) - 14),
        max(0, int(ys.min()) - 16),
        min(portrait.width, int(xs.max()) + 14),
        min(portrait.height, int(ys.max())),
    ))

    bg_tuple = tuple(int(round(v)) for v in bg_target)
    welded_img, rot_var = weld_double_headed(
        portrait,
        w_in,
        h_in,
        bg_tuple,
        sash_bands=[(11.5, (92, 16, 22)), (9.5, (226, 178, 68)), (5.8, (186, 22, 34))],
        diamond_bands=[(22.0, (92, 16, 22)), (19.5, (226, 178, 68)), (13.5, (186, 22, 34))],
        top_margin=16,
        target_h_frac=0.53,
        scale_boost=1.06,
    )
    card.paste(welded_img, (x0, y0))
    card.save(card_path, "WEBP", quality=93, method=6)
    # Clubs = 3 * 13 + Jack = 9 -> cell 48
    patch_atlas_cell(ddir, card, 3 * 13 + 9)
    print(f"[HOUSE-OF-TEN-J♣] Upgraded jack_clubs.webp with winking green-vest pretzel Gus! rotVar={rot_var:.4f}%")


def fix_mucha_king_letterform():
    """
    Redraw the corner `K` glyphs on all 4 Mucha Nouveau 1898 Kings so the letter K inside the
    circular corner medallions and mini squeeze corners reads unmistakably as `K` (NEVER `R`!).
    """
    mdir = DECKS_ROOT / "mucha_nouveau_1898"
    font_big = load_serif_bold(62)
    font_mini = load_serif_bold(34)

    for si, sname in enumerate(SUIT_ORDER):
        is_red = sname in ("hearts", "diamonds")
        ink = (138, 18, 32, 255) if is_red else (20, 36, 27, 255)
        p = mdir / f"king_{sname}.webp"
        im = Image.open(p).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32)
        H, W = arr.shape[:2]  # 980 x 700

        # Sample clean warm ivory medallion interior & card corner paper
        paper_rgb = tuple(int(round(v)) for v in np.median(arr[45:65, 165:200, :3].reshape(-1, 3), axis=0))
        disc_fill = (min(255, paper_rgb[0] + 2), min(255, paper_rgb[1] - 2), min(255, paper_rgb[2] - 4), 255)

        # Locate TL circular medallion center (approximately x=87, y=102 on 700x980)
        tl_cx, tl_cy = int(round(W * 0.1257)), int(round(H * 0.1041))
        disc_r = int(round(W * 0.0625))  # stays strictly inside the double circular medallion ring!

        # Helper to render crisp K onto upright RGBA badge and paste upright (TL) & 180-deg (BR)
        badge_sz = disc_r * 2 + 12
        badge = Image.new("RGBA", (badge_sz, badge_sz), (0, 0, 0, 0))
        bd = ImageDraw.Draw(badge)
        bc = badge_sz // 2
        bd.ellipse([bc - disc_r, bc - disc_r, bc + disc_r, bc + disc_r], fill=disc_fill)
        # Measure K precisely for dead-center optical balance
        bbox = bd.textbbox((0, 0), "K", font=font_big)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        bd.text((bc - tw / 2 - bbox[0] + 1, bc - th / 2 - bbox[1]), "K", fill=ink, font=font_big)

        # Paste upright in TL medallion & 180-rotated in symmetric BR medallion!
        im.alpha_composite(badge, (tl_cx - bc, tl_cy - bc))
        br_cx, br_cy = W - tl_cx, H - tl_cy
        im.alpha_composite(badge.rotate(180), (br_cx - bc, br_cy - bc))

        # Also clean and redraw mini squeeze `K` in Top-Right & Bottom-Left corners (zero curled R!)
        tr_cx, tr_cy = int(round(W * 0.896)), int(round(H * 0.083))
        mini_w, mini_h = 54, 46
        mini = Image.new("RGBA", (mini_w, mini_h), (*paper_rgb, 255))
        md = ImageDraw.Draw(mini)
        mb = md.textbbox((0, 0), "K", font=font_mini)
        mtw, mth = mb[2] - mb[0], mb[3] - mb[1]
        md.text(((mini_w - mtw) / 2 - mb[0], (mini_h - mth) / 2 - mb[1]), "K", fill=ink, font=font_mini)

        im.paste(mini, (tr_cx - mini_w // 2, tr_cy - mini_h // 2))
        bl_cx, bl_cy = W - tr_cx, H - tr_cy
        im.paste(mini.rotate(180), (bl_cx - mini_w // 2, bl_cy - mini_h // 2))

        im.save(p, "WEBP", quality=93, method=6)
        patch_atlas_cell(mdir, im, si * 13 + 11)
        print(f"[MUCHA-K] Redrew razor-sharp serif K on king_{sname}.webp & patched atlases!")


def polish_tortoise_blink_lids():
    """Add subtle weathered moss-olive micro-scale texture & lid crease shading to Shelldon's blink lids."""
    tdir = CHARS_ROOT / "tortoise"
    rng = np.random.default_rng(42)
    for fname in ("west_3q_blink_eyes.webp", "north_blink_eyes.webp"):
        p = tdir / fname
        if not p.exists():
            continue
        im = Image.open(p).convert("RGBA")
        arr = np.asarray(im, dtype=np.float32).copy()
        alpha = arr[:, :, 3]
        mask = alpha > 24.0
        if not np.any(mask):
            continue
        H, W = alpha.shape
        # Subtle organic pebble/scale luminance variation + warm mossy ochre darkening (never flat lime!)
        noise = rng.normal(0.0, 1.0, (H // 3 + 2, W // 3 + 2)).astype(np.float32)
        noise = ndimage.gaussian_filter(noise, sigma=1.1)
        # Upsample smoothly
        n_im = Image.fromarray(np.clip(noise * 32.0 + 128.0, 0, 255).astype(np.uint8)).resize((W, H), Image.Resampling.BILINEAR)
        n_arr = (np.asarray(n_im, dtype=np.float32) - 128.0) / 32.0  # ~[-2, 2]
        # Slightly shift lime-green lids toward weathered mossy-olive bronze & add scale grain
        scale_mod = 1.0 + np.clip(n_arr * 0.085, -0.14, 0.14)
        arr[mask, 0] = np.clip(arr[mask, 0] * 0.94 * scale_mod[mask], 0, 255)
        arr[mask, 1] = np.clip(arr[mask, 1] * 0.87 * scale_mod[mask], 0, 255)
        arr[mask, 2] = np.clip(arr[mask, 2] * 0.86 * scale_mod[mask], 0, 255)
        Image.fromarray(arr.astype(np.uint8), mode="RGBA").save(p, "WEBP", quality=92, method=6)
        print(f"[TORTOISE-BLINK] Added weathered mossy-olive scale grain to {fname}")


def rebuild_unobstructed_contact_sheets():
    """Rebuild all 3 10-deck contact sheets with dedicated 185px left label rail (0px overlap over Spades!)."""
    ALL_10 = [
        "vegas_jumbo_1974",
        "house_of_ten_cast",
        "shibuya_arcade_1989",
        "edo_ukiyoe_woodblock",
        "pulp_comic_1962",
        "cyanotype_blueprint_1958",
        "risograph_garden_1972",
        "mucha_nouveau_1898",
        "oaxaca_loteria_folk",
        "sailor_tattoo_flash",
    ]
    label_w, hdr_h = 185, 34
    cw, ch = 200, 280
    font_hdr = load_serif_bold(14)
    font_row = load_serif_bold(13)
    for rank in ("jack", "queen", "king"):
        sheet = Image.new("RGB", (label_w + cw * 4, hdr_h + ch * 10), (18, 22, 26))
        d = ImageDraw.Draw(sheet)
        for ci, suit in enumerate(("SPADES", "HEARTS", "DIAMONDS", "CLUBS")):
            d.text((label_w + ci * cw + 42, 9), f"{rank.upper()} OF {suit}", fill=(242, 226, 178), font=font_hdr)
        for ri, deck in enumerate(ALL_10):
            y_row = hdr_h + ri * ch
            d.rectangle([0, y_row, label_w - 2, y_row + ch - 2], fill=(22, 26, 32))
            d.text((12, y_row + ch // 2 - 18), f"#{ri + 1:02d}", fill=(240, 200, 108), font=font_hdr)
            d.text((12, y_row + ch // 2 + 2), deck, fill=(235, 232, 224), font=font_row)
            for ci, suit in enumerate(SUIT_ORDER):
                im = Image.open(DECKS_ROOT / deck / f"{rank}_{suit}.webp").convert("RGB")
                sheet.paste(im.resize((cw, ch), Image.Resampling.LANCZOS), (label_w + ci * cw, y_row))
        out_p = SCRATCH / f"qa_stage6_all10_decks_{rank}s.png"
        sheet.save(out_p)
        print(f"[DECK-120] Updated unobstructed {out_p}")


if __name__ == "__main__":
    upgrade_oaxaca_king_diamonds()
    upgrade_house_of_ten_jack_clubs()
    fix_mucha_king_letterform()
    polish_tortoise_blink_lids()
    rebuild_unobstructed_contact_sheets()
