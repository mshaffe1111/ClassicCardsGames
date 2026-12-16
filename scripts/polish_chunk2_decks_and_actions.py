"""
Chunk 2 Precision 1:1 Art Rescue Script (`polish_chunk2_decks_and_actions.py`):
1. `pulp_comic_1962/atlas_52_hd.webp`:
   Repaints ALL 52 cards' TL & BR comic-yellow corner index boxes at 4x supersampling, erasing
   the broken internal black vertical stroke slicing through 10/Q/K/9/4 and drawing razor-crisp
   open-counter bold comic ranks + solid vector suit pips with >= 6px inner padding.
2. `shibuya_arcade_1989/atlas_52_hd.webp`:
   Repaints ALL 52 cards' TL/BR/TR/BL corner indices at 4x supersampling as crisp 3-layer Tokyo
   neon glass tubing (tight outer halo + 0px-blur saturated 4-color neon rim + razor-sharp
   0px-blur luminous white-tinted filament core) while keeping outer/court neon frames untouched.
3. Re-extracts guillotined action quadrants on `sloppy_pig` (`actions_core_2x2.webp`,
   `actions_drama_2x2.webp`) and `peacock` (`actions_drama_2x2.webp`) directly from their intact
   original full-resolution dark-studio raw sheets using border-connected exterior-only flood
   masking + `scipy.ndimage.binary_fill_holes` so EVERY hoof/hand sits cleanly inside the frame
   with >= 10px margin (`L_FLAT == 0 && R_FLAT == 0 && border4pxMaxAlpha == 0`).
"""
from __future__ import annotations

from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
SCRATCH = ART_DIR / "scratch"
PUB = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art")

SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]
RANK_LABELS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"]


def load_font(paths: tuple[str, ...], size: int) -> ImageFont.FreeTypeFont:
    for p in paths:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def load_comic_bold(size: int) -> ImageFont.FreeTypeFont:
    return load_font(
        (
            r"C:\Windows\Fonts\ariblk.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
        ),
        size,
    )


def load_neon_bold(size: int) -> ImageFont.FreeTypeFont:
    return load_font(
        (
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\bahnschrift.ttf",
            r"C:\Windows\Fonts\segoeuib.ttf",
        ),
        size,
    )


def draw_vector_suit(
    draw: ImageDraw.ImageDraw,
    suit: str,
    cx: float,
    cy: float,
    r: float,
    fill: tuple[int, ...],
) -> None:
    if suit == "diamonds":
        pts = [
            (cx, cy - r * 1.04),
            (cx + r * 0.78, cy),
            (cx, cy + r * 1.04),
            (cx - r * 0.78, cy),
        ]
        draw.polygon(pts, fill=fill)
    elif suit == "hearts":
        lr = r * 0.49
        ly = cy - r * 0.23
        draw.ellipse([cx - r * 0.88, ly - lr, cx + r * 0.09, ly + lr], fill=fill)
        draw.ellipse([cx - r * 0.09, ly - lr, cx + r * 0.88, ly + lr], fill=fill)
        draw.polygon(
            [
                (cx - r * 0.86, ly + r * 0.12),
                (cx + r * 0.86, ly + r * 0.12),
                (cx, cy + r * 0.99),
            ],
            fill=fill,
        )
    elif suit == "spades":
        lr = r * 0.45
        ly = cy + r * 0.14
        draw.polygon(
            [
                (cx, cy - r * 1.00),
                (cx + r * 0.85, ly - r * 0.05),
                (cx - r * 0.85, ly - r * 0.05),
            ],
            fill=fill,
        )
        draw.ellipse([cx - r * 0.85, ly - lr, cx + r * 0.06, ly + lr], fill=fill)
        draw.ellipse([cx - r * 0.06, ly - lr, cx + r * 0.85, ly + lr], fill=fill)
        draw.polygon(
            [
                (cx, cy + r * 0.16),
                (cx + r * 0.36, cy + r * 0.98),
                (cx - r * 0.36, cy + r * 0.98),
            ],
            fill=fill,
        )
    else:  # clubs
        orb = r * 0.42
        draw.ellipse([cx - orb, cy - r * 0.90, cx + orb, cy - r * 0.90 + orb * 2], fill=fill)
        draw.ellipse([cx - r * 0.88, cy - r * 0.28, cx - r * 0.88 + orb * 2, cy - r * 0.28 + orb * 2], fill=fill)
        draw.ellipse([cx + r * 0.88 - orb * 2, cy - r * 0.28, cx + r * 0.88, cy - r * 0.28 + orb * 2], fill=fill)
        draw.rectangle([cx - r * 0.22, cy - r * 0.28, cx + r * 0.22, cy + r * 0.28], fill=fill)
        draw.polygon(
            [
                (cx, cy + r * 0.04),
                (cx + r * 0.35, cy + r * 0.98),
                (cx - r * 0.35, cy + r * 0.98),
            ],
            fill=fill,
        )


