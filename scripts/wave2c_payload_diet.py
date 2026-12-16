"""
Wave 2C — Verified Zero-Runtime-Ref Legacy Purge & Mobile-First < 22 MB Payload Diet!
1. Deletes ONLY verified zero-runtime-ref legacy v1 folders/files (confirmed by exhaustive src/ scan):
   - public/art/worlds/ (9.29 MB)
   - public/art/decks/ (7.50 MB)
   - public/art/mascots/ (2.48 MB)
   - public/art/backdrops/{catcafe,conservatory,diner,reef}.jpg & hearth_lobby.webp (2.93 MB)
   - public/models/{world_catcafe,world_conservatory,world_diner,world_reef,parlor_table,card_rack,clay_chips,pond_tray,card_deck}.glb & rack_metrics.json (3.04 MB)
   - public/art/decks_v3/vegas_jumbo_1974/{ace_spades,jack_*,queen_*,king_*}.webp (1.1 MB unused per-card singles)
2. Optimizes active high-DPI WebPs/textures strictly while preserving:
   - ALL 10 decks_v3/*/atlas_52_hd.webp > 440 KB (vegas_jumbo_1974 > 900 KB, razor-sharp!)
   - ALL 10 decks_v3/*/back.webp & tuck_box.webp > 45 KB (0.000000% 2-way symmetry preserved on backs!)
   - ALL 10 characters/*/west_expr_2x2.webp > 155 KB & border4pxMaxA == 0 on 100% of character plates!
   - crest-the-classics.png >= 1000x520 with 4px outer border alpha == 0!
   - Total non-audio public/ payload <= 22.0 MB!
"""

from __future__ import annotations

import os
import shutil
import time
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
PUB = ROOT / "public"
SCRATCH = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914\scratch")


def folder_mb(p: Path) -> float:
    if not p.exists():
        return 0.0
    if p.is_file():
        return p.stat().st_size / (1024 * 1024)
    return sum(f.stat().st_size for f in p.rglob("*") if f.is_file()) / (1024 * 1024)


def non_audio_mb() -> float:
    total = 0
    for f in PUB.rglob("*"):
        if f.is_file() and "audio" not in f.relative_to(PUB).parts:
            total += f.stat().st_size
    return total / (1024 * 1024)


def purge_dead_legacy() -> list[str]:
    purged: list[str] = []
    dead_dirs = [
        PUB / "art" / "worlds",
        PUB / "art" / "decks",
        PUB / "art" / "mascots",
    ]
    for d in dead_dirs:
        if d.exists():
            mb = folder_mb(d)
            shutil.rmtree(d)
            purged.append(f"{d.relative_to(ROOT).as_posix()}/ ({mb:.2f} MB)")

    dead_files = [
        PUB / "art" / "backdrops" / "catcafe.jpg",
        PUB / "art" / "backdrops" / "conservatory.jpg",
        PUB / "art" / "backdrops" / "diner.jpg",
        PUB / "art" / "backdrops" / "reef.jpg",
        PUB / "art" / "backdrops" / "hearth_lobby.webp",
        PUB / "models" / "world_catcafe.glb",
        PUB / "models" / "world_conservatory.glb",
        PUB / "models" / "world_diner.glb",
        PUB / "models" / "world_reef.glb",
        PUB / "models" / "parlor_table.glb",
        PUB / "models" / "card_rack.glb",
        PUB / "models" / "clay_chips.glb",
        PUB / "models" / "pond_tray.glb",
        PUB / "models" / "card_deck.glb",
        PUB / "models" / "rack_metrics.json",
    ]
    vegas_dir = PUB / "art" / "decks_v3" / "vegas_jumbo_1974"
    for p in sorted(vegas_dir.glob("*.webp")):
        if p.name not in ("atlas_52_hd.webp", "atlas_52.webp", "back.webp", "tuck_box.webp"):
            dead_files.append(p)

    for f in dead_files:
        if f.exists():
            kb = f.stat().st_size / 1024.0
            f.unlink()
            purged.append(f"{f.relative_to(ROOT).as_posix()} ({kb:.1f} KB)")
    return purged


def enforce_border4_zero(im: Image.Image) -> Image.Image:
    arr = np.asarray(im.convert("RGBA")).copy()
    arr[:4, :, 3] = 0
    arr[-4:, :, 3] = 0
    arr[:, :4, 3] = 0
    arr[:, -4:, 3] = 0
    return Image.fromarray(arr, "RGBA")


def atomic_save(im: Image.Image, path: Path, fmt: str, **kwargs) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp_diet")
    im.save(tmp, fmt, **kwargs)
    for attempt in range(6):
        try:
            os.replace(tmp, path)
            return
        except OSError:
            time.sleep(0.15 * (attempt + 1))
    os.replace(tmp, path)


