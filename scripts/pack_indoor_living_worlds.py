"""Pack all 5 remaining Living Worlds (Locations #2-#6) into public/art/worlds_v2/<world>/:
- vista_full.webp (1600x900 horizon-true panorama, zero double-floor collision)
- living_atlas.webp (1024x1024 RGBA WebP with clean luminance / IS-Net alpha extraction & zero black halos)
- Writes exact Three.js UV rects (bottom-left v=0..1) and renders a visual QA contact sheet.
"""
import os
import json
import numpy as np
from PIL import Image
from rembg import remove, new_session

ART_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\990a9287-ff38-41c2-b9a4-c7623e5eb914"
OUT_BASE = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\art\worlds_v2"
QA_DIR = os.path.join(ART_DIR, "scratch", "worlds_v2_qa")
os.makedirs(QA_DIR, exist_ok=True)

RAW_SOURCES = {
    "kitchen_morning": {
        "vista": "v3_world2_kitchen_vista_raw_1797260385593.jpg",
        "atlas": "v3_world2_kitchen_atlas_raw_1797260512181.jpg",
        "crop_bottom": 0.0,
        # Quadrant modes: (TL, TR, BL, BR)
        # 'luma_lace', 'luma_soft', 'luma_glow', 'isnet', 'isnet_soft'
        "quad_modes": ("luma_lace", "luma_lace", "luma_soft", "luma_glow"),
        "quad_names": ("curtain_left", "curtain_right", "steam", "motes"),
    },
    "aquarium_slate": {
        "vista": "v3_world3_aquarium_vista_raw_1797260386220.jpg",
        "atlas": "v3_world3_aquarium_atlas_raw_1797260496212.jpg",
        "crop_bottom": 0.0,
        "quad_modes": ("isnet", "isnet", "luma_jelly", "isnet"),
        "quad_names": ("manta", "fish_school", "jellyfish", "kelp"),
    },
    "conservatory_hearth": {
        "vista": "v3_world4_conservatory_vista_raw_1797260506449.jpg",
        "atlas": "v3_world4_conservatory_atlas_raw_1797260521379.jpg",
        # Trim the tiny bottom 5.5% floor sliver cleanly so ZERO interior floor shows at the curb!
        "crop_bottom": 0.055,
        "quad_modes": ("luma_fire", "luma_fire", "isnet", "isnet"),
        "quad_names": ("flame_a", "flame_b", "fern_canopy", "petals"),
    },
    "pullman_express": {
        "vista": "v3_world5_pullman_vista_raw_1797260393735.jpg",
        "atlas": "v3_world5_pullman_atlas_raw_1797260493693.jpg",
        "crop_bottom": 0.0,
        "quad_modes": ("luma_glow", "luma_soft", "luma_pine", "luma_glow"),
        "quad_names": ("village_bokeh", "steam_plume", "pine_ridge", "lanterns"),
    },
    "velvet_club": {
        "vista": "v3_world6_velvet_vista_raw_1797260383643.jpg",
        "atlas": "v3_world6_velvet_atlas_raw_1797260498493.jpg",
        "crop_bottom": 0.0,
        "quad_modes": ("luma_fire", "luma_fire", "luma_glow", "luma_glow"),
        "quad_names": ("flame_a", "flame_b", "bokeh_motes", "harbor_glints"),
    },
}

session = new_session("isnet-general-use")


def clear_border(rgba: np.ndarray, pad: int = 4) -> np.ndarray:
    rgba[:pad, :, 3] = 0
    rgba[-pad:, :, 3] = 0
    rgba[:, :pad, 3] = 0
    rgba[:, -pad:, 3] = 0
    return rgba


