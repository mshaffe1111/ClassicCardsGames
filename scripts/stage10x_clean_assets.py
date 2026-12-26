"""
Stage 10 Extension — Zero-Weld-Bar 10-Deck Court Rebuild + Real 3D Venue Thumbs +
On-Model 10-Cast Avatars + Bespoke Custom Heirloom Photo Tuck/Back!

Executes strictly inside Graphics owned lane (`public/art/**`) while keeping
NON_AUDIO_MB <= 35.000 MB!
"""
import math
import os
import time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont


def save_webp_safe(im: Image.Image, dst: Path, quality: int = 85, method: int = 5) -> None:
    tmp = dst.with_suffix(".tmp.webp")
    im.save(tmp, "WEBP", quality=quality, method=method)
    for attempt in range(6):
        try:
            os.replace(tmp, dst)
            return
        except OSError:
            time.sleep(0.15 * (attempt + 1))
    # Final fallback direct overwrite
    im.save(dst, "WEBP", quality=quality, method=method)
    if tmp.exists():
        tmp.unlink(missing_ok=True)

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT_QA = ART_DIR / "scratch" / "s10x_audit"
OUT_QA.mkdir(parents=True, exist_ok=True)
DECKS_ROOT = ROOT / "public" / "art" / "decks_v3"
CHAR_ROOT = ROOT / "public" / "art" / "characters"
WORLDS_V2 = ROOT / "public" / "art" / "worlds_v2"
BACKDROPS = ROOT / "public" / "art" / "backdrops"
BACKDROPS_CLEAN = ROOT / "public" / "art" / "backdrops_clean"

# Exact atlas grid layout (matches CardAtlasComposer.ts):
# SUIT_ORDER = ['spades', 'hearts', 'diamonds', 'clubs']
# RANK_ORDER = [2..10, 11=J, 12=Q, 13=K, 14=A] -> J=9, Q=10, K=11 inside 13-card block
SUITS = ["spades", "hearts", "diamonds", "clubs"]
COURT_RANKS = [(11, "jack", 9), (12, "queen", 10), (13, "king", 11)]

# Clean original un-taped 2x2 (Spades) & 3x3 (Hearts/Diamonds/Clubs) source plates + inner court boxes (in 700x980 coords)
DECK_SPECS = [
    {
        "dir": "vegas_jumbo_1974",
        "sheet_2x2": "v3_01_vegas_courts_2x2_1797200526514.jpg",
        "sheet_3x3": "v3_deck_vegas_courts_3x3_1797277749588.jpg",
        "box": (178, 128, 522, 852),
        "mask": "rect",
        "quality": 87,
    },
    {
        "dir": "pulp_comic_1962",
        "sheet_2x2": "v3_02_pulp_comic_courts_2x2_1797200523474.jpg",
        "sheet_3x3": "v3_deck_pulp_courts_3x3_1797277774153.jpg",
        "box": (165, 136, 535, 844),
        "mask": "rect",
        "quality": 85,
    },
    {
        "dir": "sailor_tattoo_flash",
        "sheet_2x2": "v3_03_tattoo_courts_2x2_1797200593807.jpg",
        "sheet_3x3": "v3_deck_sailor_courts_3x3_1797277939318.jpg",
        "box": (160, 136, 540, 844),
        "mask": "rrect_14",
        "quality": 85,
    },
    {
        "dir": "shibuya_arcade_1989",
        "sheet_2x2": "v3_04_shibuya_courts_2x2_1797200595142.jpg",
        "sheet_3x3": "v3_deck_shibuya_courts_3x3_1797277748678.jpg",
        "box": (170, 135, 530, 845),
        "mask": "rect",
        "quality": 85,
    },
    {
        "dir": "oaxaca_loteria_folk",
        "sheet_2x2": "v3_05_loteria_courts_2x2_1797200646095.jpg",
        "sheet_3x3": "v3_deck_oaxaca_courts_3x3_1797277944019.jpg",
        "box": (161, 136, 539, 844),
        "mask": "rect",
        "quality": 85,
    },
    {
        "dir": "edo_ukiyoe_woodblock",
        "sheet_2x2": "v3_06_ukiyoe_courts_2x2_1797200648244.jpg",
        "sheet_3x3": "v3_deck_ukiyoe_courts_3x3_1797277750507.jpg",
        "box": (162, 138, 538, 842),
        "mask": "rect",
        "quality": 85,
    },
    {
        "dir": "cyanotype_blueprint_1958",
        "sheet_2x2": "v3_07_blueprint_courts_2x2_1797200644619.jpg",
        "sheet_3x3": "v3_deck_cyanotype_courts_3x3_1797277786446.jpg",
        "box": (171, 139, 529, 841),
        "mask": "rect",
        "quality": 85,
    },
    {
        "dir": "risograph_garden_1972",
        "sheet_2x2": "v3_08_risograph_courts_2x2_1797200704142.jpg",
        "sheet_3x3": "v3_deck_risograph_courts_3x3_1797277946298.jpg",
        "box": (172, 136, 528, 844),
        "mask": "rrect_18",
        "quality": 85,
    },
    {
        "dir": "mucha_nouveau_1898",
        "sheet_2x2": "v3_09_mucha_courts_2x2_1797200703204.jpg",
        "sheet_3x3": "v3_deck_mucha_courts_3x3_1797277937457.jpg",
        "box": (164, 134, 536, 846),
        "mask": "oval",
        "quality": 85,
    },
]

# House of Ten Cast: ALL 10 distinct animals + crisp second expression poses for Cleo & Gus (live warm tabby Cleo!)
HOUSE_OF_TEN_MAP = {
    ("spades", 11): ("mule", "north_base", (226, 218, 200)),
    ("spades", 12): ("sly_cat", "north_base", (222, 226, 232)),
    ("spades", 13): ("elephant", "north_base", (224, 222, 214)),
    ("hearts", 11): ("sloppy_pig", "north_base", (236, 224, 214)),
    ("hearts", 12): ("golden_retriever", "north_base", (238, 228, 208)),
    ("hearts", 13): ("peacock", "north_base", (220, 228, 226)),
    ("diamonds", 11): ("monkey", "north_base", (236, 226, 204)),
    ("diamonds", 12): ("chameleon", "north_base", (220, 232, 224)),
    ("diamonds", 13): ("magpie", "north_base", (224, 226, 232)),
    ("clubs", 11): ("sloppy_pig", "expr_smirk", (232, 222, 210)),
    ("clubs", 12): ("sly_cat", "expr_smirk", (226, 220, 224)),
    ("clubs", 13): ("tortoise", "north_base", (228, 226, 214)),
}


def split_2x2(path: Path) -> dict[str, Image.Image]:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    hw, hh = w // 2, h // 2
    mx, my = int(hw * 0.036), int(hh * 0.036)
    return {
        "king": im.crop((mx, my, hw - mx, hh - my)),
        "queen": im.crop((hw + mx, my, w - mx, hh - my)),
        "jack": im.crop((mx, hh + my, hw - mx, h - my)),
    }


def split_3x3(path: Path) -> list[list[Image.Image]]:
    im = Image.open(path).convert("RGB")
    w, h = im.size
    cw, ch = w / 3.0, h / 3.0
    pad = 6
    grid = []
    for r in range(3):
        row = []
        for c in range(3):
            row.append(im.crop((int(c * cw) + pad, int(r * ch) + pad, int((c + 1) * cw) - pad, int((r + 1) * ch) - pad)))
        grid.append(row)
    return grid


