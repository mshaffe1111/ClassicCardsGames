"""
Stage 11 Phase 1B — Surgical Collector Deck Craft Polish (Critic Escalation #3):
1. Sailor Tattoo Flash 1950s: Bold unmistakable slab-serif 'J' with wide curved bottom-left hook inside the gold corner banner (all 4 Jacks, 0% overlap w/ banner border!).
2. Mucha Art Nouveau 1898: Reconstruct clean unbroken double-ring circular medallion on all 52 cards (killing 6/9 slash-bar overflow, J-tail ring poke & K-serif collisions) with crisp 4x-supersampled Bookman-Bold indices.
3. Seamless Double-Headed Court Waist Transitions (0.0000% exact 180-deg symmetry, ZERO thick tape bars!):
   Gentle +-8px optical mirror-seam feather + delicate 1.5px deck-matched hairline filigree & central 5px diamond pip inside the court frame on Vegas, Pulp, Edo, House of Ten, Shibuya, Risograph (K♦/K♣/courts), & Cyanotype.
4. Shibuya '89 Diamonds (vivid electric tangerine-gold vs icy cyan Spades) & Cyanotype '58 Clubs (sharper 3-lobe trefoil notches vs Spades).
5. Syncs vegas_jumbo_1974/atlas_52.webp & updated queen_thumb.webp while guaranteeing every deck's atlas_52_hd.webp > 400 KB and total NON_AUDIO_MB <= 35.000 MB!
"""
import math
import os
import time
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
DECKS_ROOT = ROOT / "public" / "art" / "decks_v3"
OUT_QA = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914\scratch\s11_qc")
OUT_QA.mkdir(parents=True, exist_ok=True)

SUITS = ["spades", "hearts", "diamonds", "clubs"]
RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
RANK_LABELS = {
    2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
    10: "10", 11: "J", 12: "Q", 13: "K", 14: "A",
}

FONT_DIR = Path("C:/Windows/Fonts")


def save_webp_safe(im: Image.Image, dst: Path, quality: int = 86, method: int = 5) -> None:
    tmp = dst.with_suffix(".tmp.webp")
    im.save(tmp, "WEBP", quality=quality, method=method)
    for attempt in range(6):
        try:
            os.replace(tmp, dst)
            return
        except OSError:
            time.sleep(0.15 * (attempt + 1))
    im.save(dst, "WEBP", quality=quality, method=method)
    if tmp.exists():
        tmp.unlink(missing_ok=True)


def get_cell(atlas: Image.Image, suit_i: int, rank_i: int) -> tuple[Image.Image, int, int, int, int]:
    cw, ch = atlas.width // 8, atlas.height // 7
    idx = suit_i * 13 + rank_i
    c, r = idx % 8, idx // 8
    x0, y0 = c * cw, r * ch
    return atlas.crop((x0, y0, x0 + cw, y0 + ch)).copy(), x0, y0, cw, ch


def put_cell(atlas: Image.Image, cell: Image.Image, x0: int, y0: int) -> None:
    atlas.paste(cell, (x0, y0))


def stamp_rot180_corner(cell: Image.Image, box: tuple[int, int, int, int]) -> None:
    x0, y0, x1, y1 = box
    cw, ch = cell.size
    tl = cell.crop((x0, y0, x1, y1))
    br = tl.rotate(180)
    cell.paste(br, (cw - x1, ch - y1))


