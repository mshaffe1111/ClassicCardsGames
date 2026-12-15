"""
Pure-Python PBR glTF 2.0 (.glb) builder for the Monte Carlo / Vegas Heirloom
3D Blackjack Multi-Deck Dealing Shoe & Paired Clear-Acrylic Discard Tray.

Uses GlbSceneBuilder from scripts/build_gate1_glbs.py (<= 80 KB quantized GLB,
strictly <= 5 draw primitives total!).
Coordinate convention (Three.js Y-up):
  +X = Right, +Y = Up (Y = 0.0 is tabletop surface), +Z = Toward South Player, -Z = Toward North Dealer.

Named sub-meshes (strictly 5 primitives = 5 draw calls max, driven live by PokerBlackjackPropsRig):
  1. shoe_body        : merged satin-ebony dealing shoe housing, emerald felt base, cutaway sight-window walls,
                        angled dispensing cheeks & integrated burnished antique-brass front weighted roller bar (1 prim)
  2. shoe_card_wedge  : sloped ivory multi-deck card stack + crimson card-back front face veneer inside shoe (1 prim)
  3. cut_card_marker  : vivid canary-yellow plastic cut card slotted at cutCardRatio depth inside the shoe (1 prim)
  4. discard_tray     : single merged translucent smoked/clear-acrylic tabletop discard holder (1 prim)
  5. discard_stack    : accumulated dealt-card stack + crimson top card-back cap inside discard_tray (1 prim)
"""
import math
import os
import sys
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from build_gate1_glbs import (  # noqa: E402
    OUT_DIR,
    GlbSceneBuilder,
    make_beveled_box_geom,
    make_cylinder_geom,
    make_rounded_box_geom,
    make_simple_box_geom,
)


# Symmetrical dealer-side coordinates (clean clearance across all 6 venues including Conservatory octagon & Velvet Club!)
# PokerBlackjackPropsRig pivots each assembly inward by -0.24 rad (shoe) and +0.24 rad (discard tray) at runtime.
SHOE_ORIGIN = (0.26, 0.0, -0.20)
DISCARD_ORIGIN = (-0.26, 0.0, -0.20)