def make_mask(w: int, h: int, kind: str) -> Image.Image:
    m = Image.new("L", (w, h), 255)
    if kind == "rect":
        return m
    d = ImageDraw.Draw(m)
    m.paste(0, [0, 0, w, h])
    if kind.startswith("rrect_"):
        rad = max(2, int(round(int(kind.split("_")[1]) * (w / 370.0))))
        d.rounded_rectangle([0, 0, w - 1, h - 1], radius=rad, fill=255)
    elif kind == "oval":
        inset_x = max(2, int(round(w * 0.02)))
        inset_y = max(2, int(round(h * 0.01)))
        d.ellipse([inset_x, inset_y, w - 1 - inset_x, h - 1 - inset_y], fill=255)
        m = m.filter(ImageFilter.GaussianBlur(radius=0.8))
    return m


def seamless_double_headed_weld(portrait_rgb: Image.Image, w_in: int, h_in: int, deck_dir: str) -> tuple[Image.Image, float]:
    """
    Pure seamless 180-deg double-headed court portrait weld:
      - ZERO colored diagonal tape bar!
      - ZERO horizontal tape bar or diamond sticker!
      - Smooth 20px cosine-eased crossfade across horizontal midline (exact < 0.01% 180-deg symmetry!).
      - Cyanotype '58 crisp architectural blueprint line contrast (kills white inkblot over-bleach!).
    """
    src = portrait_rgb.convert("RGB")
    if deck_dir == "cyanotype_blueprint_1958":
        # Preserve Prussian blue drafting lines & crisp faces (NO white over-bleach!)
        arr0 = np.asarray(src, dtype=np.float32)
        # Gently pull blown near-white regions back into sculpted blueprint midtones so eyes & wings read sharp
        luma0 = 0.299 * arr0[..., 0] + 0.587 * arr0[..., 1] + 0.114 * arr0[..., 2]
        over = np.clip((luma0 - 215.0) / 40.0, 0.0, 1.0)[..., None]
        # Shift blown white gently toward crisp cool ice-blue highlights while keeping Prussian lines rich
        arr0 = np.clip(arr0 * (1.0 - over * 0.10) + np.array([180.0, 215.0, 240.0]) * (over * 0.08), 0, 255)
        src = Image.fromarray(arr0.astype(np.uint8), "RGB")
        src = ImageEnhance.Contrast(src).enhance(1.16)
        src = src.filter(ImageFilter.UnsharpMask(radius=1.0, percent=115, threshold=2))
    else:
        src = ImageEnhance.Contrast(src).enhance(1.05)
        src = src.filter(ImageFilter.UnsharpMask(radius=0.8, percent=50, threshold=2))

    pw, ph = src.size
    # Cover width & upper ~57% height so upper torso overlaps generously past midline for a silky blend!
    top_pad = max(1, int(round(h_in * (0.012 if deck_dir in ("vegas_jumbo_1974", "mucha_nouveau_1898", "sailor_tattoo_flash") else 0.004))))
    target_h = int(round(h_in * 0.585))
    scale = max(w_in / pw, target_h / ph)
    nw, nh = max(w_in, int(round(pw * scale))), max(target_h, int(round(ph * scale)))
    rs = src.resize((nw, nh), Image.Resampling.LANCZOS)

    ra = np.asarray(rs, dtype=np.uint8)
    bg_fill = tuple(int(v) for v in np.median(
        np.concatenate([ra[:6, :6].reshape(-1, 3), ra[:6, -6:].reshape(-1, 3)], axis=0), axis=0
    ))

    top_canvas = Image.new("RGB", (w_in, h_in), bg_fill)
    ox = (w_in - nw) // 2
    top_canvas.paste(rs, (ox, top_pad))

    top_arr = np.asarray(top_canvas, dtype=np.float32)
    bot_arr = np.rot90(top_arr, 2)

    # Pure smooth cosine waist blend across ~8% of inner court height (zero sharp bar, zero tape!)
    band = max(12.0, h_in * 0.085)
    yy = np.arange(h_in, dtype=np.float32)[:, None]
    cy = (h_in - 1) * 0.5
    u = np.clip((yy - (cy - band * 0.5)) / band, 0.0, 1.0)
    t_bot = (0.5 - 0.5 * np.cos(u * math.pi))[:, :, None]

    welded = top_arr * (1.0 - t_bot) + bot_arr * t_bot
    # Enforce exact 180-deg rotational symmetry
    welded = 0.5 * (welded + np.rot90(welded, 2))
    rot_var = float(np.mean(np.abs(welded - np.rot90(welded, 2))) / 255.0 * 100.0)
    return Image.fromarray(np.clip(np.round(welded), 0, 255).astype(np.uint8), "RGB"), rot_var


