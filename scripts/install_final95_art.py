"""
Install final 95+ certification art upgrades:
1. House of Ten Cast `jack_clubs.webp`: gritty Laika stop-motion flannel-shirt tankard & pretzel Gus
   (100% identical clay/fur craft to J♥, ZERO cartoon waistcoat/bow-tie!), 180-deg welded & patched into both atlases!
2. Tortoise (`tortoise/west_3q_blink_eyes.webp`): pixel-aligned, color-matched organic wrinkled leathery eyelids
   extracted cleanly from `tortoise_west_3q_blink_clean_1797291862016.jpg`!
3. Magpie (`magpie/west_3q_blink_eyes.webp`): pixel-aligned, color-matched matte feathered dark eyelids
   extracted cleanly from `magpie_west_3q_blink_v2_1797291869295.jpg`!
4. Refreshes `qa_stage6_all10_blinks.png` and `qa_stage6_all10_decks_jacks.png`.
"""
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
import polish_stage6_final95_art as deck_mod
import polish_stage6_redteam_art as blink_mod

ART_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
CHARS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\characters")
DECKS_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\decks_v3")


def install_gritty_gus_jack_clubs():
    ddir = DECKS_ROOT / "house_of_ten_cast"
    raw = Image.open(ART_DIR / "jack_clubs_gus_upright_1797291863222.jpg").convert("RGB")
    card_path = ddir / "jack_clubs.webp"
    card = Image.open(card_path).convert("RGBA")
    c_arr = np.asarray(card.convert("RGB"), dtype=np.float32)

    x0, y0, x1, y1 = 166, 134, 534, 846
    w_in, h_in = x1 - x0, y1 - y0
    bg_target = np.median(c_arr[y0 + 8 : y0 + 26, x0 + 8 : x0 + 26].reshape(-1, 3), axis=0)
    portrait = deck_mod.extract_and_match_bg(raw, bg_target, tol=22.0)

    # Tight foreground crop keeping tousled hair, ears, brass mug, plaid shoulders & pretzel cleanly inside frame
    p_arr = np.asarray(portrait, dtype=np.float32)
    fg = np.linalg.norm(p_arr - bg_target[None, None, :], axis=2) > 16.0
    ys, xs = np.where(fg)
    portrait = portrait.crop((
        max(0, int(xs.min()) - 10),
        max(0, int(ys.min()) - 14),
        min(portrait.width, int(xs.max()) + 10),
        min(portrait.height, int(ys.max())),
    ))

    bg_tuple = tuple(int(round(v)) for v in bg_target)
    welded_img, rot_var = deck_mod.weld_double_headed(
        portrait,
        w_in,
        h_in,
        bg_tuple,
        sash_bands=[(11.5, (92, 16, 22)), (9.5, (226, 178, 68)), (5.8, (186, 22, 34))],
        diamond_bands=[(22.0, (92, 16, 22)), (19.5, (226, 178, 68)), (13.5, (186, 22, 34))],
        top_margin=14,
        target_h_frac=0.535,
        scale_boost=1.06,
    )
    card.paste(welded_img, (x0, y0))
    card.save(card_path, "WEBP", quality=93, method=6)
    deck_mod.patch_atlas_cell(ddir, card, 3 * 13 + 9)  # cell 48 = J♣
    print(f"[GUS-J♣] Installed gritty Laika clay flannel/mug Gus! rotVar={rot_var:.4f}%")