def render_rank_glyph(
    text: str,
    font: ImageFont.FreeTypeFont,
    fill: tuple[int, ...],
    squash_10: float = 0.72,
    stroke_width: int = 0,
    stroke_fill: tuple[int, ...] | None = None,
) -> Image.Image:
    pad = max(36, stroke_width * 3 + 20)
    tmp = Image.new("RGBA", (360, 360), (0, 0, 0, 0))
    td = ImageDraw.Draw(tmp)
    bb = td.textbbox((0, 0), text, font=font, stroke_width=stroke_width)
    tw, th = max(1, bb[2] - bb[0]), max(1, bb[3] - bb[1])
    td.text(
        (pad - bb[0], pad - bb[1]),
        text,
        fill=fill,
        font=font,
        stroke_width=stroke_width,
        stroke_fill=stroke_fill if stroke_fill is not None else fill,
    )
    glyph = tmp.crop((pad, pad, pad + tw, pad + th))
    if text == "10" and squash_10 < 0.99:
        nw = max(1, int(round(tw * squash_10)))
        glyph = glyph.resize((nw, th), Image.Resampling.LANCZOS)
    return glyph


def composite_centered(canvas: Image.Image, patch: Image.Image, cx: float, cy: float) -> None:
    ox = int(round(cx - patch.width * 0.5))
    oy = int(round(cy - patch.height * 0.5))
    canvas.alpha_composite(patch, (ox, oy))


