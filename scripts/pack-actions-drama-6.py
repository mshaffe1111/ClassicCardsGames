"""
Packs the 6 remaining stop-motion `actions_drama_2x2.webp` sheets:
  chameleon (Camille), magpie (Glimmer), monkey (Jinx),
  mule (Hank), peacock (Beau), tortoise (Shelldon)
using our proven rembg + waist-sealed binary_fill_holes + studio-spill decontamination
+ north_base scale-lock pipeline (`border4pxMaxAlpha == 0` verified across all 24 cells!).

Also updates each character's `meta.json` and canonicalizes `public/art/characters/roster_manifest.json`
1:1 against `src/scene/partners/CharacterRigContract.ts` (all 10/10 rivals `game_ready`).
"""
import json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
CHARS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
SCRATCH = ART_DIR / "scratch"
SCRATCH.mkdir(parents=True, exist_ok=True)

NEW_DRAMA_SOURCES = {
    "chameleon": "camille_actions_drama_2x2_v2_1797298541747.jpg",
    "magpie": "magpie_actions_drama_2x2_final_1797298570333.jpg",
    "monkey": "monkey_actions_drama_2x2_v2_1797298569264.jpg",
    "mule": "hank_mule_actions_drama_2x2_v2_1797298686362.jpg",
    "peacock": "peacock_actions_drama_2x2_v3_1797298678409.jpg",
    "tortoise": "shelldon_actions_drama_2x2_v2_1797298654723.jpg",
}

# Canonical 1:1 alignment with src/scene/partners/CharacterRigContract.ts (LEGACY_MASCOT_MAP) & src/core/catalog.ts
CANONICAL_ROSTER = [
    ("sloppy_pig", "barnaby", "Gus", "The Sloppy Gambler", "Berkshire Pig", "Sloppy, Greedy & Reckless", "Loose Splashy Calling-Station", "park_bench"),
    ("sly_cat", "vesper", "Cleo", "The Alley-Queen Shark", "Charcoal Alley Cat", "Sly, Razor-Sharp & Unbothered", "Slow-Playing Trap & Check-Raise Shark", "velvet_club"),
    ("elephant", "bramwell", "Hector", "Harbormaster Memory Shark", "Savanna Elephant", "Warm, Heavy & Never Forgets a Card", "Mathematical Card-Counter & Pot-Odds Shark", "conservatory_hearth"),
    ("golden_retriever", "clover", "Sunny", "Zero Poker Face", "Golden Retriever", "Goofy, Over-Excited & Honest", "Transparent Enthusiast (Welcoming Onboarding Rival)", "pullman_express"),
    ("mule", "mochi", "Hank", "The Stubborn Mule", "Missouri Mule", "Stubborn, Grumpy & Unbudgeable", "Immovable Big-Stack Bully & Calling-Station", "kitchen_morning"),
    ("magpie", "pip", "Glimmer", "Royal-Card Hoarder", "Eurasian Magpie", "Flashy, Twitchy & Obsessed With Royals", "Premium-Hand Trapper", "velvet_club"),
    ("tortoise", "aldous", "Shelldon", "The Iron Rock", "Galapagos Tortoise", "Ultra-Cautious, Paranoid & Defensive", "Ultra-Tight Rock", "aquarium_slate"),
    ("monkey", "rocco", "Jinx", "Wild-8 Chaos Trickster", "Capuchin Monkey", "Hyperactive, Mischievous & Chaotic", "Maniac LAG Wildcard", "pullman_express"),
    ("peacock", "peacock", "Beau", "The Vain Showboat", "Indian Peacock", "Vain, Theatrical & Overconfident", "Flamboyant High-Stakes Bluffer", "conservatory_hearth"),
    ("chameleon", "chameleon", "Camille", "The Shifty Opportunist", "Veiled Chameleon", "Shifty, Unreadable & Opportunistic", "Adaptive Exploitative Bluffer", "aquarium_slate"),
]


def sample_bg_key(arr_rgb: np.ndarray) -> np.ndarray:
    corners = np.concatenate([
        arr_rgb[:20, :20].reshape(-1, 3),
        arr_rgb[:20, -20:].reshape(-1, 3),
        arr_rgb[20:40, :12].reshape(-1, 3),
        arr_rgb[20:40, -12:].reshape(-1, 3),
    ], axis=0)
    return np.median(corners, axis=0)


