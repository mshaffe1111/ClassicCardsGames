import os
import sys
import json
import math
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_utils as cu


def make_felt_pixel_data(w, h):
    import random
    rng = random.Random(42)
    buf = [0.0] * (w * h * 4)
    # Rich jewel-toned parlor teal-emerald felt (#146970 -> warm subtle radial vignette)
    for y in range(h):
        ny = (y / (h - 1)) * 2.0 - 1.0
        for x in range(w):
            nx = (x / (w - 1)) * 2.0 - 1.0
            r = math.sqrt(nx * nx + ny * ny)
            vig = max(0.74, 1.0 - 0.22 * (r * r))
            weave = ((x ^ y) & 1) * 0.012 + (rng.random() - 0.5) * 0.025
            # Subtle decorative inner parlor ring watermark at r ~ 0.52
            ring = 0.04 * math.exp(-((r - 0.52) / 0.018) ** 2)
            idx = (y * w + x) * 4
            buf[idx + 0] = min(1.0, max(0.0, (0.08 + weave + ring * 0.8) * vig))
            buf[idx + 1] = min(1.0, max(0.0, (0.42 + weave + ring * 0.6) * vig))
            buf[idx + 2] = min(1.0, max(0.0, (0.45 + weave + ring * 0.2) * vig))
            buf[idx + 3] = 1.0
    return buf


def make_wood_pixel_data(w, h):
    buf = [0.0] * (w * h * 4)
    for y in range(h):
        for x in range(w):
            u = x / w
            v = y / h
            grain = math.sin(v * 64.0 + math.sin(u * 14.0) * 1.8) * 0.5 + 0.5
            fine = math.sin(v * 180.0 + u * 8.0) * 0.5 + 0.5
            t = grain * 0.72 + fine * 0.28
            idx = (y * w + x) * 4
            buf[idx + 0] = 0.24 + 0.17 * t
            buf[idx + 1] = 0.11 + 0.09 * t
            buf[idx + 2] = 0.05 + 0.04 * t
            buf[idx + 3] = 1.0
    return buf


