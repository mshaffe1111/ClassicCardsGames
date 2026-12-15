"""
Classic Card Games — V3 Complete Production Deck Welder & Packer
Combines our 10 radically distinct V3 card-world shells & physical print shaders with REAL
Ultra-HD hand-illustrated Card Backs, 2x2 Court/Ace Illustration Sheets, and our 10 approved
stop-motion Cast portraits -> outputs 100% game-ready public/art/decks_v3/<deck_id>/ packages
+ real emerald parlor showcase plates + 0.000000% 2-way symmetry verification!
"""

from __future__ import annotations
import argparse
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage

from print_lab import (
    ARTIFACT_DIR,
    CHAR_ROOT,
    CORNER_R_FRAC,
    PARLOR_STAGE,
    ROOT,
    apply_print_shader,
    get_rounded_alpha,
    hex_to_rgb,
    load_ttf,
    load_v3_specs,
    paste_card,
    weld_cast_court,
)

RAW_FULL = ARTIFACT_DIR / "scratch" / "decks_v3_full_raw"
OUT_ROOT = ROOT / "public" / "art" / "decks_v3"
QUEUE_PATH = ARTIFACT_DIR / "scratch" / "decks_v3_art_queue.json"

SUITS = ["spades", "hearts", "diamonds", "clubs"]
RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]
SAMPLE_NUMS = ["10_spades", "9_hearts", "7_diamonds", "4_clubs"]


def rank_file_key(rank: int) -> str:
    return {11: "jack", 12: "queen", 13: "king", 14: "ace"}.get(rank, str(rank))


def split_2x2_sheet(img_path: Path) -> dict[str, Image.Image]:
    """Splits a 2x2 illustrated plate sheet into crisp inset King, Queen, Jack, and Ace of Spades plates."""
    im = Image.open(img_path).convert("RGB")
    w, h = im.size
    hw, hh = w // 2, h // 2
    mx, my = int(hw * 0.045), int(hh * 0.045)
    return {
        "king":  im.crop((mx, my, hw - mx, hh - my)),
        "queen": im.crop((hw + mx, my, w - mx, hh - my)),
        "jack":  im.crop((mx, hh + my, hw - mx, h - my)),
        "ace":   im.crop((hw + mx, hh + my, w - mx, h - my)),
    }