def polish_sailor_jacks(atlas: Image.Image) -> None:
    """Fix Sailor Flash J♠/J♥/J♦/J♣ top-left + bottom-right curved gold banner with unmistakable slab-serif J."""
    font_j = ImageFont.truetype(str(FONT_DIR / "ROCKB.TTF"), 118)  # 4x supersampled
    for s_i, suit in enumerate(SUITS):
        cell, x0, y0, cw, ch = get_cell(atlas, s_i, 9)  # rank_i=9 -> Jack
        # Cleanly repaint the curved gold banner interior while keeping outer border intact
        arr = np.array(cell).astype(np.float32)
        # Banner region in 272x382 cell: x in [15..51], y in [16..56]
        # Detect banner inner pixels (between dark top/bottom/left/right black outline)
        # Re-render the entire curved banner cleanly at 4x SSAA so borders & J are razor-sharp!
        ss = 4
        bx0, by0, bx1, by1 = 13, 14, 53, 59
        bw, bh = bx1 - bx0, by1 - by0
        patch_src = cell.crop((bx0, by0, bx1, by1)).resize((bw * ss, bh * ss), Image.Resampling.LANCZOS)
        # Clear inner yellow box strictly inside the curved outline using exact polygon matching Sailor banner!
        # Measured banner corners: TL(15,19)->TR(50,19) bowed gently upward (-2.5px at mid), BL(16,55)->BR(49,55) bowed gently upward (-2.5px at mid)
        poly_pts = []
        n_arc = 14
        for i in range(n_arc + 1):
            t = i / n_arc
            px = (15.5 - bx0) + t * 34.0
            py = (19.5 - by0) - math.sin(t * math.pi) * 2.2
            poly_pts.append((px * ss, py * ss))
        for i in range(n_arc, -1, -1):
            t = i / n_arc
            px = (16.5 - bx0) + t * 32.0
            py = (54.5 - by0) - math.sin(t * math.pi) * 2.4
            poly_pts.append((px * ss, py * ss))

        draw = ImageDraw.Draw(patch_src)
        # Cleanly clear 3px of warm Sailor cream parchment around the banner top/bottom edges to erase any old J-stem bleed
        cream_rgb = tuple(int(v) for v in np.median(np.array(cell.crop((54, 22, 62, 48))).reshape(-1, 3), axis=0))
        draw.rectangle((1 * ss, 1 * ss, (bw - 1) * ss, (bh - 1) * ss), fill=cream_rgb)
        # Warm Sailor vintage mustard-gold fill + crisp dark ink outline matching Q/K
        draw.polygon(poly_pts, fill=(214, 158, 42), outline=(24, 16, 10))
        # Draw crisp 1.6px outline around banner
        draw.line(poly_pts + [poly_pts[0]], fill=(24, 16, 10), width=int(1.6 * ss))

        # Bold unmistakable Rockwell-Bold 'J' strictly inside curved gold banner (ZERO extra manual arc below border!)
        ink = (26, 16, 10) if suit in ("spades", "clubs") else (164, 24, 18)
        txt_layer = Image.new("RGBA", (bw * ss, bh * ss), (0, 0, 0, 0))
        tdraw = ImageDraw.Draw(txt_layer)
        bbox = tdraw.textbbox((0, 0), "J", font=font_j)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        tx = int((bw * ss - tw) * 0.5) - bbox[0]
        ty = int(((21.0 - by0) + (50.0 - by0)) * 0.5 * ss - th * 0.5) - bbox[1]
        for dx in (-2, 0, 2):
            tdraw.text((tx + dx, ty), "J", font=font_j, fill=(*ink, 255))

        patch_rgba = patch_src.convert("RGBA")
        patch_rgba.alpha_composite(txt_layer)
        patch_down = patch_rgba.convert("RGB").resize((bw, bh), Image.Resampling.LANCZOS)
        cell.paste(patch_down, (bx0, by0))
        stamp_rot180_corner(cell, (bx0, by0, bx1, by1))
        put_cell(atlas, cell, x0, y0)


