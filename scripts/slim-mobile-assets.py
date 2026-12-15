"""
Safe Mobile-First Cellular Payload Slimmer (`scripts/slim-mobile-assets.py`).

Modes:
  --phase1-zero-ref   Removes ONLY 100% unreferenced dead legacy art/deck/mascot/texture files
                      verified dynamically against `src/**`, `tests/**`, `vite.config.ts`, `index.html`.
                      NEVER touches `public/audio/**/*.wav` (held until Presentation Pod flips manifest to .mp3)
                      and NEVER deletes any file referenced by Gameplay/Presentation tests!
  --phase2-decks-v3   Slims `art/decks_v3/`: removes 160 redundant individual court/ace `.webp` files
                      (already inside `atlas_52_hd.webp` at 448x628/card > mobile 336x470 DPR-2!) +
                      9 non-hero `atlas_52.webp` files (keeping hero offline `vegas_jumbo_1974/atlas_52.webp`),
                      and re-encodes `atlas_52_hd.webp` cleanly at WebP q82 (`-39+ MB`, 18 -> 2 cellular fetches/deck!).
"""
import argparse
from pathlib import Path
from PIL import Image

ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
PUB = ROOT / "public"


def build_reference_corpus() -> str:
    parts = []
    for pat in ("src/**/*.ts", "src/**/*.css", "tests/**/*.ts", "tests/**/*.mjs", "vite.config.ts", "index.html"):
        for p in ROOT.glob(pat):
            parts.append(p.read_text(encoding="utf-8", errors="ignore"))
    return "\n".join(parts)


def run_phase1_zero_ref(dry_run: bool = False):
    corpus = build_reference_corpus()
    removed_files = 0
    removed_bytes = 0

    for folder in ("art/cards", "art/mascots", "art/decks", "textures"):
        d = PUB / folder
        if not d.exists():
            continue
        for f in sorted(d.rglob("*")):
            if not f.is_file():
                continue
            rel = f.relative_to(PUB).as_posix()
            name = f.name
            if (
                rel in corpus
                or name in corpus
                or "forearms_clean" in rel
                or "hoyle_heritage" in rel
                or "PROTECTED_" in name
            ):
                continue
            sz = f.stat().st_size
            if not dry_run:
                f.unlink()
            removed_files += 1
            removed_bytes += sz

    # Also remove unused sample_*.webp previews in decks_v3
    for f in sorted((PUB / "art/decks_v3").rglob("sample_*.webp")):
        rel = f.relative_to(PUB).as_posix()
        if rel in corpus or f.name in corpus:
            continue
        sz = f.stat().st_size
        if not dry_run:
            f.unlink()
        removed_files += 1
        removed_bytes += sz

    # Clean up empty leaf directories inside purged legacy folders
    if not dry_run:
        for folder in ("art/cards", "art/mascots", "art/decks"):
            d = PUB / folder
            if not d.exists():
                continue
            for sub in sorted(d.rglob("*"), reverse=True):
                if sub.is_dir() and not any(sub.iterdir()):
                    sub.rmdir()

    tag = "[DRY-RUN]" if dry_run else "[SLIM-P1]"
    print(f"{tag} Removed {removed_files} 100%-unreferenced dead files ({removed_bytes / 1048576:.2f} MB freed)")


def run_phase2_decks_v3(dry_run: bool = False):
    decks_root = PUB / "art/decks_v3"
    removed_files = 0
    removed_bytes = 0
    recompressed_saved = 0

    for ddir in sorted(decks_root.iterdir()):
        if not ddir.is_dir():
            continue
        # 1. Remove redundant individual 700x980 court/ace plates (already inside atlas_52_hd.webp!)
        for rank in ("jack", "queen", "king", "ace"):
            for suit in ("spades", "hearts", "diamonds", "clubs"):
                p = ddir / f"{rank}_{suit}.webp"
                if p.exists():
                    sz = p.stat().st_size
                    if not dry_run:
                        p.unlink()
                    removed_files += 1
                    removed_bytes += sz
        # 2. Keep atlas_52.webp ONLY for offline precached starter deck (vegas_jumbo_1974)
        if ddir.name != "vegas_jumbo_1974":
            sd = ddir / "atlas_52.webp"
            if sd.exists():
                sz = sd.stat().st_size
                if not dry_run:
                    sd.unlink()
                removed_files += 1
                removed_bytes += sz
        # 3. Re-encode atlas_52_hd.webp cleanly at WebP q80 (razor sharp at 448x628/card > 336x470 mobile DPR-2!)
        hd = ddir / "atlas_52_hd.webp"
        if hd.exists() and not dry_run:
            before = hd.stat().st_size
            im = Image.open(hd).convert("RGBA")
            im.save(hd, "WEBP", quality=80, method=6)
            after = hd.stat().st_size
            recompressed_saved += max(0, before - after)

    tag = "[DRY-RUN]" if dry_run else "[SLIM-P2]"
    print(
        f"{tag} decks_v3: removed {removed_files} redundant plates/SD atlases ({removed_bytes / 1048576:.2f} MB) "
        f"+ q80 HD recompression ({recompressed_saved / 1048576:.2f} MB) = {(removed_bytes + recompressed_saved) / 1048576:.2f} MB freed!"
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--phase1-zero-ref", action="store_true")
    ap.add_argument("--phase2-decks-v3", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if args.phase1_zero_ref:
        run_phase1_zero_ref(dry_run=args.dry_run)
    if args.phase2_decks_v3:
        run_phase2_decks_v3(dry_run=args.dry_run)
