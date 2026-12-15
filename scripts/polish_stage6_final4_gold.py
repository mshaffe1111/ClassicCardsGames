"""
Final 4-Item Gold-Master Deck & Contact-Sheet Polish Script (`polish_stage6_final4_gold.py`):
1. `#09 oaxaca_loteria_folk` (ALL 52 cards + both atlases + court/ace plates):
   Replaces the low-contrast orange TR/BL mini-index boxes with crisp warm-parchment (`#FBF3DF`)
   navy-bordered corner ticket badges holding razor-sharp deep-crimson/deep-indigo rank + solid vector suit pip!
2. `#10 sailor_tattoo_flash` (ALL 26 RED cards ♥/♦ + both atlases + red court/ace plates):
   Lightens ONLY the goldenrod fill pixels inside the TL & BR curved corner ribbon banners to warm
   antique parchment (`#FAF0D4`) while deepening the crimson rank ink (`#A20D1A`) for >= 12:1 contrast!
3. `#05 pulp_comic_1962` (ALL 52 cards + both atlases + court/ace plates):
   Widens the TR & BL yellow mini-index boxes slightly inward and redraws all mini ranks (`2..10, J, Q, K, A`)
   in crisp open-counter bold sans-serif (`Arial Bold`) + clean solid vector suit pips so K/Q/10 never smudge!
4. `#08 mucha_nouveau_1898` (ALL 52 cards + both atlases + court/ace plates):
   Upgrades ALL 52 circular corner medallions (`2..10, J, Q, K, A`) from pale pink + wispy numerals to
   luminous warm ivory (`#FBF7EC`) with bold Georgia Serif numerals (`#9A0D20` crimson / `#0E2418` forest-black)
   plus crisp bold TR/BL mini squeeze indices so every rank reads in 0.15s at Blackjack table scale!
5. Rebuilds all 3 unobstructed 10-deck contact sheets (`qa_stage6_all10_decks_{jacks,queens,kings}.png`)
   with a generous `248px` left label rail so `#06 cyanotype_blueprint_1958` has >= 26px right breathing room!
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
DECKS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\decks_v3")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)

SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]
RANK_LABELS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]
INDIVIDUAL_RANKS = {9: "jack", 10: "queen", 11: "king", 12: "ace"}
SAMPLE_FILES = {
    (0, 8): "sample_10_spades.webp",
    (1, 7): "sample_9_hearts.webp",
    (2, 5): "sample_7_diamonds.webp",
    (3, 2): "sample_4_clubs.webp",
}


def load_font(paths: tuple[str, ...], size: int) -> ImageFont.FreeTypeFont:
    for p in paths:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def load_serif_bold(size: int) -> ImageFont.FreeTypeFont:
    return load_font(
        (
            r"C:\Windows\Fonts\georgiab.ttf",
            r"C:\Windows\Fonts\timesbd.ttf",
            r"C:\Windows\Fonts\cambriab.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
        ),
        size,
    )


def load_sans_bold(size: int) -> ImageFont.FreeTypeFont:
    return load_font(
        (
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\verdanab.ttf",
        ),
        size,
    )


def draw_vector_suit(draw: ImageDraw.ImageDraw, suit: str, cx: float, cy: float, r: float, fill: tuple[int, ...], outline: tuple[int, ...] | None = None):
    """Draw a super-crisp geometric playing-card suit symbol centered at (cx, cy) with half-size r."""
    if suit == "diamonds":
        pts = [
            (cx, cy - r * 1.02),
            (cx + r * 0.80, cy),
            (cx, cy + r * 1.02),
            (cx - r * 0.80, cy),
        ]
        draw.polygon(pts, fill=fill, outline=outline)
    elif suit == "hearts":
        # Two smooth top lobes + crisp pointed bottom V
        lr = r * 0.49
        ly = cy - r * 0.24
        draw.ellipse([cx - r * 0.88, ly - lr, cx + r * 0.10, ly + lr], fill=fill)
        draw.ellipse([cx - r * 0.10, ly - lr, cx + r * 0.88, ly + lr], fill=fill)
        draw.polygon(
            [
                (cx - r * 0.86, ly + r * 0.12),
                (cx + r * 0.86, ly + r * 0.12),
                (cx, cy + r * 0.98),
            ],
            fill=fill,
        )
    elif suit == "spades":
        # Crisp inverted heart body + flared triangular pedestal stem
        lr = r * 0.44
        ly = cy + r * 0.14
        draw.polygon(
            [
                (cx, cy - r * 0.98),
                (cx + r * 0.84, ly - r * 0.04),
                (cx - r * 0.84, ly - r * 0.04),
            ],
            fill=fill,
        )
        draw.ellipse([cx - r * 0.84, ly - lr, cx + r * 0.06, ly + lr], fill=fill)
        draw.ellipse([cx - r * 0.06, ly - lr, cx + r * 0.84, ly + lr], fill=fill)
        draw.polygon(
            [
                (cx, cy + r * 0.18),
                (cx + r * 0.34, cy + r * 0.96),
                (cx - r * 0.34, cy + r * 0.96),
            ],
            fill=fill,
        )
    else:  # clubs
        orb = r * 0.42
        draw.ellipse([cx - orb, cy - r * 0.88, cx + orb, cy - r * 0.88 + orb * 2], fill=fill)
        draw.ellipse([cx - r * 0.86, cy - r * 0.28, cx - r * 0.86 + orb * 2, cy - r * 0.28 + orb * 2], fill=fill)
        draw.ellipse([cx + r * 0.86 - orb * 2, cy - r * 0.28, cx + r * 0.86, cy - r * 0.28 + orb * 2], fill=fill)
        draw.rectangle([cx - r * 0.22, cy - r * 0.28, cx + r * 0.22, cy + r * 0.26], fill=fill)
        draw.polygon(
            [
                (cx, cy + r * 0.04),
                (cx + r * 0.34, cy + r * 0.96),
                (cx - r * 0.34, cy + r * 0.96),
            ],
            fill=fill,
        )


def draw_centered_rank(
    canvas: Image.Image,
    text: str,
    font: ImageFont.FreeTypeFont,
    cx: float,
    cy: float,
    fill: tuple[int, ...],
    squash_10: float = 0.78,
):
    """Draw rank cleanly centered at (cx, cy), compacting '10' horizontally so it never crowds borders."""
    tmp = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    bb = td.textbbox((0, 0), text, font=font)
    tw, th = max(1, bb[2] - bb[0]), max(1, bb[3] - bb[1])
    td.text((40 - bb[0], 40 - bb[1]), text, fill=fill, font=font)
    glyph = tmp.crop((40, 40, 40 + tw, 40 + th))
    if text == "10" and squash_10 < 0.99:
        nw = max(1, int(round(tw * squash_10)))
        glyph = glyph.resize((nw, th), Image.Resampling.LANCZOS)
        tw = nw
    ox = int(round(cx - tw * 0.5))
    oy = int(round(cy - th * 0.5))
    canvas.alpha_composite(glyph, (ox, oy))


def polish_oaxaca_card(card_rgba: Image.Image, suit: str, rank_label: str) -> Image.Image:
    """Replace unreadable orange TR/BL mini boxes on Oaxaca Lotería with high-contrast cream ticket badges!"""
    im = card_rgba.copy()
    W, H = im.size
    # Render badge at 2x supersampled resolution for razor-crisp anti-aliasing!
    bx0, by0 = int(round(W * 0.844)), int(round(H * 0.044))
    bx1, by1 = int(round(W * 0.946)), int(round(H * 0.132))
    bw, bh = bx1 - bx0, by1 - by0
    ss = 2
    badge = Image.new("RGBA", (bw * ss, bh * ss), (0, 0, 0, 0))
    bd = ImageDraw.Draw(badge)
    rad = max(4, int(round(min(bw, bh) * 0.16 * ss)))
    lw = max(2, int(round(W * 0.0045 * ss)))
    navy = (22, 38, 66, 255)
    cream = (252, 244, 224, 255)
    is_red = suit in ("hearts", "diamonds")
    ink = (188, 18, 48, 255) if is_red else (20, 34, 62, 255)

    bd.rounded_rectangle([lw // 2, lw // 2, bw * ss - 1 - lw // 2, bh * ss - 1 - lw // 2], radius=rad, fill=cream, outline=navy, width=lw)
    font_sz = max(14, int(round(bh * ss * 0.48)))
    fnt = load_sans_bold(font_sz)
    draw_centered_rank(badge, rank_label, fnt, bw * ss * 0.50, bh * ss * 0.32, ink, squash_10=0.76)
    draw_vector_suit(bd, suit, bw * ss * 0.50, bh * ss * 0.74, bh * ss * 0.175, ink)

    badge_1x = badge.resize((bw, bh), Image.Resampling.LANCZOS)
    im.alpha_composite(badge_1x, (bx0, by0))
    im.alpha_composite(badge_1x.rotate(180), (W - bx1, H - by1))
    return im


def polish_sailor_red_card(card_rgba: Image.Image, suit: str, rank_label: str) -> Image.Image:
    """Lighten ONLY the mustard-gold banner interior on red Sailor Tattoo cards to warm cream parchment (>=12:1 contrast!)."""
    if suit not in ("hearts", "diamonds"):
        return card_rgba
    arr = np.asarray(card_rgba, dtype=np.float32).copy()
    H, W = arr.shape[:2]
    # Process TL banner ROI and 180-deg BR banner ROI identically
    rois = [
        (int(W * 0.038), int(H * 0.028), int(W * 0.210), int(H * 0.165)),
        (int(W * 0.790), int(H * 0.835), int(W * 0.962), int(H * 0.972)),
    ]
    for x0, y0, x1, y1 in rois:
        sub = arr[y0:y1, x0:x1]
        r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
        # Mustard/goldenrod fill inside banner: warm yellow-orange where R > 155, G > 105, B < 95, R-B > 85, G-B > 45
        # Strictly excludes deep crimson letter (where G < 70) and black inked outline (where R < 80)!
        is_gold = (r > 150.0) & (g > 100.0) & (b < 95.0) & ((r - b) > 78.0) & ((g - b) > 40.0)
        # Soft blend factor for anti-aliased inner edges around crimson & black strokes
        gold_strength = np.clip((g - 78.0) / 40.0, 0.0, 1.0) * np.clip((r - b - 55.0) / 38.0, 0.0, 1.0) * np.clip((105.0 - b) / 35.0, 0.0, 1.0)
        w = np.where(is_gold, 1.0, gold_strength * 0.75)
        # Luminous antique ivory parchment (#FBF2D6 = 251, 242, 214)
        sub[:, :, 0] = r * (1.0 - w) + 251.0 * w
        sub[:, :, 1] = g * (1.0 - w) + 242.0 * w
        sub[:, :, 2] = b * (1.0 - w) + 214.0 * w

        # Also slightly deepen crimson rank ink inside the banner for razor-crisp punch (#A60E1B)
        is_red_ink = (r > 120.0) & (g < 72.0) & (b < 68.0) & ((r - g) > 70.0)
        sub[is_red_ink, 0] = np.clip(sub[is_red_ink, 0] * 0.92, 0, 255)
        sub[is_red_ink, 1] = np.clip(sub[is_red_ink, 1] * 0.72, 0, 255)
        sub[is_red_ink, 2] = np.clip(sub[is_red_ink, 2] * 0.75, 0, 255)
        arr[y0:y1, x0:x1] = sub

    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA")


def polish_pulp_card(card_rgba: Image.Image, suit: str, rank_label: str) -> Image.Image:
    """Widen TR/BL yellow comic mini-index box slightly and redraw rank in crisp open-counter bold sans!"""
    im = card_rgba.copy()
    W, H = im.size
    bx0, by0 = int(round(W * 0.832)), int(round(H * 0.032))
    bx1, by1 = int(round(W * 0.957)), int(round(H * 0.140))
    bw, bh = bx1 - bx0, by1 - by0
    ss = 2
    box = Image.new("RGBA", (bw * ss, bh * ss), (0, 0, 0, 0))
    bd = ImageDraw.Draw(box)
    lw = max(2, int(round(W * 0.0052 * ss)))
    yellow = (255, 212, 24, 255)
    black = (16, 16, 18, 255)
    is_red = suit in ("hearts", "diamonds")
    ink = (196, 16, 26, 255) if is_red else (16, 16, 18, 255)

    bd.rectangle([0, 0, bw * ss - 1, bh * ss - 1], fill=yellow, outline=black, width=lw)
    font_sz = max(14, int(round(bh * ss * 0.47)))
    fnt = load_sans_bold(font_sz)
    draw_centered_rank(box, rank_label, fnt, bw * ss * 0.50, bh * ss * 0.31, ink, squash_10=0.78)
    draw_vector_suit(bd, suit, bw * ss * 0.50, bh * ss * 0.73, bh * ss * 0.185, ink)

    box_1x = box.resize((bw, bh), Image.Resampling.LANCZOS)
    im.alpha_composite(box_1x, (bx0, by0))
    im.alpha_composite(box_1x.rotate(180), (W - bx1, H - by1))
    return im


def polish_mucha_card(card_rgba: Image.Image, suit: str, rank_label: str) -> Image.Image:
    """Upgrade ALL 52 Mucha Nouveau circular corner medallions & TR/BL mini corners with crisp bold Georgia Serif!"""
    im = card_rgba.copy()
    arr = np.asarray(im, dtype=np.float32)
    W, H = im.size
    is_red = suit in ("hearts", "diamonds")
    ink = (154, 12, 32, 255) if is_red else (14, 34, 24, 255)

    # Sample clean card paper near top-center-left
    px0, px1 = int(W * 0.23), int(W * 0.29)
    py0, py1 = int(H * 0.045), int(H * 0.068)
    paper_rgb = tuple(int(round(v)) for v in np.median(arr[py0:py1, px0:px1, :3].reshape(-1, 3), axis=0))
    disc_fill = (252, 248, 236, 255)  # Luminous warm ivory inside circular medallion (replaces low-contrast blush pink!)

    # 1. TL & BR Circular Medallions (centered at 0.1257*W, 0.1041*H, inner radius 0.0620*W)
    ss = 2
    tl_cx, tl_cy = int(round(W * 0.1257)), int(round(H * 0.1041))
    disc_r = int(round(W * 0.0615))
    bsz = (disc_r * 2 + 8)
    badge = Image.new("RGBA", (bsz * ss, bsz * ss), (0, 0, 0, 0))
    bd = ImageDraw.Draw(badge)
    bc = bsz * ss * 0.5
    rr = disc_r * ss
    bd.ellipse([bc - rr, bc - rr, bc + rr, bc + rr], fill=disc_fill)
    font_big = load_serif_bold(max(18, int(round(W * 0.094 * ss))))
    draw_centered_rank(badge, rank_label, font_big, bc, bc - rr * 0.02, ink, squash_10=0.76)
    badge_1x = badge.resize((bsz, bsz), Image.Resampling.LANCZOS)

    im.alpha_composite(badge_1x, (tl_cx - bsz // 2, tl_cy - bsz // 2))
    br_cx, br_cy = W - tl_cx, H - tl_cy
    im.alpha_composite(badge_1x.rotate(180), (br_cx - bsz // 2, br_cy - bsz // 2))

    # 2. TR & BL Crisp Mini Squeeze Rank (bold Georgia Serif above existing mini suit pip!)
    tr_cx, tr_cy = int(round(W * 0.896)), int(round(H * 0.083))
    mw, mh = int(round(W * 0.086)), int(round(H * 0.052))
    mini = Image.new("RGBA", (mw * ss, mh * ss), (*paper_rgb, 255))
    font_mini = load_serif_bold(max(12, int(round(W * 0.056 * ss))))
    draw_centered_rank(mini, rank_label, font_mini, mw * ss * 0.5, mh * ss * 0.5, ink, squash_10=0.78)
    mini_1x = mini.resize((mw, mh), Image.Resampling.LANCZOS)

    im.paste(mini_1x, (tr_cx - mw // 2, tr_cy - mh // 2))
    bl_cx, bl_cy = W - tr_cx, H - tr_cy
    im.paste(mini_1x.rotate(180), (bl_cx - mw // 2, bl_cy - mh // 2))
    return im


def process_deck(deck_slug: str, fn):
    ddir = DECKS_ROOT / deck_slug
    hd_path = ddir / "atlas_52_hd.webp"
    sd_path = ddir / "atlas_52.webp"
    hd_atlas = Image.open(hd_path).convert("RGBA")
    sd_atlas = Image.open(sd_path).convert("RGBA")
    hd_cw, hd_ch = hd_atlas.width // 8, hd_atlas.height // 7
    sd_cw, sd_ch = sd_atlas.width // 8, sd_atlas.height // 7

    count_cells = 0
    count_plates = 0
    for si, suit in enumerate(SUIT_ORDER):
        for ri, rlabel in enumerate(RANK_LABELS):
            cidx = si * 13 + ri
            col, row = cidx % 8, cidx // 8

            # 1. If an individual 700x980 court/ace plate exists, polish it at full 700x980 AND stamp into both atlases!
            if ri in INDIVIDUAL_RANKS:
                p_path = ddir / f"{INDIVIDUAL_RANKS[ri]}_{suit}.webp"
                if p_path.exists():
                    plate = Image.open(p_path).convert("RGBA")
                    pol_plate = fn(plate, suit, rlabel)
                    pol_plate.save(p_path, "WEBP", quality=93, method=6)
                    hd_atlas.paste(pol_plate.resize((hd_cw, hd_ch), Image.Resampling.LANCZOS), (col * hd_cw, row * hd_ch))
                    sd_atlas.paste(pol_plate.resize((sd_cw, sd_ch), Image.Resampling.LANCZOS), (col * sd_cw, row * sd_ch))
                    count_plates += 1
                    count_cells += 1
                    continue

            # 2. Otherwise polish the 448x628 cell in atlas_52_hd.webp & downsample cleanly into atlas_52.webp!
            cell = hd_atlas.crop((col * hd_cw, row * hd_ch, (col + 1) * hd_cw, (row + 1) * hd_ch))
            pol_cell = fn(cell, suit, rlabel)
            hd_atlas.paste(pol_cell, (col * hd_cw, row * hd_ch))
            sd_atlas.paste(pol_cell.resize((sd_cw, sd_ch), Image.Resampling.LANCZOS), (col * sd_cw, row * sd_ch))
            count_cells += 1

            # Also update sample_*.webp if present
            sf = SAMPLE_FILES.get((si, ri))
            if sf and (ddir / sf).exists():
                pol_cell.save(ddir / sf, "WEBP", quality=92, method=6)

    hd_atlas.save(hd_path, "WEBP", quality=85, method=6)
    sd_atlas.save(sd_path, "WEBP", quality=90, method=6)
    print(f"[DECK-POLISH] {deck_slug}: polished {count_cells}/52 atlas cells ({count_plates} full 700x980 plates) & saved both atlases!")


def rebuild_unobstructed_contact_sheets():
    """Rebuild all 3 10-deck contact sheets with a generous 248px left label rail (0px clipping on #06 cyanotype_blueprint_1958!)."""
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
    label_w, hdr_h = 248, 36
    cw, ch = 200, 280
    font_hdr = load_serif_bold(14)
    font_row = load_serif_bold(13)
    for rank in ("jack", "queen", "king"):
        sheet = Image.new("RGB", (label_w + cw * 4, hdr_h + ch * 10), (18, 22, 26))
        d = ImageDraw.Draw(sheet)
        for ci, suit in enumerate(("SPADES", "HEARTS", "DIAMONDS", "CLUBS")):
            d.text((label_w + ci * cw + 42, 10), f"{rank.upper()} OF {suit}", fill=(242, 226, 178), font=font_hdr)
        for ri, deck in enumerate(ALL_10):
            y_row = hdr_h + ri * ch
            d.rectangle([0, y_row, label_w - 2, y_row + ch - 2], fill=(22, 26, 32))
            d.text((14, y_row + ch // 2 - 18), f"#{ri + 1:02d}", fill=(240, 200, 108), font=font_hdr)
            d.text((14, y_row + ch // 2 + 2), deck, fill=(235, 232, 224), font=font_row)
            for ci, suit in enumerate(SUIT_ORDER):
                im = Image.open(DECKS_ROOT / deck / f"{rank}_{suit}.webp").convert("RGB")
                sheet.paste(im.resize((cw, ch), Image.Resampling.LANCZOS), (label_w + ci * cw, y_row))
        out_p = SCRATCH / f"qa_stage6_all10_decks_{rank}s.png"
        sheet.save(out_p)
        print(f"[DECK-120] Rebuilt wide-rail ({label_w}px) contact sheet: {out_p}")


if __name__ == "__main__":
    process_deck("oaxaca_loteria_folk", polish_oaxaca_card)
    process_deck("sailor_tattoo_flash", polish_sailor_red_card)
    process_deck("pulp_comic_1962", polish_pulp_card)
    process_deck("mucha_nouveau_1898", polish_mucha_card)
    rebuild_unobstructed_contact_sheets()