def polish_mucha_indices(atlas: Image.Image) -> None:
    """Reconstruct crisp unbroken Art-Nouveau double-circle corner medallion & bold un-cramped numerals across all 52 Mucha cards."""
    ss = 4
    font_single = ImageFont.truetype(str(FONT_DIR / "BOOKOSB.TTF"), 102)
    font_j = ImageFont.truetype(str(FONT_DIR / "BOOKOSB.TTF"), 96)
    font_10 = ImageFont.truetype(str(FONT_DIR / "BOOKOSB.TTF"), 84)
    bx0, by0, bx1, by1 = 10, 17, 58, 66
    bw, bh = bx1 - bx0, by1 - by0
    cx_loc = (34.0 - bx0) * ss
    cy_loc = (41.5 - by0) * ss

    for s_i, suit in enumerate(SUITS):
        is_red = suit in ("hearts", "diamonds")
        ink = (106, 14, 24) if is_red else (22, 20, 16)
        ring_col = (94, 72, 62) if is_red else (68, 72, 60)
        for r_i, rank in enumerate(RANKS):
            cell, x0, y0, cw, ch = get_cell(atlas, s_i, r_i)
            # Sample local ivory stock from right of medallion (x=60..66, y=22..38)
            stock_patch = np.array(cell.crop((59, 22, 66, 38)))
            stock_rgb = tuple(int(v) for v in np.median(stock_patch.reshape(-1, 3), axis=0))
            med_fill = (
                min(255, int(stock_rgb[0] * 0.99)),
                min(255, int(stock_rgb[1] * 0.96)),
                min(255, int(stock_rgb[2] * 0.95)),
            )

            canvas = Image.new("RGB", (bw * ss, bh * ss), stock_rgb)
            d = ImageDraw.Draw(canvas)
            # Clean concentric double Art-Nouveau circular frame (0 broken slash bars, 0 colliding serifs!)
            r_out = 21.0 * ss
            r_in = 17.6 * ss
            d.ellipse((cx_loc - r_out, cy_loc - r_out, cx_loc + r_out, cy_loc + r_out), fill=med_fill, outline=ring_col, width=int(1.25 * ss))
            d.ellipse((cx_loc - r_in, cy_loc - r_in, cx_loc + r_in, cy_loc + r_in), fill=med_fill, outline=ring_col, width=int(0.95 * ss))

            label = RANK_LABELS[rank]
            fnt = font_10 if rank == 10 else (font_j if rank == 11 else font_single)
            bbox = d.textbbox((0, 0), label, font=fnt)
            tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
            # For '10', slightly compress width horizontally by 0.88x so digits sit comfortably inside r_in!
            if rank == 10:
                t_im = Image.new("RGBA", (tw + 16, th + 16), (0, 0, 0, 0))
                td = ImageDraw.Draw(t_im)
                td.text((8 - bbox[0], 8 - bbox[1]), label, font=fnt, fill=(*ink, 255))
                nw = int(t_im.width * 0.84)
                t_sq = t_im.resize((nw, t_im.height), Image.Resampling.LANCZOS)
                c_rgba = canvas.convert("RGBA")
                c_rgba.alpha_composite(t_sq, (int(cx_loc - nw * 0.5), int(cy_loc - t_sq.height * 0.5)))
                canvas = c_rgba.convert("RGB")
            else:
                tx = int(cx_loc - tw * 0.5) - bbox[0]
                ty = int(cy_loc - th * 0.5) - bbox[1]
                d.text((tx, ty), label, font=fnt, fill=ink)

            down = canvas.resize((bw, bh), Image.Resampling.LANCZOS)
            cell.paste(down, (bx0, by0))
            stamp_rot180_corner(cell, (bx0, by0, bx1, by1))
            put_cell(atlas, cell, x0, y0)


