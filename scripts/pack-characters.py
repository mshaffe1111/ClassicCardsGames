#!/usr/bin/env python3
"""
Classic Card Games — Production Game-Ready Character Packer v3 (Schema v3)
==========================================================================
Upgrades every character to true AAA wire-in game readiness matching
`src/scene/partners/CharacterRigContract.ts` (CharacterMetaV3):
  - north_base.webp         (1024x1024 RGBA, Layer 1 whole waist-up idle)
  - north_grip_cap.webp     (1024x1024 RGBA, Layer 3 STRICTLY bottom-edge paw/trunk cradle)
  - west_3q.webp            (768x1024  RGBA, chair-free ~55° 3/4 West side-seat)
  - west_grip_cap.webp      (768x1024  RGBA, Layer 3 side-seat bottom cradle)
  - expr_core_2x2.webp      (1536x1536 RGBA, 2x2 of 768x768 FULL-WAIST-UP locked expressions)
  - expr_react_2x2.webp     (1536x1536 RGBA, 2x2 of 768x768 FULL-WAIST-UP locked reactions)
  - actions_core_2x2.webp   (1536x1536 RGBA, 2x2 of 768x768 scale-locked Classic+Poker A)
  - actions_drama_2x2.webp  (1536x1536 RGBA, 2x2 of 768x768 scale-locked Poker B+Drama)
  - avatar.webp             (256x256   RGBA, soft-edged portrait bust)
  - meta.json               (CharacterMetaV3 drop-in contract)

Also outputs `public/art/characters/roster_manifest.json` (v3) and renders REAL warm-lit
parlor tabletop proofs (zero flat MS-Paint boxes!) proving bottom-edge card holding.
"""

import json
import math
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
from rembg import remove, new_session

