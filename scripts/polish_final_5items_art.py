"""
Final 5-Item Gold-Master Art Polish:
1. Extract `public/art/characters/peacock/north_poker_grip_cap.webp` directly from
   `peacock/actions_core_2x2.webp` bottom-left (`poker_peek`) quadrant — strictly ONLY Beau's
   front gripping fingers & gold-ringed right thumb cupping center chest — so Beau's 2-card
   Poker hold has a 100% pixel-aligned Layer-3 Paw Sandwich in BOTH Shots 07 & 11!
2. Restore the missing Bottom-Left mini peek index on `vegas_jumbo_1974/ace_spades.webp`
   (by mathematically rotating the crisp Top-Right mini A♠ peek index 180 deg) and patch
   cells 12 & 54 in BOTH `atlas_52.webp` & `atlas_52_hd.webp` so A♠ matches 4-corner A♥!
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

CHARS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
DECKS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\decks_v3")
SCRATCH = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914\scratch")


def extract_peacock_poker_grip_cap():
    """Extract Beau's center-cupped front fingers & gold-ringed thumb from actions_core_2x2 bottom-left!"""
    pdir = CHARS_ROOT / "peacock"
    act = Image.open(pdir / "actions_core_2x2.webp").convert("RGBA")
    W, H = act.size
    # Bottom-left quadrant (col=0, row=1) = poker_peek (center-cupped hands!)
    qw, qh = W // 2, H // 2
    quad = act.crop((0, qh, qw, H))
    arr = np.asarray(quad, dtype=np.float32)

    # Identify Beau's teal/blue-green feathered hands + golden ring in the lower-center chest band
    # (y in [0.68..0.90], x in [0.30..0.70]) EXCLUDING his bright crimson silk shirt!
    yy, xx = np.mgrid[0:qh, 0:qw].astype(np.float32)
    nx = xx / qw
    ny = yy / qh

    r, g, b, a = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    # Strictly teal/slate blue-green feathered fingers (B >= R - 2 and G >= R - 6 and brightness > 30) + gold ring!
    # Excludes ALL dark crimson/black shirt shadow & button strip pixels cleanly!
    is_teal_finger = (a > 140.0) & (b >= r - 2.0) & (g >= r - 6.0) & (np.maximum(g, b) > 28.0)
    is_gold_ring = (a > 140.0) & (r > 95.0) & (g > 72.0) & (b < 76.0) & (nx > 0.35) & (nx < 0.43) & (ny > 0.70) & (ny < 0.77)
    is_hand_color = is_teal_finger | is_gold_ring

    # Restrict strictly to Beau's actual fingers & knuckles band (y in [0.695..0.810], x in [0.34..0.66])
    # leaving the lower red shirt/buttons completely empty (alpha = 0)!
    left_oval = ((nx - 0.422) / 0.082) ** 2 + ((ny - 0.752) / 0.056) ** 2 <= 1.0
    right_oval = ((nx - 0.578) / 0.082) ** 2 + ((ny - 0.752) / 0.056) ** 2 <= 1.0
    hand_roi = left_oval | right_oval

    # Exclude upper neck feathers (ny < 0.698) and lower shirt buttons (ny > 0.808)
    cap_mask = is_hand_color & hand_roi & (ny >= 0.698) & (ny <= 0.808)
    # Remove any tiny isolated specks, keep only connected finger/hand components (> 120px)
    cap_mask = ndimage.binary_closing(cap_mask, iterations=1)
    lbl, nlbl = ndimage.label(cap_mask)
    clean_mask = np.zeros_like(cap_mask)
    for li in range(1, nlbl + 1):
        m = lbl == li
        if int(m.sum()) >= 120:
            clean_mask |= m
    soft_a = ndimage.gaussian_filter(clean_mask.astype(np.float32), sigma=1.1)
    wrist_fade = np.clip((nx - 0.340) / 0.035, 0, 1) * np.clip((0.660 - nx) / 0.035, 0, 1)
    final_a = np.clip(soft_a * wrist_fade * (a / 255.0), 0.0, 1.0)

    out = arr.copy()
    out[:, :, 3] = np.clip(final_a * 255.0, 0, 255)
    out_im = Image.fromarray(out.astype(np.uint8), mode="RGBA")
    out_path = pdir / "north_poker_grip_cap.webp"
    out_im.save(out_path, "WEBP", quality=92, method=6)
    # Visual check over a realistic 2-card red poker cup behind his fingers!
    cx0, cy0, cx1, cy1 = int(qw * 0.405), int(qh * 0.68), int(qw * 0.595), int(qh * 0.86)
    mock = Image.new("RGBA", (qw, qh), (24, 34, 28, 255))
    mock.alpha_composite(quad)
    red_card = Image.new("RGBA", (cx1 - cx0, cy1 - cy0), (172, 24, 32, 255))
    mock.alpha_composite(red_card, (cx0, cy0))
    mock.alpha_composite(out_im)
    mock.crop((int(qw * 0.25), int(qh * 0.55), int(qw * 0.75), int(qh * 0.95))).save(SCRATCH / "qa_beau_poker_grip.png")
    print(f"[BEAU-POKER-GRIP] Saved {out_path} ({int((final_a > 0.2).sum())} opaque grip px) + QA preview!")


def fix_vegas_ace_spades_four_corner():
    """Mirror Vegas Jumbo A♠ Top-Right mini peek index 180° into Bottom-Left to match 4-corner A♥!"""
    vdir = DECKS_ROOT / "vegas_jumbo_1974"
    p = vdir / "ace_spades.webp"
    im = Image.open(p).convert("RGBA")
    W, H = im.size  # 700 x 980
    # Top-Right mini peek index region (x in [0.85..0.97], y in [0.03..0.22])
    x0, y0, x1, y1 = int(round(W * 0.855)), int(round(H * 0.030)), int(round(W * 0.968)), int(round(H * 0.215))
    tr_crop = im.crop((x0, y0, x1, y1))
    bl_rot = tr_crop.rotate(180)
    # Paste at symmetric Bottom-Left corner (W - x1, H - y1)
    im.paste(bl_rot, (W - x1, H - y1))
    im.save(p, "WEBP", quality=93, method=6)

    for aname, q in [("atlas_52.webp", 90), ("atlas_52_hd.webp", 85)]:
        ap = vdir / aname
        atlas = Image.open(ap).convert("RGBA")
        cw, ch = atlas.width // 8, atlas.height // 7
        resized = im.resize((cw, ch), Image.Resampling.LANCZOS)
        for cidx in (12, 54):  # A♠ standard cell + extra Ace cell
            atlas.paste(resized, ((cidx % 8) * cw, (cidx // 8) * ch))
        atlas.save(ap, "WEBP", quality=q, method=6)
    print("[VEGAS-A♠] Added 180-deg symmetric Bottom-Left mini peek index & patched both atlases!")


if __name__ == "__main__":
    extract_peacock_poker_grip_cap()
    fix_vegas_ace_spades_four_corner()