def extract_aligned_blink_patch(char_id: str, gen_jpg: Path, max_shift: int = 16):
    """
    Aligns a full-character blink render to `west_3q.webp` via head-collar NCC alignment,
    color-matches the surrounding skin ring to eliminate any tone seam, and extracts ONLY
    the softly feathered closed-eyelid sockets into `west_3q_blink_eyes.webp`!
    """
    cdir = CHARS_ROOT / char_id
    west = Image.open(cdir / "west_3q.webp").convert("RGBA")
    W, H = west.size
    gen = Image.open(gen_jpg).convert("RGB").resize((W, H), Image.Resampling.LANCZOS)
    meta = json.loads((cdir / "meta.json").read_text())
    rx, ry, rw, rh = meta["westBlinkRect"]
    x0 = int(round(rx * W))
    y0 = int(round(ry * H))
    pw = max(2, int(round(rw * W)))
    ph = max(2, int(round(rh * H)))

    w_arr = np.asarray(west, dtype=np.float32)
    g_arr = np.asarray(gen, dtype=np.float32)

    # 1. Align head region (above & below eyes, excluding eyeballs themselves!) via coarse-to-fine SAD search
    hy0 = max(0, y0 - int(ph * 0.9))
    hy1 = min(H, y0 + ph + int(ph * 1.1))
    hx0 = max(0, x0 - int(pw * 0.45))
    hx1 = min(W, x0 + pw + int(pw * 0.45))

    ref_patch = w_arr[hy0:hy1, hx0:hx1, :3]
    ref_alpha = w_arr[hy0:hy1, hx0:hx1, 3] > 200.0
    # Exclude eye strip itself from alignment matching so open-vs-closed eyes don't bias shift!
    eye_local_y0 = y0 - hy0
    eye_local_y1 = y0 + ph - hy0
    eye_local_x0 = x0 - hx0
    eye_local_x1 = x0 + pw - hx0
    align_mask = ref_alpha.copy()
    align_mask[max(0, eye_local_y0):min(align_mask.shape[0], eye_local_y1),
               max(0, eye_local_x0):min(align_mask.shape[1], eye_local_x1)] = False

    best_score = 1e18
    best_dx, best_dy = 0, 0
    for dy in range(-max_shift, max_shift + 1, 2):
        for dx in range(-max_shift, max_shift + 1, 2):
            gy0, gx0 = hy0 + dy, hx0 + dx
            gy1, gx1 = gy0 + (hy1 - hy0), gx0 + (hx1 - hx0)
            if gy0 < 0 or gx0 < 0 or gy1 > H or gx1 > W:
                continue
            cand = g_arr[gy0:gy1, gx0:gx1, :3]
            diff = np.abs(cand[align_mask] - ref_patch[align_mask]).mean()
            if diff < best_score:
                best_score = diff
                best_dx, best_dy = dx, dy
    # Refine ±2px at 1px step
    cdx, cdy = best_dx, best_dy
    for dy in range(cdy - 2, cdy + 3):
        for dx in range(cdx - 2, cdx + 3):
            gy0, gx0 = hy0 + dy, hx0 + dx
            gy1, gx1 = gy0 + (hy1 - hy0), gx0 + (hx1 - hx0)
            if gy0 < 0 or gx0 < 0 or gy1 > H or gx1 > W:
                continue
            cand = g_arr[gy0:gy1, gx0:gx1, :3]
            diff = np.abs(cand[align_mask] - ref_patch[align_mask]).mean()
            if diff < best_score:
                best_score = diff
                best_dx, best_dy = dx, dy

    # 2. Extract shifted eye patch + color-match surrounding brow/cheek ring to west_3q.webp!
    w_roi = w_arr[y0 : y0 + ph, x0 : x0 + pw, :3]
    w_roi_a = w_arr[y0 : y0 + ph, x0 : x0 + pw, 3]
    g_roi = g_arr[y0 + best_dy : y0 + ph + best_dy, x0 + best_dx : x0 + pw + best_dx, :3].copy()

    # Use skin ring around perimeter of alignment box for exact gain/offset color match
    cand_head = g_arr[hy0 + best_dy : hy1 + best_dy, hx0 + best_dx : hx1 + best_dx, :3]
    ref_mean = ref_patch[align_mask].mean(axis=0)
    cand_mean = cand_head[align_mask].mean(axis=0)
    ref_std = ref_patch[align_mask].std(axis=0) + 1e-4
    cand_std = cand_head[align_mask].std(axis=0) + 1e-4
    gain = np.clip(ref_std / cand_std, 0.82, 1.22)
    g_matched = np.clip((g_roi - cand_mean[None, None, :]) * gain[None, None, :] + ref_mean[None, None, :], 0, 255)

    # 3. Build organic difference-driven soft alpha mask strictly around the changed eye sockets (ZERO border cut!)
    #    Keep pixels where open-vs-closed differs OR inside the existing blink socket mask, smoothly feathered!
    existing = Image.open(cdir / "west_3q_blink_eyes.webp").convert("RGBA")
    ex_a = np.asarray(existing.resize((pw, ph), Image.Resampling.BILINEAR), dtype=np.float32)[:, :, 3] / 255.0
    # Dilate existing socket mask slightly (+4px) to include natural lid crease shadow, then feather smoothly
    socket_core = ndimage.binary_dilation(ex_a > 0.25, iterations=4)
    # Also include strong pixel difference between open & closed eyes inside the patch interior
    rgb_diff = np.linalg.norm(g_matched - w_roi, axis=2)
    diff_mask = (rgb_diff > 18.0)
    # Border taper so outer 5px of patch always fades cleanly to 0 alpha
    yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
    edge_fade = (
        np.clip(xx / 6.0, 0, 1)
        * np.clip((pw - 1 - xx) / 6.0, 0, 1)
        * np.clip(yy / 5.0, 0, 1)
        * np.clip((ph - 1 - yy) / 5.0, 0, 1)
    )
    combined = np.clip(
        ndimage.gaussian_filter((socket_core | diff_mask).astype(np.float32), sigma=2.6) * 1.18,
        0.0,
        1.0,
    )
    # Keep 100% solid alpha over the inner eye core so zero open eyeball bleeds through!
    inner_solid = ndimage.gaussian_filter((ex_a > 0.65).astype(np.float32), sigma=1.2)
    final_alpha = np.clip(np.maximum(combined, inner_solid) * edge_fade, 0.0, 1.0)
    # Respect original character alpha silhouette (never paint outside head contour!)
    final_alpha *= np.clip(w_roi_a / 255.0, 0.0, 1.0)

    out_arr = np.zeros((ph, pw, 4), dtype=np.uint8)
    out_arr[:, :, :3] = np.clip(g_matched, 0, 255).astype(np.uint8)
    out_arr[:, :, 3] = np.clip(final_alpha * 255.0, 0, 255).astype(np.uint8)

    out_path = cdir / "west_3q_blink_eyes.webp"
    Image.fromarray(out_arr, mode="RGBA").save(out_path, "WEBP", quality=93, method=6)
    print(f"[{char_id.upper()}-BLINK] Extracted aligned organic blink patch shift=({best_dx},{best_dy}) diff={best_score:.2f} -> {out_path}")


if __name__ == "__main__":
    install_gritty_gus_jack_clubs()
    extract_aligned_blink_patch("tortoise", ART_DIR / "tortoise_west_3q_blink_clean_1797291862016.jpg")
    extract_aligned_blink_patch("magpie", ART_DIR / "magpie_west_3q_blink_v2_1797291869295.jpg")
    deck_mod.rebuild_unobstructed_contact_sheets()
    blink_mod.build_all10_blinks_sheet()