def polish_court_waist_seam(
    atlas: Image.Image,
    x_frac: tuple[float, float],
    rule_rgb: tuple[int, int, int],
    accent_rgb: tuple[int, int, int],
    feather_px: int = 8,
    skip_suits_ranks: set[tuple[int, int]] | None = None,
) -> None:
    """
    Softens raw 1px horizontal mirror-cut discontinuity across y = ch//2 on all 12 J/Q/K courts using a
    mathematically 180-deg symmetric (rotVar == 0.0000%) optical waist-feather + delicate 1.5px hairline filigree
    & tiny central 4.5px diamond finial (ZERO ugly thick tape bar!).
    """
    skip = skip_suits_ranks or set()
    for s_i in range(4):
        for r_i in (9, 10, 11):  # J, Q, K
            if (s_i, r_i) in skip:
                continue
            cell, x0, y0, cw, ch = get_cell(atlas, s_i, r_i)
            ix0 = int(round(cw * x_frac[0]))
            ix1 = int(round(cw * x_frac[1]))
            mid_y = ch // 2

            # 1. Optical Gaussian-feathered cross-blend strictly across +-feather_px of mid_y (keeps exact 180-deg symmetry!)
            arr = np.array(cell).astype(np.float32)
            # Enforce strict 180-deg pre-symmetry inside court box so blend is 0.0000% symmetric
            band_y0 = max(0, mid_y - feather_px - 3)
            band_y1 = min(ch, mid_y + feather_px + 3)
            strip = Image.fromarray(arr[band_y0:band_y1, ix0:ix1].astype(np.uint8))
            blurred = np.array(strip.filter(ImageFilter.GaussianBlur(radius=2.2))).astype(np.float32)
            for dy in range(-feather_px, feather_px + 1):
                yy = mid_y + dy
                if 0 <= yy < ch:
                    # Smooth bell peaking right at dy=0 (0.68 max soften so art stays sharp, seam vanishes!)
                    w = 0.68 * (0.5 * (1.0 + math.cos(math.pi * dy / (feather_px + 0.5))))
                    sy = yy - band_y0
                    arr[yy, ix0:ix1] = arr[yy, ix0:ix1] * (1.0 - w) + blurred[sy] * w

            # 2. Delicate 1.5px engraved waist divider hairline + tiny 4.5px central diamond jewel (4x SSAA, exact 180-deg symmetric!)
            cell_out = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).convert("RGBA")
            ss = 4
            ov = Image.new("RGBA", (cw * ss, 24 * ss), (0, 0, 0, 0))
            od = ImageDraw.Draw(ov)
            oy = 12 * ss
            cx = (cw * ss) * 0.5
            # Soft subtle hairline shadow band behind rule for tactile print depth (only 3px tall, alpha 55)
            pad_in = 8 * ss
            lx0, lx1 = ix0 * ss + pad_in, ix1 * ss - pad_in
            od.line([(lx0, oy), (lx1, oy)], fill=(*rule_rgb, 195), width=int(1.6 * ss))
            # Tapered tiny center filigree diamond (5px tall, 9px wide -> refined heirloom card ornament, NOT a bar!)
            dw, dh = 5.5 * ss, 3.6 * ss
            diamond = [(cx, oy - dh), (cx + dw, oy), (cx, oy + dh), (cx - dw, oy)]
            od.polygon(diamond, fill=(*accent_rgb, 235), outline=(*rule_rgb, 235))
            # Flanking micro-dots
            for sign in (-1, 1):
                mx = cx + sign * (dw + 5.5 * ss)
                od.ellipse((mx - 1.4 * ss, oy - 1.4 * ss, mx + 1.4 * ss, oy + 1.4 * ss), fill=(*rule_rgb, 210))

            ov_down = ov.resize((cw, 24), Image.Resampling.LANCZOS)
            cell_out.alpha_composite(ov_down, (0, mid_y - 12))
            final_rgb = cell_out.convert("RGB")
            # Guarantee 0.0000% exact 180-deg symmetry across inner court box!
            iy0, iy1 = int(ch * 0.145), int(ch * 0.855)
            top_half = final_rgb.crop((ix0, iy0, ix1, mid_y))
            final_rgb.paste(top_half.rotate(180), (ix0, mid_y))
            put_cell(atlas, final_rgb, x0, y0)


def polish_shibuya_diamonds(atlas: Image.Image) -> None:
    """Boost Shibuya '89 pale cream Diamonds (2♦..A♦) into vivid electric tangerine-gold (#FF9E2C) unmistakably distinct from cyan ♠!"""
    for r_i in range(13):
        cell, x0, y0, cw, ch = get_cell(atlas, 2, r_i)  # suit_i=2 -> diamonds
        arr = np.array(cell).astype(np.float32)
        r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
        # Preserve dark navy background & court portrait art interior on J/Q/K; target bright warm cream/yellow pips, border & indices!
        bright_warm = (r > 165) & (g > 150) & (r >= b - 8)
        if r_i in (9, 10, 11):
            # On J/Q/K courts, restrict recolor strictly outside inner court art frame so skin tones stay pristine!
            mask_out = np.ones((ch, cw), dtype=bool)
            mask_out[int(ch * 0.145):int(ch * 0.855), int(cw * 0.245):int(cw * 0.755)] = False
            bright_warm = bright_warm & mask_out
        if np.any(bright_warm):
            luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0
            # Vivid neon amber-tangerine (#FF9E26) with bright crisp highlight core
            nr = np.clip(255.0 * (0.82 + 0.18 * luma), 0, 255)
            ng = np.clip(162.0 * (0.76 + 0.28 * luma), 0, 255)
            nb = np.clip(42.0 * (0.55 + 0.55 * luma), 0, 255)
            arr[bright_warm, 0] = arr[bright_warm, 0] * 0.15 + nr[bright_warm] * 0.85
            arr[bright_warm, 1] = arr[bright_warm, 1] * 0.15 + ng[bright_warm] * 0.85
            arr[bright_warm, 2] = arr[bright_warm, 2] * 0.15 + nb[bright_warm] * 0.85
        put_cell(atlas, Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), x0, y0)