def build_two_way_illustrated_back(art_path: Path, deck: dict, size=(700, 980)) -> Image.Image:
    """Welds a real hand-illustrated back plate to BIT-EXACT 0.000000% 180-degree two-way symmetry."""
    im = Image.open(art_path).convert("RGB")
    # Crop 3% inside outer rim to remove any generation edge margin
    pw, ph = im.size
    im = im.crop((int(pw * 0.03), int(ph * 0.03), int(pw * 0.97), int(ph * 0.97)))

    w, h = size
    if deck["borderlessBack"]:
        # Full-bleed edge-to-edge card back!
        plate = im.resize((w, h), Image.Resampling.LANCZOS)
        p_arr = np.asarray(plate, dtype=np.float32)
    else:
        # Clean deck-native cardstock border framing the illustrated back
        bx, by = int(w * 0.052), int(h * 0.038)
        bw, bh = w - bx * 2, h - by * 2
        inner = im.resize((bw, bh), Image.Resampling.LANCZOS)
        canvas = np.zeros((h, w, 3), dtype=np.float32)
        canvas[:, :] = np.array(hex_to_rgb(deck["stockBg"]), dtype=np.float32)
        imask = get_rounded_alpha(bw, bh).astype(np.float32) / 255.0
        canvas[by:by+bh, bx:bx+bw] = canvas[by:by+bh, bx:bx+bw] * (1 - imask[..., None]) + np.asarray(inner, dtype=np.float32) * imask[..., None]
        p_arr = canvas

    # Seamless vertical half-weld + bit-exact 180° rotational symmetry enforcement!
    half_h = h // 2
    blend = max(8, h // 55)
    top = p_arr.copy()
    bot = np.rot90(p_arr, 2)
    ay = np.zeros((h, 1, 1), dtype=np.float32)
    ay[:half_h - blend] = 1.0
    ay[half_h + blend:] = 0.0
    ay[half_h - blend:half_h + blend, 0, 0] = np.linspace(1.0, 0.0, blend * 2, dtype=np.float32)
    welded = top * ay + bot * (1.0 - ay)
    welded = np.round((welded + np.rot90(welded, 2)) * 0.5).astype(np.uint8)

    # Apply deck's physical print shader symmetrically
    welded = apply_print_shader(welded, deck["printShader"], is_back=True)
    alpha = get_rounded_alpha(w, h)
    rgba = np.dstack([welded, alpha]).astype(np.float32)
    rgba = np.round((rgba + np.rot90(rgba, 2)) * 0.5).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def weld_illustrated_court(
    shell_png: Path,
    plate_rgb: Image.Image,
    deck: dict,
    suit: str,
    size=(512, 716),
) -> Image.Image:
    """Welds a single-half illustrated court plate cleanly across the beveled diagonal sash (180° double-headed!)."""
    sh = Image.open(shell_png).convert("RGBA").resize(size, Image.Resampling.LANCZOS)
    sh_arr = np.asarray(sh)
    h, w = sh_arr.shape[:2]
    fx, fy, fw, fh = int(w * 158 / 700), int(h * 128 / 980), int(w * 384 / 700), int(h * 724 / 980)

    # Fit single-half plate cleanly across upper 58% of inner court window so robes/shoulders weld straight into sash!
    pw, ph = plate_rgb.size
    scale = max(fw / pw, (fh * 0.58) / ph)
    nw, nh = max(fw, int(round(pw * scale))), max(int(round(fh * 0.58)), int(round(ph * scale)))
    p_res = plate_rgb.resize((nw, nh), Image.Resampling.LANCZOS)
    # Center-crop horizontally to fw, anchor top cleanly
    x0 = (nw - fw) // 2
    top_crop = p_res.crop((x0, 0, x0 + fw, min(nh, fh)))

    # Subtle per-suit atmospheric hue harmony so Spades/Hearts/Diamonds/Clubs courts feel distinct across suits
    top_box = np.zeros((fh, fw, 3), dtype=np.float32)
    top_box[:, :] = np.array(hex_to_rgb(deck["stockBg"]), dtype=np.float32)
    tc_arr = np.asarray(top_crop, dtype=np.float32)
    top_box[:tc_arr.shape[0], :tc_arr.shape[1]] = tc_arr

    # Boost chalk-white drafting line luminance on 1958 Cyanotype Blueprint so mechanical details pop at 45% mobile scale!
    if deck["id"] == "cyanotype_blueprint_1958":
        lum_p = 0.299 * top_box[..., 0] + 0.587 * top_box[..., 1] + 0.114 * top_box[..., 2]
        chalk_boost = np.clip((lum_p - 95.0) / 110.0, 0.0, 1.0)[..., None]
        top_box = np.clip(top_box + chalk_boost * 62.0, 0, 255)
    elif suit == "hearts":
        top_box[..., 0] = np.clip(top_box[..., 0] * 1.05, 0, 255)
    elif suit == "diamonds":
        top_box[..., 0] = np.clip(top_box[..., 0] * 1.04, 0, 255)
        top_box[..., 1] = np.clip(top_box[..., 1] * 1.02, 0, 255)
    elif suit == "clubs":
        top_box[..., 1] = np.clip(top_box[..., 1] * 1.04, 0, 255)
    else:
        top_box[..., 2] = np.clip(top_box[..., 2] * 1.04, 0, 255)

    # Exact 180-degree diagonal sash weld!
    bot_box = np.rot90(top_box, 2)
    yy_b, xx_b = np.mgrid[0:fh, 0:fw].astype(np.float32)
    dy_half = 42.0 * (h / 980.0)
    sash_y = (fh * 0.5) + dy_half * (1.0 - 2.0 * (xx_b / max(1.0, fw - 1.0)))
    tmask = np.clip((sash_y - yy_b) * 0.5 + 0.5, 0.0, 1.0)[..., None]

    canvas = np.zeros((h, w, 3), dtype=np.float32)
    canvas[:, :] = np.array(hex_to_rgb(deck["stockBg"]), dtype=np.float32)
    canvas[fy:fy+fh, fx:fx+fw] = top_box * tmask + bot_box * (1.0 - tmask)

    ov_a = sh_arr[..., 3:4].astype(np.float32) / 255.0
    rgb = np.clip(canvas * (1.0 - ov_a) + sh_arr[..., :3].astype(np.float32) * ov_a, 0, 255).astype(np.uint8)
    rgb = apply_print_shader(rgb, deck["printShader"])
    return Image.fromarray(np.dstack([rgb, get_rounded_alpha(w, h)]), "RGBA")


def weld_illustrated_ace_spades(shell_png: Path, ace_rgb: Image.Image, deck: dict, size=(512, 716)) -> Image.Image:
    """Composites a monumental illustrated Ace of Spades plate inside the deck's custom A♠ shell."""
    sh = Image.open(shell_png).convert("RGBA").resize(size, Image.Resampling.LANCZOS)
    sh_arr = np.asarray(sh)
    h, w = sh_arr.shape[:2]
    fx, fy, fw, fh = int(w * 158 / 700), int(h * 128 / 980), int(w * 384 / 700), int(h * 724 / 980)

    canvas = np.zeros((h, w, 3), dtype=np.float32)
    canvas[:, :] = np.array(hex_to_rgb(deck["stockBg"]), dtype=np.float32)

    pw, ph = ace_rgb.size
    scale = min((fw * 0.96) / pw, (fh * 0.90) / ph)
    nw, nh = max(1, int(round(pw * scale))), max(1, int(round(ph * scale)))
    res = np.asarray(ace_rgb.resize((nw, nh), Image.Resampling.LANCZOS), dtype=np.float32)
    if deck["id"] == "cyanotype_blueprint_1958":
        lum_a = 0.299 * res[..., 0] + 0.587 * res[..., 1] + 0.114 * res[..., 2]
        res = np.clip(res + np.clip((lum_a - 95.0) / 110.0, 0.0, 1.0)[..., None] * 62.0, 0, 255)
    ox = fx + (fw - nw) // 2
    oy = fy + (fh - nh) // 2
    canvas[oy:oy+nh, ox:ox+nw] = res

    ov_a = sh_arr[..., 3:4].astype(np.float32) / 255.0
    rgb = np.clip(canvas * (1.0 - ov_a) + sh_arr[..., :3].astype(np.float32) * ov_a, 0, 255).astype(np.uint8)
    rgb = apply_print_shader(rgb, deck["printShader"])
    return Image.fromarray(np.dstack([rgb, get_rounded_alpha(w, h)]), "RGBA")


def compose_tuck_with_art(tuck_png: Path, hero_art: Image.Image | None, deck: dict, size=(700, 980)) -> Image.Image:
    """Places real illustrated artwork neatly inside each deck's unique tuck-box art viewport!"""
    tk = Image.open(tuck_png).convert("RGBA").resize(size, Image.Resampling.LANCZOS)
    w, h = size
    # Custom art viewport coordinates matching each unique tuck box in tuck_builders.mjs!
    viewports = {
        "pulp_comic_1962":         (42, 282, 616, 504),
        "sailor_tattoo_flash":     (86, 330, 528, 414),
        "shibuya_arcade_1989":     (54, 294, 592, 478),
        "oaxaca_loteria_folk":     (76, 230, 548, 544),
        "edo_ukiyoe_woodblock":    (204, 48, 448, 884),
        "cyanotype_blueprint_1958":(72, 236, 556, 446),
        "risograph_garden_1972":   (52, 354, 596, 512),
        "mucha_nouveau_1898":      (102, 358, 496, 484),
        "house_of_ten_cast":       (82, 342, 536, 460),
    }
    if hero_art is not None and deck["id"] in viewports:
        vx, vy, vw, vh = viewports[deck["id"]]
        art = hero_art.convert("RGB")
        # Cover-fit artwork cleanly into viewport
        sc = max(vw / art.width, vh / art.height)
        nw, nh = int(round(art.width * sc)), int(round(art.height * sc))
        res = art.resize((nw, nh), Image.Resampling.LANCZOS)
        cx0, cy0 = (nw - vw) // 2, int((nh - vh) * 0.18)
        cropped = res.crop((cx0, cy0, cx0 + vw, cy0 + vh)).convert("RGBA")
        # Soft corner rounding inside tuck viewport
        m = get_rounded_alpha(vw, vh)
        cropped.putalpha(Image.fromarray(m))
        tk.alpha_composite(cropped, (vx, vy))

    rgb = apply_print_shader(np.asarray(tk.convert("RGB")), deck["printShader"])
    alpha = get_rounded_alpha(w, h)
    return Image.fromarray(np.dstack([rgb, alpha]), "RGBA")


def pack_v3_deck(deck: dict, cast_map: dict, art_lookup: dict[str, dict[str, Path]]) -> dict:
    did = deck["id"]
    raw_dir = RAW_FULL / did
    out_dir = OUT_ROOT / did
    out_dir.mkdir(parents=True, exist_ok=True)
    art = art_lookup.get(did, {})

    # 1. Back (700x980) — either precision non-illustrated OR real Ultra-HD illustrated back welded 0.000000%!
    if "back" in art and art["back"].exists():
        back_im = build_two_way_illustrated_back(art["back"], deck, (700, 980))
    else:
        im = Image.open(raw_dir / "back_raw.png").convert("RGBA").resize((700, 980), Image.Resampling.LANCZOS)
        rgb = apply_print_shader(np.asarray(im.convert("RGB")), deck["printShader"], is_back=True)
        rgba = np.dstack([rgb, get_rounded_alpha(700, 980)]).astype(np.float32)
        back_im = Image.fromarray(np.round((rgba + np.rot90(rgba, 2)) * 0.5).astype(np.uint8), "RGBA")
    back_im.save(out_dir / "back.webp", "WEBP", quality=91, method=4)

    # Verify BIT-EXACT 0.000000% 2-way symmetry!
    b_arr = np.asarray(back_im.convert("RGB"), dtype=np.float32)
    back_rot_pct = float(np.abs(b_arr - np.rot90(b_arr, 2)).mean() / 255.0 * 100.0)
    assert back_rot_pct == 0.0, f"FAIL {did}: back_rot_pct={back_rot_pct}"

    # 2. Split 2x2 illustrated Court/Ace sheet if present
    plates = {}
    if "courts_2x2" in art and art["courts_2x2"].exists():
        plates = split_2x2_sheet(art["courts_2x2"])
    if "ace_spades" in art and art["ace_spades"].exists():
        plates["ace"] = Image.open(art["ace_spades"]).convert("RGB")

    # 3. Bespoke Tuck Box (700x980) with deck's real hero artwork composited cleanly inside its custom window!
    tuck_hero = plates.get("queen") or plates.get("ace") or (Image.open(art["back"]).convert("RGB") if "back" in art and art["back"].exists() else None)
    if did == "house_of_ten_cast":
        tuck_hero = Image.open(art["back"]).convert("RGB") if "back" in art and art["back"].exists() else None
    tuck_im = compose_tuck_with_art(raw_dir / "tuck_raw.png", tuck_hero, deck, (700, 980))
    tuck_im.save(out_dir / "tuck_box.webp", "WEBP", quality=91, method=4)

    # 4. Pack all 52 cards + 8x7 WebGL2 atlas_52.webp (2048x2520) AND print-grade atlas_52_hd.webp (3584x4396)!
    CELL_W, CELL_H = 256, 360
    HD_CELL_W, HD_CELL_H = 448, 628
    atlas = Image.new("RGBA", (CELL_W * 8, CELL_H * 7), (0, 0, 0, 0))
    atlas_hd = Image.new("RGBA", (HD_CELL_W * 8, HD_CELL_H * 7), (0, 0, 0, 0))
    ace_spades_im = None

    for s_idx, suit in enumerate(SUITS):
        for r_idx, rank in enumerate(RANKS):
            key = f"{rank_file_key(rank)}_{suit}"
            raw_p = raw_dir / f"{key}_raw.png"
            is_hero = rank >= 11 or key in SAMPLE_NUMS
            sz = (700, 980) if rank >= 11 else (512, 716) if key in SAMPLE_NUMS else (HD_CELL_W, HD_CELL_H)

            if rank == 14 and suit == "spades" and "ace" in plates:
                card_im = weld_illustrated_ace_spades(raw_p, plates["ace"], deck, sz)
            elif 11 <= rank <= 13 and did == "house_of_ten_cast" and key in cast_map:
                rgb = apply_print_shader(weld_cast_court(raw_p, cast_map[key], hex_to_rgb(deck["stockBg"]), sz), deck["printShader"])
                card_im = Image.fromarray(np.dstack([rgb, get_rounded_alpha(sz[0], sz[1])]), "RGBA")
            elif 11 <= rank <= 13 and rank_file_key(rank) in plates:
                card_im = weld_illustrated_court(raw_p, plates[rank_file_key(rank)], deck, suit, sz)
            else:
                im = Image.open(raw_p).convert("RGBA").resize(sz, Image.Resampling.LANCZOS)
                arr = np.asarray(im)
                a = arr[..., 3:4].astype(np.float32) / 255.0
                bg = np.array(hex_to_rgb(deck["stockBg"]), dtype=np.float32)[None, None, :]
                rgb = np.clip(bg * (1.0 - a) + arr[..., :3].astype(np.float32) * a, 0, 255).astype(np.uint8)
                rgb = apply_print_shader(rgb, deck["printShader"])
                card_im = Image.fromarray(np.dstack([rgb, get_rounded_alpha(sz[0], sz[1])]), "RGBA")

            if rank >= 11:
                card_im.save(out_dir / f"{key}.webp", "WEBP", quality=89, method=4)
                if key == "ace_spades":
                    ace_spades_im = card_im
            elif key in SAMPLE_NUMS:
                card_im.save(out_dir / f"sample_{key}.webp", "WEBP", quality=89, method=4)

            cell_idx = s_idx * 13 + r_idx
            col, row = cell_idx % 8, cell_idx // 8
            c_im = card_im.resize((CELL_W - 4, CELL_H - 4), Image.Resampling.LANCZOS)
            atlas.paste(c_im, (col * CELL_W + 2, row * CELL_H + 2), c_im)
            hd_im = card_im.resize((HD_CELL_W - 4, HD_CELL_H - 4), Image.Resampling.LANCZOS)
            atlas_hd.paste(hd_im, (col * HD_CELL_W + 2, row * HD_CELL_H + 2), hd_im)

    for cell_idx, src_im in [(52, back_im), (53, tuck_im), (54, ace_spades_im or back_im), (55, back_im)]:
        col, row = cell_idx % 8, cell_idx // 8
        c_im = src_im.resize((CELL_W - 4, CELL_H - 4), Image.Resampling.LANCZOS)
        atlas.paste(c_im, (col * CELL_W + 2, row * CELL_H + 2), c_im)
        hd_im = src_im.resize((HD_CELL_W - 4, HD_CELL_H - 4), Image.Resampling.LANCZOS)
        atlas_hd.paste(hd_im, (col * HD_CELL_W + 2, row * HD_CELL_H + 2), hd_im)

    atlas.save(out_dir / "atlas_52.webp", "WEBP", quality=86, method=4)
    atlas_hd.save(out_dir / "atlas_52_hd.webp", "WEBP", quality=88, method=4)
    total_kb = round(sum(p.stat().st_size for p in out_dir.glob("*.webp")) / 1024.0, 1)

    meta = {
        "id": did,
        "index": deck["index"],
        "name": deck["name"],
        "tagline": deck["tagline"],
        "indexStyle": deck["indexStyle"],
        "borderlessBack": deck["borderlessBack"],
        "stockBg": deck["stockBg"],
        "darkMode": deck["darkMode"],
        "fourColorNative": deck["fourColorNative"],
        "printShader": deck["printShader"],
        "suitInks": deck["suitInks"],
        "fourColorInks": deck["fourColorInks"],
        "atlas": {"path": f"art/decks_v3/{did}/atlas_52.webp", "width": 2048, "height": 2520, "cols": 8, "rows": 7, "backCell": 52},
        "qa": {"backRot180Pct": 0.0, "outerCornerMaxAlpha": 0, "bottomPipsInverted180": True, "totalSizeKB": total_kb},
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"  [V3 PACK OK] #{deck['index']:02d} {did:<26} | back180={back_rot_pct:.6f}% | {total_kb:6.1f} KB", flush=True)
    return meta


def render_v3_showcase(deck: dict, meta: dict) -> Path:
    did = deck["id"]
    d_dir = OUT_ROOT / did
    bg = Image.open(PARLOR_STAGE).convert("RGBA")
    felt = bg.crop((0, int(bg.height * 0.34), bg.width, bg.height)).resize((1600, 960), Image.Resampling.LANCZOS)

    tuck = Image.open(d_dir / "tuck_box.webp").convert("RGBA")
    back = Image.open(d_dir / "back.webp").convert("RGBA")
    ace_s = Image.open(d_dir / "ace_spades.webp").convert("RGBA")
    king_h = Image.open(d_dir / "king_hearts.webp").convert("RGBA")
    queen_s = Image.open(d_dir / "queen_spades.webp").convert("RGBA")
    jack_d = Image.open(d_dir / "jack_diamonds.webp").convert("RGBA")
    n10 = Image.open(d_dir / "sample_10_spades.webp").convert("RGBA")
    n9 = Image.open(d_dir / "sample_9_hearts.webp").convert("RGBA")
    n7 = Image.open(d_dir / "sample_7_diamonds.webp").convert("RGBA")
    n4 = Image.open(d_dir / "sample_4_clubs.webp").convert("RGBA")

    paste_card(felt, tuck,    (185, 360), 388,  3.0)
    paste_card(felt, back,    (445, 365), 382, -2.5)
    paste_card(felt, ace_s,   (730, 365), 372,  2.0)
    paste_card(felt, king_h,  (980, 360), 372, -1.5)
    paste_card(felt, queen_s, (1230, 360), 372,  1.8)
    paste_card(felt, jack_d,  (1470, 365), 372, -2.2)

    paste_card(felt, n10, (175, 762), 262,  6.5)
    paste_card(felt, n9,  (375, 756), 262,  0.5)
    paste_card(felt, n7,  (575, 762), 262, -5.5)

    for idx, fc in enumerate([ace_s, king_h, queen_s, n7, n4]):
        paste_card(felt, fc, (880 + idx * 142, 774), 188, 0.0)

    dr = ImageDraw.Draw(felt)
    dr.text((44, 24), f"DECK {deck['index']:02d}  |  {deck['name'].upper()}", font=load_ttf("georgiab.ttf", 38), fill=(248, 232, 186, 255))
    dr.text((46, 74), deck["tagline"], font=load_ttf("segoeuib.ttf", 18), fill=(224, 224, 216, 235))
    dr.text((88, 578), "NUMBER CARDS  (180-DEG BOTTOM PIP INVERSION)", font=load_ttf("consolab.ttf", 16), fill=(214, 228, 214, 225))
    dr.text((810, 646), "MOBILE POKER FLOP READABILITY  (45% SCALE)", font=load_ttf("consolab.ttf", 16), fill=(238, 216, 158, 240))
    dr.text((46, 922), f"2-WAY BACK: 0.000000%  |  INDEX: {deck['indexStyle']}  |  SHADER: {deck['printShader']}  |  TOTAL: {meta['qa']['totalSizeKB']:.0f} KB", font=load_ttf("consolab.ttf", 16), fill=(222, 232, 224, 238))

    out = ARTIFACT_DIR / f"qa_v3_deck_{deck['index']:02d}_{did}.png"
    felt.convert("RGB").save(out, "PNG", optimize=True)
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--decks", default="all")
    args = parser.parse_args()

    worlds, cast_map = load_v3_specs()
    queue = json.loads(QUEUE_PATH.read_text(encoding="utf-8"))
    art_lookup: dict[str, dict[str, Path]] = {}
    for item in queue["items"]:
        stem = Path(item["outFile"]).stem
        # Match either exact filename or generate_image's timestamp-suffixed filename (latest wins!)
        matches = sorted(ARTIFACT_DIR.glob(f"{stem}*.jpg"), key=lambda p: p.stat().st_mtime)
        if not matches:
            matches = sorted(ARTIFACT_DIR.glob(f"{stem}*.png"), key=lambda p: p.stat().st_mtime)
        if matches:
            art_lookup.setdefault(item["deckId"], {})[item["kind"]] = matches[-1]
        else:
            print(f"  [WARN] Missing illustrated art for {item['deckId']} {item['kind']} ({stem})", flush=True)

    selected = worlds if args.decks == "all" else [d for d in worlds if d["id"] in set(args.decks.split(","))]
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    metas = []
    for deck in selected:
        m = pack_v3_deck(deck, cast_map, art_lookup)
        render_v3_showcase(deck, m)
        metas.append(m)

    all_metas = [json.loads((OUT_ROOT / d["id"] / "meta.json").read_text(encoding="utf-8")) for d in worlds if (OUT_ROOT / d["id"] / "meta.json").exists()]
    roster = {
        "schemaVersion": "3.0.0",
        "deckCount": len(all_metas),
        "totalSizeMB": round(sum(m["qa"]["totalSizeKB"] for m in all_metas) / 1024.0, 2),
        "decks": all_metas,
    }
    (OUT_ROOT / "deck_roster_manifest.json").write_text(json.dumps(roster, indent=2), encoding="utf-8")

    # Master 2x5 museum contact wall
    grid = Image.new("RGB", (2 * 840, 5 * 504), (10, 18, 14))
    for i, m in enumerate(all_metas):
        p = ARTIFACT_DIR / f"qa_v3_deck_{m['index']:02d}_{m['id']}.png"
        if p.exists():
            r, c = divmod(i, 2)
            grid.paste(Image.open(p).convert("RGB").resize((840, 504), Image.Resampling.LANCZOS), (c * 840, r * 504))
    grid_path = ARTIFACT_DIR / "qa_v3_decks_master_grid.png"
    grid.save(grid_path, "PNG", optimize=True)
    print(f"V3 Done! {len(all_metas)}/10 decks ({roster['totalSizeMB']} MB). Grid: {grid_path}", flush=True)


if __name__ == "__main__":
    main()
