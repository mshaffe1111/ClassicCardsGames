import os
import sys
import numpy as np
from PIL import Image

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
ART_DIR = os.path.join(REPO_ROOT, "public", "art")

# VALIDATE-ONLY MODE:
# Curated Ultra-HD studio assets under public/art/** are protected and NEVER overwritten.
REQUIRED_ASSETS = [
    ("crest-the-classics.png", 1200, 520, True),
    ("mascots/mochi.png", 512, 512, "if_rgba"),
    ("mascots/barnaby.png", 512, 512, "if_rgba"),
    ("mascots/vesper.png", 512, 512, "if_rgba"),
    ("mascots/pip.png", 512, 512, "if_rgba"),
    ("worlds/reef.png", 768, 432, False),
    ("worlds/catcafe.png", 768, 432, False),
    ("worlds/conservatory.png", 768, 432, False),
    ("worlds/diner.png", 768, 432, False),
    ("decks/classic_crisp.png", 512, 716, False),
    ("decks/four_color_pro.png", 512, 716, False),
    ("decks/reef_nautical.png", 512, 716, False),
    ("decks/cozy_botanical.png", 512, 716, False),
    ("backdrops/reef.jpg", 1280, 720, False),
    ("backdrops/catcafe.jpg", 1280, 720, False),
    ("backdrops/conservatory.jpg", 1280, 720, False),
    ("backdrops/diner.jpg", 1280, 720, False),
]


def validate_art_only():
    print("[build:art] Validate-only check (protected public/art/** will NOT be overwritten)...")
    errors = []

    for rel_path, min_w, min_h, alpha_rule in REQUIRED_ASSETS:
        full_path = os.path.join(ART_DIR, rel_path)
        if not os.path.exists(full_path):
            errors.append(f"Missing required art asset: public/art/{rel_path}")
            continue

        with Image.open(full_path) as img:
            img.load()
            w, h = img.size
            mode = img.mode
            if w < min_w or h < min_h:
                errors.append(f"public/art/{rel_path} size {w}x{h} below required {min_w}x{min_h}")
                continue

            check_border = alpha_rule is True or (alpha_rule == "if_rgba" and mode == "RGBA")
            if alpha_rule is True and mode != "RGBA":
                errors.append(f"public/art/{rel_path} must have RGBA alpha channel (got {mode})")
                continue

            if check_border:
                arr = np.array(img.convert("RGBA"))
                border = 4
                max_a = max(
                    int(arr[:border, :, 3].max()),
                    int(arr[-border:, :, 3].max()),
                    int(arr[:, :border, 3].max()),
                    int(arr[:, -border:, 3].max()),
                )
                if max_a != 0:
                    errors.append(
                        f"Alpha-halo violation in public/art/{rel_path}: max 4px border alpha = {max_a} (expected 0)"
                    )
                    continue
                print(f"  [PASS] public/art/{rel_path}: {w}x{h} {mode} (4px border alpha === 0)")
            else:
                print(f"  [PASS] public/art/{rel_path}: {w}x{h} {mode}")

    if errors:
        for err in errors:
            print(f"  [FAIL] {err}", file=sys.stderr)
        sys.exit(1)

    print("[build:art] All protected Ultra-HD art assets verified!")


if __name__ == "__main__":
    validate_art_only()