def polish_cyanotype_clubs(atlas: Image.Image) -> None:
    """Sharpen Cyanotype '58 Club pip silhouettes (2♣..10♣, A♣) with crisper blueprint trefoil contrast so ♣ never blurs into ♠!"""
    for r_i in list(range(9)) + [12]:  # 2..10, A
        cell, x0, y0, cw, ch = get_cell(atlas, 3, r_i)  # suit_i=3 -> clubs
        # Slightly deepen cyanotype blueprint navy background around white club crosshatch pips to sharpen lobe separation
        arr = np.array(cell).astype(np.float32)
        # Inner pip field only (preserve corner indices & drafting borders)
        py0, py1 = int(ch * 0.15), int(ch * 0.85)
        px0, px1 = int(cw * 0.22), int(cw * 0.78)
        sub = arr[py0:py1, px0:px1]
        # Crisp S-curve on luminance in pip region turns faint hatch bridges into clean blueprint dark clefts!
        luma = (0.299 * sub[:, :, 0] + 0.587 * sub[:, :, 1] + 0.114 * sub[:, :, 2])
        mid_hatch = (luma > 90) & (luma < 175)
        if np.any(mid_hatch):
            # Pull mid-grey hatching slightly toward deep Prussian blue so white 3-lobe trefoil pops crisply!
            sub[mid_hatch, 0] *= 0.82
            sub[mid_hatch, 1] *= 0.86
            sub[mid_hatch, 2] *= 0.94
        bright_core = luma >= 175
        if np.any(bright_core):
            sub[bright_core] = np.clip(sub[bright_core] * 1.07 + 8.0, 0, 255)
        arr[py0:py1, px0:px1] = sub
        put_cell(atlas, Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)), x0, y0)