def make_sloped_wedge_card_block(
    width: float,
    height: float,
    length: float,
    slope_angle_rad: float = 0.42,
    segs_y: int = 3,
):
    """
    Builds a crisp sheared parallelepiped card-stack wedge with origin at its front-bottom edge
    (z = 0 is front dispensing face, z = -length is rear weighted plunger end, y = 0 is bottom rail).
    Scaling along local Z smoothly depletes the stack forward toward the dispensing lip!
    """
    hw = width * 0.5
    shear_z = math.tan(slope_angle_rad) * height
    positions = []
    normals = []
    uvs = []
    indices = []

    def add_quad(p0, p1, p2, p3, uv_scale=(1.0, 1.0)):
        v0, v1, v2, v3 = [np.array(p, dtype=np.float32) for p in (p0, p1, p2, p3)]
        nrm = np.cross(v1 - v0, v2 - v0)
        ln = max(float(np.linalg.norm(nrm)), 1e-6)
        nrm = (nrm / ln).tolist()
        base = len(positions)
        positions.extend([p0, p1, p2, p3])
        normals.extend([nrm, nrm, nrm, nrm])
        uvs.extend([
            [0.0, 0.0],
            [uv_scale[0], 0.0],
            [uv_scale[0], uv_scale[1]],
            [0.0, uv_scale[1]],
        ])
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    for sy_i in range(segs_y):
        t0 = sy_i / segs_y
        t1 = (sy_i + 1) / segs_y
        y0, y1 = height * t0, height * t1
        zf0, zf1 = -shear_z * t0, -shear_z * t1
        zb0, zb1 = -length - shear_z * t0, -length - shear_z * t1

        # Front angled card face (+Z outward)
        add_quad([-hw, y0, zf0], [hw, y0, zf0], [hw, y1, zf1], [-hw, y1, zf1])
        # Back angled face (-Z outward)
        add_quad([hw, y0, zb0], [-hw, y0, zb0], [-hw, y1, zb1], [hw, y1, zb1])
        # Right card-edge stack face (+X outward)
        add_quad([hw, y0, zf0], [hw, y0, zb0], [hw, y1, zb1], [hw, y1, zf1])
        # Left card-edge stack face (-X outward)
        add_quad([-hw, y0, zb0], [-hw, y0, zf0], [-hw, y1, zf1], [-hw, y1, zb1])

    # Top face (+Y outward)
    add_quad(
        [-hw, height, -shear_z],
        [hw, height, -shear_z],
        [hw, height, -length - shear_z],
        [-hw, height, -length - shear_z],
    )
    # Bottom face (-Y outward)
    add_quad([-hw, 0.0, -length], [hw, 0.0, -length], [hw, 0.0, 0.0], [-hw, 0.0, 0.0])

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def build_blackjack_shoe_glb(out_path: str) -> None:
    b = GlbSceneBuilder()

    # Use full-alpha MasterGlassPBR factor so per-vertex COLOR_0 alpha precisely separates
    # the weighted dark smoked-acrylic plinth (alpha=0.84) from crystal-clear walls (alpha=0.36)
    # inside a SINGLE discard_tray primitive!
    b.materials[6]["pbrMetallicRoughness"]["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
    b.materials[6]["pbrMetallicRoughness"]["roughnessFactor"] = 0.06
    b.materials[6]["pbrMetallicRoughness"]["metallicFactor"] = 0.12

    # Subtle polished lacquer sheen on channel 4 (shared across merged opaque shoe_body + card stacks)
    b.materials[4]["pbrMetallicRoughness"]["roughnessFactor"] = 0.28
    b.materials[4]["pbrMetallicRoughness"]["metallicFactor"] = 0.10

    # All static opaque parts of shoe_body share channel 4 -> strictly 1 vertex-colored PBR draw primitive!
    m_ebony_frame = b.mat("EbonyShoeFrame", (0.11, 0.10, 0.12, 1.0), roughness=0.26, metallic=0.08, force_channel=4)
    m_smoked_housing = b.mat("SmokedEbonyWall", (0.16, 0.15, 0.19, 1.0), roughness=0.18, metallic=0.14, force_channel=4)
    m_felt_pad = b.mat("FeltBasePad", (0.08, 0.25, 0.17, 1.0), roughness=0.85, metallic=0.01, force_channel=4)
    m_antique_brass = b.mat("AntiqueBrassRoller", (0.90, 0.72, 0.30, 1.0), roughness=0.22, metallic=0.12, force_channel=4)

    # Card stacks & cut card (channel 4 -> 1 draw primitive per moving sub-mesh!)
    m_ivory_cards = b.mat("IvoryCardstock", (0.94, 0.90, 0.82, 1.0), roughness=0.46, metallic=0.01, force_channel=4)
    m_card_back_cap = b.mat("CrimsonCardBack", (0.64, 0.12, 0.15, 1.0), roughness=0.40, metallic=0.04, force_channel=4)
    m_canary_cut = b.mat("CanaryCutCard", (0.98, 0.84, 0.08, 1.0), roughness=0.26, metallic=0.02, force_channel=4)

    # Discard tray (ALL parts share channel 6 -> strictly 1 merged translucent acrylic primitive!)
    m_tray_smoked_base = b.mat("SmokedAcrylicBase", (0.14, 0.13, 0.16, 0.84), roughness=0.14, metallic=0.12, force_channel=6)
    m_tray_brass_fillet = b.mat("AcrylicBrassTrim", (0.86, 0.68, 0.30, 0.92), roughness=0.18, metallic=0.16, force_channel=6)
    m_clear_acrylic = b.mat("ClearAcrylicGlass", (0.86, 0.94, 0.98, 0.36), roughness=0.05, metallic=0.10, force_channel=6)

    # =========================================================================
    # 1. SHOE_BODY — Merged Heirloom Ebony & Brass Dealing Shoe (1 draw prim!)
    #    Centered cleanly at SHOE_ORIGIN = (+0.26, 0, -0.20), shifted +0.016m
    #    forward in local Z so rear corners stay inside Velvet Club & Conservatory!
    # =========================================================================
    sx, _sy, sz = SHOE_ORIGIN
    shoe_z_center = sz + 0.016
    shoe_w = 0.086
    shoe_len = 0.164
    shoe_h = 0.082
    wall_t = 0.0055
    base_h = 0.0075

    # Grounded emerald felt anti-slip pad + chamfered ebony plinth
    b.add_part(
        "shoe_body",
        m_felt_pad,
        make_rounded_box_geom(
            shoe_w + 0.006, 0.0028, shoe_len + 0.006,
            corner_r=0.007, bevel=0.001, corner_segs=2, bevel_segs=1,
            pos=(sx, 0.0014, shoe_z_center),
        ),
        node_origin=SHOE_ORIGIN,
    )
    b.add_part(
        "shoe_body",
        m_ebony_frame,
        make_rounded_box_geom(
            shoe_w + 0.002, base_h, shoe_len + 0.002,
            corner_r=0.0065, bevel=0.0018, corner_segs=2, bevel_segs=1,
            pos=(sx, 0.0028 + base_h * 0.5, shoe_z_center),
        ),
        node_origin=SHOE_ORIGIN,
    )

    # Sculpted cutaway side cheeks (lower curb + rear stanchion + top rail leaving a sleek
    # open sight-window along the sides so the sloped ivory stack & canary cut card read clearly!)
    side_x = (shoe_w - wall_t) * 0.5
    wall_h = shoe_h - base_h
    for sign in (-1.0, 1.0):
        # Lower side retaining rail
        b.add_part(
            "shoe_body",
            m_smoked_housing,
            make_beveled_box_geom(
                wall_t, 0.022, shoe_len - 0.006,
                bevel=0.0014, corner_segs=1, bevel_segs=1,
                pos=(sx + sign * side_x, base_h + 0.0028 + 0.011, shoe_z_center - 0.001),
            ),
            node_origin=SHOE_ORIGIN,
        )
        # Rear solid smoked-ebony side stanchion
        b.add_part(
            "shoe_body",
            m_smoked_housing,
            make_beveled_box_geom(
                wall_t, wall_h, 0.040,
                bevel=0.0014, corner_segs=1, bevel_segs=1,
                pos=(sx + sign * side_x, base_h + 0.0028 + wall_h * 0.5, shoe_z_center - shoe_len * 0.5 + 0.022),
            ),
            node_origin=SHOE_ORIGIN,
        )
        # Upper architectural ebony bridge rail framing the viewing slot
        b.add_part(
            "shoe_body",
            m_ebony_frame,
            make_beveled_box_geom(
                wall_t + 0.0014, 0.007, shoe_len - 0.024,
                bevel=0.0012, corner_segs=1, bevel_segs=1,
                pos=(sx + sign * side_x, shoe_h + 0.001, shoe_z_center - 0.009),
            ),
            node_origin=SHOE_ORIGIN,
        )

    # Rear end-cap wall + sloped rear top hood leaving forward sight-opening
    b.add_part(
        "shoe_body",
        m_ebony_frame,
        make_beveled_box_geom(
            shoe_w, wall_h, 0.0075,
            bevel=0.0016, corner_segs=1, bevel_segs=1,
            pos=(sx, base_h + 0.0028 + wall_h * 0.5, shoe_z_center - shoe_len * 0.5 + 0.004),
        ),
        node_origin=SHOE_ORIGIN,
    )
    b.add_part(
        "shoe_body",
        m_smoked_housing,
        make_beveled_box_geom(
            shoe_w - 0.004, 0.005, shoe_len * 0.34,
            bevel=0.0012, corner_segs=1, bevel_segs=1,
            pos=(sx, shoe_h + 0.003, shoe_z_center - shoe_len * 0.5 + shoe_len * 0.18),
        ),
        node_origin=SHOE_ORIGIN,
    )

    # Angled recessed front card-dispensing guide cheeks (leaving central card chute!)
    front_z = shoe_z_center + shoe_len * 0.5 - 0.015
    for sign in (-1.0, 1.0):
        b.add_part(
            "shoe_body",
            m_ebony_frame,
            make_beveled_box_geom(
                0.013, shoe_h * 0.84, 0.0065,
                bevel=0.0014, corner_segs=1, bevel_segs=1,
                pos=(sx + sign * (shoe_w * 0.5 - 0.0075), base_h + 0.0028 + shoe_h * 0.41, front_z),
                rot=(-0.42, 0.0, 0.0),
            ),
            node_origin=SHOE_ORIGIN,
        )

    # Recessed lower front dispensing apron lip (guiding cards smoothly onto the baize)
    b.add_part(
        "shoe_body",
        m_ebony_frame,
        make_beveled_box_geom(
            shoe_w - 0.006, 0.0055, 0.022,
            bevel=0.0014, corner_segs=1, bevel_segs=1,
            pos=(sx, base_h + 0.0018, shoe_z_center + shoe_len * 0.5 + 0.002),
            rot=(0.24, 0.0, 0.0),
        ),
        node_origin=SHOE_ORIGIN,
    )

    # Integrated antique-brass front weighted roller bar, turned side axle bosses & front trim
    # (merged right into shoe_body -> saves 1 full draw call with zero visual compromise!)
    roller_pos = (sx, base_h + 0.022, shoe_z_center + shoe_len * 0.5 - 0.003)
    b.add_part(
        "shoe_body",
        m_antique_brass,
        make_cylinder_geom(
            0.0062, shoe_w - 0.006, segs=14, bevel=0.0014,
            pos=roller_pos, rot=(0.0, 0.0, math.pi * 0.5),
        ),
        node_origin=SHOE_ORIGIN,
    )
    for sign in (-1.0, 1.0):
        b.add_part(
            "shoe_body",
            m_antique_brass,
            make_cylinder_geom(
                0.0082, 0.0055, segs=12, bevel=0.0012,
                pos=(sx + sign * (shoe_w * 0.5 + 0.0015), roller_pos[1], roller_pos[2]),
                rot=(0.0, 0.0, math.pi * 0.5),
            ),
            node_origin=SHOE_ORIGIN,
        )
    b.add_part(
        "shoe_body",
        m_antique_brass,
        make_simple_box_geom(
            shoe_w + 0.002, 0.0030, 0.0038,
            pos=(sx, base_h + 0.0012, shoe_z_center + shoe_len * 0.5 + 0.001),
        ),
        node_origin=SHOE_ORIGIN,
    )

    # =========================================================================
    # 2. SHOE_CARD_WEDGE — Sloped ivory multi-deck card stack inside shoe (1 prim!)
    #    Origin sits at the FRONT bottom lip so scaling local Z from 1 -> 0.035
    #    depletes the card stack cleanly forward along the angled chute!
    # =========================================================================
    wedge_origin = (sx, base_h + 0.0035, shoe_z_center + shoe_len * 0.5 - 0.015)
    wedge_w = shoe_w - wall_t * 2.0 - 0.004  # ~0.071m
    wedge_h = shoe_h - base_h - 0.011        # ~0.0635m
    wedge_len = shoe_len - 0.046             # ~0.118m (6-8 deck capacity)

    wedge_p, wedge_n, wedge_u, wedge_i = make_sloped_wedge_card_block(
        wedge_w, wedge_h, wedge_len, slope_angle_rad=0.42, segs_y=3
    )
    wedge_p = wedge_p + np.array(wedge_origin, dtype=np.float32)
    b.add_part("shoe_card_wedge", m_ivory_cards, (wedge_p, wedge_n, wedge_u, wedge_i), node_origin=wedge_origin)

    # Thin crimson card-back veneer on the front dispensing card face
    cap_p, cap_n, cap_u, cap_i = make_sloped_wedge_card_block(
        wedge_w - 0.002, wedge_h - 0.002, 0.0020, slope_angle_rad=0.42, segs_y=1
    )
    cap_p = cap_p + np.array([wedge_origin[0], wedge_origin[1] + 0.001, wedge_origin[2] + 0.0010], dtype=np.float32)
    b.add_part("shoe_card_wedge", m_card_back_cap, (cap_p, cap_n, cap_u, cap_i), node_origin=wedge_origin)

    # =========================================================================
    # 3. CUT_CARD_MARKER — Vivid canary-yellow plastic cut card inside shoe (1 prim!)
    # =========================================================================
    cut_origin = (sx, base_h + 0.0035, wedge_origin[2] - wedge_len * 0.25)
    cut_p, cut_n, cut_u, cut_i = make_sloped_wedge_card_block(
        wedge_w + 0.003, wedge_h + 0.004, 0.0028, slope_angle_rad=0.42, segs_y=1
    )
    cut_p = cut_p + np.array(cut_origin, dtype=np.float32)
    b.add_part("cut_card_marker", m_canary_cut, (cut_p, cut_n, cut_u, cut_i), node_origin=cut_origin)

    # =========================================================================
    # 4. DISCARD_TRAY — Single merged translucent smoked/clear-acrylic tray (1 prim!)
    #    Centered cleanly at DISCARD_ORIGIN = (-0.26, 0, -0.20), shifted +0.007m
    #    forward in local Z for crisp tabletop fit across all 6 venues!
    # =========================================================================
    dx, _dy, dz = DISCARD_ORIGIN
    tray_z_center = dz + 0.007
    tray_w = 0.086
    tray_d = 0.110
    tray_h = 0.082
    tray_wall = 0.0052
    tray_base_h = 0.0062

    # Smoked-acrylic weighted base plinth + antique-brass accent fillet (same channel 6 -> 1 draw!)
    b.add_part(
        "discard_tray",
        m_tray_smoked_base,
        make_rounded_box_geom(
            tray_w + 0.005, tray_base_h, tray_d + 0.005,
            corner_r=0.007, bevel=0.0016, corner_segs=2, bevel_segs=1,
            pos=(dx, tray_base_h * 0.5, tray_z_center),
        ),
        node_origin=DISCARD_ORIGIN,
    )
    b.add_part(
        "discard_tray",
        m_tray_brass_fillet,
        make_rounded_box_geom(
            tray_w + 0.007, 0.0020, tray_d + 0.007,
            corner_r=0.0075, bevel=0.0005, corner_segs=2, bevel_segs=1,
            pos=(dx, tray_base_h + 0.0005, tray_z_center),
        ),
        node_origin=DISCARD_ORIGIN,
    )
    # Clear-acrylic left & right retaining walls
    for sign in (-1.0, 1.0):
        b.add_part(
            "discard_tray",
            m_clear_acrylic,
            make_beveled_box_geom(
                tray_wall, tray_h - tray_base_h, tray_d - 0.004,
                bevel=0.0014, corner_segs=1, bevel_segs=1,
                pos=(dx + sign * (tray_w * 0.5 - tray_wall * 0.5), tray_base_h + (tray_h - tray_base_h) * 0.5, tray_z_center),
            ),
            node_origin=DISCARD_ORIGIN,
        )
    # Clear-acrylic backstop wall (-Z)
    b.add_part(
        "discard_tray",
        m_clear_acrylic,
        make_beveled_box_geom(
            tray_w - tray_wall * 2.0, tray_h - tray_base_h, tray_wall,
            bevel=0.0014, corner_segs=1, bevel_segs=1,
            pos=(dx, tray_base_h + (tray_h - tray_base_h) * 0.5, tray_z_center - tray_d * 0.5 + tray_wall * 0.5),
        ),
        node_origin=DISCARD_ORIGIN,
    )
    # Clear-acrylic front low retaining lip (+Z)
    b.add_part(
        "discard_tray",
        m_clear_acrylic,
        make_beveled_box_geom(
            tray_w - tray_wall * 2.0, 0.017, tray_wall,
            bevel=0.0011, corner_segs=1, bevel_segs=1,
            pos=(dx, tray_base_h + 0.0085, tray_z_center + tray_d * 0.5 - tray_wall * 0.5),
        ),
        node_origin=DISCARD_ORIGIN,
    )

    # =========================================================================
    # 5. DISCARD_STACK — Accumulated dealt-card stack rising 0 -> 1 inside tray (1 prim!)
    # =========================================================================
    dstack_origin = (dx, tray_base_h + 0.001, tray_z_center)
    dstack_w = tray_w - tray_wall * 2.0 - 0.0055
    dstack_d = tray_d - tray_wall * 2.0 - 0.0055
    dstack_max_h = tray_h - tray_base_h - 0.010

    b.add_part(
        "discard_stack",
        m_ivory_cards,
        make_rounded_box_geom(
            dstack_w, dstack_max_h, dstack_d,
            corner_r=0.004, bevel=0.0011, corner_segs=1, bevel_segs=1,
            pos=(dx, dstack_origin[1] + dstack_max_h * 0.5, tray_z_center),
        ),
        node_origin=dstack_origin,
    )
    b.add_part(
        "discard_stack",
        m_card_back_cap,
        make_rounded_box_geom(
            dstack_w - 0.002, 0.0015, dstack_d - 0.002,
            corner_r=0.0036, bevel=0.0005, corner_segs=1, bevel_segs=1,
            pos=(dx, dstack_origin[1] + dstack_max_h + 0.0005, tray_z_center),
        ),
        node_origin=dstack_origin,
    )

    b.save_glb(out_path)


if __name__ == "__main__":
    out_glb = os.path.join(OUT_DIR, "blackjack_shoe.glb")
    build_blackjack_shoe_glb(out_glb)