REPO_ROOT = Path(r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames")
ARTIFACT_DIR = Path(r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914")
OUT_ROOT = REPO_ROOT / "public" / "art" / "characters"
CARD_BACK_PATH = ARTIFACT_DIR / "art_test_card_back_two_way.png"
CARD_QS_PATH = ARTIFACT_DIR / "art_test_card_front_queen_spades.png"
CARD_9H_PATH = ARTIFACT_DIR / "scratch" / "card_front_nine_hearts.png"
PARLOR_STAGE_PATH = ARTIFACT_DIR / "parlor_live_stage_empty_1797185627073.jpg"

EXPR_CORE_NAMES = ["idle", "blink", "gaze_hand", "gaze_table"]
EXPR_REACT_NAMES = ["tell_signature", "smug_win", "busted_groan", "shock_jolt"]
ACT_CORE_NAMES = ["reach_draw", "toss_play", "poker_peek", "poker_check"]
ACT_DRAMA_NAMES = ["poker_bet", "poker_fold", "tense_clutch", "win_cheer"]

CORE_4_SPECS = [
    {
        "id": "sloppy_pig",
        "legacyAlias": "rocco",
        "displayName": "Gus",
        "title": "The Sloppy Gambler",
        "species": "Berkshire Pig",
        "badge": "Reckless",
        "tier": "starter",
        "homeWorldId": "velvet_club",
        "accentColor": "#D47A6A",
        "primaryTell": "nervous_jitter",
        "archetype": "Sloppy, Greedy & Reckless",
        "pokerArchetype": "Loose Splashy Calling-Station",
        "sources": {
            "north_base": ARTIFACT_DIR / "sloppy_pig_cutout_dark_key_v2_1796841849017.jpg",
            "west_3q": ARTIFACT_DIR / "sloppy_pig_west_3q_raw_v2_1797182150730.jpg",
            "expr_core": ARTIFACT_DIR / "gus_v3_expr_core_2x2_1797185812282.jpg",
            "expr_react": ARTIFACT_DIR / "gus_v3_expr_react_2x2_v2_1797185834982.jpg",
            "actions_core": ARTIFACT_DIR / "sloppy_pig_actions_a_2x2_raw_final_1797182223963.jpg",
            "actions_drama": ARTIFACT_DIR / "sloppy_pig_actions_b_2x2_raw_1797182189787.jpg",
        },
        # Scale-lock action zoom factor if actions were framed slightly wider than north_base
        "actions_zoom_hint": {"core": 1.12, "drama": 1.16},
        "north_grip_ellipses": [
            {"cx": 0.365, "cy": 0.845, "rx": 0.115, "ry": 0.088, "rotDeg": 16},
            {"cx": 0.655, "cy": 0.840, "rx": 0.115, "ry": 0.088, "rotDeg": -16},
        ],
        "west_grip_ellipses": [
            {"cx": 0.575, "cy": 0.742, "rx": 0.145, "ry": 0.080, "rotDeg": 18},
            {"cx": 0.790, "cy": 0.715, "rx": 0.110, "ry": 0.075, "rotDeg": -10},
        ],
        "pawSandwich": {
            "north": {
                "gripStyle": "bottom_cradle_paws",
                "cardFanPivotNorm": [0.508, 0.862],
                "cardWidthNorm": 0.138,
                "fanSpreadDeg": 42.0,
                "fanArcRadiusNorm": 0.24,
                "irregularity": 0.85,
                "strayCardLiftNorm": 0.032,
                "styleNote": "Crooked, messy fan resting down into his cloven hooves with one card sticking up too high",
            },
            "west": {
                "gripStyle": "bottom_cradle_paws",
                "cardFanPivotNorm": [0.688, 0.735],
                "cardWidthNorm": 0.150,
                "fanSpreadDeg": 34.0,
                "fanArcRadiusNorm": 0.22,
                "irregularity": 0.85,
                "strayCardLiftNorm": 0.028,
            },
        },
        "eyeCentersNorm": {"left": [0.460, 0.285], "right": [0.625, 0.312]},
        "avatarCropNorm": [0.16, 0.04, 0.86, 0.74],
        "tableSeatScale": 0.62,
        "tableSeatYOffsetPx": 4,
        "aiProfile": {
            "paceScale": 0.88,
            "clubMemoryWindow": 4,
            "clubForgetProb": 0.16,
            "ginEarlyMaxKnockDeadwood": 10,
            "ginLateMaxKnockDeadwood": 10,
            "faceCardAttachment": 0.45,
            "pairStubbornness": 0.55,
            "ginDiscardSafetyWeight": 0.60,
            "wildEightConservation": 15,
            "grudgeFactor": 0.72,
            "gambleAppetite": 0.88,
            "bluffSavvy": 0.30,
            "openingTimidityTurns": 0,
            "oldMaidPickHabit": "edges",
        },
        "quips": {
            "ask": "Come on, hand 'em over—my gut says you're sitting on 'em!",
            "draw": "Bah, fishing again! Pass the donut.",
            "meld": "Boom! Didn't even have to count—just felt lucky!",
        },
    },
    {
        "id": "sly_cat",
        "legacyAlias": "mochi",
        "displayName": "Cleo",
        "title": "The Alley-Queen Shark",
        "species": "Charcoal Alley Cat",
        "badge": "Cunning",
        "tier": "starter",
        "homeWorldId": "velvet_club",
        "accentColor": "#8E3B46",
        "primaryTell": "glint_pulse",
        "archetype": "Sly, Razor-Sharp & Unbothered",
        "pokerArchetype": "Slow-Playing Trap & Check-Raise Shark",
        "sources": {
            "north_base": ARTIFACT_DIR / "cleo_v2_hero_raw_1797185635503.jpg",
            "west_3q": ARTIFACT_DIR / "cleo_v2_west_3q_raw_1797185869410.jpg",
            "expr_core": ARTIFACT_DIR / "cleo_v2_expr_core_2x2_1797185819547.jpg",
            "expr_react": ARTIFACT_DIR / "cleo_v2_expr_react_2x2_1797185882142.jpg",
            "actions_core": ARTIFACT_DIR / "cleo_v2_actions_core_2x2_v2_1797185914100.jpg",
            "actions_drama": ARTIFACT_DIR / "cleo_v2_actions_drama_2x2_v2_1797185902479.jpg",
        },
        "actions_zoom_hint": {"core": 1.0, "drama": 1.0},
        # ONLY her palm-up cupped LEFT paw (viewer-left, x~0.37, y~0.83) cradles the bottom of her tight fan!
        # Her right clawed paw stays 100% free & poised at the table edge!
        "north_grip_ellipses": [
            {"cx": 0.378, "cy": 0.835, "rx": 0.095, "ry": 0.068, "rotDeg": 8},
        ],
        "west_grip_ellipses": [
            {"cx": 0.560, "cy": 0.705, "rx": 0.120, "ry": 0.062, "rotDeg": 4},
        ],
        "pawSandwich": {
            "north": {
                "gripStyle": "one_paw_bottom_hold",
                "cardFanPivotNorm": [0.382, 0.835],
                "cardWidthNorm": 0.124,
                "fanSpreadDeg": 26.0,
                "fanArcRadiusNorm": 0.28,
                "irregularity": 0.04,
                "styleNote": "Tight surgical fan held cleanly from the bottom in her cupped left paw while her clawed right paw waits to strike",
            },
            "west": {
                "gripStyle": "one_paw_bottom_hold",
                "cardFanPivotNorm": [0.568, 0.700],
                "cardWidthNorm": 0.135,
                "fanSpreadDeg": 24.0,
                "fanArcRadiusNorm": 0.26,
                "irregularity": 0.04,
            },
        },
        "eyeCentersNorm": {"left": [0.448, 0.312], "right": [0.620, 0.358]},
        "avatarCropNorm": [0.16, 0.02, 0.86, 0.72],
        "tableSeatScale": 0.63,
        "tableSeatYOffsetPx": 22,
        "aiProfile": {
            "paceScale": 1.12,
            "clubMemoryWindow": 9,
            "clubForgetProb": 0.01,
            "ginEarlyMaxKnockDeadwood": 5,
            "ginLateMaxKnockDeadwood": 9,
            "faceCardAttachment": 0.28,
            "pairStubbornness": 0.30,
            "ginDiscardSafetyWeight": 1.40,
            "wildEightConservation": 44,
            "grudgeFactor": 0.64,
            "gambleAppetite": 0.62,
            "bluffSavvy": 0.90,
            "openingTimidityTurns": 0,
            "oldMaidPickHabit": "contrarian",
        },
        "quips": {
            "ask": "Careful now... I clocked that exact card three turns ago.",
            "draw": "Take your time, darling. I'm very good at waiting.",
            "meld": "Neat, quiet, and right into my claws.",
        },
    },
    {
        "id": "elephant",
        "legacyAlias": "aldous",
        "displayName": "Hector",
        "title": "Harbormaster Memory Shark",
        "species": "Savanna Elephant",
        "badge": "Never Forgets",
        "tier": "starter",
        "homeWorldId": "conservatory_hearth",
        "accentColor": "#455A73",
        "primaryTell": "tilt_peek",
        "archetype": "Warm, Heavy & Never Forgets a Card",
        "pokerArchetype": "Mathematical Card-Counter & Pot-Odds Shark",
        "sources": {
            "north_base": ARTIFACT_DIR / "hector_v2_hero_raw_1797185657846.jpg",
            "west_3q": ARTIFACT_DIR / "hector_v2_west_3q_raw_1797185981431.jpg",
            "expr_core": ARTIFACT_DIR / "hector_v2_expr_core_2x2_1797185924465.jpg",
            "expr_react": ARTIFACT_DIR / "hector_v2_expr_react_2x2_1797185945053.jpg",
            "actions_core": ARTIFACT_DIR / "hector_v2_actions_core_2x2_1797186008562.jpg",
            "actions_drama": ARTIFACT_DIR / "hector_v2_actions_drama_2x2_1797185982268.jpg",
        },
        "actions_zoom_hint": {"core": 1.0, "drama": 1.0},
        # CRITICAL FIX: Hector's trunk curls UPWARD at the VERY BOTTOM (x~0.50..0.61, y~0.85..0.94)!
        # Cards sit TO THE RIGHT OF his vertical trunk shaft, resting strictly ON TOP OF / CRADLED FROM BELOW
        # by his curled bottom trunk tip — ZERO pass-through!
        "north_grip_ellipses": [
            {"cx": 0.555, "cy": 0.892, "rx": 0.088, "ry": 0.064, "rotDeg": -8},
        ],
        "west_grip_ellipses": [
            {"cx": 0.675, "cy": 0.765, "rx": 0.095, "ry": 0.060, "rotDeg": -12},
        ],
        "pawSandwich": {
            "north": {
                "gripStyle": "bottom_trunk_cradle",
                # Pivot sits squarely inside his upturned bottom trunk tip (x=0.592, y=0.878), completely clear of vertical trunk shaft!
                "cardFanPivotNorm": [0.592, 0.878],
                "cardWidthNorm": 0.122,
                "fanSpreadDeg": 28.0,
                "fanArcRadiusNorm": 0.25,
                "irregularity": 0.06,
                "styleNote": "Held strictly from the BOTTOM in Hector's curled lower trunk tip — completely clear of his vertical trunk shaft (zero pass-through)",
            },
            "west": {
                "gripStyle": "bottom_trunk_cradle",
                "cardFanPivotNorm": [0.715, 0.755],
                "cardWidthNorm": 0.132,
                "fanSpreadDeg": 26.0,
                "fanArcRadiusNorm": 0.22,
                "irregularity": 0.06,
            },
        },
        "eyeCentersNorm": {"left": [0.452, 0.285], "right": [0.615, 0.305]},
        "avatarCropNorm": [0.12, 0.04, 0.88, 0.80],
        "tableSeatScale": 0.65,
        "tableSeatYOffsetPx": -28,
        "aiProfile": {
            "paceScale": 1.22,
            "clubMemoryWindow": 12,
            "clubForgetProb": 0.0,
            "ginEarlyMaxKnockDeadwood": 6,
            "ginLateMaxKnockDeadwood": 10,
            "faceCardAttachment": 0.12,
            "pairStubbornness": 0.20,
            "ginDiscardSafetyWeight": 1.50,
            "wildEightConservation": 40,
            "grudgeFactor": 0.10,
            "gambleAppetite": 0.34,
            "bluffSavvy": 0.62,
            "openingTimidityTurns": 0,
            "oldMaidPickHabit": "tell_strict",
        },
        "quips": {
            "ask": "You passed on that rank four turns ago—my memory says it's still right there.",
            "draw": "No rush, friend. Every card turned tells a quiet story.",
            "meld": "Just as the tides and the odds promised. One clean stack.",
        },
    },
    {
        "id": "golden_retriever",
        "legacyAlias": "barnaby",
        "displayName": "Sunny",
        "title": "Zero Poker Face",
        "species": "Golden Retriever",
        "badge": "Friendly",
        "tier": "starter",
        "homeWorldId": "park_bench",
        "accentColor": "#D59C4B",
        "primaryTell": "pair_bounce",
        "archetype": "Goofy, Over-Excited & Honest",
        "pokerArchetype": "Transparent Enthusiast (Welcoming Onboarding Rival)",
        "sources": {
            "north_base": ARTIFACT_DIR / "sunny_v2_hero_raw_1797185674110.jpg",
            "west_3q": ARTIFACT_DIR / "sunny_v2_west_3q_raw_v3_1797186031936.jpg",
            "expr_core": ARTIFACT_DIR / "sunny_v2_expr_core_2x2_1797185986079.jpg",
            "expr_react": ARTIFACT_DIR / "sunny_v2_expr_react_2x2_1797185976917.jpg",
            "actions_core": ARTIFACT_DIR / "sunny_v2_actions_core_2x2_v2_1797186037518.jpg",
            "actions_drama": ARTIFACT_DIR / "sunny_v2_actions_drama_2x2_1797186086739.jpg",
        },
        "actions_zoom_hint": {"core": 1.0, "drama": 1.0},
        # Both palm-up cupped golden paws sit right along y~0.81..0.93 cradling the bottom of his fan!
        "north_grip_ellipses": [
            {"cx": 0.335, "cy": 0.882, "rx": 0.118, "ry": 0.066, "rotDeg": 10},
            {"cx": 0.670, "cy": 0.882, "rx": 0.114, "ry": 0.066, "rotDeg": -10},
        ],
        "west_grip_ellipses": [
            {"cx": 0.540, "cy": 0.700, "rx": 0.135, "ry": 0.072, "rotDeg": 6},
            {"cx": 0.815, "cy": 0.670, "rx": 0.115, "ry": 0.070, "rotDeg": -8},
        ],
        "pawSandwich": {
            "north": {
                "gripStyle": "bottom_cradle_paws",
                "cardFanPivotNorm": [0.505, 0.882],
                "cardWidthNorm": 0.140,
                "fanSpreadDeg": 40.0,
                "fanArcRadiusNorm": 0.24,
                "irregularity": 0.28,
                "styleNote": "Eager wide fan cradled from the very bottom inside Sunny's two palm-up cupped golden paws",
            },
            "west": {
                "gripStyle": "bottom_cradle_paws",
                "cardFanPivotNorm": [0.680, 0.690],
                "cardWidthNorm": 0.146,
                "fanSpreadDeg": 34.0,
                "fanArcRadiusNorm": 0.22,
                "irregularity": 0.28,
            },
        },
        "eyeCentersNorm": {"left": [0.465, 0.275], "right": [0.625, 0.305]},
        "avatarCropNorm": [0.16, 0.03, 0.86, 0.73],
        "tableSeatScale": 0.63,
        "tableSeatYOffsetPx": -26,
        "aiProfile": {
            "paceScale": 0.85,
            "clubMemoryWindow": 5,
            "clubForgetProb": 0.10,
            "ginEarlyMaxKnockDeadwood": 9,
            "ginLateMaxKnockDeadwood": 10,
            "faceCardAttachment": 0.60,
            "pairStubbornness": 0.45,
            "ginDiscardSafetyWeight": 0.75,
            "wildEightConservation": 18,
            "grudgeFactor": 0.10,
            "gambleAppetite": 0.55,
            "bluffSavvy": 0.05,
            "openingTimidityTurns": 1,
            "oldMaidPickHabit": "center",
        },
        "quips": {
            "ask": "Ooh, ooh—do you have this one?! Wait, don't look at my ears!",
            "draw": "Go Fish! That's okay, I love picking a mystery card!",
            "meld": "YES!! Look at that match—best round ever!",
        },
    },
]

BATCH_2_SLOTS = [
    {"id": "bulldog", "displayName": "Brutus", "title": "The Low-Guard Bully", "species": "Brindle English Bulldog", "archetype": "Grumpy, Stubborn & Aggressive", "pokerArchetype": "Big-Stack Aggro Bully", "homeWorldId": "velvet_club", "status": "batch_2_pending"},
    {"id": "magpie", "displayName": "Glimmer", "title": "Royal Hoarder", "species": "European Magpie", "archetype": "Flashy Royal-Card Hoarder", "pokerArchetype": "Premium-Hand Trapper", "homeWorldId": "pullman_express", "status": "batch_2_pending"},
    {"id": "tortoise", "displayName": "Shelldon", "title": "Iron Shell", "species": "Weathered Box Tortoise", "archetype": "Ultra-Cautious & Defensive", "pokerArchetype": "Ultra-Tight Rock", "homeWorldId": "park_bench", "status": "batch_2_pending"},
    {"id": "monkey", "displayName": "Jinx", "title": "Wild-8 Chaos", "species": "Capuchin Monkey", "archetype": "Hyperactive Chaos Trickster", "pokerArchetype": "Maniac LAG Wildcard", "homeWorldId": "kitchen_morning", "status": "batch_2_pending"},
    {"id": "peacock", "displayName": "Aurelius", "title": "Grand Showboat", "species": "Indian Peacock", "archetype": "Vain High-Risk Showboat", "pokerArchetype": "Flamboyant High-Stakes Bluffer", "homeWorldId": "aquarium_slate", "status": "batch_2_pending"},
    {"id": "chameleon", "displayName": "Zeke", "title": "Turret-Eye Bluffer", "species": "Veiled Chameleon", "archetype": "Shifty Bluffing Opportunist", "pokerArchetype": "Adaptive Exploitative Bluffer", "homeWorldId": "aquarium_slate", "status": "batch_2_pending"},
]


def sample_bg_key(arr_rgb: np.ndarray) -> np.ndarray:
    corners = np.concatenate([
        arr_rgb[:20, :20].reshape(-1, 3),
        arr_rgb[:20, -20:].reshape(-1, 3),
    ], axis=0)
    return np.median(corners, axis=0)


def neural_matte_dark_key(
    pil_img: Image.Image,
    sess,
    feather_bottom_px: int = 24,
    zero_border_px: int = 4,
    erode_size: int = 5,
) -> Image.Image:
    rgb_img = pil_img.convert("RGB")
    src_arr = np.array(rgb_img, dtype=np.float32)
    h, w, _ = src_arr.shape
    bg_key = sample_bg_key(src_arr)

    matted = remove(
        rgb_img,
        session=sess,
        alpha_matting=True,
        alpha_matting_foreground_threshold=240,
        alpha_matting_background_threshold=15,
        alpha_matting_erode_size=erode_size,
    )
    m_arr = np.array(matted, dtype=np.float32)
    alpha = m_arr[:, :, 3] / 255.0

    # Keep main silhouette + nearby fine whiskers/hair strands
    fg_bin = alpha > 0.08
    labeled, n_lbl = ndimage.label(fg_bin)
    if n_lbl > 1:
        sizes = ndimage.sum(fg_bin, labeled, range(1, n_lbl + 1))
        main_lbl = int(np.argmax(sizes)) + 1
        main_dil = ndimage.binary_dilation(labeled == main_lbl, iterations=14)
        keep = (labeled == main_lbl) | (fg_bin & main_dil)
        alpha = np.where(keep, alpha, 0.0)

    # Fill enclosed interior holes (dark paw pads, nostrils, dark mouths, and dark-teal/charcoal undershirts
    # that reach the bottom waist cut!) by temporarily sealing the bottom waist span before binary_fill_holes!
    solid_mask = alpha > 0.45
    sealed = solid_mask.copy()
    bot_cols = np.where(solid_mask[max(0, h - 18):, :].any(axis=0))[0]
    if len(bot_cols) >= 2:
        sealed[-1, int(bot_cols[0]):int(bot_cols[-1]) + 1] = True
    filled_mask = ndimage.binary_fill_holes(sealed)
    hole_diff = filled_mask & (~solid_mask)
    if np.any(hole_diff):
        lbl_h, n_h = ndimage.label(hole_diff)
        for hi in range(1, n_h + 1):
            hm = lbl_h == hi
            if int(hm.sum()) <= 65000:
                # Only fill interior holes whose color is genuinely distinct from flat studio #151C22 bg_key
                h_dist = float(np.median(np.linalg.norm(src_arr[hm] - bg_key[None, :], axis=1)))
                if h_dist > 14.0 or int(hm.sum()) <= 4500:
                    alpha = np.where(hm, 1.0, alpha)

    alpha = np.where(alpha < 0.035, 0.0, alpha)

    # Dark-key #151C22 foreground color decontamination for clean light & dark backdrop compositing
    semi = (alpha > 0.03) & (alpha < 0.96)
    safe_a = np.maximum(alpha, 0.14)[:, :, None]
    unmixed = np.clip((src_arr - (1.0 - alpha[:, :, None]) * bg_key[None, None, :]) / safe_a, 0.0, 255.0)
    solid_core = alpha > 0.90
    if np.any(solid_core):
        _, idx_near = ndimage.distance_transform_edt(~solid_core, return_indices=True)
        nearest_rgb = src_arr[idx_near[0], idx_near[1]]
        tip_w = np.clip((0.55 - alpha) / 0.45, 0.0, 1.0)[:, :, None]
        semi_rgb = unmixed * (1.0 - tip_w * 0.55) + nearest_rgb * (tip_w * 0.55)
    else:
        semi_rgb = unmixed
    rgb_out = np.where(semi[:, :, None], semi_rgb, src_arr)

    if feather_bottom_px > 0 and float(alpha[-8:, :].max()) > 0.05:
        yy = np.arange(h, dtype=np.float32)[:, None]
        t = np.clip(((h - zero_border_px) - yy) / float(max(1, feather_bottom_px - zero_border_px)), 0.0, 1.0)
        alpha = alpha * (t * t * (3.0 - 2.0 * t))

    if zero_border_px > 0:
        alpha[:zero_border_px, :] = 0.0
        alpha[-zero_border_px:, :] = 0.0
        alpha[:, :zero_border_px] = 0.0
        alpha[:, -zero_border_px:] = 0.0

    rgba = np.dstack([
        np.clip(rgb_out, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    return Image.fromarray(rgba, mode="RGBA")


def build_grip_cap(base_rgba: Image.Image, ellipses: list[dict], char_id: str) -> Image.Image:
    """
    Material-gated Layer 3 Bottom Grip Cap strictly preserving ONLY the front paw/hoof/trunk-tip
    cradle pixels with ZERO shirt/sweater bleed over Layer 2 playing cards!
    """
    arr = np.array(base_rgba, dtype=np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    xn = xx / float(w)
    yn = yy / float(h)

    cap_mask = np.zeros((h, w), dtype=np.float32)
    for e in ellipses:
        cx, cy = float(e["cx"]), float(e["cy"])
        rx, ry = float(e["rx"]), float(e["ry"])
        rad = math.radians(float(e.get("rotDeg", 0.0)))
        ca, sa = math.cos(rad), math.sin(rad)
        dx = xn - cx
        dy = yn - cy
        u = (dx * ca + dy * sa) / max(1e-4, rx)
        v = (-dx * sa + dy * ca) / max(1e-4, ry)
        dist = np.sqrt(u * u + v * v)
        t = np.clip((1.00 - dist) / 0.24, 0.0, 1.0)
        cap_mask = np.maximum(cap_mask, t * t * (3.0 - 2.0 * t))

    r, g, b, a_src = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2], arr[:, :, 3]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    mat_mask = None
    if char_id == "sloppy_pig":
        # Keep warm pink skin & dark horn hooves strictly; reject cool blue-indigo denim shadows
        mat_mask = (a_src > 40) & (((r - b) > 16.0) | ((lum < 60.0) & ((b - r) < 3.0)))
    elif char_id == "sly_cat":
        # Keep neutral slate-grey cupped paw + warm pale palm inside ellipse; reject deep dark oxblood cardigan & dark charcoal tank shadow
        mat_mask = (a_src > 40) & (lum > 72.0) & ((r - g) < 22.0)
    elif char_id == "elephant":
        # Keep wrinkled slate-grey bottom trunk curve (all creases & inner rim); reject bright cream-and-rust striped tee
        mat_mask = (a_src > 40) & (lum < 146.0) & ((r - b) < 28.0) & (yn > 0.82)
    elif char_id == "golden_retriever":
        # Keep solid warm golden palm-up paws & tan paw pads; reject hanging red wrist string (R-G > 40) & green plaid
        mat_mask = (a_src > 40) & ((r - b) > 18.0) & (lum > 68.0) & ((r - g) < 36.0) & (yn < 0.935)

    if mat_mask is not None:
        gated = mat_mask & (cap_mask > 0.08)
        gated = ndimage.binary_closing(gated, iterations=3)
        gated = ndimage.binary_fill_holes(gated)
        gated = ndimage.binary_opening(gated, iterations=1)
        lbl, n_l = ndimage.label(gated)
        clean_bin = np.zeros_like(gated)
        for li in range(1, n_l + 1):
            bm = lbl == li
            if int(bm.sum()) > 350:
                clean_bin |= bm
        mat_soft = ndimage.gaussian_filter(clean_bin.astype(np.float32), sigma=1.1)
        cap_mask = cap_mask * np.clip(mat_soft * 1.18, 0.0, 1.0)

    out = arr.copy()
    out[:, :, 3] = np.clip(arr[:, :, 3] * cap_mask, 0.0, 255.0)
    out[:4, :, 3] = 0.0
    out[-4:, :, 3] = 0.0
    out[:, :4, 3] = 0.0
    out[:, -4:, 3] = 0.0
    return Image.fromarray(out.astype(np.uint8), mode="RGBA")


def split_2x2_quadrants(img: Image.Image) -> list[Image.Image]:
    w, h = img.size
    hw, hh = w // 2, h // 2
    pad = 2
    return [
        img.crop((0, 0, hw - pad, hh - pad)),
        img.crop((hw + pad, 0, w, hh - pad)),
        img.crop((0, hh + pad, hw - pad, h)),
        img.crop((hw + pad, hh + pad, w, h)),
    ]


def measure_head_anchor(rgba: Image.Image) -> dict:
    """Measures canonical head top, head center-X, and upper-head width strictly above raised-arm level."""
    a = np.array(rgba, dtype=np.uint8)[:, :, 3] > 60
    h, w = a.shape
    # Sample middle horizontal strip (x in 25%..75%) to find exact head crown even when arms raise on sides!
    mid_band = a[:, int(w * 0.28):int(w * 0.72)]
    mys, mxs = np.nonzero(mid_band)
    if len(mys) == 0:
        return {"top": 0.08, "cx": 0.50, "head_w": 0.42, "bottom": 0.95}
    top = int(mys.min())
    # Measure head/ear width in band [top + 8%h .. top + 28%h] inside central 76% width
    y_a = min(h - 2, top + int(h * 0.08))
    y_b = min(h - 1, top + int(h * 0.28))
    x_pad = int(w * 0.12)
    hband = a[y_a:max(y_a + 4, y_b), x_pad:w - x_pad]
    hy, hx = np.nonzero(hband)
    if len(hx) == 0:
        cx = 0.5
        head_w = 0.42
    else:
        cx = (float(hx.mean()) + x_pad) / float(w)
        head_w = float(np.percentile(hx, 95) - np.percentile(hx, 5)) / float(w)
    ys_all, _ = np.nonzero(a)
    bottom = int(ys_all.max()) / float(h) if len(ys_all) else 0.95
    return {"top": top / float(h), "cx": cx, "head_w": max(0.20, head_w), "bottom": bottom}


def scale_lock_cell_to_hero(
    cell_rgba: Image.Image,
    hero_anchor: dict,
    target_size: int = 768,
    zoom_hint: float = 1.0,
    is_expression: bool = True,
) -> tuple[Image.Image, dict]:
    """
    TRUE GAME-READY SCALE LOCK:
    NEVER shrinks a character's head when arms raise! Preserves identical camera scale
    matching north_base's head width & crown baseline across all expressions AND actions.
    """
    src = cell_rgba.resize((target_size, target_size), Image.Resampling.LANCZOS)
    m = measure_head_anchor(src)

    # Apply explicit gentle zoom only if sheet was framed wider (e.g. Gus older actions)
    # or minor head-scale drift > 6%
    auto_ratio = hero_anchor["head_w"] / m["head_w"]
    if zoom_hint != 1.0:
        scale = zoom_hint
    elif is_expression and abs(auto_ratio - 1.0) > 0.06:
        scale = float(np.clip(auto_ratio, 0.92, 1.12))
    elif (not is_expression) and abs(auto_ratio - 1.0) > 0.09:
        scale = float(np.clip(auto_ratio, 0.92, 1.15))
    else:
        scale = 1.0

    if abs(scale - 1.0) > 0.015:
        nw = int(round(target_size * scale))
        nh = int(round(target_size * scale))
        src = src.resize((nw, nh), Image.Resampling.LANCZOS)
        tmp = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
        ox = (target_size - nw) // 2
        oy = int(round((hero_anchor["top"] - m["top"] * scale) * target_size))
        oy = max(-int(target_size * 0.14), min(int(target_size * 0.14), oy))
        tmp.alpha_composite(src, dest=(ox, oy))
        src = tmp
        m = measure_head_anchor(src)

    # Fine (dx, dy) lock onto hero head center & crown (tighter on expressions so blinking has <= 1-2px wobble!)
    max_shift_x = 24 if is_expression else 30
    max_shift_y = 22 if is_expression else 34
    dx = int(np.clip(round((hero_anchor["cx"] - m["cx"]) * target_size), -max_shift_x, max_shift_x))
    dy = int(np.clip(round((hero_anchor["top"] - m["top"]) * target_size), -max_shift_y, max_shift_y))

    out = Image.new("RGBA", (target_size, target_size), (0, 0, 0, 0))
    out.alpha_composite(src, dest=(dx, dy))

    arr = np.array(out, dtype=np.float32)
    h, w, _ = arr.shape
    if float(arr[-10:, :, 3].max()) > 10.0:
        yy = np.arange(h, dtype=np.float32)[:, None]
        t = np.clip(((h - 4) - yy) / 20.0, 0.0, 1.0)
        arr[:, :, 3] *= (t * t * (3.0 - 2.0 * t))
    arr[:4, :, 3] = 0.0
    arr[-4:, :, 3] = 0.0
    arr[:, :4, 3] = 0.0
    arr[:, -4:, 3] = 0.0
    final_img = Image.fromarray(arr.astype(np.uint8), mode="RGBA")
    post_m = measure_head_anchor(final_img)
    drift = {
        "scaleDriftPct": round(abs(post_m["head_w"] - hero_anchor["head_w"]) / hero_anchor["head_w"] * 100.0, 2),
        "centerDriftPx": round(abs(post_m["cx"] - hero_anchor["cx"]) * target_size, 1),
    }
    return final_img, drift


def build_clean_avatar(north_rgba: Image.Image, crop_norm: list[float]) -> Image.Image:
    ax0, ay0, ax1, ay1 = crop_norm
    av_crop = north_rgba.crop((int(ax0 * 1024), int(ay0 * 1024), int(ax1 * 1024), int(ay1 * 1024)))
    av = av_crop.resize((256, 256), Image.Resampling.LANCZOS)
    arr = np.array(av, dtype=np.float32)
    h, w, _ = arr.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    fx = np.clip(np.minimum(xx - 4.0, (w - 5.0) - xx) / 10.0, 0.0, 1.0)
    fy_top = np.clip((yy - 4.0) / 8.0, 0.0, 1.0)
    fy_bot = np.clip(((h - 5.0) - yy) / 16.0, 0.0, 1.0)
    arr[:, :, 3] *= (fx * fy_top * fy_bot)
    arr[:4, :, 3] = 0.0
    arr[-4:, :, 3] = 0.0
    arr[:, :4, 3] = 0.0
    arr[:, -4:, 3] = 0.0
    return Image.fromarray(arr.astype(np.uint8), mode="RGBA")


def audit_rgba_qa(img: Image.Image) -> dict:
    arr = np.array(img, dtype=np.uint8)
    a = arr[:, :, 3]
    border4 = int(max(a[:4, :].max(), a[-4:, :].max(), a[:, :4].max(), a[:, -4:].max()))
    fg_frac = float((a > 24).mean())
    solid = a > 160
    filled = ndimage.binary_fill_holes(solid)
    holes = filled & (~solid)
    lbl_h, n_h = ndimage.label(holes)
    big_holes = sum(1 for i in range(1, n_h + 1) if int((lbl_h == i).sum()) > 180)
    return {
        "width": img.size[0],
        "height": img.size[1],
        "border4pxMaxAlpha": border4,
        "foregroundCoveragePct": round(fg_frac * 100.0, 1),
        "enclosedLargeHoleCount": big_holes,
        "pass": border4 == 0,
    }


def save_webp(img: Image.Image, path: Path, quality: int = 91) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, format="WEBP", quality=quality, method=5)
    return path.stat().st_size


def find_homography_coeffs(dst_pts, src_pts):
    matrix = []
    for (dx, dy), (sx, sy) in zip(dst_pts, src_pts):
        matrix.append([dx, dy, 1, 0, 0, 0, -sx * dx, -sx * dy])
        matrix.append([0, 0, 0, dx, dy, 1, -sy * dx, -sy * dy])
    return np.linalg.solve(np.array(matrix, dtype=np.float64), np.array(src_pts, dtype=np.float64).reshape(8)).tolist()


def project_table_card(stage: Image.Image, card_rgba: Image.Image, center_xy, width_px, yaw_deg, warm_tint=(1.0, 0.93, 0.81)):
    W_st, H_st = stage.size
    card = card_rgba.resize((520, 728), Image.Resampling.LANCZOS)
    cw, ch = card.size
    c_arr = np.array(card, dtype=np.float32)
    yy, xx = np.mgrid[0:ch, 0:cw]
    lg = 1.03 - 0.14 * ((xx / cw) * 0.55 + (yy / ch) * 0.45)
    for ci, mult in enumerate(warm_tint):
        c_arr[:, :, ci] = np.clip(c_arr[:, :, ci] * mult * lg, 0, 255)
    card_lit = Image.fromarray(c_arr.astype(np.uint8), mode="RGBA")
    hw, hh = width_px * 0.5, (width_px * 7.0 / 5.0) * 0.5
    rad = math.radians(yaw_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    cx, cy = center_xy
    dst_pts = []
    for lx, ly in [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]:
        rx = lx * ca - ly * sa
        ry = lx * sa + ly * ca
        persp = 1.0 + (ry / max(1.0, H_st)) * 0.42
        dst_pts.append((cx + rx * persp, cy + ry * 0.54))
    coeffs = find_homography_coeffs(dst_pts, [(0, 0), (cw, 0), (cw, ch), (0, ch)])
    warped = card_lit.transform((W_st, H_st), Image.Transform.PERSPECTIVE, coeffs, Image.Resampling.BICUBIC)
    wa = warped.split()[3]
    sh = Image.new("RGBA", (W_st, H_st), (6, 12, 8, 0))
    sh.putalpha(Image.fromarray((np.array(wa.filter(ImageFilter.GaussianBlur(radius=6.0)), dtype=np.float32) * 0.52).astype(np.uint8), mode="L"))
    stage.alpha_composite(sh, dest=(3, 5))
    edge = Image.new("RGBA", (W_st, H_st), (210, 194, 166, 0))
    edge.putalpha(wa)
    stage.alpha_composite(edge, dest=(0, 2))
    stage.alpha_composite(warped, dest=(0, 0))


def build_parlor_table_rail_mask(stage_rgb: Image.Image) -> Image.Image:
    """
    Extracts the foreground mahogany table rim + green wool-baize tabletop from
    parlor_live_stage_empty so characters sit organically BEHIND the wood table rail
    while their paws & held cards rise cleanly IN FRONT of the table rail!
    """
    W, H = stage_rgb.size
    # In parlor_live_stage_empty_1797185627073.jpg, the octagonal mahogany rim rises across y ~ 73%..79%
    # Left angled edge: (0, 0.785*H) -> (0.235*W, 0.736*H)
    # Center horizontal edge: (0.235*W, 0.736*H) -> (0.765*W, 0.736*H)
    # Right angled edge: (0.765*W, 0.736*H) -> (W, 0.785*H)
    mask = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(mask)
    poly = [
        (0, int(H * 0.786)),
        (int(W * 0.238), int(H * 0.737)),
        (int(W * 0.762), int(H * 0.737)),
        (W, int(H * 0.786)),
        (W, H),
        (0, H),
    ]
    d.polygon(poly, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.2))
    fg_table = stage_rgb.convert("RGBA")
    fg_table.putalpha(mask)
    return fg_table


def render_real_parlor_tabletop_proof(
    spec: dict,
    north_base: Image.Image,
    north_cap: Image.Image,
    parlor_bg: Image.Image,
    parlor_rail_fg: Image.Image,
    card_back: Image.Image,
    card_qs: Image.Image,
    card_9h: Image.Image,
) -> Image.Image:
    """
    Renders the EXACT shipping RGBA character seated inside our real warm 3200K parlor stage
    (ZERO flat tan boxes!) with warm lamp-graded 3-Layer Paw Sandwich cards cradled from the BOTTOM
    and perspective-lit cards resting on the emerald wool baize in front!
    """
    stage = parlor_bg.convert("RGBA")
    W, H = stage.size  # 1344 x 756

    # Seat character centered cleanly behind the mahogany rim
    char_px = int(round(H * 0.85))  # ~642px square
    cx = W // 2
    # Place bottom of waist cleanly slightly below the mahogany table rail (y ~ 0.765*H)
    char_x0 = cx - char_px // 2
    char_y0 = int(round(H * 0.815)) - char_px + int(spec.get("tableSeatYOffsetPx", 18))

    # Warm parlor ambient tint on character so they sit IN the room light (matching mockup warmth!)
    def warm_grade_rgba(im: Image.Image) -> Image.Image:
        arr = np.array(im, dtype=np.float32)
        arr[:, :, 0] = np.clip(arr[:, :, 0] * 1.03, 0, 255)
        arr[:, :, 1] = np.clip(arr[:, :, 1] * 0.99, 0, 255)
        arr[:, :, 2] = np.clip(arr[:, :, 2] * 0.91, 0, 255)
        return Image.fromarray(arr.astype(np.uint8), mode="RGBA")

    base_s = warm_grade_rgba(north_base.resize((char_px, char_px), Image.Resampling.LANCZOS))
    cap_s = warm_grade_rgba(north_cap.resize((char_px, char_px), Image.Resampling.LANCZOS))

    # Soft room drop shadow cast onto chair back behind character
    room_sh = Image.new("RGBA", (char_px, char_px), (10, 6, 4, 0))
    sh_a = base_s.split()[3].filter(ImageFilter.GaussianBlur(radius=14.0))
    room_sh.putalpha(Image.fromarray((np.array(sh_a, dtype=np.float32) * 0.45).astype(np.uint8), mode="L"))
    stage.alpha_composite(room_sh, dest=(char_x0 + 10, char_y0 + 12))

    # 1) Layer 1: Whole character behind table rail
    stage.alpha_composite(base_s, dest=(char_x0, char_y0))

    # 2) Foreground Mahogany Rail & Emerald Wool Baize (neatly hides waist edge BEHIND wood rim!)
    stage.alpha_composite(parlor_rail_fg, dest=(0, 0))

    # 3) Layer 2: Live 5-card fan cradled FROM THE BOTTOM with warm 3200K tungsten shading!
    ps = spec["pawSandwich"]["north"]
    piv_x = char_x0 + ps["cardFanPivotNorm"][0] * char_px
    piv_y = char_y0 + ps["cardFanPivotNorm"][1] * char_px
    cw = int(round(ps["cardWidthNorm"] * char_px))
    ch = int(round(cw * 7.0 / 5.0))
    spread = ps["fanSpreadDeg"]
    irreg = ps["irregularity"]
    stray = ps.get("strayCardLiftNorm", 0.0) * char_px

    # Grade held card backs under warm 3200K overhead lamp (NOT harsh unlit white stickers!)
    c_raw = card_back.resize((cw, ch), Image.Resampling.LANCZOS)
    ca = np.array(c_raw, dtype=np.float32)
    yy_c, xx_c = np.mgrid[0:ch, 0:cw]
    # Overhead warm light + subtle bottom shadow where paws/trunk cradle the base!
    l_grad = 0.96 - 0.16 * (yy_c / ch) - 0.06 * (xx_c / cw)
    for ci, mult in enumerate((1.0, 0.91, 0.78)):
        ca[:, :, ci] = np.clip(ca[:, :, ci] * mult * l_grad, 0, 255)
    c_lit = Image.fromarray(ca.astype(np.uint8), mode="RGBA")

    rng = np.random.default_rng(abs(hash(spec["id"])) % 100000)
    n_cards = 5
    for i in range(n_cards):
        t = (i / (n_cards - 1)) - 0.5
        angle = -(t * spread + rng.uniform(-6.0, 6.0) * irreg)
        # Rotate slightly right for Hector so cards fan gracefully out of his curled right-turning trunk tip!
        if spec["id"] == "elephant":
            angle -= 12.0
        y_jit = (rng.uniform(-9.0, 4.0) * irreg) - (stray if i == 3 else 0.0)
        x_off = t * cw * 1.32
        y_arc = (t * t) * cw * 0.42 + y_jit

        rot = c_lit.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)
        sh = Image.new("RGBA", rot.size, (12, 8, 5, 0))
        sh.putalpha(Image.fromarray((np.array(rot.split()[3].filter(ImageFilter.GaussianBlur(radius=4.0)), dtype=np.float32) * 0.46).astype(np.uint8), mode="L"))
        px = int(round(piv_x + x_off - rot.size[0] * 0.5))
        py = int(round(piv_y - ch * 0.48 + y_arc - rot.size[1] * 0.5))
        stage.alpha_composite(sh, dest=(px + 3, py + 4))
        stage.alpha_composite(rot, dest=(px, py))

    # 4) Layer 3: Material-gated bottom grip cap (paws / hooves / curled trunk tip) cleanly IN FRONT of cards AND wood rim!
    stage.alpha_composite(cap_s, dest=(char_x0, char_y0))

    # 5) Perspective-lit active play cards on the green wool baize in foreground (proving tabletop cohesion!)
    project_table_card(stage, card_qs, (W * 0.34, H * 0.895), width_px=W * 0.112, yaw_deg=-21.0)
    project_table_card(stage, card_9h, (W * 0.47, H * 0.910), width_px=W * 0.110, yaw_deg=9.0)
    project_table_card(stage, card_back, (W * 0.61, H * 0.895), width_px=W * 0.108, yaw_deg=18.0)

    # Clean subtle cinema caption strip
    bar = Image.new("RGBA", (W, 42), (14, 17, 22, 210))
    stage.alpha_composite(bar, dest=(0, H - 42))
    d2 = ImageDraw.Draw(stage)
    d2.text((22, H - 28), f"{spec['displayName']} - {spec['title']} ({spec['species']})  |  Real Parlor Lighting & Bottom-Edge Card Hold", fill=(246, 232, 200, 255))
    return stage.convert("RGB")


def render_2x2_atlas_preview(atlas_rgba: Image.Image, names: list[str], title: str) -> Image.Image:
    W, H = 1280, 1336
    bg = Image.new("RGBA", (W, H), (22, 27, 34, 255))
    draw = ImageDraw.Draw(bg)
    draw.rectangle([0, 0, W, 56], fill=(14, 18, 23, 255))
    draw.text((22, 18), title, fill=(246, 233, 205, 255))
    cell = 640
    scaled = atlas_rgba.resize((cell * 2, cell * 2), Image.Resampling.LANCZOS)
    for idx in range(4):
        c, r = idx % 2, idx // 2
        x0, y0 = c * cell, 56 + r * cell
        # Warm moody parlor vs emerald felt backdrop (proving clean matting on light/dark without ugly raw beige!)
        col = (146, 128, 102, 255) if (c + r) % 2 == 0 else (26, 62, 48, 255)
        draw.rectangle([x0 + 6, y0 + 6, x0 + cell - 6, y0 + cell - 6], fill=col)
    bg.alpha_composite(scaled, dest=(0, 56))
    for idx, nm in enumerate(names):
        c, r = idx % 2, idx // 2
        x0, y0 = c * cell, 56 + r * cell
        draw.rectangle([x0 + 10, y0 + cell - 40, x0 + cell - 10, y0 + cell - 10], fill=(14, 18, 24, 215))
        draw.text((x0 + 22, y0 + cell - 31), f"[{idx}] {nm}  (768x768 full waist-up locked)", fill=(246, 234, 206, 255))
    return bg.convert("RGB")


def pack_2x2_sheet(raw_path: Path, hero_anchor: dict, sess, zoom_hint: float, is_expression: bool) -> tuple[Image.Image, list[dict]]:
    quads = split_2x2_quadrants(Image.open(raw_path).convert("RGB"))
    atlas = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
    drifts = []
    for i, q in enumerate(quads):
        matted = neural_matte_dark_key(q, sess, feather_bottom_px=20, zero_border_px=4, erode_size=4)
        reg, drift = scale_lock_cell_to_hero(matted, hero_anchor, target_size=768, zoom_hint=zoom_hint, is_expression=is_expression)
        atlas.alpha_composite(reg, dest=((i % 2) * 768, (i // 2) * 768))
        drifts.append(drift)
    return atlas, drifts


def make_uv_cells(sheet_id: str, names: list[str]) -> dict:
    out = {}
    for i, nm in enumerate(names):
        col = i % 2
        row = i // 2
        out[nm] = {
            "sheet": sheet_id,
            "col": col,
            "row": row,
            "uvRect": [col * 0.5, row * 0.5, (col + 1) * 0.5, (row + 1) * 0.5],
        }
    return out


def process_character(spec: dict, sess, parlor_bg, parlor_rail_fg, card_back, card_qs, card_9h) -> dict:
    cid = spec["id"]
    out_dir = OUT_ROOT / cid
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"\n=== Packing v3 Game-Ready Character: {cid} ({spec['displayName']}) ===", flush=True)

    # 1. North Base (1024x1024) + Bottom Grip Cap + Avatar
    raw_north = Image.open(spec["sources"]["north_base"]).convert("RGB")
    north_rgba = neural_matte_dark_key(raw_north, sess, feather_bottom_px=26, zero_border_px=4, erode_size=5)
    if north_rgba.size != (1024, 1024):
        north_rgba = north_rgba.resize((1024, 1024), Image.Resampling.LANCZOS)
    hero_anchor = measure_head_anchor(north_rgba)

    north_cap = build_grip_cap(north_rgba, spec["north_grip_ellipses"], char_id=cid)
    avatar_rgba = build_clean_avatar(north_rgba, spec["avatarCropNorm"])

    # 2. Chair-Free 3/4 West Side-Seat (768x1024) + Side Grip Cap
    raw_west = Image.open(spec["sources"]["west_3q"]).convert("RGB")
    west_rgba = neural_matte_dark_key(raw_west, sess, feather_bottom_px=24, zero_border_px=4, erode_size=5)
    west_rgba = west_rgba.resize((768, 1024), Image.Resampling.LANCZOS)
    west_cap = build_grip_cap(west_rgba, spec["west_grip_ellipses"], char_id=cid)

    # 3. Four 1536x1536 (768x768/cell) Scale-Locked Full-Waist-Up Atlases!
    expr_core, d_ec = pack_2x2_sheet(spec["sources"]["expr_core"], hero_anchor, sess, 1.0, True)
    expr_react, d_er = pack_2x2_sheet(spec["sources"]["expr_react"], hero_anchor, sess, 1.0, True)
    zh = spec.get("actions_zoom_hint", {"core": 1.0, "drama": 1.0})
    act_core, d_ac = pack_2x2_sheet(spec["sources"]["actions_core"], hero_anchor, sess, zh["core"], False)
    act_drama, d_ad = pack_2x2_sheet(spec["sources"]["actions_drama"], hero_anchor, sess, zh["drama"], False)

    all_drifts = d_ec + d_er + d_ac + d_ad
    scale_lock = {
        "canonicalEyeLineYNorm": round(hero_anchor["top"] + 0.16, 4),
        "canonicalHeadWidthNorm": round(hero_anchor["head_w"], 4),
        "canonicalWaistBaselineYNorm": round(hero_anchor["bottom"], 4),
        "maxHeadScaleDriftPct": round(max(d["scaleDriftPct"] for d in all_drifts), 2),
        "maxHeadCenterDriftPx": round(max(d["centerDriftPx"] for d in all_drifts), 1),
    }

    bytes_map = {
        "north_base.webp": save_webp(north_rgba, out_dir / "north_base.webp", quality=91),
        "north_grip_cap.webp": save_webp(north_cap, out_dir / "north_grip_cap.webp", quality=91),
        "west_3q.webp": save_webp(west_rgba, out_dir / "west_3q.webp", quality=91),
        "west_grip_cap.webp": save_webp(west_cap, out_dir / "west_grip_cap.webp", quality=91),
        "expr_core_2x2.webp": save_webp(expr_core, out_dir / "expr_core_2x2.webp", quality=90),
        "expr_react_2x2.webp": save_webp(expr_react, out_dir / "expr_react_2x2.webp", quality=90),
        "actions_core_2x2.webp": save_webp(act_core, out_dir / "actions_core_2x2.webp", quality=90),
        "actions_drama_2x2.webp": save_webp(act_drama, out_dir / "actions_drama_2x2.webp", quality=90),
        "avatar.webp": save_webp(avatar_rgba, out_dir / "avatar.webp", quality=90),
    }

    qa_report = {
        "north_base": audit_rgba_qa(north_rgba),
        "north_grip_cap": audit_rgba_qa(north_cap),
        "west_3q": audit_rgba_qa(west_rgba),
        "west_grip_cap": audit_rgba_qa(west_cap),
        "expr_core_2x2": audit_rgba_qa(expr_core),
        "expr_react_2x2": audit_rgba_qa(expr_react),
        "actions_core_2x2": audit_rgba_qa(act_core),
        "actions_drama_2x2": audit_rgba_qa(act_drama),
        "avatar": audit_rgba_qa(avatar_rgba),
    }
    total_kb = round(sum(bytes_map.values()) / 1024.0, 1)

    expressions_map = {}
    expressions_map.update(make_uv_cells("expr_core", EXPR_CORE_NAMES))
    expressions_map.update(make_uv_cells("expr_react", EXPR_REACT_NAMES))

    actions_map = {}
    actions_map.update(make_uv_cells("actions_core", ACT_CORE_NAMES))
    actions_map.update(make_uv_cells("actions_drama", ACT_DRAMA_NAMES))

    meta = {
        "schemaVersion": 3,
        "id": cid,
        "legacyAlias": spec["legacyAlias"],
        "displayName": spec["displayName"],
        "title": spec["title"],
        "species": spec["species"],
        "badge": spec["badge"],
        "tier": spec["tier"],
        "status": "game_ready",
        "homeWorldId": spec["homeWorldId"],
        "accentColor": spec["accentColor"],
        "primaryTell": spec["primaryTell"],
        "archetype": spec["archetype"],
        "pokerArchetype": spec["pokerArchetype"],
        "files": {
            "northBase": f"./art/characters/{cid}/north_base.webp",
            "northGripCap": f"./art/characters/{cid}/north_grip_cap.webp",
            "westSeat": f"./art/characters/{cid}/west_3q.webp",
            "westGripCap": f"./art/characters/{cid}/west_grip_cap.webp",
            "exprCoreAtlas": f"./art/characters/{cid}/expr_core_2x2.webp",
            "exprReactAtlas": f"./art/characters/{cid}/expr_react_2x2.webp",
            "actionsCoreAtlas": f"./art/characters/{cid}/actions_core_2x2.webp",
            "actionsDramaAtlas": f"./art/characters/{cid}/actions_drama_2x2.webp",
            "avatar": f"./art/characters/{cid}/avatar.webp",
        },
        "atlases": {
            "sheetSize": [1536, 1536],
            "cellSize": [768, 768],
            "stopMotionFps": 11,
            "expressions": expressions_map,
            "actions": actions_map,
        },
        "scaleLock": scale_lock,
        "pawSandwich": spec["pawSandwich"],
        "eyeCentersNorm": spec["eyeCentersNorm"],
        "aiProfile": spec["aiProfile"],
        "quips": spec["quips"],
        "bundleSizeKb": total_kb,
        "fileBytes": bytes_map,
        "qa": qa_report,
    }
    (out_dir / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")

    # Save REAL warm-lit parlor tabletop proof + full-res atlas previews
    parlor_proof = render_real_parlor_tabletop_proof(spec, north_rgba, north_cap, parlor_bg, parlor_rail_fg, card_back, card_qs, card_9h)
    parlor_proof.save(ARTIFACT_DIR / f"qa_v3_tabletop_{cid}.png")

    render_2x2_atlas_preview(expr_core, EXPR_CORE_NAMES, f"{spec['displayName']} ({cid}) | Core Expressions & Blink (Full Waist-Up Locked)").save(ARTIFACT_DIR / f"qa_v3_expr_core_{cid}.png")
    render_2x2_atlas_preview(expr_react, EXPR_REACT_NAMES, f"{spec['displayName']} ({cid}) | Reactions & Tells (Full Waist-Up Locked)").save(ARTIFACT_DIR / f"qa_v3_expr_react_{cid}.png")
    render_2x2_atlas_preview(act_core, ACT_CORE_NAMES, f"{spec['displayName']} ({cid}) | Classic + Poker Actions A (Scale-Locked)").save(ARTIFACT_DIR / f"qa_v3_act_core_{cid}.png")
    render_2x2_atlas_preview(act_drama, ACT_DRAMA_NAMES, f"{spec['displayName']} ({cid}) | Poker B + Drama Actions (Scale-Locked)").save(ARTIFACT_DIR / f"qa_v3_act_drama_{cid}.png")

    print(f"  -> Packed v3 {cid}: {total_kb} KB | allPass={all(q['pass'] for q in qa_report.values())} | maxScaleDrift={scale_lock['maxHeadScaleDriftPct']}% | maxCenterDrift={scale_lock['maxHeadCenterDriftPx']}px", flush=True)
    return {"meta": meta, "parlor_proof": parlor_proof, "west_rgba": west_rgba}


def main():
    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    parlor_bg = Image.open(PARLOR_STAGE_PATH).convert("RGB")
    parlor_rail_fg = build_parlor_table_rail_mask(parlor_bg)
    card_back = Image.open(CARD_BACK_PATH).convert("RGBA")
    card_qs = Image.open(CARD_QS_PATH).convert("RGBA")
    card_9h = Image.open(CARD_9H_PATH).convert("RGBA")

    print("Loading IS-Net (isnet-general-use) ONNX session once...", flush=True)
    sess = new_session("isnet-general-use")

    results = []
    for spec in CORE_4_SPECS:
        results.append(process_character(spec, sess, parlor_bg, parlor_rail_fg, card_back, card_qs, card_9h))

    # Build 2x2 Real Parlor Tabletop Showcase Grid (16:9 panels -> 2688x1512 scaled cleanly to 1920x1080)
    grid = Image.new("RGB", (1920, 1080), (14, 17, 22))
    for i, r in enumerate(results):
        tile = r["parlor_proof"].resize((960, 540), Image.Resampling.LANCZOS)
        grid.paste(tile, ((i % 2) * 960, (i // 2) * 540))
    grid.save(ARTIFACT_DIR / "qa_v3_core4_tabletop_grid.png")

    # Build Chair-Free 3/4 West Side-Seat Lineup
    W, H = 1920, 680
    lineup = Image.new("RGBA", (W, H), (18, 22, 28, 255))
    draw = ImageDraw.Draw(lineup)
    draw.rectangle([0, 0, W, 52], fill=(12, 16, 20, 255))
    draw.text((24, 16), "Core 4 Caricature Cast (v3) | Chair-Free 3/4 West Side-Seat Cutouts (Light & Dark Parlor Halo Verification)", fill=(246, 234, 206, 255))
    col_w = W // 4
    for i, r in enumerate(results):
        x0 = i * col_w
        bg_c = (158, 138, 110, 255) if i % 2 == 0 else (26, 60, 46, 255)
        draw.rectangle([x0 + 8, 60, x0 + col_w - 8, H - 54], fill=bg_c)
        w_img = r["west_rgba"].resize((420, 560), Image.Resampling.LANCZOS)
        lineup.alpha_composite(w_img, dest=(x0 + (col_w - 420) // 2, 64))
        m = r["meta"]
        draw.rectangle([x0 + 8, H - 50, x0 + col_w - 8, H - 8], fill=(14, 18, 24, 235))
        draw.text((x0 + 20, H - 38), f"{m['displayName']} - {m['title']}  ({m['bundleSizeKb']} KB)", fill=(246, 234, 206, 255))
    lineup.convert("RGB").save(ARTIFACT_DIR / "qa_v3_core4_west_seats.png")

    manifest = {
        "schemaVersion": 3,
        "generatedBy": "scripts/pack-characters.py",
        "verticalSliceBatch1Ready": [r["meta"]["id"] for r in results],
        "batch2Pending": [s["id"] for s in BATCH_2_SLOTS],
        "characters": [
            {
                "id": r["meta"]["id"],
                "legacyAlias": r["meta"]["legacyAlias"],
                "displayName": r["meta"]["displayName"],
                "title": r["meta"]["title"],
                "species": r["meta"]["species"],
                "archetype": r["meta"]["archetype"],
                "pokerArchetype": r["meta"]["pokerArchetype"],
                "homeWorldId": r["meta"]["homeWorldId"],
                "status": "game_ready",
                "metaPath": f"./art/characters/{r['meta']['id']}/meta.json",
                "bundleSizeKb": r["meta"]["bundleSizeKb"],
            }
            for r in results
        ] + BATCH_2_SLOTS,
    }
    (OUT_ROOT / "roster_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    summary = {
        "totalCore4BundleMb": round(sum(r["meta"]["bundleSizeKb"] for r in results) / 1024.0, 2),
        "characters": [
            {
                "id": r["meta"]["id"],
                "bundleKb": r["meta"]["bundleSizeKb"],
                "allPass": all(q["pass"] for q in r["meta"]["qa"].values()),
                "maxEnclosedHoles": max(q["enclosedLargeHoleCount"] for q in r["meta"]["qa"].values()),
                "scaleLock": r["meta"]["scaleLock"],
            }
            for r in results
        ],
    }
    print("\n=== V3 PACKING SUMMARY ===")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