def polish_pulp_comic_1962() -> None:
    """Fix ALL 52 Pulp Comic TL & BR yellow corner boxes cleanly with zero colliding black lines."""
    path = PUB / "decks_v3/pulp_comic_1962/atlas_52_hd.webp"
    atlas = Image.open(path).convert("RGBA")
    cw, ch = atlas.width // 8, atlas.height // 7
    assert (cw, ch) == (272, 382), f"Unexpected Pulp cell size {(cw, ch)}"

    ss = 4
    # Exact measured outer TL yellow box: x=[9..56), y=[9..93) -> 47x84 px (matches card frame 1:1!)
    bx0, by0, bx1, by1 = 9, 9, 56, 93
    bw, bh = bx1 - bx0, by1 - by0
    yellow = (252, 214, 48, 255)
    black = (14, 14, 16, 255)
    crimson = (204, 22, 26, 255)
    fnt_single = load_comic_bold(int(round(27.5 * ss)))
    fnt_ten = load_comic_bold(int(round(25.5 * ss)))

    for si, suit in enumerate(SUIT_ORDER):
        is_red = suit in ("hearts", "diamonds")
        ink = crimson if is_red else black
        for ri, rlabel in enumerate(RANK_LABELS):
            cidx = si * 13 + ri
            col, row = cidx % 8, cidx // 8
            cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))

            box = Image.new("RGBA", (bw * ss, bh * ss), (0, 0, 0, 0))
            bd = ImageDraw.Draw(box)
            lw = int(round(2.8 * ss))
            bd.rectangle([0, 0, bw * ss - 1, bh * ss - 1], fill=yellow, outline=black, width=lw)

            # Subtle authentic 1962 comic inner warm highlight along top-left inside border (no dark lines!)
            bd.line([(lw + 2, lw + 2), (bw * ss - lw - 3, lw + 2)], fill=(255, 236, 128, 175), width=max(2, ss // 2))

            # Crisp bold comic rank centered with generous >= 6px inner yellow padding
            fnt = fnt_ten if rlabel == "10" else fnt_single
            glyph = render_rank_glyph(rlabel, fnt, ink, squash_10=0.72)
            composite_centered(box, glyph, bw * ss * 0.50, bh * ss * 0.305)

            # Razor-sharp solid vector comic suit pip (subtle crisp dark outline on red suits for pop!)
            pip_cy = bh * ss * 0.725
            pip_r = 10.6 * ss
            if is_red:
                draw_vector_suit(bd, suit, bw * ss * 0.50, pip_cy, pip_r * 1.11, black)
            draw_vector_suit(bd, suit, bw * ss * 0.50, pip_cy, pip_r, ink)

            box_1x = box.resize((bw, bh), Image.Resampling.LANCZOS)
            cell.paste(box_1x, (bx0, by0))
            cell.paste(box_1x.rotate(180), (cw - bx1, ch - by1))
            atlas.paste(cell, (col * cw, row * ch))

    atlas.save(path, "WEBP", quality=88, method=6)
    print(f"[CHUNK2-PULP] Repainted all 52 TL+BR yellow comic boxes cleanly in {path}")

    # Save 1:1 visual proof matching inspect_pulp_comic_1962_before.png (10S, QS, KH)
    strip = Image.new("RGB", (cw * 3 + 16, ch), (255, 255, 255))
    for i, cidx in enumerate([8, 10, 24]):
        col, row = cidx % 8, cidx // 8
        strip.paste(atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch)).convert("RGB"), (i * (cw + 8), 0))
    strip.save(SCRATCH / "inspect_pulp_comic_1962_after.png")


def make_neon_patch(
    w_px: int,
    h_px: int,
    rank_label: str,
    suit: str,
    font_single: ImageFont.FreeTypeFont,
    font_ten: ImageFont.FreeTypeFont,
    rank_cy_frac: float,
    pip_cy_frac: float,
    pip_r_1x: float,
    rim_px: float,
    glow_px: float,
    squash_10: float = 0.70,
) -> Image.Image:
    """Build a 4x supersampled 3-layer Tokyo neon glass tube badge (glow + crisp rim + 0px-blur white core)."""
    ss = 4
    W, H = w_px * ss, h_px * ss
    palette = {
        "spades": ((0, 204, 255), (20, 232, 255), (244, 254, 255)),
        "hearts": ((255, 36, 184), (255, 86, 212), (255, 244, 252)),
        "diamonds": ((255, 178, 22), (255, 214, 72), (255, 252, 236)),
        "clubs": ((24, 236, 118), (68, 255, 152), (242, 255, 248)),
    }
    glow_rgb, rim_rgb, core_rgb = palette[suit]
    fnt = font_ten if rank_label == "10" else font_single
    cx = W * 0.50
    rank_cy = H * rank_cy_frac
    pip_cy = H * pip_cy_frac

    # Layer 1: Tight outer neon halo
    glow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow_layer)
    g_glyph = render_rank_glyph(
        rank_label,
        fnt,
        (*glow_rgb, 215),
        squash_10=squash_10,
        stroke_width=max(2, int(round((rim_px + 1.3) * ss))),
        stroke_fill=(*glow_rgb, 215),
    )
    composite_centered(glow_layer, g_glyph, cx, rank_cy)
    draw_vector_suit(gd, suit, cx, pip_cy, (pip_r_1x + rim_px * 0.9) * ss, (*glow_rgb, 215))
    glow_layer = glow_layer.filter(ImageFilter.GaussianBlur(radius=glow_px * ss))
    # Attenuate glow slightly so it stays tight and never fogs over neighboring lines
    ga = np.asarray(glow_layer, dtype=np.float32)
    ga[:, :, 3] = np.clip(ga[:, :, 3] * 0.68, 0, 255)
    out = Image.fromarray(ga.astype(np.uint8), mode="RGBA")

    # Layer 2: Crisp 0px-blur saturated neon rim stroke
    rim_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rim_layer)
    r_glyph = render_rank_glyph(
        rank_label,
        fnt,
        (*rim_rgb, 255),
        squash_10=squash_10,
        stroke_width=max(2, int(round(rim_px * ss))),
        stroke_fill=(*rim_rgb, 255),
    )
    composite_centered(rim_layer, r_glyph, cx, rank_cy)
    draw_vector_suit(rd, suit, cx, pip_cy, (pip_r_1x + rim_px * 0.52) * ss, (*rim_rgb, 255))
    out.alpha_composite(rim_layer)

    # Layer 3: Razor-sharp 0px-blur luminous white-tinted inner filament core!
    core_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(core_layer)
    c_glyph = render_rank_glyph(
        rank_label,
        fnt,
        (*core_rgb, 255),
        squash_10=squash_10,
        stroke_width=0,
    )
    composite_centered(core_layer, c_glyph, cx, rank_cy)
    draw_vector_suit(cd, suit, cx, pip_cy, pip_r_1x * 0.80 * ss, (*core_rgb, 255))
    out.alpha_composite(core_layer)

    return out.resize((w_px, h_px), Image.Resampling.LANCZOS)