def build_parlor_table(mats):
    col = cu.ensure_collection("ParlorTable")

    # 1. Expansive UV-mapped FeltSurface mesh (r = 1.12m, Z = 0.0)
    bm = bmesh.new()
    segs = 80
    r_felt = 1.125
    rings = [0.0, 0.28, 0.56, 0.85, r_felt]
    center_v = bm.verts.new((0.0, 0.0, 0.0))
    ring_verts = []
    for rad in rings[1:]:
        rv = []
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            rv.append(bm.verts.new((rad * math.cos(a), rad * math.sin(a), 0.0)))
        ring_verts.append(rv)

    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((center_v, ring_verts[0][i], ring_verts[0][j]))
    for r_idx in range(len(ring_verts) - 1):
        r0 = ring_verts[r_idx]
        r1 = ring_verts[r_idx + 1]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((r0[i], r1[i], r1[j], r0[j]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (0.5 + co.x / (2.0 * r_felt), 0.5 + co.y / (2.0 * r_felt))

    felt_obj = cu.create_mesh_object("FeltSurface", bm, col=col, mat=mats["felt"], smooth=True)

    # 2. Delicate Satin Champagne-Brass Recessed Trim Groove (r = 1.120 .. 1.132, ultra-refined 12mm inlay!)
    brass_profile = [
        (1.118, -0.002),
        (1.120, 0.003),
        (1.126, 0.0045),
        (1.132, 0.003),
        (1.134, 0.010),
    ]
    inlay_obj = cu.make_lathe_object("TableBrassInlay", brass_profile, segments=96, col=col, mat=mats["brass"])
    bm_in = bmesh.new()
    bm_in.from_mesh(inlay_obj.data)
    uv_in = bm_in.loops.layers.uv.verify()
    for f in bm_in.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_in].uv = (co.x * 0.8 + 0.5, co.y * 0.8 + 0.5)
    bm_in.to_mesh(inlay_obj.data)
    bm_in.free()

    # 3. Sculpted Luxury Satin Mahogany Inner Rail & Outer Apron (refined 12cm trim, zero wide flat slab!)
    rim_profile = [
        (1.130, -0.025),
        (1.132, 0.012),
        (1.248, 0.014),
        (1.255, 0.010),
        (1.405, 0.010),
        (1.460, 0.012),
        (1.495, 0.004),
        (1.500, -0.028),
        (1.455, -0.055),
        (1.410, -0.110),
        (1.350, -0.115),
        (1.325, -0.060),
        (1.130, -0.045),
    ]
    rim_obj = cu.make_lathe_object("TableHardwoodRim", rim_profile, segments=96, col=col, mat=mats["walnut"])
    bm_rim = bmesh.new()
    bm_rim.from_mesh(rim_obj.data)
    uv_rim = bm_rim.loops.layers.uv.verify()
    for f in bm_rim.faces:
        n = f.normal
        for loop in f.loops:
            co = loop.vert.co
            if abs(n.z) > 0.45:
                loop[uv_rim].uv = (co.x * 1.15 + 0.5, co.y * 1.15 + 0.5)
            else:
                ang = math.atan2(co.y, co.x) / (2.0 * math.pi) + 0.5
                loop[uv_rim].uv = (ang * 8.0, co.z * 2.5 + 0.5)
    bm_rim.to_mesh(rim_obj.data)
    bm_rim.free()
    cu.add_bevel(rim_obj, width=0.0035, segments=2, angle_limit_deg=35.0)

    # 4. Plush Padded Espresso-Leather Casino Armrest Bolster Cushion (r = 1.245 .. 1.430, prominently framing the table!)
    bolster_profile = [
        (1.242, 0.011),
        (1.256, 0.028),
        (1.285, 0.041),
        (1.335, 0.046),
        (1.385, 0.040),
        (1.418, 0.026),
        (1.432, 0.011),
        (1.400, 0.008),
        (1.242, 0.008),
    ]
    cu.make_lathe_object("TablePaddedBolster", bolster_profile, segments=96, col=col, mat=mats["bolster"])

    # 5. Decorative Brass Rim Studs (16 jewel-parlor accents around the outer apron)
    for idx in range(16):
        ang = (2.0 * math.pi * idx) / 16.0
        r_stud = 1.495
        stud_prof = [
            (0.0, -0.012),
            (0.011, -0.012),
            (0.013, 0.0),
            (0.009, 0.007),
            (0.0, 0.009),
        ]
        stud = cu.make_lathe_object(f"TableBrassStud_{idx:02d}", stud_prof, segments=16, col=col, mat=mats["brass"])
        stud.location = (r_stud * math.cos(ang), r_stud * math.sin(ang), -0.008)
        stud.rotation_euler = (math.pi * 0.5, 0.0, ang + math.pi * 0.5)

    # 6. Turned Parlor Pedestal Column & Base (below Z < -0.04)
    pedestal_profile = [
        (0.0, -0.045),
        (0.55, -0.045),
        (0.52, -0.085),
        (0.28, -0.140),
        (0.20, -0.220),
        (0.25, -0.320),
        (0.18, -0.440),
        (0.22, -0.580),
        (0.36, -0.680),
        (0.58, -0.735),
        (0.62, -0.760),
        (0.0, -0.760),
    ]
    cu.make_lathe_object("TablePedestal", pedestal_profile, segments=48, col=col, mat=mats["walnut"])

    # Brass pedestal collar
    collar_profile = [
        (0.195, -0.315),
        (0.258, -0.315),
        (0.262, -0.328),
        (0.200, -0.338),
    ]
    cu.make_lathe_object("TablePedestalCollar", collar_profile, segments=48, col=col, mat=mats["brass"])

    return col


def build_card_rack(mats):
    col = cu.ensure_collection("CardRack")

    # Metrics:
    # Front faces Blender -Y (Three.js +Z).
    # Backrest leans backward toward Blender +Y (Three.js -Z) at 22 deg from vertical (68 deg from horizontal).
    tilt_deg = 22.0
    tilt_rad = math.radians(tilt_deg)
    tan_t = math.tan(tilt_rad)

    channel_y_three = 0.013   # Blender Z
    channel_z_three = 0.015   # Blender Y = -0.015
    usable_width = 0.76
    outer_half_x = 0.415      # Total 0.83m outer width

    # Extruded cross-section in Blender (y, z)
    # Groove floor z = 0.012 from y = -0.024 to y = -0.006
    # Front stepped lip rises to z = 0.023 at y = -0.032..-0.024
    # Backrest rises from (-0.006, 0.012) along slope tan_t up to z = 0.072
    back_top_z = 0.072
    back_front_top_y = -0.006 + (back_top_z - 0.012) * tan_t
    profile_yz = [
        (-0.048, 0.000),
        (-0.048, 0.011),
        (-0.034, 0.017),
        (-0.030, 0.023),
        (-0.024, 0.023),
        (-0.024, 0.012),   # Groove front wall
        (-0.006, 0.012),   # Groove rear floor
        (back_front_top_y, back_top_z),  # Sloped 68-deg backrest face
        (back_front_top_y + 0.013, back_top_z),
        (back_front_top_y + 0.016, back_top_z - 0.008),
        (0.036, 0.014),
        (0.038, 0.000),
    ]
    cu.make_extruded_profile(
        "CardRackBody",
        profile_yz,
        -0.39,
        0.39,
        col=col,
        mat=mats["walnut"],
        bevel_width=0.0022,
    )

    # Brass stepped end-caps & turned corner finials (outside usable channel [-0.382, +0.382])
    for side, sx in [("L", -1.0), ("R", 1.0)]:
        x0 = sx * 0.390
        x1 = sx * outer_half_x
        xmin, xmax = min(x0, x1), max(x0, x1)
        cap_profile = [
            (-0.050, 0.000),
            (-0.050, 0.026),
            (-0.022, 0.026),
            (back_front_top_y + 0.002, back_top_z + 0.004),
            (back_front_top_y + 0.018, back_top_z + 0.004),
            (0.040, 0.000),
        ]
        cu.make_extruded_profile(
            f"CardRackEndCap_{side}",
            cap_profile,
            xmin,
            xmax,
            col=col,
            mat=mats["brass"],
            bevel_width=0.002,
        )

        # Finial orb on top of end cap
        finial_prof = [
            (0.0, 0.0),
            (0.007, 0.0),
            (0.009, 0.005),
            (0.008, 0.011),
            (0.0, 0.015),
        ]
        finial = cu.make_lathe_object(f"CardRackFinial_{side}", finial_prof, segments=20, col=col, mat=mats["brass"])
        finial.location = (sx * 0.402, back_front_top_y + 0.010, back_top_z + 0.004)

    # Front brass trim bar & recessed felt groove cushion strip
    trim = cu.make_rounded_rect_prism("CardRackBrassTrim", 0.76, 0.005, 0.004, corner_r=0.002, bevel_w=0.0008, col=col, mat=mats["brass"])
    trim.location = (0.0, -0.041, 0.014)
    trim.rotation_euler = (math.radians(22.0), 0.0, 0.0)

    liner = cu.make_rounded_rect_prism("CardRackGrooveLiner", 0.77, 0.016, 0.002, corner_r=0.002, bevel_w=0.0005, col=col, mat=mats["felt"])
    liner.location = (0.0, -0.015, 0.0105)

    metrics = {
        "channelY": channel_y_three,
        "channelZ": channel_z_three,
        "tiltRad": round(tilt_rad, 6),
        "usableWidth": usable_width,
        "cardWidth": 0.064,
        "cardHeight": 0.090,
        "maxNominalSlots": 9,
        "defaultPitch": 0.074,
    }
    metrics_path = os.path.join(REPO_ROOT, "public", "models", "rack_metrics.json")
    os.makedirs(os.path.dirname(metrics_path), exist_ok=True)
    with open(metrics_path, "w", encoding="utf-8") as mf:
        json.dump(metrics, mf, indent=2)

    return col, metrics


def build_single_chip(name, col, body_mat, spot_mat, emblem_mat, loc=(0, 0, 0)):
    r_chip = 0.024
    h_chip = 0.0048
    # Chunky beveled casino clay chip with recessed center medallion + crisp edge spots
    prof = [
        (0.0, 0.0006),
        (0.0145, 0.0006),
        (0.0155, 0.0000),
        (0.0222, 0.0000),
        (r_chip, 0.0011),
        (r_chip, h_chip - 0.0011),
        (0.0222, h_chip),
        (0.0155, h_chip),
        (0.0145, h_chip - 0.0007),
        (0.0, h_chip - 0.0007),
    ]
    chip = cu.make_lathe_object(name, prof, segments=36, col=col, mat=body_mat)
    chip.location = loc

    # 6 inlaid edge spot wedges around circumference
    for s in range(6):
        ang = (2.0 * math.pi * s) / 6.0
        spot = cu.make_rounded_rect_prism(
            f"{name}_Spot_{s}",
            width=0.0052,
            height=0.0068,
            depth=h_chip + 0.00012,
            corner_r=0.0011,
            bevel_w=0.00045,
            col=col,
            mat=spot_mat,
        )
        spot.location = (
            loc[0] + (r_chip - 0.0024) * math.cos(ang),
            loc[1] + (r_chip - 0.0024) * math.sin(ang),
            loc[2] - 0.00006,
        )
        spot.rotation_euler = (0.0, 0.0, ang)

    # Center recessed antique brass emblem disc
    emb_prof = [
        (0.0, h_chip - 0.0005),
        (0.0108, h_chip - 0.0005),
        (0.0118, h_chip - 0.0010),
        (0.0, h_chip - 0.0010),
    ]
    emb = cu.make_lathe_object(f"{name}_Emblem", emb_prof, segments=24, col=col, mat=emblem_mat)
    emb.location = loc
    return chip


def srgb_hex(hex_str):
    h = hex_str.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    def to_lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (to_lin(r), to_lin(g), to_lin(b), 1.0)


def build_clay_chips(mats):
    col = cu.ensure_collection("ClayChips")
    # Chunky high-contrast saturated casino clay chip palette
    cream_mat = cu.make_pbr_mat("ClayChip_WarmCream", base_color=srgb_hex("#EAE0CC"), roughness=0.38, coat=0.14)
    ruby_mat = cu.make_pbr_mat("ClayChip_DeepRuby", base_color=srgb_hex("#9E1B28"), roughness=0.36, coat=0.18)
    gold_mat = cu.make_pbr_mat("ClayChip_AntiqueGold", base_color=srgb_hex("#C99328"), roughness=0.34, coat=0.22)
    emerald_mat = cu.make_pbr_mat("ClayChip_DeepEmerald", base_color=srgb_hex("#166B48"), roughness=0.36, coat=0.18)
    brass_mat = mats["brass"]

    stack_defs = [
        ("DeepRuby", ruby_mat, cream_mat),
        ("DeepEmerald", emerald_mat, cream_mat),
        ("AntiqueGold", gold_mat, ruby_mat),
        ("WarmCream", cream_mat, emerald_mat),
        ("DeepRubyTop", ruby_mat, cream_mat),
    ]

    for i, (cname, body_mat, spot_mat) in enumerate(stack_defs):
        jitter_x = ((i % 2) - 0.5) * 0.0015
        jitter_y = (((i + 1) % 2) - 0.5) * 0.0012
        build_single_chip(
            f"ClayChip_Stack_{i:02d}_{cname}",
            col,
            body_mat,
            spot_mat,
            brass_mat,
            loc=(jitter_x, jitter_y, i * 0.0048),
        )

    # Side single chip resting flat at x = +0.060
    build_single_chip("ClayChip_Single", col, emerald_mat, cream_mat, brass_mat, loc=(0.060, 0.0, 0.0))
    return col


def build_pond_tray(mats):
    col = cu.ensure_collection("PondTray")

    # Ultra-refined flush champagne-brass inlay hairline well (r = 0.258..0.264m, height <= 1.2mm)
    # ZERO chunky raised hula-hoop pipes! Just a subtle luxury inlaid circle cradling the fanned Pond!
    lip_prof = [
        (0.257, 0.0000),
        (0.258, 0.0010),
        (0.2605, 0.0014),
        (0.263, 0.0010),
        (0.264, 0.0000),
        (0.257, 0.0000),
    ]
    cu.make_lathe_object("PondFlushBrassHairline", lip_prof, segments=96, col=col, mat=mats["brass"])

    # Subtle recessed frosted-pearl / translucent satin pond disc inside the hairline well
    bm_pond = bmesh.new()
    p_segs = 72
    r_pond = 0.258
    center = bm_pond.verts.new((0.0, 0.0, 0.0009))
    outer = [
        bm_pond.verts.new((r_pond * math.cos((2.0 * math.pi * s) / p_segs), r_pond * math.sin((2.0 * math.pi * s) / p_segs), 0.0009))
        for s in range(p_segs)
    ]
    for s in range(p_segs):
        s2 = (s + 1) % p_segs
        bm_pond.faces.new((center, outer[s], outer[s2]))

    uv_p = bm_pond.loops.layers.uv.new("UVMap")
    for f in bm_pond.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_p].uv = (0.5 + co.x / (2.0 * r_pond), 0.5 + co.y / (2.0 * r_pond))

    cu.create_mesh_object("PondZone", bm_pond, col=col, mat=mats["pond_water"], smooth=True)
    return col