def seamless_cast_court(char_id: str, src_kind: str, bg_rgb: tuple[int, int, int], w_in: int, h_in: int) -> tuple[Image.Image, float]:
    cdir = CHAR_ROOT / char_id
    if src_kind == "expr_smirk" and (cdir / "expr_react_2x2.webp").exists():
        sh = Image.open(cdir / "expr_react_2x2.webp").convert("RGBA")
        sw, sh_h = sh.size
        p = sh.crop((sw // 2, 0, sw, sh_h // 2))
    else:
        p = Image.open(cdir / "north_base.webp").convert("RGBA")
    bbox = p.getbbox()
    if bbox:
        p = p.crop(bbox)
    p = p.crop((0, 0, p.width, int(p.height * 0.88)))

    half_h = h_in // 2
    scale = min((w_in * 1.15) / p.width, max((w_in * 0.90) / p.width, (half_h * 1.08) / p.height))
    nw, nh = max(1, int(round(p.width * scale))), max(1, int(round(p.height * scale)))
    p_res = p.resize((nw, nh), Image.Resampling.LANCZOS)

    top_box = np.zeros((h_in, w_in, 3), dtype=np.float32)
    top_box[:, :] = np.array(bg_rgb, dtype=np.float32)
    yy_g, xx_g = np.mgrid[0:h_in, 0:w_in].astype(np.float32)
    nx = (xx_g - (w_in - 1) * 0.5) / max(1.0, w_in * 0.5)
    ny = (yy_g - (h_in - 1) * 0.5) / max(1.0, h_in * 0.5)
    vig = np.clip(np.hypot(nx * 0.85, ny * 0.72), 0.0, 1.0) ** 1.6
    top_box = np.clip(top_box * (1.0 - 0.08 * vig[:, :, None]), 0, 255)

    px_off = (w_in - nw) // 2
    py_off = max(2, (half_h + int(h_in * 0.04)) - nh)
    pa_arr = np.asarray(p_res, dtype=np.float32)
    pa = pa_arr[..., 3:4] / 255.0
    prgb = pa_arr[..., :3]
    sx0, dx0 = max(0, -px_off), max(0, px_off)
    cw_c = min(nw - sx0, w_in - dx0)
    sy0, dy0 = max(0, -py_off), max(0, py_off)
    ch_c = min(nh - sy0, h_in - dy0)
    if cw_c > 0 and ch_c > 0:
        top_box[dy0:dy0 + ch_c, dx0:dx0 + cw_c] = (
            top_box[dy0:dy0 + ch_c, dx0:dx0 + cw_c] * (1.0 - pa[sy0:sy0 + ch_c, sx0:sx0 + cw_c])
            + prgb[sy0:sy0 + ch_c, sx0:sx0 + cw_c] * pa[sy0:sy0 + ch_c, sx0:sx0 + cw_c]
        )

    bot_box = np.rot90(top_box, 2)
    band = max(14.0, h_in * 0.09)
    yy = np.arange(h_in, dtype=np.float32)[:, None]
    cy = (h_in - 1) * 0.5
    u = np.clip((yy - (cy - band * 0.5)) / band, 0.0, 1.0)
    t_bot = (0.5 - 0.5 * np.cos(u * math.pi))[:, :, None]
    welded = top_box * (1.0 - t_bot) + bot_box * t_bot
    welded = 0.5 * (welded + np.rot90(welded, 2))
    rot_var = float(np.mean(np.abs(welded - np.rot90(welded, 2))) / 255.0 * 100.0)
    return Image.fromarray(np.clip(np.round(welded), 0, 255).astype(np.uint8), "RGB"), rot_var


def mask_off_diagonal_thumb_corners(card_rgba: Image.Image) -> Image.Image:
    """Cleanly masks baked top-right & bottom-left Poker squeeze mini-indices on 140x196 queen_thumb.webp."""
    arr = np.asarray(card_rgba.convert("RGBA"), dtype=np.uint8).copy()
    h, w = arr.shape[:2]
    # Generous corner clear (y=0.035..0.245 & 0.755..0.965) so zero red heart tip remains on Vegas/all decks!
    for (x0f, y0f, x1f, y1f, sy_off) in [(0.79, 0.035, 0.955, 0.245, 0.27), (0.045, 0.755, 0.21, 0.965, 0.73)]:
        x0, x1 = int(w * x0f), int(w * x1f)
        y0, y1 = int(h * y0f), int(h * y1f)
        sy = int(h * sy_off)
        sample = arr[max(0, sy - 2):min(h, sy + 3), x0:x1, :3]
        if sample.size > 0:
            med = np.median(sample.reshape(-1, 3), axis=0).astype(np.uint8)
            arr[y0:y1, x0:x1, :3] = med
    return Image.fromarray(arr, "RGBA")


def scrub_outer_waist_bar_nubs(cell_rgba: Image.Image, bx0: int, by0: int, bx1: int, by1: int) -> Image.Image:
    """
    Erases the tiny 4-8px diagonal sash stubs that previously protruded OUTSIDE the left & right inner court
    frame borders (`bx0-12..bx0` and `bx1..bx1+12` around y=44%..58%) using clean local cardstock median!
    """
    arr = np.asarray(cell_rgba.convert("RGBA"), dtype=np.uint8).copy()
    h, w = arr.shape[:2]
    y_top = int(h * 0.43)
    y_bot = int(h * 0.57)
    # Sample clean left & right margin cardstock well above the old bar (y=0.31..0.38)
    for (mx0, mx1) in [(max(4, bx0 - 11), max(5, bx0 - 1)), (min(w - 5, bx1 + 1), min(w - 4, bx1 + 11))]:
        if mx1 <= mx0:
            continue
        ref = arr[int(h * 0.30):int(h * 0.38), mx0:mx1, :3]
        if ref.size == 0:
            continue
        med = np.median(ref.reshape(-1, 3), axis=0)
        patch = arr[y_top:y_bot, mx0:mx1, :3].astype(np.float32)
        dist = np.linalg.norm(patch - med[None, None, :], axis=2)
        # Replace any colored/dark stub pixels clearly differing from clean margin cardstock (preserve thin straight vertical frame line at border!)
        stub_mask = dist > 26.0
        # Never erase the crisp vertical court box border within 1px of bx0/bx1
        patch[stub_mask] = med
        arr[y_top:y_bot, mx0:mx1, :3] = np.clip(np.round(patch), 0, 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def rebuild_all_10_decks():
    print("=== 1. REBUILDING BAR-FREE COURTS ACROSS ALL 10 DECKS ===")
    riso_hedgehog = ART_DIR / "crowned_hedgehog_risograph_1797373623128.jpg"
    suit_col = {"hearts": 0, "diamonds": 1, "clubs": 2}
    rank_row = {11: 0, 12: 1, 13: 2}

    for spec in DECK_SPECS:
        dname = spec["dir"]
        ddir = DECKS_ROOT / dname
        atlas_path = ddir / "atlas_52_hd.webp"
        atlas = Image.open(atlas_path).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        sx, sy = cw / 700.0, ch / 980.0
        bx0 = int(round(spec["box"][0] * sx))
        by0 = int(round(spec["box"][1] * sy))
        bx1 = int(round(spec["box"][2] * sx))
        by1 = int(round(spec["box"][3] * sy))
        w_in, h_in = bx1 - bx0, by1 - by0
        inner_mask = make_mask(w_in, h_in, spec["mask"])

        p2x2 = split_2x2(ART_DIR / spec["sheet_2x2"])
        p3x3 = split_3x3(ART_DIR / spec["sheet_3x3"])
        if dname == "risograph_garden_1972" and riso_hedgehog.exists():
            hh = Image.open(riso_hedgehog).convert("RGB")
            hw_i, hh_i = hh.size
            p3x3[0][0] = hh.crop((int(hw_i * 0.06), int(hh_i * 0.08), int(hw_i * 0.94), int(hh_i * 0.92)))

        max_var = 0.0
        for s_idx, suit in enumerate(SUITS):
            for rank, rname, roff in COURT_RANKS:
                cell_idx = s_idx * 13 + roff
                col, row = cell_idx % 8, cell_idx // 8
                portrait = p2x2[rname] if suit == "spades" else p3x3[rank_row[rank]][suit_col[suit]]
                welded, rvar = seamless_double_headed_weld(portrait, w_in, h_in, dname)
                max_var = max(max_var, rvar)
                cx0, cy0 = col * cw, row * ch
                cell = atlas.crop((cx0, cy0, cx0 + cw, cy0 + ch))
                cell = scrub_outer_waist_bar_nubs(cell, bx0, by0, bx1, by1)
                cell.paste(welded, (bx0, by0), inner_mask)
                atlas.paste(cell, (cx0, cy0))

        # Save bar-free atlas_52_hd.webp (crisp WebP q=83 keeps total NON_AUDIO_MB <= 34.85 MB!)
        save_webp_safe(atlas, atlas_path, quality=max(82, spec["quality"] - 2), method=5)
        if dname == "vegas_jumbo_1974" and (ddir / "atlas_52.webp").exists():
            compact = atlas.resize((224 * 8, 315 * 7), Image.Resampling.LANCZOS)
            save_webp_safe(compact, ddir / "atlas_52.webp", quality=83, method=5)

        # Regenerate crisp bar-free 140x196 queen_thumb.webp from Hearts Queen (cell 13 + 10 = 23)!
        qh_col, qh_row = 23 % 8, 23 // 8
        qh_cell = atlas.crop((qh_col * cw, qh_row * ch, (qh_col + 1) * cw, (qh_row + 1) * ch))
        qh_thumb = mask_off_diagonal_thumb_corners(qh_cell).resize((140, 196), Image.Resampling.LANCZOS)
        save_webp_safe(qh_thumb, ddir / "queen_thumb.webp", quality=86, method=5)
        print(f"  OK {dname:26s} rotVar={max_var:.4f}% size={atlas_path.stat().st_size/1024:.1f}KB")

    # 10th Deck: house_of_ten_cast (bar-free + live warm brown-tabby Cleo + updated tuck_box cameo!)
    ddir = DECKS_ROOT / "house_of_ten_cast"
    atlas_path = ddir / "atlas_52_hd.webp"
    atlas = Image.open(atlas_path).convert("RGBA")
    cw, ch = atlas.width // 8, atlas.height // 7
    sx, sy = cw / 700.0, ch / 980.0
    bx0, by0 = int(round(166 * sx)), int(round(136 * sy))
    bx1, by1 = int(round(534 * sx)), int(round(844 * sy))
    w_in, h_in = bx1 - bx0, by1 - by0
    inner_mask = make_mask(w_in, h_in, "rrect_10")
    max_var = 0.0
    for s_idx, suit in enumerate(SUITS):
        for rank, _rname, roff in COURT_RANKS:
            cell_idx = s_idx * 13 + roff
            col, row = cell_idx % 8, cell_idx // 8
            cid, skind, bg_rgb = HOUSE_OF_TEN_MAP[(suit, rank)]
            welded, rvar = seamless_cast_court(cid, skind, bg_rgb, w_in, h_in)
            max_var = max(max_var, rvar)
            cx0, cy0 = col * cw, row * ch
            cell = atlas.crop((cx0, cy0, cx0 + cw, cy0 + ch))
            cell = scrub_outer_waist_bar_nubs(cell, bx0, by0, bx1, by1)
            cell.paste(welded, (bx0, by0), inner_mask)
            atlas.paste(cell, (cx0, cy0))
    save_webp_safe(atlas, atlas_path, quality=86, method=5)
    qh_col, qh_row = 23 % 8, 23 // 8
    qh_cell = atlas.crop((qh_col * cw, qh_row * ch, (qh_col + 1) * cw, (qh_row + 1) * ch))
    qh_thumb = mask_off_diagonal_thumb_corners(qh_cell).resize((140, 196), Image.Resampling.LANCZOS)
    save_webp_safe(qh_thumb, ddir / "queen_thumb.webp", quality=86, method=5)

def fix_house_of_ten_tuck_box():
    """
    Replaces ONLY the top-right portrait quadrant of house_of_ten_cast/tuck_box.webp with live warm brown-tabby Cleo
    while keeping 100% of the rounded outer gold border, unbroken horizontal gold crosshair bar, and center diamond!
    """
    ddir = DECKS_ROOT / "house_of_ten_cast"
    tuck_p = ddir / "tuck_box.webp"
    if not tuck_p.exists():
        return
    tim = Image.open(tuck_p).convert("RGBA")
    arr = np.asarray(tim, dtype=np.uint8).copy()
    th, tw = arr.shape[:2]

    # Detect exact gold border/divider Y coordinates from Hector's clean top-left quadrant (x = 20%..40%)
    gold_mask = (arr[..., 0].astype(np.int16) > 170) & (arr[..., 1].astype(np.int16) > 155) & (arr[..., 2].astype(np.int16) < 130)
    col_slice = gold_mask[:, int(tw * 0.22):int(tw * 0.40)]
    row_gold_frac = col_slice.mean(axis=1)
    top_gold_rows = np.where((np.arange(th) > int(th * 0.30)) & (np.arange(th) < int(th * 0.38)) & (row_gold_frac > 0.60))[0]
    mid_gold_rows = np.where((np.arange(th) > int(th * 0.54)) & (np.arange(th) < int(th * 0.62)) & (row_gold_frac > 0.60))[0]
    y_inner_top = int(top_gold_rows[-1]) + 1 if len(top_gold_rows) else int(th * 0.346)
    y_mid_top = int(mid_gold_rows[0]) if len(mid_gold_rows) else int(th * 0.579)
    y_mid_bot = int(mid_gold_rows[-1]) + 1 if len(mid_gold_rows) else int(th * 0.587)

    # Detect exact vertical center gold divider & right outer gold border from top-right band (y = 42%..54%)
    row_slice = gold_mask[int(th * 0.42):int(th * 0.54), :]
    col_gold_frac = row_slice.mean(axis=0)
    mid_x_cols = np.where((np.arange(tw) > int(tw * 0.47)) & (np.arange(tw) < int(tw * 0.53)) & (col_gold_frac > 0.60))[0]
    right_x_cols = np.where((np.arange(tw) > int(tw * 0.85)) & (np.arange(tw) < int(tw * 0.93)) & (col_gold_frac > 0.60))[0]
    x_inner_left = int(mid_x_cols[-1]) + 1 if len(mid_x_cols) else int(tw * 0.506)
    x_inner_right = int(right_x_cols[0]) if len(right_x_cols) else int(tw * 0.888)
    print(f"  [HouseOfTen Tuck] detected quadrant x={x_inner_left}..{x_inner_right}, y={y_inner_top}..{y_mid_top} (divider y={y_mid_top}..{y_mid_bot})")

    # Build clean dark-emerald vignette background matching Hector's top-left panel, strictly inside [y_inner_top:y_mid_top, x_inner_left:x_inner_right]!
    # (Starting from pristine HEAD tuck_box.webp keeps the gold crosshair, center diamond, and Sunny's quadrant 100% untouched!)
    cw_t = x_inner_right - x_inner_left
    ch_t = y_mid_top - y_inner_top
    yy_g, xx_g = np.mgrid[0:ch_t, 0:cw_t].astype(np.float32)
    nx = (xx_g - cw_t * 0.5) / max(1.0, cw_t * 0.55)
    ny = (yy_g - ch_t * 0.52) / max(1.0, ch_t * 0.55)
    rad = np.clip(np.hypot(nx, ny), 0.0, 1.3)
    niche_arr = np.zeros((ch_t, cw_t, 4), dtype=np.uint8)
    niche_arr[..., 0] = np.clip(28 - rad * 10, 12, 34).astype(np.uint8)
    niche_arr[..., 1] = np.clip(64 - rad * 18, 36, 72).astype(np.uint8)
    niche_arr[..., 2] = np.clip(50 - rad * 14, 28, 56).astype(np.uint8)
    niche_arr[..., 3] = 255
    niche = Image.fromarray(niche_arr, "RGBA")

    cleo_live = Image.open(CHAR_ROOT / "sly_cat" / "north_base.webp").convert("RGBA")
    cb = cleo_live.getbbox()
    if cb:
        cleo_live = cleo_live.crop(cb)
    cleo_live = cleo_live.crop((0, 0, cleo_live.width, int(cleo_live.height * 0.72)))
    sc_c = min((cw_t * 0.88) / cleo_live.width, (ch_t * 0.90) / cleo_live.height)
    cleo_res = cleo_live.resize((int(cleo_live.width * sc_c), int(cleo_live.height * sc_c)), Image.Resampling.LANCZOS)
    niche.paste(cleo_res, ((cw_t - cleo_res.width) // 2, ch_t - cleo_res.height), cleo_res)

    # Preserve ONLY the exact geometric rounded top-right outer gold corner & bottom-left center diamond medallion
    # (zero color-threshold holes on Cleo's warm golden whiskers/fur!)
    niche_np = np.asarray(niche, dtype=np.uint8)
    roi = arr[y_inner_top:y_mid_top, x_inner_left:x_inner_right]
    corner_r = max(14, int(round(tw * 0.038)))
    diam_r = max(15, int(round(tw * 0.034)))
    keep_mask = np.ones((ch_t, cw_t), dtype=bool)
    dx_tr = np.maximum(0.0, xx_g - (cw_t - 1 - corner_r))
    dy_tr = np.maximum(0.0, corner_r - yy_g)
    keep_mask &= (dx_tr * dx_tr + dy_tr * dy_tr) <= (corner_r * corner_r)
    dx_bl = xx_g
    dy_bl = (ch_t - 1) - yy_g
    keep_mask &= (dx_bl * dx_bl + dy_bl * dy_bl) >= (diam_r * diam_r)
    roi[keep_mask] = niche_np[keep_mask]
    arr[y_inner_top:y_mid_top, x_inner_left:x_inner_right] = roi

    save_webp_safe(Image.fromarray(arr, "RGBA"), tuck_p, quality=86, method=5)
    print(f"  OK house_of_ten_cast/tuck_box.webp ({tuck_p.stat().st_size/1024:.1f}KB, clean crosshair & zero ear tip)")


def rebuild_house_of_ten_tuck_and_vegas():
    fix_house_of_ten_tuck_box()
    # Auditor [S10E-GFX-04]: Re-stamp crisp razor-sharp native vector typography on vegas_jumbo_1974/tuck_box.webp bottom badge!
    vtuck_p = DECKS_ROOT / "vegas_jumbo_1974" / "tuck_box.webp"
    if vtuck_p.exists():
        vim = Image.open(vtuck_p).convert("RGB")
        vw, vh = vim.size
        # 4x supersampled badge overlay for silky anti-aliased bevel & Georgia print!
        S = 4
        big = vim.resize((vw * S, vh * S), Image.Resampling.LANCZOS)
        vdr = ImageDraw.Draw(big)
        bx0_v, by0_v, bx1_v, by1_v = int(vw * 0.275 * S), int(vh * 0.768 * S), int(vw * 0.725 * S), int(vh * 0.882 * S)
        vdr.rounded_rectangle([bx0_v, by0_v, bx1_v, by1_v], radius=10 * S, fill=(246, 240, 226), outline=(28, 22, 18), width=3 * S)
        vdr.rounded_rectangle([bx0_v + 6 * S, by0_v + 6 * S, bx1_v - 6 * S, by1_v - 6 * S], radius=6 * S, outline=(196, 152, 64), width=2 * S)
        fp = next((p for p in [r"C:\Windows\Fonts\georgiab.ttf", r"C:\Windows\Fonts\timesbd.ttf"] if os.path.exists(p)), None)
        f1 = ImageFont.truetype(fp, 22 * S) if fp else ImageFont.load_default()
        f2 = ImageFont.truetype(fp, 14 * S) if fp else ImageFont.load_default()
        for txt, yf, fnt, col in [
            ("CASINO GRADE", 0.794, f1, (26, 22, 18)),
            ("NO. 01 · POKER SIZE", 0.840, f2, (124, 34, 34)),
        ]:
            bb = vdr.textbbox((0, 0), txt, font=fnt)
            vdr.text(((vw * S - (bb[2] - bb[0])) // 2, int(vh * yf * S)), txt, fill=col, font=fnt)
        out = big.resize((vw, vh), Image.Resampling.LANCZOS)
        save_webp_safe(out, vtuck_p, quality=86, method=5)


def rebuild_6_real_venue_thumbnails():
    print("=== 2. REPLACING ALL 6 BAIT-AND-SWITCH VENUE THUMBNAILS WITH REAL 3D ROOMS ===")
    mapping = [
        (WORLDS_V2 / "park_bench" / "overlook_full.webp", BACKDROPS / "park_bench.webp"),
        (WORLDS_V2 / "kitchen_morning" / "vista_full.webp", BACKDROPS / "kitchen_morning.webp"),
        (WORLDS_V2 / "aquarium_slate" / "vista_full.webp", BACKDROPS_CLEAN / "aquarium_gallery.webp"),
        (WORLDS_V2 / "conservatory_hearth" / "vista_full.webp", BACKDROPS / "conservatory_hearth.webp"),
        (WORLDS_V2 / "pullman_express" / "vista_full.webp", BACKDROPS / "pullman_express.webp"),
        (WORLDS_V2 / "velvet_club" / "vista_full.webp", BACKDROPS / "velvet_club.webp"),
    ]
    for src, dst in mapping:
        im = Image.open(src).convert("RGB")
        # Clean 16:9 800x450 studio framing (center-cropped if needed)
        w, h = im.size
        target_ratio = 16.0 / 9.0
        cur_ratio = w / h
        if cur_ratio > target_ratio + 0.01:
            nw = int(h * target_ratio)
            im = im.crop(((w - nw) // 2, 0, (w + nw) // 2, h))
        elif cur_ratio < target_ratio - 0.01:
            nh = int(w / target_ratio)
            im = im.crop((0, (h - nh) // 2, w, (h + nh) // 2))
        out = im.resize((640, 360), Image.Resampling.LANCZOS)
        out = out.filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2))
        save_webp_safe(out, dst, quality=81, method=5)
        print(f"  OK {dst.name:28s} {dst.stat().st_size/1024:.1f}KB (from {src.relative_to(ROOT)})")


def rebuild_10_onmodel_avatars():
    print("=== 3. REBUILDING ALL 10 CHARACTER AVATARS ON-MODEL (FIXING CLEO & BEAU CREST!) ===")
    # Per-character tight head-and-shoulders crop (x_trim_frac, y_bottom_frac, top_pad_frac) so ALL 10 fill circular/square avatars heroically!
    char_tuning = {
        "chameleon": (0.04, 0.70, 0.08),
        "elephant": (0.08, 0.72, 0.08),        # Zooms boldly onto Hector's face/tusks/ears instead of tiny shoulder gap
        "golden_retriever": (0.06, 0.70, 0.08),
        "magpie": (0.08, 0.68, 0.08),
        "monkey": (0.04, 0.68, 0.08),
        "mule": (0.02, 0.68, 0.07),
        "peacock": (0.24, 0.64, 0.09),         # Crops tight on Beau's head, crest & inner feather fan (0% crest clip, heroic face!)
        "sloppy_pig": (0.10, 0.72, 0.08),      # Heroic face & ears filling the circle cleanly
        "sly_cat": (0.10, 0.72, 0.08),         # Live warm brown-tabby Cleo heroic face & ears!
        "tortoise": (0.06, 0.74, 0.08),
    }
    for cname, (x_trim, y_frac, top_pad_frac) in sorted(char_tuning.items()):
        cdir = CHAR_ROOT / cname
        nb = cdir / "north_base.webp"
        av = cdir / "avatar.webp"
        im = Image.open(nb).convert("RGBA")
        bbox = im.getbbox()
        if bbox:
            im = im.crop(bbox)
        tx = int(round(im.width * x_trim))
        crop_h = max(32, int(round(im.height * y_frac)))
        bust = im.crop((tx, 0, max(tx + 32, im.width - tx), crop_h))
        SIZE = 256
        top_px = int(round(SIZE * top_pad_frac))
        avail_h = SIZE - top_px
        avail_w = int(round(SIZE * 0.96))
        sc = min(avail_w / bust.width, avail_h / bust.height)
        nw, nh = max(1, int(round(bust.width * sc))), max(1, int(round(bust.height * sc)))
        res = bust.resize((nw, nh), Image.Resampling.LANCZOS)
        r, g, b, a = res.split()
        rgb_sharp = Image.merge("RGB", (r, g, b)).filter(ImageFilter.UnsharpMask(radius=0.8, percent=45, threshold=2))
        res = Image.merge("RGBA", (*rgb_sharp.split(), a))
        out = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
        ox = (SIZE - nw) // 2
        oy = SIZE - nh
        out.paste(res, (ox, oy), res)
        save_webp_safe(out, av, quality=84, method=5)
        print(f"  OK {cname:18s} avatar.webp {av.stat().st_size/1024:.1f}KB (topGap={oy}px)")


def build_bespoke_custom_photo_assets():
    """
    4x-supersampled (1680x2352 -> 420x588 LANCZOS) sculptural rectangular beveled antique-brass heirloom portrait
    frame over rich textured mahogany-linen weave + emerald beveled portrait window (ZERO circles/ovals, ZERO jagged
    PIL stair-stepping, ZERO MS-Paint icons — strictly honoring Producer's anti-circle square/rectangular craft law!).
    """
    print("=== 4. BUILDING 4x-SUPERSAMPLED RECTANGULAR BEVELED ANTIQUE-BRASS CUSTOM PHOTO TUCK & BACK ===")
    cdir = DECKS_ROOT / "custom_photo"
    cdir.mkdir(parents=True, exist_ok=True)
    W, H = 420, 588
    S = 4
    SW, SH = W * S, H * S

    def make_mahogany_linen_base(sw: int, sh: int) -> np.ndarray:
        yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32)
        # Warm off-center top-left studio lamp pool + rich deep espresso vignette
        nx = (xx - sw * 0.44) / (sw * 0.62)
        ny = (yy - sh * 0.36) / (sh * 0.62)
        rad = np.hypot(nx, ny)
        # Fine woven bookcloth linen micro-grain (subtle warp + weft threads, zero harsh noise)
        warp = np.sin(xx * (math.pi / (1.8 * S))) * 0.5 + 0.5
        weft = np.sin(yy * (math.pi / (1.8 * S))) * 0.5 + 0.5
        weave = (warp * 0.55 + weft * 0.45 - 0.5) * 7.5
        # Subtle subtle diagonal quilted diamond damask embossing in mahogany cloth
        dm = np.abs(np.sin((xx + yy) * (math.pi / (26.0 * S))) * np.sin((xx - yy) * (math.pi / (26.0 * S))))
        damask = (dm - 0.35) * 5.0
        arr = np.zeros((sh, sw, 3), dtype=np.float32)
        arr[..., 0] = np.clip(64.0 - rad * 26.0 + weave + damask, 18.0, 74.0)
        arr[..., 1] = np.clip(32.0 - rad * 15.0 + weave * 0.6 + damask * 0.55, 11.0, 42.0)
        arr[..., 2] = np.clip(27.0 - rad * 13.0 + weave * 0.5 + damask * 0.45, 10.0, 36.0)
        return arr

    def draw_beveled_brass_rect(
        dr: ImageDraw.ImageDraw,
        x0: int,
        y0: int,
        x1: int,
        y1: int,
        thickness: int,
        fill_inner=None,
    ):
        """Draws a crisp chamfered-shadow 3D metallic beveled antique-brass rectangular molding (ZERO circles)."""
        # Soft drop shadow offset down-right
        sh_off = max(4, thickness // 3)
        dr.rectangle([x0 + sh_off, y0 + sh_off, x1 + sh_off, y1 + sh_off], fill=(12, 7, 6))
        # Outer dark bronze rim
        dr.rectangle([x0, y0, x1, y1], fill=(92, 66, 26))
        # Mitered 4-face bevel trapezoids (lit top/left -> brushed antique brass -> deep shadow bottom/right)
        t = thickness
        ix0, iy0, ix1, iy1 = x0 + t, y0 + t, x1 - t, y1 - t
        # Top face (warm bright specular gold)
        dr.polygon([(x0 + 3, y0 + 3), (x1 - 3, y0 + 3), (ix1, iy0), (ix0, iy0)], fill=(238, 206, 134))
        # Left face (lit warm gold)
        dr.polygon([(x0 + 3, y0 + 3), (ix0, iy0), (ix0, iy1), (x0 + 3, y1 - 3)], fill=(214, 174, 92))
        # Right face (burnished mid bronze)
        dr.polygon([(x1 - 3, y0 + 3), (x1 - 3, y1 - 3), (ix1, iy1), (ix1, iy0)], fill=(154, 116, 50))
        # Bottom face (deep shadow bronze)
        dr.polygon([(x0 + 3, y1 - 3), (ix0, iy1), (ix1, iy1), (x1 - 3, y1 - 3)], fill=(116, 84, 34))
        # Center brushed brass crest ridge along the molding mid-line
        mt = max(2, t // 3)
        dr.rectangle([x0 + mt, y0 + mt, x1 - mt, y1 - mt], outline=(248, 224, 162), width=max(2, S // 2))
        # Inner stepped shadow bevel
        dr.rectangle([ix0 - 3, iy0 - 3, ix1 + 3, iy1 + 3], outline=(56, 38, 16), width=max(3, S))
        if fill_inner is not None:
            dr.rectangle([ix0, iy0, ix1, iy1], fill=fill_inner)

    def draw_corner_brackets(dr: ImageDraw.ImageDraw, x0: int, y0: int, x1: int, y1: int, arm: int, w_bar: int):
        """Draws crisp Art-Deco square mitered brass corner clasps + nested square studs (ZERO circles!)."""
        hi = (246, 222, 158)
        mid = (204, 164, 84)
        dk = (84, 58, 22)
        for sx, sy, px, py in [(1, 1, x0, y0), (-1, 1, x1, y0), (1, -1, x0, y1), (-1, -1, x1, y1)]:
            # Horizontal & vertical L-clasp arms
            hx0, hx1 = sorted([px, px + sx * arm])
            hy0, hy1 = sorted([py, py + sy * w_bar])
            vx0, vx1 = sorted([px, px + sx * w_bar])
            vy0, vy1 = sorted([py, py + sy * arm])
            dr.rectangle([hx0, hy0, hx1, hy1], fill=mid, outline=dk, width=2)
            dr.rectangle([vx0, vy0, vx1, vy1], fill=mid, outline=dk, width=2)
            # Crisp inner highlight bevel + square diamond stud in corner
            dr.line([(px + sx * 4, py + sy * 4), (px + sx * (arm - 4), py + sy * 4)], fill=hi, width=3)
            dr.line([(px + sx * 4, py + sy * 4), (px + sx * 4, py + sy * (arm - 4))], fill=hi, width=3)
            st = max(4, w_bar // 2)
            cx_s, cy_s = px + sx * (w_bar // 2), py + sy * (w_bar // 2)
            dr.polygon([(cx_s, cy_s - st), (cx_s + st, cy_s), (cx_s, cy_s + st), (cx_s - st, cy_s)], fill=hi, outline=dk)

    # 1. BESPOKE CUSTOM PHOTO TUCK BOX (4x supersampled -> 420x588)
    base_arr = make_mahogany_linen_base(SW, SH)
    tuck_big = Image.fromarray(base_arr.astype(np.uint8), "RGB")
    dr = ImageDraw.Draw(tuck_big)

    gold = (212, 172, 92)
    gold_hi = (246, 224, 160)
    gold_dk = (118, 86, 36)

    # Sculpted outer antique-brass double frame + corner clasps (100% square/chamfered, ZERO circles)
    draw_beveled_brass_rect(dr, 12 * S, 12 * S, SW - 12 * S, SH - 12 * S, 7 * S)
    # Re-paint inner mahogany field cleanly inside outer brass molding
    in_pad = 19 * S
    tuck_big.paste(Image.fromarray(base_arr[in_pad:SH - in_pad, in_pad:SW - in_pad].astype(np.uint8), "RGB"), (in_pad, in_pad))
    dr = ImageDraw.Draw(tuck_big)
    dr.rectangle([25 * S, 25 * S, SW - 25 * S, SH - 25 * S], outline=gold_dk, width=2 * S)
    dr.rectangle([28 * S, 28 * S, SW - 28 * S, SH - 28 * S], outline=gold, width=S)
    draw_corner_brackets(dr, 24 * S, 24 * S, SW - 24 * S, SH - 24 * S, 26 * S, 7 * S)

    # Top chamfered brass notch tab (straight trapezoidal tuck thumb cut — NOT a circle arc!)
    ncx = SW // 2
    dr.polygon([(ncx - 24 * S, 12 * S), (ncx + 24 * S, 12 * S), (ncx + 15 * S, 26 * S), (ncx - 15 * S, 26 * S)], fill=(22, 13, 12), outline=gold)

    # Center sculpted rectangular beveled antique-brass heirloom portrait window (ZERO ovals/circles!)
    fx0, fy0, fx1, fy1 = 62 * S, 146 * S, SW - 62 * S, 434 * S
    draw_beveled_brass_rect(dr, fx0, fy0, fx1, fy1, 14 * S, fill_inner=(28, 19, 14))
    # Recessed cream/linen beveled museum mat + inner gilt fillet
    mx0, my0, mx1, my1 = fx0 + 20 * S, fy0 + 20 * S, fx1 - 20 * S, fy1 - 20 * S
    dr.rectangle([mx0, my0, mx1, my1], fill=(232, 222, 198), outline=(92, 68, 34), width=2 * S)
    px0, py0, px1, py1 = mx0 + 16 * S, my0 + 16 * S, mx1 - 16 * S, my1 - 16 * S
    # Deep jewel-emerald textured velvet portrait aperture inside rectangular heirloom frame
    pw, ph = px1 - px0, py1 - py0
    pyy, pxx = np.mgrid[0:ph, 0:pw].astype(np.float32)
    prad = np.hypot((pxx - pw * 0.48) / (pw * 0.65), (pyy - ph * 0.42) / (ph * 0.65))
    vel = np.zeros((ph, pw, 3), dtype=np.float32)
    vel[..., 0] = np.clip(22.0 - prad * 9.0, 8.0, 26.0)
    vel[..., 1] = np.clip(64.0 - prad * 22.0, 26.0, 70.0)
    vel[..., 2] = np.clip(52.0 - prad * 18.0, 22.0, 58.0)
    tuck_big.paste(Image.fromarray(vel.astype(np.uint8), "RGB"), (px0, py0))
    dr = ImageDraw.Draw(tuck_big)
    # Recessed inner gilt bevel on portrait aperture
    dr.rectangle([px0, py0, px1, py1], outline=gold, width=3 * S)
    dr.rectangle([px0 + 4 * S, py0 + 4 * S, px1 - 4 * S, py1 - 4 * S], outline=(10, 28, 22), width=2 * S)
    draw_corner_brackets(dr, px0 + 10 * S, py0 + 10 * S, px1 - 10 * S, py1 - 10 * S, 24 * S, 5 * S)

    # Sculpted Art-Deco nested rectangular/diamond heirloom crest inside the emerald aperture (ZERO circles, ZERO camera clip-art!)
    cx, cy = (px0 + px1) // 2, (py0 + py1) // 2
    for rx, ry, col_o, col_f, w_l in [
        (56 * S, 74 * S, gold, None, 3 * S),
        (42 * S, 56 * S, gold_hi, (16, 46, 38), 2 * S),
        (24 * S, 34 * S, gold_hi, gold, 2 * S),
        (12 * S, 18 * S, gold_dk, (18, 52, 42), 2 * S),
    ]:
        pts = [(cx, cy - ry), (cx + rx, cy), (cx, cy + ry), (cx - rx, cy)]
        if col_f is not None:
            dr.polygon(pts, fill=col_f)
        dr.line(pts + [pts[0]], fill=col_o, width=w_l, joint="curve")
    # Crisp Art-Deco horizontal & vertical cardinal accent spears
    dr.line([(cx - 72 * S, cy), (cx - 58 * S, cy)], fill=gold_hi, width=2 * S)
    dr.line([(cx + 58 * S, cy), (cx + 72 * S, cy)], fill=gold_hi, width=2 * S)
    dr.line([(cx, cy - 92 * S), (cx, cy - 76 * S)], fill=gold_hi, width=2 * S)
    dr.line([(cx, cy + 76 * S), (cx, cy + 92 * S)], fill=gold_hi, width=2 * S)

    # Crisp 4x-supersampled Georgia serif typography (zero stair-stepping!)
    fp = next((p for p in [r"C:\Windows\Fonts\georgiab.ttf", r"C:\Windows\Fonts\timesbd.ttf", r"C:\Windows\Fonts\arialbd.ttf"] if os.path.exists(p)), None)
    f_big = ImageFont.truetype(fp, 29 * S) if fp else ImageFont.load_default()
    f_med = ImageFont.truetype(fp, 15 * S) if fp else ImageFont.load_default()
    f_sm = ImageFont.truetype(fp, 13 * S) if fp else ImageFont.load_default()
    for txt, y_pos, fnt, col in [
        ("CUSTOM PHOTO", 54 * S, f_big, gold_hi),
        ("HEIRLOOM EDITION", 96 * S, f_med, gold),
        ("YOUR PORTRAIT ON", 462 * S, f_med, gold_hi),
        ("GILT LINEN BACKS", 490 * S, f_sm, gold),
        ("52 CLASSIC CARDS", 522 * S, f_sm, (198, 178, 138)),
    ]:
        bb = dr.textbbox((0, 0), txt, font=fnt)
        tw_t = bb[2] - bb[0]
        # Subtle engraved drop shadow under gilt lettering
        dr.text(((SW - tw_t) // 2 + 2 * S, y_pos + 2 * S), txt, fill=(14, 8, 7), font=fnt)
        dr.text(((SW - tw_t) // 2, y_pos), txt, fill=col, font=fnt)

    tuck_out = tuck_big.resize((W, H), Image.Resampling.LANCZOS)
    save_webp_safe(tuck_out, cdir / "tuck_box.webp", quality=88, method=5)

    # 2. MATCHING 4x-SUPERSAMPLED 2-WAY SYMMETRIC RECTANGULAR HEIRLOOM BACK (0.0000% rot variance, ZERO circles!)
    bk_big = Image.fromarray(base_arr.astype(np.uint8), "RGB")
    bdr = ImageDraw.Draw(bk_big)
    # Crisp ivory card margin + sculpted rectangular beveled antique-brass border
    bdr.rectangle([0, 0, SW - 1, SH - 1], fill=(242, 236, 222))
    bk_big.paste(Image.fromarray(base_arr[18 * S:SH - 18 * S, 18 * S:SW - 18 * S].astype(np.uint8), "RGB"), (18 * S, 18 * S))
    bdr = ImageDraw.Draw(bk_big)
    draw_beveled_brass_rect(bdr, 22 * S, 22 * S, SW - 22 * S, SH - 22 * S, 8 * S)
    bk_big.paste(Image.fromarray(base_arr[30 * S:SH - 30 * S, 30 * S:SW - 30 * S].astype(np.uint8), "RGB"), (30 * S, 30 * S))
    bdr = ImageDraw.Draw(bk_big)
    bdr.rectangle([38 * S, 38 * S, SW - 38 * S, SH - 38 * S], outline=gold, width=2 * S)
    draw_corner_brackets(bdr, 34 * S, 34 * S, SW - 34 * S, SH - 34 * S, 30 * S, 7 * S)

    # Inner rectangular beveled emerald heirloom centerpiece frame
    bx0, by0, bx1, by1 = 68 * S, 108 * S, SW - 68 * S, SH - 108 * S
    draw_beveled_brass_rect(bdr, bx0, by0, bx1, by1, 11 * S)
    ix0, iy0, ix1, iy1 = bx0 + 11 * S, by0 + 11 * S, bx1 - 11 * S, by1 - 11 * S
    iw, ih = ix1 - ix0, iy1 - iy0
    iyy, ixx = np.mgrid[0:ih, 0:iw].astype(np.float32)
    irad = np.hypot((ixx - iw * 0.5) / (iw * 0.65), (iyy - ih * 0.5) / (ih * 0.65))
    ivel = np.zeros((ih, iw, 3), dtype=np.float32)
    ivel[..., 0] = np.clip(22.0 - irad * 8.0, 10.0, 26.0)
    ivel[..., 1] = np.clip(62.0 - irad * 20.0, 28.0, 68.0)
    ivel[..., 2] = np.clip(50.0 - irad * 16.0, 24.0, 56.0)
    bk_big.paste(Image.fromarray(ivel.astype(np.uint8), "RGB"), (ix0, iy0))
    bdr = ImageDraw.Draw(bk_big)
    bdr.rectangle([ix0 + 10 * S, iy0 + 10 * S, ix1 - 10 * S, iy1 - 10 * S], outline=gold_hi, width=2 * S)
    draw_corner_brackets(bdr, ix0 + 8 * S, iy0 + 8 * S, ix1 - 8 * S, iy1 - 8 * S, 24 * S, 5 * S)

    # Symmetric Art-Deco geometric diamond filigree medallion (ZERO circles!)
    bcx, bcy = SW // 2, SH // 2
    for rx, ry, col_o, col_f, w_l in [
        (78 * S, 116 * S, gold, None, 3 * S),
        (56 * S, 84 * S, gold_hi, (16, 46, 38), 2 * S),
        (32 * S, 48 * S, gold_hi, gold, 2 * S),
        (16 * S, 24 * S, gold_dk, (18, 52, 42), 2 * S),
    ]:
        pts = [(bcx, bcy - ry), (bcx + rx, bcy), (bcx, bcy + ry), (bcx - rx, bcy)]
        if col_f is not None:
            bdr.polygon(pts, fill=col_f)
        bdr.line(pts + [pts[0]], fill=col_o, width=w_l, joint="curve")
    # Crisp cardinal bars top/bottom & left/right
    bdr.line([(bcx, by0 + 26 * S), (bcx, bcy - 118 * S)], fill=gold, width=2 * S)
    bdr.line([(bcx, bcy + 118 * S), (bcx, by1 - 26 * S)], fill=gold, width=2 * S)
    bdr.line([(bx0 + 24 * S, bcy), (bcx - 80 * S, bcy)], fill=gold, width=2 * S)
    bdr.line([(bcx + 80 * S, bcy), (bx1 - 24 * S, bcy)], fill=gold, width=2 * S)

    bk_out = bk_big.resize((W, H), Image.Resampling.LANCZOS)
    b_arr = np.asarray(bk_out, dtype=np.float32)
    b_sym = Image.fromarray(np.round(0.5 * (b_arr + np.rot90(b_arr, 2))).astype(np.uint8), "RGB")
    save_webp_safe(b_sym, cdir / "back.webp", quality=88, method=5)
    print(f"  OK custom_photo 4x-SS rectangular brass tuck={(cdir/'tuck_box.webp').stat().st_size/1024:.1f}KB back={(cdir/'back.webp').stat().st_size/1024:.1f}KB")


def render_after_qa_sheets():
    print("=== 5. RENDERING AFTER QA CONTACT SHEETS FOR VISUAL VERIFICATION ===")
    # 1. All 10 decks bar-free courts
    decks = sorted(DECKS_ROOT.glob("*/atlas_52_hd.webp"))
    rows = []
    for p in decks:
        dname = p.parent.name
        im = Image.open(p).convert("RGBA")
        cw, ch = im.width // 8, im.height // 7
        strip = Image.new("RGB", (6 * 190 + 185, 220), (20, 20, 24))
        dr = ImageDraw.Draw(strip)
        dr.text((8, 12), f"{dname}\n{im.width}x{im.height}\nBAR-FREE", fill=(160, 255, 180))
        for i, idx in enumerate([9, 10, 11, 22, 23, 37]):  # J♠, Q♠, K♠, J♥, Q♥, K♦
            col, row = idx % 8, idx // 8
            card = im.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch)).resize((150, 210), Image.Resampling.LANCZOS)
            strip.paste(card, (185 + i * 190, 5))
        rows.append(strip)
    sh = Image.new("RGB", (rows[0].width, sum(r.height for r in rows)), (14, 14, 18))
    y = 0
    for r in rows:
        sh.paste(r, (0, y)); y += r.height
    sh.save(OUT_QA / "AFTER_ALL_10_DECKS_BARFREE.png")

    # 2. All 10 queen_thumb.webp + custom_photo
    qts = sorted(DECKS_ROOT.glob("*/queen_thumb.webp"))
    qs = Image.new("RGB", (5 * 170, 2 * 230), (18, 18, 22))
    qdr = ImageDraw.Draw(qs)
    for i, qp in enumerate(qts[:10]):
        qi = Image.open(qp).convert("RGB")
        x0, y0 = (i % 5) * 170 + 15, (i // 5) * 230 + 24
        qs.paste(qi, (x0, y0))
        qdr.text((x0, y0 - 18), qp.parent.name[:18], fill=(160, 255, 180))
    qs.save(OUT_QA / "AFTER_ALL_10_QUEEN_THUMBS.png")

    # 3. All 10 rebuilt avatars on dark background + circular clip preview!
    avs = sorted(CHAR_ROOT.glob("*/avatar.webp"))
    av_sh = Image.new("RGB", (5 * 180, 2 * 200), (20, 22, 26))
    adr = ImageDraw.Draw(av_sh)
    for i, ap in enumerate(avs[:10]):
        ai = Image.open(ap).convert("RGBA").resize((150, 150), Image.Resampling.LANCZOS)
        x0, y0 = (i % 5) * 180 + 15, (i // 5) * 200 + 28
        bg = Image.new("RGB", (150, 150), (32, 36, 44))
        bg.paste(ai, (0, 0), ai)
        av_sh.paste(bg, (x0, y0))
        adr.ellipse([x0, y0, x0 + 149, y0 + 149], outline=(212, 172, 88), width=2)
        adr.text((x0, y0 - 20), ap.parent.name, fill=(160, 255, 180))
    av_sh.save(OUT_QA / "AFTER_ALL_10_AVATARS.png")

    # 4. All 6 rebuilt venue thumbnails + custom_photo tuck/back
    vs = Image.new("RGB", (3 * 340, 3 * 220), (16, 16, 20))
    vdr = ImageDraw.Draw(vs)
    vfiles = [
        BACKDROPS / "park_bench.webp",
        BACKDROPS / "kitchen_morning.webp",
        BACKDROPS_CLEAN / "aquarium_gallery.webp",
        BACKDROPS / "conservatory_hearth.webp",
        BACKDROPS / "pullman_express.webp",
        BACKDROPS / "velvet_club.webp",
    ]
    for i, vp in enumerate(vfiles):
        vi = Image.open(vp).convert("RGB").resize((320, 180), Image.Resampling.LANCZOS)
        x0, y0 = (i % 3) * 340 + 10, (i // 3) * 220 + 26
        vs.paste(vi, (x0, y0))
        vdr.text((x0, y0 - 20), vp.name, fill=(160, 255, 180))
    # Row 3: custom_photo tuck + back + house_of_ten tuck
    for i, (lbl, p) in enumerate([
        ("custom_photo/tuck_box", DECKS_ROOT / "custom_photo" / "tuck_box.webp"),
        ("custom_photo/back", DECKS_ROOT / "custom_photo" / "back.webp"),
        ("house_of_ten/tuck_box", DECKS_ROOT / "house_of_ten_cast" / "tuck_box.webp"),
    ]):
        im_t = Image.open(p).convert("RGB")
        im_t.thumbnail((160, 185))
        x0, y0 = i * 340 + 80, 2 * 220 + 24
        vs.paste(im_t, (x0, y0))
        vdr.text((x0 - 20, y0 - 20), lbl, fill=(255, 224, 130))
    vs.save(OUT_QA / "AFTER_VENUES_AND_CUSTOM_TUCK.png")
    print("ALL_AFTER_QA_SHEETS_SAVED")


if __name__ == "__main__":
    import sys
    if "--tucks-only" in sys.argv:
        fix_house_of_ten_tuck_box()
        build_bespoke_custom_photo_assets()
        render_after_qa_sheets()
    else:
        rebuild_all_10_decks()
        rebuild_house_of_ten_tuck_and_vegas()
        rebuild_6_real_venue_thumbnails()
        rebuild_10_onmodel_avatars()
        build_bespoke_custom_photo_assets()
        render_after_qa_sheets()
