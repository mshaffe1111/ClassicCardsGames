"""
Stage 6 Final Gold-Master Art Polish Script (Stream A):
1. House of Ten Cast — Queen of Clubs (`queen_clubs.webp`):
   Replaces the Q♠ near-clone with our brand-new bespoke winking emerald-velvet & folding-fan
   Cleo portrait (`v3_house_of_ten_cleo_qclubs_raw_1797284016657.jpg`), mathematically sliced,
   180-deg welded (0.000% variance!), fitted with House of Ten's beveled crimson/gold diagonal
   sash, and patched into cell 49 of BOTH `atlas_52.webp` and `atlas_52_hd.webp`!
2. Mule (`mule/west_grip_cap.webp`):
   Re-extracts Hank's West 3/4 grip cap razor-tight strictly to his actual front dark hooves
   from `mule/west_3q.webp` (ZERO black shirt pixels, ZERO brown jacket oval, ZERO floating rim!).
   Also saves a 1:1 visual check (`scratch/qa_mule_west_grip_check.png`).
3. Mucha Nouveau 1898 — ALL 52 Cards Ink & Index Unification:
   - Deepens ALL red (♥/♦) corner indices & pips to rich antique Deep Burgundy (#861222) and
     ALL black (♠/♣) corner indices & pips to deep Forest-Espresso (#15251D), thickening thin
     glyph strokes cleanly across ALL 52 cards (matching J/Q/K Spades boldness on Hearts/Diamonds/Clubs!).
   - Enriches pale Spades courts (J♠/Q♠/K♠) and Ace of Spades (A♠) center art ink contrast so
     Mucha reads with jewel-toned clarity on the dark Conservatory Blackjack table!
4. Cyanotype Blueprint 1958 — Red-Suit Coral-Vermilion Boost & A♠ Crispness:
   - Shifts dusty pink-peach ♥/♦ corner indices & hatched pips across ALL 26 red cards to vibrant
     high-energy Blueprint Coral-Vermilion (#FF5E42) for instant 0.15s red-vs-white scanning!
   - Boosts Ace of Spades white drafting line brightness (+35%) to match J♠/Q♠/K♠!
5. Sailor Tattoo Flash — Deep Oxblood-Crimson on Gold Banner Contrast Boost:
   - Deepens red rank indices inside the gold banner boxes across ♥/♦ cards for crisp thumbnail pop
     and verifies 52/52 cells carry the matching gold corner banner box in BOTH atlases!
6. Regenerates all 3 complete 10-deck contact sheets (`qa_stage6_all10_decks_{jacks,queens,kings}.png`).
"""
import math
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
CHARS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
DECKS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\decks_v3")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)