def extract_quadrant(img_rgb: Image.Image, mode: str) -> Image.Image:
    arr = np.array(img_rgb, dtype=np.float32) / 255.0
    maxc = arr.max(axis=2)
    luma = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    if mode == "isnet":
        out = np.array(remove(img_rgb, session=session))
        # Kill residual pure-black JPEG background noise & subtle outer dark matte fringe
        o_rgb = out[:, :, :3].astype(np.float32) / 255.0
        o_a = out[:, :, 3].astype(np.float32) / 255.0
        o_max = o_rgb.max(axis=2)
        # Keep genuine dark structures inside the mask while removing dark <6% black spill on soft edges
        edge_black = (o_a < 0.72) & (o_max < 0.06)
        o_a[edge_black] = 0.0
        # Slight unpremultiply on semi-transparent border pixels against black background
        semi = (o_a > 0.04) & (o_a < 0.85)
        boost = np.clip(1.0 / np.maximum(o_a, 0.35), 1.0, 2.2)
        for c in range(3):
            o_rgb[:, :, c] = np.where(semi, np.clip(o_rgb[:, :, c] * boost, 0.0, 1.0), o_rgb[:, :, c])
        res = np.dstack([(o_rgb * 255).astype(np.uint8), (o_a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_lace":
        # Translucent backlit white cotton lace curtain: bright fibers opaque, dark holes transparent
        a = np.clip((maxc - 0.035) / 0.78, 0.0, 1.0) ** 0.78
        a = np.where(maxc < 0.032, 0.0, a)
        # Unpremultiply warm sunlit lace against black
        denom = np.maximum(a, 0.18)[:, :, None]
        rgb = np.clip(arr / denom, 0.0, 1.0)
        res = np.dstack([(rgb * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_soft":
        # Feathery translucent steam / vapor wisps
        a = np.clip((maxc - 0.025) / 0.65, 0.0, 1.0) ** 0.90
        a = np.where(maxc < 0.024, 0.0, a)
        denom = np.maximum(a, 0.22)[:, :, None]
        rgb = np.clip(arr / denom, 0.0, 1.0)
        res = np.dstack([(rgb * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_jelly":
        # Bioluminescent translucent Moon Jellyfish
        a = np.clip((maxc - 0.025) / 0.62, 0.0, 1.0) ** 0.76
        a = np.where(maxc < 0.022, 0.0, a)
        denom = np.maximum(a, 0.20)[:, :, None]
        rgb = np.clip(arr / denom, 0.0, 1.0)
        res = np.dstack([(rgb * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_fire":
        # Pure luminous flame / embers (zero black soot halo!)
        a = np.clip((maxc - 0.030) / 0.55, 0.0, 1.0) ** 0.82
        a = np.where(maxc < 0.028, 0.0, a)
        denom = np.maximum(a, 0.18)[:, :, None]
        rgb = np.clip(arr / denom, 0.0, 1.0)
        res = np.dstack([(rgb * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_glow":
        # Warm bokeh / lanterns / dandelion seeds / harbor sparkles
        a = np.clip((maxc - 0.028) / 0.58, 0.0, 1.0) ** 0.85
        a = np.where(maxc < 0.026, 0.0, a)
        denom = np.maximum(a, 0.20)[:, :, None]
        rgb = np.clip(arr / denom, 0.0, 1.0)
        res = np.dstack([(rgb * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    if mode == "luma_pine":
        # Misty alpine pine ridge silhouette — soft dark-indigo mist fading cleanly to zero at borders
        a = np.clip((maxc - 0.025) / 0.28, 0.0, 1.0) ** 0.90
        a = np.where(maxc < 0.022, 0.0, a)
        # Soft elliptical radial mask to guarantee zero hard box seams as pines scroll horizontally
        h, w = a.shape
        yy, xx = np.mgrid[0:h, 0:w]
        nx = (xx / max(1, w - 1) - 0.5) * 2.0
        ny = (yy / max(1, h - 1) - 0.5) * 2.0
        edge_fade = np.clip(1.0 - np.maximum(0.0, (np.abs(nx) - 0.72) / 0.26), 0.0, 1.0) * np.clip(
            1.0 - np.maximum(0.0, (np.abs(ny) - 0.72) / 0.26), 0.0, 1.0
        )
        a *= edge_fade
        res = np.dstack([(arr * 255).astype(np.uint8), (a * 255).astype(np.uint8)])
        return Image.fromarray(clear_border(res, 4), "RGBA")

    raise ValueError(f"Unknown mode: {mode}")


uv_manifest = {}
qa_tiles = []

for world_id, cfg in RAW_SOURCES.items():
    out_dir = os.path.join(OUT_BASE, world_id)
    os.makedirs(out_dir, exist_ok=True)

    # 1. Pack 1600x900 Horizon-True Vista Panorama
    vista_raw = Image.open(os.path.join(ART_DIR, cfg["vista"])).convert("RGB")
    vw, vh = vista_raw.size
    if cfg["crop_bottom"] > 0.0:
        new_h = int(round(vh * (1.0 - cfg["crop_bottom"])))
        # Keep exact 16:9 aspect by trimming slightly symmetrically on left/right
        target_w = min(vw, int(round(new_h * (16.0 / 9.0))))
        x0 = (vw - target_w) // 2
        vista_raw = vista_raw.crop((x0, 0, x0 + target_w, new_h))
    vista_1600 = vista_raw.resize((1600, 900), Image.Resampling.LANCZOS)
    vista_out = os.path.join(out_dir, "vista_full.webp")
    vista_1600.save(vista_out, "WEBP", quality=88, method=6)

    # 2. Extract & Pack 1024x1024 Living Animated Atlas (4 quadrants = 512x512 each)
    atlas_raw = Image.open(os.path.join(ART_DIR, cfg["atlas"])).convert("RGB")
    aw, ah = atlas_raw.size
    hw, hh = aw // 2, ah // 2
    boxes = [
        (0, 0, hw, hh),       # TL
        (hw, 0, aw, hh),      # TR
        (0, hh, hw, ah),      # BL
        (hw, hh, aw, ah),     # BR
    ]
    dest_xy = [(0, 0), (512, 0), (0, 512), (512, 512)]
    packed = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    quad_uvs = {}

    for idx, (box, (dx, dy), mode, qname) in enumerate(zip(boxes, dest_xy, cfg["quad_modes"], cfg["quad_names"])):
        sub = atlas_raw.crop(box).resize((512, 512), Image.Resampling.LANCZOS)
        rgba_sub = extract_quadrant(sub, mode)
        packed.paste(rgba_sub, (dx, dy))

        a_arr = np.array(rgba_sub)[:, :, 3]
        ys, xs = np.where(a_arr > 12)
        if len(xs) > 0:
            pad = 4
            x0 = max(0, int(xs.min()) - pad) + dx
            x1 = min(512, int(xs.max()) + 1 + pad) + dx
            y0 = max(0, int(ys.min()) - pad) + dy
            y1 = min(512, int(ys.max()) + 1 + pad) + dy
        else:
            x0, y0, x1, y1 = dx + 8, dy + 8, dx + 504, dy + 504

        # Three.js UV origin is bottom-left (flipY=true default)
        u0 = round(x0 / 1024.0, 6)
        u1 = round(x1 / 1024.0, 6)
        v0 = round(1.0 - y1 / 1024.0, 6)
        v1 = round(1.0 - y0 / 1024.0, 6)
        quad_uvs[qname] = [u0, v0, u1, v1]

    atlas_out = os.path.join(out_dir, "living_atlas.webp")
    packed.save(atlas_out, "WEBP", quality=88, method=6)
    v_kb = os.path.getsize(vista_out) / 1024.0
    a_kb = os.path.getsize(atlas_out) / 1024.0
    uv_manifest[world_id] = quad_uvs
    print(f"[{world_id:20s}] vista={v_kb:6.1f} KB | atlas={a_kb:6.1f} KB | UVs={json.dumps(quad_uvs)}")

    # Build a crisp visual QA tile: atlas composited over a soft mid-teal/amber backdrop
    bg = Image.new("RGBA", (512, 512), (46, 62, 74, 255))
    bg.alpha_composite(packed.resize((512, 512), Image.Resampling.LANCZOS))
    qa_tiles.append(bg.convert("RGB"))

# Save 5-world QA contact sheet (2560 x 512)
qa_sheet = Image.new("RGB", (512 * len(qa_tiles), 512), (24, 24, 28))
for i, tile in enumerate(qa_tiles):
    qa_sheet.paste(tile, (i * 512, 0))
qa_path = os.path.join(QA_DIR, "all_5_living_atlases_qa.png")
qa_sheet.save(qa_path)
with open(os.path.join(QA_DIR, "uv_manifest.json"), "w", encoding="utf-8") as f:
    json.dump(uv_manifest, f, indent=2)
print("QA sheet saved:", qa_path)