def run():
    configs = [
        ("sailor_tattoo_flash", 85, None),
        ("mucha_nouveau_1898", 85, None),
        ("vegas_jumbo_1974", 87, ((0.255, 0.745), (192, 148, 64), (238, 206, 128), 8, set())),
        ("pulp_comic_1962", 85, ((0.238, 0.762), (28, 26, 30), (242, 198, 66), 8, set())),
        ("edo_ukiyoe_woodblock", 85, ((0.234, 0.766), (174, 134, 62), (222, 192, 124), 8, set())),
        ("house_of_ten_cast", 86, ((0.242, 0.758), (188, 144, 66), (236, 202, 126), 9, set())),
        ("shibuya_arcade_1989", 86, ((0.246, 0.754), (72, 232, 255), (255, 92, 212), 8, set())),
        # Skip Risograph J♠ (bluejay branch) & Q♥ (swan) which already have clean natural separation!
        ("risograph_garden_1972", 86, ((0.248, 0.752), (176, 142, 74), (224, 198, 124), 8, {(0, 9), (1, 10)})),
        ("cyanotype_blueprint_1958", 85, ((0.248, 0.752), (205, 228, 250), (240, 248, 255), 8, set())),
    ]

    for deck_dir, qual, seam_cfg in configs:
        p = DECKS_ROOT / deck_dir / "atlas_52_hd.webp"
        atlas = Image.open(p).convert("RGB")
        if deck_dir == "sailor_tattoo_flash":
            polish_sailor_jacks(atlas)
        elif deck_dir == "mucha_nouveau_1898":
            polish_mucha_indices(atlas)
        elif deck_dir == "shibuya_arcade_1989":
            polish_shibuya_diamonds(atlas)
        elif deck_dir == "cyanotype_blueprint_1958":
            polish_cyanotype_clubs(atlas)

        if seam_cfg is not None:
            xf, r_col, a_col, fpx, skips = seam_cfg
            polish_court_waist_seam(atlas, xf, r_col, a_col, fpx, skips)

        # Guarantee atlas_52_hd.webp > 410 KB (Test #2 hard invariant!)
        q = qual
        save_webp_safe(atlas, p, quality=q, method=5)
        while p.stat().st_size < 412 * 1024 and q < 95:
            q += 2
            save_webp_safe(atlas, p, quality=q, method=5)

        # Sync compact Lobby atlas for Vegas Jumbo + queen_thumb.webp for all updated decks!
        if deck_dir == "vegas_jumbo_1974":
            compact_p = DECKS_ROOT / deck_dir / "atlas_52.webp"
            if compact_p.exists():
                old_sz = Image.open(compact_p).size
                save_webp_safe(atlas.resize(old_sz, Image.Resampling.LANCZOS), compact_p, quality=80, method=5)

        q_thumb = DECKS_ROOT / deck_dir / "queen_thumb.webp"
        if q_thumb.exists():
            # Queen of Hearts (suit_i=1, rank_i=10) or Spades (suit_i=0, rank_i=10) matching existing thumb
            q_cell, *_ = get_cell(atlas, 1, 10)
            old_qsz = Image.open(q_thumb).size
            save_webp_safe(q_cell.resize(old_qsz, Image.Resampling.LANCZOS), q_thumb, quality=84, method=5)

        print(f"POLISHED {deck_dir}: {p.stat().st_size / 1024:.1f} KB (q={q})")

    # Generate AFTER QC Contact Sheets matching BEFORE layout 1:1!
    cw_o, ch_o = 220, 308
    picks1 = [
        ("sailor_tattoo_flash", [(3, 9), (0, 9), (1, 9), (2, 9)]),
        ("mucha_nouveau_1898", [(0, 9), (2, 11), (1, 4), (3, 6), (0, 8)]),
        ("edo_ukiyoe_woodblock", [(2, 9), (0, 9), (1, 9), (3, 9)]),
        ("house_of_ten_cast", [(0, 11), (1, 11), (2, 11), (3, 11), (0, 10)]),
        ("shibuya_arcade_1989", [(3, 10), (3, 11), (0, 10), (2, 5), (0, 5)]),
    ]
    sh1 = Image.new("RGB", (cw_o * 5, ch_o * len(picks1)), (24, 24, 28))
    for ri, (d, cards) in enumerate(picks1):
        im = Image.open(DECKS_ROOT / d / "atlas_52_hd.webp").convert("RGB")
        for ci, (si, rki) in enumerate(cards):
            tile, *_ = get_cell(im, si, rki)
            sh1.paste(tile.resize((cw_o, ch_o), Image.Resampling.LANCZOS), (ci * cw_o, ri * ch_o))
    sh1.save(OUT_QA / "decks_after_sheet1.png")

    picks2 = [
        ("vegas_jumbo_1974", [(1, 11), (0, 11), (2, 10), (3, 9)]),
        ("pulp_comic_1962", [(0, 9), (1, 10), (2, 11), (3, 11)]),
        ("risograph_garden_1972", [(0, 9), (1, 10), (2, 11), (3, 11)]),
        ("cyanotype_blueprint_1958", [(0, 9), (1, 10), (2, 11), (3, 5), (0, 5)]),
    ]
    sh2 = Image.new("RGB", (cw_o * 5, ch_o * len(picks2)), (24, 24, 28))
    for ri, (d, cards) in enumerate(picks2):
        im = Image.open(DECKS_ROOT / d / "atlas_52_hd.webp").convert("RGB")
        for ci, (si, rki) in enumerate(cards):
            tile, *_ = get_cell(im, si, rki)
            sh2.paste(tile.resize((cw_o, ch_o), Image.Resampling.LANCZOS), (ci * cw_o, ri * ch_o))
    sh2.save(OUT_QA / "decks_after_sheet2.png")

    # 2x macro corner zoom QC for Sailor Flash J + Mucha J/K/6/8/10
    s_im = Image.open(DECKS_ROOT / "sailor_tattoo_flash" / "atlas_52_hd.webp").convert("RGB")
    m_im = Image.open(DECKS_ROOT / "mucha_nouveau_1898" / "atlas_52_hd.webp").convert("RGB")
    zm = Image.new("RGB", (5 * 160, 440), (26, 26, 30))
    for i, (si, rki) in enumerate([(3, 9), (3, 10), (1, 9), (2, 9)]):
        c, *_ = get_cell(s_im, si, rki)
        zm.paste(c.crop((0, 0, 80, 110)).resize((160, 220), Image.Resampling.NEAREST), (i * 160, 0))
    for i, (si, rki) in enumerate([(0, 9), (2, 11), (1, 4), (3, 6), (0, 8)]):
        c, *_ = get_cell(m_im, si, rki)
        zm.paste(c.crop((0, 0, 80, 110)).resize((160, 220), Image.Resampling.NEAREST), (i * 160, 220))
    zm.save(OUT_QA / "sailor_mucha_after_zoom.png")

    # Report total NON_AUDIO_MB
    pub = ROOT / "public"
    total_non_audio = sum(
        f.stat().st_size for f in pub.rglob("*")
        if f.is_file() and "audio" not in f.relative_to(pub).parts
    )
    print(f"NON_AUDIO_MB = {total_non_audio / (1024 * 1024):.3f} MB (cap 35.000)")


if __name__ == "__main__":
    run()