def build_card_deck(mats):
    col = cu.ensure_collection("CardDeck")
    w = 0.064
    h = 0.090
    total_d = 0.024
    # Build 6 subtly offset layered card-stack slabs
    layers = 6
    layer_d = total_d / layers
    for i in range(layers):
        dx = ((i % 3) - 1) * 0.0005
        dy = (((i + 1) % 3) - 1) * 0.0004
        slab = cu.make_rounded_rect_prism(
            f"DeckStackLayer_{i:02d}",
            width=w,
            height=h,
            depth=layer_d * 0.94,
            corner_r=0.0055,
            bevel_w=0.0006,
            col=col,
            mat=mats["gilt_paper"] if i % 2 == 0 else mats["ivory"],
        )
        slab.location = (dx, dy, i * layer_d)

    # Clean planar UV-mapped (0..1) rounded-corner DeckTopCard mesh flush on top of deck stack
    # so Milestone C can bind the active collector deck back texture directly onto the draw deck!
    bm_top = bmesh.new()
    tw = w * 0.96
    th = h * 0.96
    hw = tw * 0.5
    hh = th * 0.5
    cr = 0.0048
    segs = 6
    pts = []
    corners = [
        (hw - cr, hh - cr, 0.0),
        (-(hw - cr), hh - cr, math.pi * 0.5),
        (-(hw - cr), -(hh - cr), math.pi),
        (hw - cr, -(hh - cr), math.pi * 1.5),
    ]
    for cx, cy, sa in corners:
        for i in range(segs + 1):
            a = sa + (math.pi * 0.5 * i) / segs
            pts.append((cx + cr * math.cos(a), cy + cr * math.sin(a)))

    top_z = total_d + 0.0003
    top_verts = [bm_top.verts.new((x, y, top_z)) for (x, y) in pts]
    bm_top.faces.new(top_verts)
    uv_top = bm_top.loops.layers.uv.new("UVMap")
    for f in bm_top.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_top].uv = ((co.x / tw) + 0.5, (co.y / th) + 0.5)

    cu.create_mesh_object("DeckTopCard", bm_top, col=col, mat=mats["ivory"], smooth=True)
    return col