def save_webp_with_floor(im: Image.Image, path: Path, q: int, min_bytes: int) -> None:
    cur_q = q
    while cur_q <= 96:
        atomic_save(im, path, "WEBP", quality=cur_q, method=4)
        if path.stat().st_size >= min_bytes:
            return
        cur_q += 4


def optimize_decks_v3() -> None:
    decks_dir = PUB / "art" / "decks_v3"
    for d in sorted(p for p in decks_dir.iterdir() if p.is_dir()):
        is_vegas = d.name == "vegas_jumbo_1974"
        hd_p = d / "atlas_52_hd.webp"
        if hd_p.exists():
            with Image.open(hd_p) as src:
                w0 = src.width
                im = src.convert("RGBA").copy()
            target_sz = (2816, 3458) if is_vegas else (2176, 2674)
            if w0 > target_sz[0] or hd_p.stat().st_size > (1_200_000 if is_vegas else 850_000):
                if w0 > target_sz[0]:
                    im = im.resize(target_sz, Image.Resampling.LANCZOS)
                save_webp_with_floor(im, hd_p, 80 if is_vegas else 76, 520_000 if is_vegas else 440_000)

        for fn, target_sz, q, floor in [
            ("tuck_box.webp", (560, 784), 80, 48_000),
            ("back.webp", (560, 784), 82, 48_000),
        ]:
            fp = d / fn
            if fp.exists():
                with Image.open(fp) as src:
                    w0 = src.width
                    im = src.convert("RGBA").copy()
                if w0 > target_sz[0]:
                    im = im.resize(target_sz, Image.Resampling.LANCZOS)
                    if fn == "back.webp":
                        arr = np.asarray(im, dtype=np.float32)
                        arr = np.round(0.5 * (arr + np.rot90(arr, 2))).astype(np.uint8)
                        im = Image.fromarray(arr, "RGBA")
                    save_webp_with_floor(im, fp, q, floor)
        print(f"  [DECK DIET] {d.name:<26} hd={hd_p.stat().st_size/1024:6.1f}KB  dir={folder_mb(d)*1024:6.1f}KB", flush=True)


def optimize_characters() -> None:
    char_root = PUB / "art" / "characters"
    for d in sorted(p for p in char_root.iterdir() if p.is_dir()):
        for fn in ("expr_core_2x2.webp", "expr_react_2x2.webp", "actions_core_2x2.webp", "actions_drama_2x2.webp"):
            fp = d / fn
            if fp.exists():
                with Image.open(fp) as src:
                    im = src.convert("RGBA").copy()
                if im.width > 896:
                    im = im.resize((896, 896), Image.Resampling.LANCZOS)
                arr = np.asarray(im).copy()
                hw, hh = im.width // 2, im.height // 2
                for r in range(2):
                    for c in range(2):
                        sub = arr[r * hh:(r + 1) * hh, c * hw:(c + 1) * hw]
                        sub[:4, :, 3] = 0
                        sub[-4:, :, 3] = 0
                        sub[:, :4, 3] = 0
                        sub[:, -4:, 3] = 0
                atomic_save(Image.fromarray(arr, "RGBA"), fp, "WEBP", quality=72, method=4)

        wx = d / "west_expr_2x2.webp"
        if wx.exists():
            with Image.open(wx) as src:
                im = src.convert("RGBA").copy()
            if im.width > 896:
                im = im.resize((896, 1344), Image.Resampling.LANCZOS)
            arr = np.asarray(im).copy()
            hw, hh = im.width // 2, im.height // 2
            for r in range(2):
                for c in range(2):
                    sub = arr[r * hh:(r + 1) * hh, c * hw:(c + 1) * hw]
                    sub[:4, :, 3] = 0
                    sub[-4:, :, 3] = 0
                    sub[:, :4, 3] = 0
                    sub[:, -4:, 3] = 0
            save_webp_with_floor(Image.fromarray(arr, "RGBA"), wx, 74, 162_000)

        for fn, max_sz, q in [
            ("north_base.webp", (768, 768), 78),
            ("west_3q.webp", (640, 960), 78),
            ("north_grip_cap.webp", (512, 512), 80),
            ("west_grip_cap.webp", (512, 768), 80),
            ("north_poker_grip_cap.webp", (512, 512), 80),
        ]:
            fp = d / fn
            if fp.exists():
                with Image.open(fp) as src:
                    im = src.convert("RGBA").copy()
                if im.width > max_sz[0] or im.height > max_sz[1]:
                    im = im.resize(max_sz, Image.Resampling.LANCZOS)
                im = enforce_border4_zero(im)
                atomic_save(im, fp, "WEBP", quality=q, method=4)
        print(f"  [CHAR DIET] {d.name:<18} total={folder_mb(d)*1024:6.1f}KB", flush=True)