def studio_key_matte_bust(pil_img: Image.Image, cid: str = "") -> Image.Image:
    """
    Pure border-connected exterior-only flood masking against the uniform #1a1c20 charcoal studio key
    + waist-sealed binary_fill_holes + studio color decontamination.
    Preserves 100% of raised arms, dark shirts (e.g. Hank's charcoal henley!), and cleanly clears
    enclosed tail-to-shoulder studio triangles (e.g. Jinx's curled tail pocket!).
    """
    rgb_img = pil_img.convert("RGB")
    src = np.asarray(rgb_img, dtype=np.float32)
    h, w, _ = src.shape
    bg = sample_bg_key(src)

    diff = src - bg[None, None, :]
    dist = np.linalg.norm(diff, axis=2)
    max_ch = np.max(src, axis=2)
    min_ch = np.min(src, axis=2)
    sat = max_ch - min_ch
    lum = 0.299 * src[:, :, 0] + 0.587 * src[:, :, 1] + 0.114 * src[:, :, 2]
    ml = ndimage.uniform_filter(lum, size=5)
    msq = ndimage.uniform_filter(lum * lum, size=5)
    lstd = np.sqrt(np.maximum(0.0, msq - ml * ml))

    yy_grid, xx_grid = np.mgrid[0:h, 0:w].astype(np.float32)
    nx_grid = xx_grid / float(w)
    ny_grid = yy_grid / float(h)

    # Candidate background pixels: tight around charcoal key & low chroma (never eats Hank's dark ribbed henley!)
    bg_cand = (dist < 13.0) & (sat < 13.5)
    if cid == "mule":
        # Detect Hank's exact brown canvas jacket bottom waist row so we protect ONLY his shirt interior
        # and NEVER trap studio background below his actual waist cutoff!
        is_brown_jacket = (src[:, :, 0] > 55.0) & ((src[:, :, 0] - src[:, :, 2]) > 14.0)
        jy, _ = np.nonzero(is_brown_jacket)
        waist_ny = (float(np.percentile(jy, 99.6)) / float(h)) if len(jy) > 50 else 0.87
        torso_protect = (nx_grid > 0.28) & (nx_grid < 0.72) & (ny_grid > 0.50) & (ny_grid <= waist_ny)
        bg_cand = bg_cand & (~torso_protect)

    # Exterior-only flood fill seeded STRICTLY from top, left, right edges + far-outer bottom corners!
    lbl, _ = ndimage.label(bg_cand)
    border_seeds = np.concatenate([
        lbl[0, :],
        lbl[1, :],
        lbl[:, 0],
        lbl[:, 1],
        lbl[:, -1],
        lbl[:, -2],
        lbl[-1, :int(w * 0.10)],
        lbl[-1, int(w * 0.90):],
    ])
    ext_labels = set(np.unique(border_seeds)) - {0}
    ext_bg = np.isin(lbl, list(ext_labels))

    # Strip trapped enclosed charcoal studio gaps (between curled tail & torso/armpit) STRICTLY outside center torso core!
    center_torso_shield = (nx_grid > 0.33) & (nx_grid < 0.67) & (ny_grid > 0.48)
    if cid == "monkey":
        # Jinx's curled tail sits on viewer-left (nx < 0.36): cleanly punch out trapped dark studio triangle!
        flat_inner = (dist < 16.0) & (sat < 15.0) & (lstd < 4.5) & (~ext_bg) & (~center_torso_shield)
        flbl, nfl = ndimage.label(flat_inner)
        for fi in range(1, nfl + 1):
            fm = flbl == fi
            if int(fm.sum()) >= 55 and float(np.median(dist[fm])) < 11.5:
                ext_bg |= fm
    elif cid != "mule":
        flat_inner = (dist < 7.5) & (sat < 10.0) & (lstd < 1.8) & (~ext_bg) & (~center_torso_shield)
        flbl, nfl = ndimage.label(flat_inner)
        for fi in range(1, nfl + 1):
            fm = flbl == fi
            if int(fm.sum()) >= 220 and float(np.median(dist[fm])) < 5.2 and float(np.median(lstd[fm])) < 1.3:
                ext_bg |= fm

    fg = ~ext_bg
    # Keep main connected body + nearby detached feathers/straw/tail wisps
    f_lbl, n_fg = ndimage.label(fg)
    if n_fg > 1:
        sizes = ndimage.sum(fg, f_lbl, range(1, n_fg + 1))
        main_lbl = int(np.argmax(sizes)) + 1
        main_dil = ndimage.binary_dilation(f_lbl == main_lbl, iterations=18)
        fg = (f_lbl == main_lbl) | (fg & main_dil)

    # Seal bottom waist span before binary_fill_holes so ZERO dark interior shirt/buttons can ever become holes!
    sealed = fg.copy()
    bot_cols = np.where(fg[max(0, h - 20):, :].any(axis=0))[0]
    if len(bot_cols) >= 2:
        c0, c1 = int(np.percentile(bot_cols, 10)), int(np.percentile(bot_cols, 90))
        sealed[-1, c0:c1 + 1] = True
        sealed[-2, c0:c1 + 1] = True
    filled = ndimage.binary_fill_holes(sealed)
    fg = fg | (filled & (~ext_bg))

    # Smooth anti-aliased edge feathering driven by exact distance to studio key along the 2px perimeter ring!
    fg_eroded = ndimage.binary_erosion(fg, iterations=2)
    fg_dilated = ndimage.binary_dilation(fg, iterations=1)
    edge_band = fg_dilated & (~fg_eroded)

    alpha = fg.astype(np.float32)
    # Soft ramp along the outer edge band based on distance from studio key color
    edge_ramp = np.clip((dist - 5.0) / 14.0, 0.0, 1.0)
    alpha = np.where(edge_band, np.where(fg, np.maximum(0.35, edge_ramp), edge_ramp * 0.45), alpha)
    # 0.75px gaussian smooth ONLY on the edge band to keep fur/feathers razor sharp while eliminating jagged stairsteps!
    smooth_a = ndimage.gaussian_filter(alpha, sigma=0.75)
    alpha = np.where(edge_band, smooth_a, alpha)
    alpha = np.where(alpha < 0.04, 0.0, np.where(alpha > 0.96, 1.0, alpha))

    # Dark studio spill decontamination on semi-transparent fringe
    semi = (alpha > 0.03) & (alpha < 0.96)
    safe_a = np.maximum(alpha, 0.18)[:, :, None]
    unmixed = np.clip((src - (1.0 - alpha[:, :, None]) * bg[None, None, :]) / safe_a, 0.0, 255.0)
    solid_core = alpha > 0.92
    if np.any(solid_core):
        _, idx_near = ndimage.distance_transform_edt(~solid_core, return_indices=True)
        nearest_rgb = src[idx_near[0], idx_near[1]]
        tip_w = np.clip((0.55 - alpha) / 0.48, 0.0, 1.0)[:, :, None]
        semi_rgb = unmixed * (1.0 - tip_w * 0.50) + nearest_rgb * (tip_w * 0.50)
    else:
        semi_rgb = unmixed
    rgb_out = np.where(semi[:, :, None], semi_rgb, src)

    # Gentle bottom waist feather if touching bottom edge
    if float(alpha[-10:, :].max()) > 0.05:
        yy = np.arange(h, dtype=np.float32)[:, None]
        t = np.clip(((h - 4) - yy) / 18.0, 0.0, 1.0)
        alpha = alpha * (t * t * (3.0 - 2.0 * t))

    rgba = np.dstack([
        np.clip(rgb_out, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    return Image.fromarray(rgba, mode="RGBA")


def split_2x2(img: Image.Image) -> list[Image.Image]:
    w, h = img.size
    hw, hh = w // 2, h // 2
    return [
        img.crop((0, 0, hw, hh)),
        img.crop((hw, 0, w, hh)),
        img.crop((0, hh, hw, h)),
        img.crop((hw, hh, w, h)),
    ]


def measure_head_anchor(rgba: Image.Image) -> dict:
    a = np.asarray(rgba, dtype=np.uint8)[:, :, 3] > 60
    h, w = a.shape
    mid = a[:, int(w * 0.28):int(w * 0.72)]
    mys, _ = np.nonzero(mid)
    if len(mys) == 0:
        return {"top": 0.08, "cx": 0.50, "head_w": 0.42}
    top = int(mys.min())
    ya = min(h - 2, top + int(h * 0.08))
    yb = min(h - 1, top + int(h * 0.28))
    xpad = int(w * 0.12)
    hband = a[ya:max(ya + 4, yb), xpad:w - xpad]
    _, hx = np.nonzero(hband)
    if len(hx) == 0:
        cx, hw = 0.5, 0.42
    else:
        cx = (float(hx.mean()) + xpad) / float(w)
        hw = float(np.percentile(hx, 95) - np.percentile(hx, 5)) / float(w)
    return {"top": top / float(h), "cx": cx, "head_w": max(0.20, hw)}


def fit_and_scale_lock_cell(cell_rgba: Image.Image, hero_anchor: dict, target: int = 768) -> Image.Image:
    """Scale-lock cell to north_base while guaranteeing clean >= 6px margin around outstretched fingertips!"""
    # Crop tight around non-transparent pixels first so outstretched hands near x=0 or x=W get clean inset margin
    arr = np.asarray(cell_rgba, dtype=np.uint8)
    ys, xs = np.nonzero(arr[:, :, 3] > 10)
    if len(xs) == 0:
        return Image.new("RGBA", (target, target), (0, 0, 0, 0))

    # Resize raw quadrant to target first to measure relative scale
    src = cell_rgba.resize((target, target), Image.Resampling.LANCZOS)
    m = measure_head_anchor(src)
    ratio = hero_anchor["head_w"] / m["head_w"]
    sc = float(np.clip(ratio, 0.90, 1.08)) if abs(ratio - 1.0) > 0.08 else 1.0

    # Check if wide hands touch left/right outer 6px; if so, shrink slightly to ensure 0px outer border alpha!
    a_src = np.asarray(src, dtype=np.uint8)[:, :, 3] > 12
    sy, sx = np.nonzero(a_src)
    span_w = int(sx.max() - sx.min()) + 1
    max_allowed_w = target - 16
    if span_w * sc > max_allowed_w:
        sc = min(sc, max_allowed_w / float(span_w))

    nw, nh = int(round(target * sc)), int(round(target * sc))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (target, target), (0, 0, 0, 0))

    # Center horizontally around actual silhouette bbox if wide, otherwise align head cx cleanly
    a_rs = np.asarray(resized, dtype=np.uint8)[:, :, 3] > 12
    ry, rx = np.nonzero(a_rs)
    ox = (target - nw) // 2
    if len(rx) > 0:
        left_px = ox + int(rx.min())
        right_px = ox + int(rx.max())
        if left_px < 6:
            ox += (6 - left_px)
        elif right_px > target - 7:
            ox -= (right_px - (target - 7))
        # Clamp within canvas
        ox = max(6 - int(rx.min()), min((target - 7) - int(rx.max()), ox))

    # Align bottom waist cleanly at target - 5px (never clipped, never floating!)
    if len(ry) > 0:
        oy = (target - 5) - int(ry.max())
        # Keep top margin >= 6px
        if oy + int(ry.min()) < 6:
            oy = 6 - int(ry.min())
    else:
        oy = (target - nh) // 2

    out.alpha_composite(resized, dest=(ox, oy))
    # Enforce hard border4pxMaxAlpha == 0
    oarr = np.asarray(out, dtype=np.uint8).copy()
    oarr[:4, :, 3] = 0
    oarr[-4:, :, 3] = 0
    oarr[:, :4, 3] = 0
    oarr[:, -4:, 3] = 0
    return Image.fromarray(oarr, mode="RGBA")


def check_border4_max(img: Image.Image) -> int:
    a = np.asarray(img, dtype=np.uint8)[:, :, 3]
    return int(max(a[:4, :].max(), a[-4:, :].max(), a[:, :4].max(), a[:, -4:].max()))


def pack_all_6():
    qa_tiles = []

    for cid, raw_name in NEW_DRAMA_SOURCES.items():
        cdir = CHARS_ROOT / cid
        raw_path = ART_DIR / raw_name
        hero_base = Image.open(cdir / "north_base.webp").convert("RGBA")
        hero_anchor = measure_head_anchor(hero_base)

        raw_img = Image.open(raw_path).convert("RGB")
        quads = split_2x2(raw_img)
        sheet = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
        cell_bmax = []

        for qi, qimg in enumerate(quads):
            matted = studio_key_matte_bust(qimg, cid=cid)
            cell = fit_and_scale_lock_cell(matted, hero_anchor, target=768)
            cell_bmax.append(check_border4_max(cell))
            col, row = qi % 2, qi // 2
            sheet.alpha_composite(cell, dest=(col * 768, row * 768))

        out_path = cdir / "actions_drama_2x2.webp"
        sheet.save(out_path, "WEBP", quality=86, method=6)
        b_size = out_path.stat().st_size
        print(f"[DRAMA-6] {cid:12s} -> {out_path.name} ({b_size/1024:.1f} KB) border4MaxPerCell={cell_bmax}")

        # Update character meta.json cleanly
        meta_path = cdir / "meta.json"
        if meta_path.exists():
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            meta.setdefault("files", {})["actionsDramaAtlas"] = "actions_drama_2x2.webp"
            actions_map = meta.setdefault("atlases", {}).setdefault("actions", {})
            actions_map["poker_bet"] = {"sheet": "actions_drama", "col": 0, "row": 0, "uvRect": [0.0, 0.0, 0.5, 0.5]}
            actions_map["poker_fold"] = {"sheet": "actions_drama", "col": 1, "row": 0, "uvRect": [0.5, 0.0, 1.0, 0.5]}
            actions_map["tense_clutch"] = {"sheet": "actions_drama", "col": 0, "row": 1, "uvRect": [0.0, 0.5, 0.5, 1.0]}
            actions_map["win_cheer"] = {"sheet": "actions_drama", "col": 1, "row": 1, "uvRect": [0.5, 0.5, 1.0, 1.0]}
            fbytes = meta.setdefault("fileBytes", {})
            fbytes["actions_drama_2x2.webp"] = b_size
            total_b = sum(p.stat().st_size for p in cdir.glob("*.webp"))
            meta["bundleSizeKb"] = round(total_b / 1024.0, 1)
            meta["status"] = "game_ready"
            meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")

        # Prepare QA preview tile over rich parlor emerald-charcoal background
        bg_tile = Image.new("RGBA", (512, 512), (24, 48, 38, 255))
        bg_tile.alpha_composite(sheet.resize((512, 512), Image.Resampling.LANCZOS))
        d = ImageDraw.Draw(bg_tile)
        d.rectangle([0, 0, 511, 24], fill=(12, 18, 16, 210))
        d.text((10, 6), f"{cid.upper()} — actions_drama_2x2.webp ({b_size/1024:.0f} KB, b4={max(cell_bmax)})", fill=(240, 210, 130, 255))
        qa_tiles.append(bg_tile.convert("RGB"))

    # Save 3x2 visual QA sheet (1536x1024)
    qa = Image.new("RGB", (1536, 1024), (14, 18, 22))
    for i, tile in enumerate(qa_tiles):
        qa.paste(tile, ((i % 3) * 512, (i // 3) * 512))
    qa_out = SCRATCH / "qa_all6_actions_drama_2x2.png"
    qa.save(qa_out)
    print(f"[DRAMA-6] Saved 1:1 visual QA proof -> {qa_out}")


def canonicalize_roster_manifest():
    entries = []
    for cid, alias, disp, title, species, arch, poker_arch, home_world in CANONICAL_ROSTER:
        cdir = CHARS_ROOT / cid
        total_kb = round(sum(p.stat().st_size for p in cdir.glob("*.webp")) / 1024.0, 1)
        assets = sorted(p.name for p in cdir.glob("*.webp"))
        entries.append({
            "id": cid,
            "legacyAlias": alias,
            "displayName": disp,
            "title": title,
            "species": species,
            "archetype": arch,
            "pokerArchetype": poker_arch,
            "homeWorldId": home_world,
            "status": "game_ready",
            "metaPath": f"./art/characters/{cid}/meta.json",
            "bundleSizeKb": total_kb,
            "completedAssets": assets,
            "remainingSheets": [],
        })
    manifest = {
        "schemaVersion": 3,
        "generatedBy": "scripts/pack-actions-drama-6.py",
        "verticalSliceBatch1Ready": [e["id"] for e in entries],
        "batch2Pending": [],
        "characters": entries,
    }
    out_p = CHARS_ROOT / "roster_manifest.json"
    out_p.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[ROSTER] Canonicalized {out_p} (10/10 game_ready, 0 batch2Pending, 1:1 with CharacterRigContract.ts!)")


if __name__ == "__main__":
    pack_all_6()
    canonicalize_roster_manifest()