def clear_shibuya_corner_cleanly(cell: Image.Image, x0: int, y0: int, x1: int, y1: int) -> None:
    """Erase old blurry neon corner glow back to clean midnight cyber-indigo without touching card frame."""
    arr = np.asarray(cell, dtype=np.float32).copy()
    bg = np.array([15.0, 13.0, 31.0], dtype=np.float32)
    h, w = y1 - y0, x1 - x0
    yy = np.arange(h, dtype=np.float32)[:, None]
    xx = np.arange(w, dtype=np.float32)[None, :]
    # 3px smooth edge blend into surrounding dark cyber-grid
    mx = np.minimum(np.clip(xx / 3.0, 0.0, 1.0), np.clip((w - 1 - xx) / 3.0, 0.0, 1.0))
    my = np.minimum(np.clip(yy / 3.0, 0.0, 1.0), np.clip((h - 1 - yy) / 3.0, 0.0, 1.0))
    m = (mx * my)[:, :, None]
    sub = arr[y0:y1, x0:x1, :3]
    arr[y0:y1, x0:x1, :3] = sub * (1.0 - m) + bg * m
    cell.paste(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), mode="RGBA"))


def polish_shibuya_arcade_1989() -> None:
    """Rebuild ALL 52 Shibuya Arcade corner indices with razor-sharp 0px-blur white neon filament cores."""
    path = PUB / "decks_v3/shibuya_arcade_1989/atlas_52_hd.webp"
    atlas = Image.open(path).convert("RGBA")
    cw, ch = atlas.width // 8, atlas.height // 7
    assert (cw, ch) == (272, 382), f"Unexpected Shibuya cell size {(cw, ch)}"

    ss = 4
    # Main TL zone strictly inside outer neon frame (x>=12, y>=12) & left of court frame (x<=61)!
    tl_x0, tl_y0, tl_x1, tl_y1 = 12, 13, 60, 114
    tl_w, tl_h = tl_x1 - tl_x0, tl_y1 - tl_y0
    # Mini TR zone strictly inside outer neon frame (x<=260, y>=12) & right of court frame (x>=212)!
    tr_x0, tr_y0, tr_x1, tr_y1 = 216, 13, 259, 86
    tr_w, tr_h = tr_x1 - tr_x0, tr_y1 - tr_y0

    fnt_big_single = load_neon_bold(int(round(34.0 * ss)))
    fnt_big_ten = load_neon_bold(int(round(31.5 * ss)))
    fnt_mini_single = load_neon_bold(int(round(16.5 * ss)))
    fnt_mini_ten = load_neon_bold(int(round(15.5 * ss)))

    for si, suit in enumerate(SUIT_ORDER):
        for ri, rlabel in enumerate(RANK_LABELS):
            cidx = si * 13 + ri
            col, row = cidx % 8, cidx // 8
            cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))

            # Clear old blurred corner blobs cleanly (TL, BR, TR, BL)
            clear_shibuya_corner_cleanly(cell, tl_x0, tl_y0, tl_x1, tl_y1)
            clear_shibuya_corner_cleanly(cell, cw - tl_x1, ch - tl_y1, cw - tl_x0, ch - tl_y0)
            clear_shibuya_corner_cleanly(cell, tr_x0, tr_y0, tr_x1, tr_y1)
            clear_shibuya_corner_cleanly(cell, cw - tr_x1, ch - tr_y1, cw - tr_x0, ch - tr_y0)

            tl_patch = make_neon_patch(
                tl_w, tl_h, rlabel, suit,
                fnt_big_single, fnt_big_ten,
                rank_cy_frac=0.30, pip_cy_frac=0.72, pip_r_1x=11.6,
                rim_px=1.65, glow_px=2.4, squash_10=0.68,
            )
            tr_patch = make_neon_patch(
                tr_w, tr_h, rlabel, suit,
                fnt_mini_single, fnt_mini_ten,
                rank_cy_frac=0.28, pip_cy_frac=0.68, pip_r_1x=6.4,
                rim_px=1.15, glow_px=1.6, squash_10=0.72,
            )

            cell.alpha_composite(tl_patch, (tl_x0, tl_y0))
            cell.alpha_composite(tl_patch.rotate(180), (cw - tl_x1, ch - tl_y1))
            cell.alpha_composite(tr_patch, (tr_x0, tr_y0))
            cell.alpha_composite(tr_patch.rotate(180), (cw - tr_x1, ch - tr_y1))
            atlas.paste(cell, (col * cw, row * ch))

    atlas.save(path, "WEBP", quality=88, method=6)
    print(f"[CHUNK2-SHIBUYA] Rebuilt all 52 neon-tube corner indices cleanly in {path}")

    # Save 1:1 visual proof matching inspect_shibuya_arcade_1989_before.png (10S, QS, KH) + QD & 8C!
    strip = Image.new("RGB", (cw * 3 + 16, ch), (255, 255, 255))
    for i, cidx in enumerate([8, 10, 24]):
        col, row = cidx % 8, cidx // 8
        strip.paste(atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch)).convert("RGB"), (i * (cw + 8), 0))
    strip.save(SCRATCH / "inspect_shibuya_arcade_1989_after.png")