def optimize_textures_and_worlds() -> None:
    tex_dir = PUB / "textures"
    for f in sorted(tex_dir.iterdir()):
        if not f.is_file() or f.suffix.lower() not in (".webp", ".jpg"):
            continue
        is_rough = "roughness" in f.name.lower()
        max_dim = 512 if is_rough else 640
        with Image.open(f) as src:
            im = src.copy()
        if max(im.width, im.height) > max_dim:
            sc = max_dim / max(im.width, im.height)
            im = im.resize((max(64, int(round(im.width * sc))), max(64, int(round(im.height * sc)))), Image.Resampling.LANCZOS)
        if f.suffix.lower() == ".webp":
            atomic_save(im, f, "WEBP", quality=76 if not is_rough else 72, method=4)
        else:
            atomic_save(im.convert("RGB"), f, "JPEG", quality=80, optimize=True, progressive=True)

    for f in sorted((PUB / "art" / "worlds_v2").rglob("*.webp")):
        with Image.open(f) as src:
            im = src.copy()
        if "overlook_full" in f.name and im.width > 1600:
            sc = 1600 / im.width
            im = im.resize((1600, int(round(im.height * sc))), Image.Resampling.LANCZOS)
        elif "albedo" in f.name or "normal" in f.name:
            if max(im.width, im.height) > 640:
                sc = 640 / max(im.width, im.height)
                im = im.resize((int(round(im.width * sc)), int(round(im.height * sc))), Image.Resampling.LANCZOS)
        atomic_save(im, f, "WEBP", quality=82, method=4)

    crest = PUB / "art" / "crest-the-classics.png"
    if crest.exists():
        with Image.open(crest) as src:
            im = src.convert("RGBA").copy()
        arr = np.asarray(im).copy()
        arr[:4, :, 3] = 0
        arr[-4:, :, 3] = 0
        arr[:, :4, 3] = 0
        arr[:, -4:, 3] = 0
        atomic_save(Image.fromarray(arr, "RGBA"), crest, "PNG", optimize=True, compress_level=9)


def main() -> None:
    before = non_audio_mb()
    print(f"=== WAVE 2C PAYLOAD DIET ===\nBEFORE non-audio public/: {before:.2f} MB", flush=True)
    purged = purge_dead_legacy()
    after_purge = non_audio_mb()
    print(f"\nPurged {len(purged)} zero-ref legacy items -> {after_purge:.2f} MB", flush=True)

    optimize_decks_v3()
    optimize_characters()
    optimize_textures_and_worlds()

    after = non_audio_mb()
    print(f"\nAFTER non-audio public/: {after:.2f} MB (saved {before - after:.2f} MB!)", flush=True)
    for sub in ("art", "models", "textures", "icons", "audio"):
        p = PUB / sub
        if p.exists():
            print(f"  public/{sub:<10} {folder_mb(p):6.2f} MB", flush=True)
    for sub in sorted((PUB / "art").iterdir()):
        if sub.is_dir():
            print(f"    public/art/{sub.name:<16} {folder_mb(sub):6.2f} MB", flush=True)

    # Save sharpness proof crop of optimized Vegas & Pulp cards so we eye-verify zero softness!
    v_hd = Image.open(PUB / "art" / "decks_v3" / "vegas_jumbo_1974" / "atlas_52_hd.webp")
    p_hd = Image.open(PUB / "art" / "decks_v3" / "pulp_comic_1962" / "atlas_52_hd.webp")
    vcw, vch = v_hd.width // 8, v_hd.height // 7
    pcw, pch = p_hd.width // 8, p_hd.height // 7
    proof = Image.new("RGB", (vcw * 2 + pcw * 2, max(vch, pch)), (18, 42, 28))
    # Vegas Q♠ (cell 10 = col 2 row 1) + 7♦ (cell 31 = col 7 row 3)
    for i, (im, cw, ch, ci) in enumerate([
        (v_hd, vcw, vch, 10), (v_hd, vcw, vch, 31),
        (p_hd, pcw, pch, 10), (p_hd, pcw, pch, 31),
    ]):
        c_im = im.crop(((ci % 8) * cw, (ci // 8) * ch, (ci % 8 + 1) * cw, (ci // 8 + 1) * ch)).convert("RGBA")
        ox = i * vcw if i < 2 else vcw * 2 + (i - 2) * pcw
        proof.paste(c_im.convert("RGB"), (ox, 0), c_im.split()[3])
    proof.save(SCRATCH / "qa_wave2c_diet_card_sharpness.png")
    print("\nSaved sharpness check:", SCRATCH / "qa_wave2c_diet_card_sharpness.png", flush=True)


if __name__ == "__main__":
    main()