def main():
    run_id = cu.get_run_id(sys.argv)

    def run_job(lines):
        cu.clear_scene()

        felt_img = cu.create_procedural_image("ParlorFeltTex", 512, 512, make_felt_pixel_data)
        wood_img = cu.create_procedural_image("ParlorWalnutTex", 512, 512, make_wood_pixel_data)

        mats = {
            "felt": cu.make_textured_pbr_mat("Mat_ParlorFelt", felt_img, roughness=0.82, specular=0.22),
            "walnut": cu.make_textured_pbr_mat("Mat_ParlorWalnut", wood_img, roughness=0.34, coat=0.35),
            "brass": cu.make_pbr_mat("Mat_ParlorBrass", base_color=srgb_hex("#C99B3B"), metallic=0.88, roughness=0.26),
            "bolster": cu.make_pbr_mat("Mat_LeatherBolster", base_color=(0.06, 0.038, 0.028, 1.0), roughness=0.38, coat=0.28),
            "ivory": cu.make_pbr_mat("Mat_ParlorIvory", base_color=srgb_hex("#FFFFFF"), roughness=0.30, coat=0.14),
            "gilt_paper": cu.make_pbr_mat("Mat_GiltCardEdge", base_color=srgb_hex("#E5C97B"), metallic=0.55, roughness=0.32),
            "enamel_teal": cu.make_pbr_mat("Mat_EnamelTeal", base_color=srgb_hex("#0D525E"), roughness=0.18, coat=0.65),
            "enamel_crimson": cu.make_pbr_mat("Mat_EnamelCrimson", base_color=srgb_hex("#A61C2B"), roughness=0.24, coat=0.50),
            "pond_water": cu.make_pbr_mat(
                "Mat_PondWater",
                base_color=(0.82, 0.92, 0.96, 0.14),
                roughness=0.18,
                specular=0.55,
                coat=0.75,
                coat_roughness=0.14,
                alpha=0.14,
                transmission=0.0,
                ior=1.36,
            ),
        }

        col_table = build_parlor_table(mats)
        col_rack, metrics = build_card_rack(mats)
        col_chips = build_clay_chips(mats)
        col_pond = build_pond_tray(mats)
        col_deck = build_card_deck(mats)

        blend_path = os.path.join(REPO_ROOT, "blender", "src", "shared_props.blend")
        os.makedirs(os.path.dirname(blend_path), exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=blend_path)
        lines.append(f"Saved {blend_path}")

        exports = [
            (col_table, os.path.join(REPO_ROOT, "public", "models", "parlor_table.glb")),
            (col_rack, os.path.join(REPO_ROOT, "public", "models", "card_rack.glb")),
            (col_chips, os.path.join(REPO_ROOT, "public", "models", "clay_chips.glb")),
            (col_pond, os.path.join(REPO_ROOT, "public", "models", "pond_tray.glb")),
            (col_deck, os.path.join(REPO_ROOT, "public", "models", "card_deck.glb")),
        ]
        for col, out_glb in exports:
            cu.export_collection_glb(col, out_glb)
            lines.append(f"Exported {out_glb} ({os.path.getsize(out_glb)} bytes)")

        return {
            "blend": blend_path,
            "exports": [p for _, p in exports],
            "rack_metrics": metrics,
        }

    cu.run_with_guard("shared_props", REPO_ROOT, run_id, run_job)


if __name__ == "__main__":
    main()