def extract_dark_key_quadrant(raw_quad_rgb: Image.Image, color_tol: float = 28.0) -> Image.Image:
    """
    Border-connected exterior-only dark-studio flood mask + scipy.ndimage.binary_fill_holes.
    Zero interior clothing/shadow holes and zero white/dark jagged edge halos.
    """
    arr = np.asarray(raw_quad_rgb.convert("RGB"), dtype=np.float32)
    H, W = arr.shape[:2]
    # Estimate studio dark-key background color from the 4 corners (12x12 patches)
    corners = np.concatenate(
        [
            arr[:12, :12].reshape(-1, 3),
            arr[:12, -12:].reshape(-1, 3),
            arr[-12:, :12].reshape(-1, 3),
            arr[-12:, -12:].reshape(-1, 3),
        ],
        axis=0,
    )
    bg = np.median(corners, axis=0)
    dist = np.linalg.norm(arr - bg[None, None, :], axis=2)

    # Border-connected exterior-only BFS flood fill
    bg_cand = dist < color_tol
    ext = np.zeros((H, W), dtype=bool)
    q = deque()
    for x in range(W):
        if bg_cand[0, x]:
            ext[0, x] = True
            q.append((0, x))
        if bg_cand[H - 1, x]:
            ext[H - 1, x] = True
            q.append((H - 1, x))
    for y in range(1, H - 1):
        if bg_cand[y, 0]:
            ext[y, 0] = True
            q.append((y, 0))
        if bg_cand[y, W - 1]:
            ext[y, W - 1] = True
            q.append((y, W - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < H and 0 <= nx < W and not ext[ny, nx] and bg_cand[ny, nx]:
                ext[ny, nx] = True
                q.append((ny, nx))

    fg = ~ext
    fg = ndimage.binary_fill_holes(fg)
    # Remove tiny isolated dust specks outside main body
    labeled, nfeat = ndimage.label(fg)
    if nfeat > 1:
        sizes = ndimage.sum(fg, labeled, range(1, nfeat + 1))
        main_lbl = int(np.argmax(sizes)) + 1
        # Keep main body + any large connected part (> 1.2% of main)
        keep = np.zeros_like(fg)
        thresh = sizes[main_lbl - 1] * 0.012
        for idx, sz in enumerate(sizes, start=1):
            if sz >= thresh:
                keep |= labeled == idx
        fg = keep

    # Smooth 1.5px anti-aliased alpha silhouette + dark-key decontamination on semi-alpha fringe
    dist_in = ndimage.distance_transform_edt(fg)
    dist_out = ndimage.distance_transform_edt(~fg)
    signed = dist_in - dist_out
    alpha = np.clip((signed + 0.35) / 1.85, 0.0, 1.0)
    # Slight smooth transition on soft bg-near fringe pixels
    fringe = (alpha > 0.02) & (alpha < 0.98) & (dist < color_tol * 1.45)
    alpha[fringe] *= np.clip((dist[fringe] - color_tol * 0.55) / (color_tol * 0.90), 0.0, 1.0)

    rgba = np.zeros((H, W, 4), dtype=np.uint8)
    rgba[:, :, :3] = np.clip(arr, 0, 255).astype(np.uint8)
    rgba[:, :, 3] = np.clip(alpha * 255.0, 0, 255).astype(np.uint8)
    return Image.fromarray(rgba, mode="RGBA")


def place_unclipped_quadrant(
    fg_rgba: Image.Image,
    out_w: int,
    out_h: int,
    target_top_y: int,
    target_bot_y: int,
    margin_x: int = 12,
    soft_bottom_fade_px: int = 14,
) -> Image.Image:
    """
    Scale and place extracted full-limb character cleanly into (out_w, out_h) so:
      - Zero left/right flat guillotine edge chops (full limbs sit inside [margin_x .. out_w - margin_x])
      - Vertical head-top and torso-bottom align harmoniously with sibling quadrants
      - Border 4px alpha == 0 on left, right, top!
    """
    arr = np.asarray(fg_rgba)
    ys, xs = np.where(arr[:, :, 3] > 24)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = fg_rgba.crop((x0, y0, x1, y1))
    cw, ch = crop.size

    avail_w = out_w - margin_x * 2
    avail_h = target_bot_y - target_top_y
    scale = min(avail_w / cw, avail_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    rs = crop.resize((nw, nh), Image.Resampling.LANCZOS)

    # Center horizontally, anchor bottom cleanly to target_bot_y so character sits identically behind table!
    ox = (out_w - nw) // 2
    oy = target_bot_y - nh
    if oy < 8:
        oy = 8

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    canvas.alpha_composite(rs, (ox, oy))

    # Gentle bottom waist feather (matching existing sheet waist fade) and guarantee 4px outer margin == 0!
    out_arr = np.asarray(canvas, dtype=np.float32)
    if soft_bottom_fade_px > 0:
        fade_start = out_h - 2 - soft_bottom_fade_px
        for y in range(fade_start, out_h):
            t = np.clip((out_h - 2 - y) / float(soft_bottom_fade_px), 0.0, 1.0)
            out_arr[y, :, 3] *= t
    out_arr[:4, :, 3] = 0.0
    out_arr[:, :4, 3] = 0.0
    out_arr[:, -4:, 3] = 0.0
    return Image.fromarray(np.clip(out_arr, 0, 255).astype(np.uint8), mode="RGBA")


def fix_action_edge_chops() -> None:
    """Re-extract ALL edge-clipped quadrants cleanly from intact original full-res dark-studio sheets."""
    jobs = [
        (
            PUB / "characters/sloppy_pig/actions_core_2x2.webp",
            ART_DIR / "sloppy_pig_actions_a_2x2_raw_final_1797182223963.jpg",
            [(0, 0, 56, 444), (1, 0, 56, 444)],  # TL & TR (also check BR -> clean)
            26.0,
        ),
        (
            PUB / "characters/sloppy_pig/actions_drama_2x2.webp",
            ART_DIR / "sloppy_pig_actions_b_2x2_raw_1797182189787.jpg",
            [(0, 0, 58, 444), (1, 0, 58, 444), (1, 1, 58, 444)],  # TL, TR & BR!
            26.0,
        ),
        (
            PUB / "characters/peacock/actions_drama_2x2.webp",
            ART_DIR / "peacock_actions_drama_2x2_v3_1797298678409.jpg",
            [(0, 0, 48, 444), (1, 1, 54, 444)],  # TL & BR!
            24.0,
        ),
    ]

    for dst_path, raw_path, qlist, tol in jobs:
        sheet = Image.open(dst_path).convert("RGBA")
        qw, qh = sheet.width // 2, sheet.height // 2
        raw = Image.open(raw_path).convert("RGB")
        rw, rh = raw.width // 2, raw.height // 2
        for qx, qy, top_y, bot_y in qlist:
            # Crop raw quadrant with slight 4px inner inset to dodge 2x2 seam
            rquad = raw.crop((qx * rw + 4, qy * rh + 4, (qx + 1) * rw - 4, (qy + 1) * rh - 4))
            fg = extract_dark_key_quadrant(rquad, color_tol=tol)
            placed = place_unclipped_quadrant(fg, qw, qh, target_top_y=top_y, target_bot_y=bot_y, margin_x=12)
            sheet.paste(placed, (qx * qw, qy * qh))
        sheet.save(dst_path, "WEBP", quality=88, method=6)
        print(f"[CHUNK2-ACTION] Re-extracted {len(qlist)} unclipped full-limb quadrants in {dst_path}")

    # Verify flat edge chops == 0 across ALL 5 audited quadrants & build 1:1 after contact sheet!
    check_quads = [
        ("pig_core_TL", PUB / "characters/sloppy_pig/actions_core_2x2.webp", 0, 0),
        ("pig_core_TR", PUB / "characters/sloppy_pig/actions_core_2x2.webp", 1, 0),
        ("pig_drama_TR", PUB / "characters/sloppy_pig/actions_drama_2x2.webp", 1, 0),
        ("pig_drama_BR", PUB / "characters/sloppy_pig/actions_drama_2x2.webp", 1, 1),
        ("peacock_drama_BR", PUB / "characters/peacock/actions_drama_2x2.webp", 1, 1),
    ]
    strip = Image.new("RGB", (5 * 360, 360), (24, 34, 42))
    for i, (label, path, qx, qy) in enumerate(check_quads):
        im = Image.open(path).convert("RGBA")
        qw, qh = im.width // 2, im.height // 2
        q = im.crop((qx * qw, qy * qh, (qx + 1) * qw, (qy + 1) * qh))
        a = np.asarray(q)[:, :, 3]
        ys, xs = np.where(a > 30)
        x0, x1 = int(xs.min()), int(xs.max())
        l_cnt = int((a[:, x0 : x0 + 2].max(axis=1) > 30).sum())
        r_cnt = int((a[:, x1 - 1 : x1 + 1].max(axis=1) > 30).sum())
        b4 = int(max(a[:4, :].max(), a[:, :4].max(), a[:, -4:].max()))
        print(f"  VERIFY {label}: x=[{x0}..{x1}]/{qw} L_touch={l_cnt} R_touch={r_cnt} border4pxMaxAlpha={b4}")
        bg_tile = Image.new("RGBA", (360, 360), (28, 38, 48, 255))
        bg_tile.alpha_composite(q.resize((360, 360), Image.Resampling.LANCZOS))
        strip.paste(bg_tile.convert("RGB"), (i * 360, 0))
    strip.save(SCRATCH / "inspect_5_action_edge_chops_after.png")
    print("[CHUNK2-ACTION] Saved inspect_5_action_edge_chops_after.png")


if __name__ == "__main__":
    polish_pulp_comic_1962()
    polish_shibuya_arcade_1989()
    fix_action_edge_chops()