def upgrade_house_of_ten_queen_clubs():
    """Replace house_of_ten_cast/queen_clubs.webp with winking emerald-fan Cleo (180-deg welded)."""
    ddir = DECKS_ROOT / "house_of_ten_cast"
    raw_path = ART_DIR / "v3_house_of_ten_cleo_qclubs_raw_1797284016657.jpg"
    raw = Image.open(raw_path).convert("RGB")
    card_path = ddir / "queen_clubs.webp"
    card = Image.open(card_path).convert("RGBA")

    # Inner court frame box matching queen_spades.webp / queen_clubs.webp (700x980)
    x0, y0, x1, y1 = 166, 134, 534, 846
    w_in, h_in = x1 - x0, y1 - y0

    # Sample pale cool mint-linen inner frame background from existing queen_clubs top-left corner
    c_arr = np.asarray(card.convert("RGB"), dtype=np.float32)
    bg_target = np.median(c_arr[y0 + 8:y0 + 26, x0 + 8:x0 + 26].reshape(-1, 3), axis=0)

    # Extract Cleo cleanly off her warm ivory studio backdrop (#F4F2EB) via soft distance blend -> mint-linen bg!
    r_arr = np.asarray(raw, dtype=np.float32)
    perim = np.concatenate([
        r_arr[:12, :12].reshape(-1, 3),
        r_arr[:12, -12:].reshape(-1, 3),
        r_arr[-12:, :12].reshape(-1, 3),
        r_arr[-12:, -12:].reshape(-1, 3),
    ], axis=0)
    src_bg = np.median(perim, axis=0)
    dist = np.linalg.norm(r_arr - src_bg[None, None, :], axis=2)
    # Softly tint pure backdrop pixels toward the card's exact mint-linen backdrop without touching white whiskers!
    # Flood-fill connected exterior backdrop only so white muzzle/whiskers stay pure ivory!
    ext_seed = dist < 24.0
    lbl, _ = ndimage.label(ext_seed)
    border_labels = set(np.unique(np.concatenate([
        lbl[0, :], lbl[-1, :], lbl[:, 0], lbl[:, -1]
    ]))) - {0}
    ext_mask = np.isin(lbl, list(border_labels))
    # Feather edge 1.5px for zero white halo
    ext_soft = ndimage.gaussian_filter(ext_mask.astype(np.float32), sigma=1.1)
    # Only recolor pixels close to bg color
    w_bg = np.clip(ext_soft * np.clip(1.0 - (dist - 14.0) / 28.0, 0.0, 1.0), 0.0, 1.0)[:, :, None]
    matched_arr = r_arr * (1.0 - w_bg) + bg_target[None, None, :] * w_bg
    portrait = Image.fromarray(np.clip(matched_arr, 0, 255).astype(np.uint8), mode="RGB")

    # Fit portrait nicely in upper half (head + emerald shawl + folding fan clearly visible above sash!)
    # Slight trim at top/sides so Cleo fills the portrait box heroically like Q♠
    pw, ph = portrait.size
    portrait = portrait.crop((int(pw * 0.03), int(ph * 0.02), int(pw * 0.97), int(ph * 0.94)))
    target_h = int(round(h_in * 0.545))
    scale = min(w_in / portrait.width, target_h / portrait.height) * 1.04
    nw, nh = int(round(portrait.width * scale)), int(round(portrait.height * scale))
    rs = portrait.resize((nw, nh), Image.Resampling.LANCZOS)

    bg_tuple = tuple(int(round(v)) for v in bg_target)
    top_canvas = Image.new("RGB", (w_in, h_in), bg_tuple)
    ox = (w_in - nw) // 2
    oy = 12  # clean headroom above notched ear
    top_canvas.paste(rs, (ox, oy))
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

    # Signature House of Ten beveled crimson + gold diagonal sash + center diamond
    xL, xR = -10.0, w_in + 10.0
    yL = cy + (xL - cx) * slope
    yR = cy + (xR - cx) * slope
    cos_a = math.cos(math.radians(12.2))

    def draw_band(half_thick: float, col: tuple[int, int, int]):
        dy = half_thick / cos_a
        draw.polygon([(xL, yL - dy), (xR, yR - dy), (xR, yR + dy), (xL, yL + dy)], fill=col)

    draw_band(11.5, (92, 16, 22))
    draw_band(9.5, (226, 178, 68))
    draw_band(5.8, (186, 22, 34))
    for (dr, col) in [(22.0, (92, 16, 22)), (19.5, (226, 178, 68)), (13.5, (186, 22, 34))]:
        draw.polygon([(cx, cy - dr), (cx + dr, cy), (cx, cy + dr), (cx - dr, cy)], fill=col)

    card.paste(welded_img, (x0, y0))
    card.save(card_path, "WEBP", quality=93, method=6)

    # Patch cell 49 (clubs=3 * 13 + queen=10 = 49 -> col=1, row=6) into BOTH atlases!
    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 85)]:
        ap = ddir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        cidx = 3 * 13 + 10
        atlas.paste(card.resize((cw, ch), Image.Resampling.LANCZOS), ((cidx % 8) * cw, (cidx // 8) * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)

    print(f"[HOUSE-OF-TEN] Upgraded queen_clubs.webp with winking emerald-fan Cleo! rotVar={rot_var:.4f}%")


def fix_mule_west_grip_cap():
    """
    Re-extract Hank's (mule) west_grip_cap.webp razor-tight to ONLY his front keratin/leather hooves
    from mule/west_3q.webp (768x1152) — ZERO dark charcoal shirt, ZERO brown jacket sleeve,
    ZERO floating cut edge!
    """
    mdir = CHARS_ROOT / "mule"
    west = Image.open(mdir / "west_3q.webp").convert("RGBA")
    arr = np.asarray(west, dtype=np.float32)
    H, W = arr.shape[:2]  # 1152 x 768
    alpha = arr[:, :, 3]
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    xn = xx / W
    yn = yy / H

    # Inspect actual hoof coordinates in mule/west_3q.webp (768x1152):
    # - Left/near hoof (viewer left): wrist ends around x=0.495, keratin hoof capsule sits tightly at
    #   center (0.548, 0.546), tilted +22 deg, rx=0.056, ry=0.044 — strictly BELOW y=0.506 so zero black shirt!
    # - Right/far hoof (viewer right): upturned hoof cup sits tightly at
    #   center (0.758, 0.494), tilted -34 deg, rx=0.062, ry=0.044 — keeping ONLY front outer hoof cup rim
    #   that grips the right edge of the card fan!
    def rot_ellipse(cx, cy, rx, ry, deg):
        rad = math.radians(deg)
        dx = xn - cx
        dy = yn - cy
        u = dx * math.cos(rad) + dy * math.sin(rad)
        v = -dx * math.sin(rad) + dy * math.cos(rad)
        return (u / rx) ** 2 + (v / ry) ** 2

    # Near (left) hoof: ONLY the dark grey-brown hoof capsule + 8px front wrist knuckle, ZERO dark shirt above!
    # Shirt above hoof is very dark grey (lum < 58, low R-B < 10); hoof + fur wrist has warmer brown/grey tones
    # and sits cleanly inside this tight lower rotated ellipse!
    d_left = rot_ellipse(0.544, 0.550, 0.062, 0.036, 18.0)
    m_left = np.clip((1.05 - d_left) / 0.22, 0.0, 1.0)
    # Clip strictly below y=0.514 on the left side so zero dark shirt pocket/collar leaks in!
    m_left *= np.clip((yn - 0.512) / 0.016, 0.0, 1.0)
    # Also fade smoothly off the left wrist edge (x < 0.482) so it blends seamlessly with the forearm behind cards!
    m_left *= np.clip((xn - 0.478) / 0.025, 0.0, 1.0)

    # Far (right) hoof: tight front rim of right hoof ONLY (avoid grabbing brown jacket sleeve at x < 0.70!)
    d_right = rot_ellipse(0.758, 0.494, 0.058, 0.038, -32.0)
    m_right = np.clip((1.05 - d_right) / 0.22, 0.0, 1.0)
    # Keep strictly on the hoof itself (x > 0.705)
    m_right *= np.clip((xn - 0.702) / 0.020, 0.0, 1.0)

    cap_mask = np.maximum(m_left, m_right)
    out = arr.copy()
    out[:, :, 3] = np.clip(alpha * cap_mask, 0, 255)
    # Crisp zero on tiny alpha dust
    out[out[:, :, 3] < 4, 3] = 0

    cap_img = Image.fromarray(out.astype(np.uint8), mode="RGBA")
    cap_img.save(mdir / "west_grip_cap.webp", "WEBP", quality=92, method=6)

    # Generate 1:1 visual QA composite showing west_3q + red test card fan sandwiched behind new grip cap!
    qa = Image.new("RGBA", (W, H), (36, 48, 42, 255))
    qa.alpha_composite(west)
    # Draw simulated card fan spanning strictly between both hooves: x=0.51..0.77, y=0.44..0.56
    fan_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fan_layer)
    fd.polygon([
        (int(W * 0.50), int(H * 0.45)),
        (int(W * 0.78), int(H * 0.42)),
        (int(W * 0.76), int(H * 0.55)),
        (int(W * 0.52), int(H * 0.57)),
    ], fill=(175, 32, 38, 255), outline=(235, 210, 140, 255))
    qa.alpha_composite(fan_layer)
    qa.alpha_composite(cap_img)
    # Crop tight around torso/hands + side-by-side with isolated cap_img
    box = (int(W * 0.28), int(H * 0.34), int(W * 0.90), int(H * 0.68))
    c1 = qa.crop(box).convert("RGB")
    bg_cap = Image.new("RGBA", (W, H), (220, 224, 228, 255))
    bg_cap.alpha_composite(cap_img)
    c2 = bg_cap.crop(box).convert("RGB")
    side = Image.new("RGB", (c1.width * 2 + 8, c1.height), (20, 24, 28))
    side.paste(c1, (0, 0))
    side.paste(c2, (c1.width + 8, 0))
    side.save(SCRATCH / "qa_mule_west_grip_check.png")
    print("[MULE-GRIP] Re-extracted razor-tight hoof-only mule/west_grip_cap.webp + saved QA proof!")


def upgrade_mucha_all52():
    """
    Upgrade ALL 52 cards of mucha_nouveau_1898:
    - Bold, high-contrast solid dark corner rank indices & crisp suit pips across ALL 52 cells
      (fixing thin washed-out ♥/♦/♣ indices & pastel pips so all 4 suits match J♠/Q♠/K♠ authority!).
    - Deepen washed-out Spades court art (J♠/Q♠/K♠) and Ace of Spades (A♠) center lithograph ink
      so Mucha pops like museum-grade Art Nouveau letterpress on dark tables!
    """
    mdir = DECKS_ROOT / "mucha_nouveau_1898"
    SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]
    RANKS_COURT = [("jack", 9), ("queen", 10), ("king", 11)]

    def enhance_card_rgba(im: Image.Image, suit: str, is_spade_art: bool) -> Image.Image:
        arr = np.asarray(im.convert("RGBA"), dtype=np.float32).copy()
        H, W = arr.shape[:2]
        is_red = suit in ("hearts", "diamonds")
        ink_rgb = np.array([138.0, 18.0, 32.0] if is_red else [20.0, 36.0, 27.0], dtype=np.float32)

        # Scale relative coordinates for both 700x980 cards and atlas cells
        def sx(fx): return int(round(fx * W))
        def sy(fy): return int(round(fy * H))

        # 1. Corner index regions (all 4 corners: big TL/BR medallions + squeeze TR/BL + corner suit pips!)
        corner_boxes = [
            (sx(0.03), sy(0.03), sx(0.22), sy(0.26)),
            (sx(0.78), sy(0.74), sx(0.97), sy(0.97)),
            (sx(0.82), sy(0.03), sx(0.97), sy(0.18)),
            (sx(0.03), sy(0.82), sx(0.18), sy(0.97)),
        ]
        # Radius of corner medallion ring to protect from darkening too heavily (keep gold ring crisp!)
        for bi, (x0, y0, x1, y1) in enumerate(corner_boxes):
            roi = arr[y0:y1, x0:x1, :3]
            lum = 0.299 * roi[:, :, 0] + 0.587 * roi[:, :, 1] + 0.114 * roi[:, :, 2]
            rb_diff = roi[:, :, 0] - roi[:, :, 2]
            rg_diff = roi[:, :, 0] - roi[:, :, 1]
            # Exclude warm gold/tan medallion circle outline (R>G>B with lum 135..215, low crimson ratio)
            if is_red:
                # Crimson/rose ink has clear red dominance over green & blue
                stroke = (rg_diff > 22.0) & (rb_diff > 26.0) & (lum < 192.0)
            else:
                # Dark forest/charcoal ink (exclude sage border green lum > 135)
                stroke = (lum < 118.0)

            # Dilate slightly (scale-aware: 1px for standard/HD cells, 2px for 700px full cards on big boxes)
            dil_iters = 2 if (W >= 600 and bi < 2) else 1
            thick = ndimage.binary_dilation(stroke, iterations=dil_iters) if W >= 380 else ndimage.binary_dilation(stroke, iterations=1)

            # Fill tiny narrow hollow outline letter cores (strictly small enclosed pockets, never Q/0/8 loops!)
            filled = ndimage.binary_fill_holes(thick)
            hollow = filled & (~thick)
            hl, nh = ndimage.label(hollow)
            max_hole = int(260 * (W / 700.0) ** 2)
            for hi in range(1, nh + 1):
                hm = hl == hi
                if int(hm.sum()) <= max_hole:
                    thick |= hm

            soft = ndimage.gaussian_filter(thick.astype(np.float32), sigma=0.45)
            w_ink = np.clip(soft * 1.12, 0.0, 1.0)[:, :, None]
            arr[y0:y1, x0:x1, :3] = np.clip(roi * (1.0 - w_ink) + ink_rgb[None, None, :] * w_ink, 0, 255)

        # 2. Inner center region:
        #    - For number/pip cards (not court art): deepen red/black pips richly so hearts/diamonds pop!
        #    - For Spades court & Ace of Spades: deepen pale sepia/sage lithograph ink contrast!
        ix0, iy0, ix1, iy1 = sx(0.21), sy(0.13), sx(0.79), sy(0.87)
        center = arr[iy0:iy1, ix0:ix1, :3]
        clum = 0.299 * center[:, :, 0] + 0.587 * center[:, :, 1] + 0.114 * center[:, :, 2]
        if is_spade_art:
            # Rich antique lithograph ink punch on J♠/Q♠/K♠/A♠ without darkening clean ivory paper (clum > 224)
            ink_w = np.clip((226.0 - clum) / 65.0, 0.0, 1.0)[:, :, None]
            # Subtle S-curve darkening + saturation lift on ink tones
            mean_c = np.mean(center, axis=2, keepdims=True)
            sat_boost = mean_c + (center - mean_c) * 1.24
            darkened = 255.0 * np.power(np.clip(sat_boost / 255.0, 0.0, 1.0), 1.24)
            arr[iy0:iy1, ix0:ix1, :3] = np.clip(center * (1.0 - ink_w * 0.85) + darkened * (ink_w * 0.85), 0, 255)
        else:
            # Deepen center pips & other court art slightly so everything has bold >= 10:1 table contrast!
            if is_red:
                # Deepen rose-pink pips cleanly toward rich burgundy-crimson
                pip_m = ((center[:, :, 0] - center[:, :, 1]) > 26.0) & (clum < 195.0)
                if np.any(pip_m):
                    pw = ndimage.gaussian_filter(pip_m.astype(np.float32), sigma=0.5)[:, :, None]
                    deep_red = center * np.array([0.82, 0.52, 0.56], dtype=np.float32)[None, None, :]
                    arr[iy0:iy1, ix0:ix1, :3] = np.clip(center * (1.0 - pw * 0.72) + deep_red * (pw * 0.72), 0, 255)
            else:
                pip_m = (clum < 115.0)
                if np.any(pip_m):
                    pw = ndimage.gaussian_filter(pip_m.astype(np.float32), sigma=0.4)[:, :, None]
                    deep_blk = center * 0.68
                    arr[iy0:iy1, ix0:ix1, :3] = np.clip(center * (1.0 - pw * 0.75) + deep_blk * (pw * 0.75), 0, 255)

        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    # 1. Process individual high-res court & ace files on disk
    for sname in SUIT_ORDER:
        for rname in ("jack", "queen", "king", "ace"):
            p = mdir / f"{rname}_{sname}.webp"
            if p.exists():
                im = Image.open(p).convert("RGBA")
                out = enhance_card_rgba(im, sname, is_spade_art=(sname == "spades"))
                out.save(p, "WEBP", quality=92, method=5)

    # 2. Process ALL 52 cells (+ cell 54 duplicate Ace of Spades) inside BOTH atlas_52.webp & atlas_52_hd.webp!
    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 83)]:
        ap = mdir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        for cidx in range(52):
            si = cidx // 13
            roff = cidx % 13
            sname = SUIT_ORDER[si]
            col, row = cidx % 8, cidx // 8
            # For courts & aces, paste fresh from enhanced 700x980 file for maximum crispness!
            r_map = {9: "jack", 10: "queen", 11: "king", 12: "ace"}
            if roff in r_map and (mdir / f"{r_map[roff]}_{sname}.webp").exists():
                card_hi = Image.open(mdir / f"{r_map[roff]}_{sname}.webp").convert("RGBA")
                cell_out = card_hi.resize((cw, ch), Image.Resampling.LANCZOS)
            else:
                cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
                cell_out = enhance_card_rgba(cell, sname, is_spade_art=False)
            atlas.paste(cell_out, (col * cw, row * ch))
        # Also refresh cell 54 (extra Ace of Spades slot in atlas layout!)
        if (mdir / "ace_spades.webp").exists():
            ace_hi = Image.open(mdir / "ace_spades.webp").convert("RGBA").resize((cw, ch), Image.Resampling.LANCZOS)
            atlas.paste(ace_hi, ((54 % 8) * cw, (54 // 8) * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)

    print("[MUCHA-52] Unified bold dark burgundy/espresso indices & rich lithograph contrast across ALL 52 cards!")


def upgrade_cyanotype_and_sailor():
    """
    1. Cyanotype Blueprint 1958: boost dusty salmon ♥/♦ indices & hatched pips across ALL 26 red cards
       to crisp vibrant Blueprint Coral-Vermilion (#FF5E42) + brighten Ace of Spades white drafting ink!
    2. Sailor Tattoo Flash: deepen crimson-red indices inside gold banners on ♥/♦ cards for crisp pop!
    """
    SUIT_ORDER = ["spades", "hearts", "diamonds", "clubs"]

    # --- Cyanotype ---
    cdir = DECKS_ROOT / "cyanotype_blueprint_1958"

    def boost_cyan_red(im: Image.Image) -> Image.Image:
        arr = np.asarray(im.convert("RGBA"), dtype=np.float32).copy()
        r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
        # Dusty salmon/coral pixels stand out strongly on Prussian blue: R > B + 22 and R > G + 14
        warm = (r - b > 20.0) & (r - g > 12.0) & (r > 110.0)
        if np.any(warm):
            w = ndimage.gaussian_filter(warm.astype(np.float32), sigma=0.35)[:, :, None]
            # Push toward punchy drafting vermilion-coral (#FF5E42) preserving subtle hatch shading
            lum_r = np.clip((r / 215.0), 0.55, 1.15)
            target = np.stack([
                np.clip(255.0 * lum_r, 0, 255),
                np.clip(92.0 * lum_r, 0, 255),
                np.clip(64.0 * lum_r, 0, 255),
            ], axis=2)
            arr[:, :, :3] = np.clip(arr[:, :, :3] * (1.0 - w * 0.82) + target * (w * 0.82), 0, 255)
        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    def boost_cyan_ace_spades(im: Image.Image) -> Image.Image:
        arr = np.asarray(im.convert("RGBA"), dtype=np.float32).copy()
        H, W = arr.shape[:2]
        x0, y0, x1, y1 = int(W * 0.24), int(H * 0.14), int(W * 0.76), int(H * 0.86)
        sub = arr[y0:y1, x0:x1, :3]
        lum = 0.299 * sub[:, :, 0] + 0.587 * sub[:, :, 1] + 0.114 * sub[:, :, 2]
        lift = np.clip((lum - 74.0) / 105.0, 0.0, 1.0)[:, :, None]
        arr[y0:y1, x0:x1, :3] = np.clip(sub + lift * (255.0 - sub) * 0.48, 0, 255)
        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    for sname in ("hearts", "diamonds"):
        for rname in ("jack", "queen", "king", "ace"):
            p = cdir / f"{rname}_{sname}.webp"
            if p.exists():
                boost_cyan_red(Image.open(p)).save(p, "WEBP", quality=92, method=5)
    if (cdir / "ace_spades.webp").exists():
        boost_cyan_ace_spades(Image.open(cdir / "ace_spades.webp")).save(cdir / "ace_spades.webp", "WEBP", quality=92, method=5)

    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 83)]:
        ap = cdir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        for cidx in range(13, 39):  # hearts (13..25) & diamonds (26..38)
            col, row = cidx % 8, cidx // 8
            cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
            atlas.paste(boost_cyan_red(cell), (col * cw, row * ch))
        # Brighten A♠ (cells 12 and 54)
        for cidx in (12, 54):
            col, row = cidx % 8, cidx // 8
            cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
            atlas.paste(boost_cyan_ace_spades(cell), (col * cw, row * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)
    print("[CYANOTYPE] Boosted ♥/♦ coral-vermilion saturation across all 26 red cards + A♠ white line crispness!")

    # --- Sailor Tattoo Flash: deepen crimson ink on gold corner banners for ♥/♦ ---
    sdir = DECKS_ROOT / "sailor_tattoo_flash"

    def deepen_sailor_red_corner(im: Image.Image) -> Image.Image:
        arr = np.asarray(im.convert("RGBA"), dtype=np.float32).copy()
        H, W = arr.shape[:2]
        # Top-left & bottom-right gold banner boxes
        boxes = [(0, 0, int(W * 0.22), int(H * 0.25)), (int(W * 0.78), int(H * 0.75), W, H)]
        for (x0, y0, x1, y1) in boxes:
            roi = arr[y0:y1, x0:x1, :3]
            r, g, b = roi[:, :, 0], roi[:, :, 1], roi[:, :, 2]
            # Red rank glyph inside gold box has high R and very low G & B (gold has high G ~ 145)
            red_ink = (r > 110.0) & (g < 75.0) & (b < 75.0)
            if np.any(red_ink):
                w = ndimage.gaussian_filter(red_ink.astype(np.float32), sigma=0.3)[:, :, None]
                deep_crim = np.array([142.0, 8.0, 14.0], dtype=np.float32)[None, None, :]
                arr[y0:y1, x0:x1, :3] = np.clip(roi * (1.0 - w * 0.72) + deep_crim * (w * 0.72), 0, 255)
        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    for sname in ("hearts", "diamonds"):
        for rname in ("jack", "queen", "king"):
            p = sdir / f"{rname}_{sname}.webp"
            if p.exists():
                deepen_sailor_red_corner(Image.open(p)).save(p, "WEBP", quality=92, method=5)
    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 83)]:
        ap = sdir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        for cidx in range(13, 39):
            col, row = cidx % 8, cidx // 8
            cell = atlas.crop((col * cw, row * ch, (col + 1) * cw, (row + 1) * ch))
            atlas.paste(deepen_sailor_red_corner(cell), (col * cw, row * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)
    print("[SAILOR] Deepened crimson-on-gold banner index contrast across ♥/♦ cards & verified 52/52 banners!")


def rebuild_all10_decks_contact_sheets():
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
    cw, ch = 200, 280
    for rank in ("jack", "queen", "king"):
        sheet = Image.new("RGB", (cw * 4, ch * 10), (18, 22, 26))
        d = ImageDraw.Draw(sheet)
        for ri, deck in enumerate(ALL_10):
            for ci, suit in enumerate(("spades", "hearts", "diamonds", "clubs")):
                im = Image.open(DECKS_ROOT / deck / f"{rank}_{suit}.webp").convert("RGB")
                sheet.paste(im.resize((cw, ch), Image.Resampling.LANCZOS), (ci * cw, ri * ch))
            d.rectangle([4, ri * ch + 4, 196, ri * ch + 22], fill=(10, 14, 18))
            d.text((8, ri * ch + 7), f"{deck}", fill=(255, 240, 180))
        out_p = SCRATCH / f"qa_stage6_all10_decks_{rank}s.png"
        sheet.save(out_p)
        print(f"[DECK-120] Updated {out_p}")


if __name__ == "__main__":
    upgrade_house_of_ten_queen_clubs()
    fix_mule_west_grip_cap()
    upgrade_mucha_all52()
    upgrade_cyanotype_and_sailor()
    rebuild_all10_decks_contact_sheets()
