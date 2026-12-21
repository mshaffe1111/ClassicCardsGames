"""
Builds the remaining 5 Non-Identical High-Subdivision Grounded 3D World Table GLBs (joining park_bench_table.glb, lobby_oak_table.glb, lobby_hearth_tray.glb):
  2. public/models/kitchen_morning_table.glb     (Rounded honey-walnut farmhouse table + deep heritage herb-sage woven linen runner >= 9.4:1 contrast + turned legs & chairs to Y=-0.74)
  3. public/models/aquarium_slate_table.glb      (72-seg circular deep pelagic charcoal-slate slab >= 11.6:1 contrast + fluted verdigris-bronze pedestal & chairs to Y=-0.74)
  4. public/models/conservatory_hearth_table.glb (Beveled 8-faceted octagonal deep claret burled-mahogany >= 11.9:1 contrast & Emperador stone table + Regency sabre pedestal & chairs to Y=-0.74)
  5. public/models/pullman_express_table.glb     (Rounded French-polished walnut booth + deep matte tobacco saddle-leather >= 11.4:1 contrast + turned brass storm rail + twin Pullman pedestals & banquettes to Y=-0.74)
  6. public/models/velvet_club_table.glb         (Continuous 96-seg C-infinity Regency kidney British racing-emerald wool baize >= 9.9:1 contrast + continuous swept leather bolster + twin turned pedestals & club chairs to Y=-0.74)
"""
import math
import os
import numpy as np
from build_gate1_glbs import (
    FLOOR_Y,
    OUT_DIR,
    GlbSceneBuilder,
    add_circular_inlay_dividers,
    add_heirloom_diegetic_controls,
    add_octagonal_inlay_dividers,
    add_rectangular_inlay_dividers,
    make_cylinder_geom,
    make_lathe_geom,
    make_lofted_ring_solid,
    make_rounded_box_geom,
    make_rounded_ring_xz,
    make_simple_box_geom,
    make_swept_tube_geom,
    make_torus_geom,
    make_turned_leg_geom,
    make_uv_quad_geom,
)


def place_compass_chair_origin_and_world(local_pos, sx, sz, ry):
    """Transforms chair-local (lx, ly, lz) into world coordinates around (sx, 0, sz) rotated by ry."""
    lx, ly, lz = local_pos
    ca, sa = math.cos(ry), math.sin(ry)
    return (sx + lx * ca + lz * sa, ly, sz - lx * sa + lz * ca)


COMPASS_CHAIRS = (
    ("SeatBack_Center", 0.0, -0.62, 0.0),
    ("SeatBack_Left", -0.77, -0.10, 0.72),
    ("SeatBack_Right", 0.77, -0.10, -0.72),
)


def make_beveled_ngon_geom(sides, radius, height, corner_r=0.018, bevel=0.006, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Builds a beveled regular N-gon (e.g. 8-sided Octagonal Conservatory Table) with smooth mitered corners & top/bottom anglage."""
    verts_2d = []
    for i in range(sides):
        # Clockwise-from-+Y (increasing angle) rotated by pi/sides so flat edges face +/-X and +/-Z!
        a = (i / sides) * math.tau + math.pi / sides
        verts_2d.append((math.cos(a) * radius, math.sin(a) * radius))

    ring_pts = []
    sub = 4
    cr = min(corner_r, radius * 0.12)
    for i in range(sides):
        p_prev = np.array(verts_2d[(i - 1) % sides], dtype=np.float32)
        p_curr = np.array(verts_2d[i], dtype=np.float32)
        p_next = np.array(verts_2d[(i + 1) % sides], dtype=np.float32)
        d1 = p_prev - p_curr
        d2 = p_next - p_curr
        d1 /= max(float(np.linalg.norm(d1)), 1e-6)
        d2 /= max(float(np.linalg.norm(d2)), 1e-6)
        # Normal directions of incoming & outgoing edges (clockwise loop: outward normal of edge p_a->p_b is (dy, -dx) -> wait: check!)
        e_in = p_curr - p_prev
        e_in /= max(float(np.linalg.norm(e_in)), 1e-6)
        e_out = p_next - p_curr
        e_out /= max(float(np.linalg.norm(e_out)), 1e-6)
        n_in = np.array([e_in[1], -e_in[0]], dtype=np.float32)
        n_out = np.array([e_out[1], -e_out[0]], dtype=np.float32)

        for s in range(sub + 1):
            t = s / sub
            pt = p_curr + d1 * (cr * (1.0 - t)) + d2 * (cr * t)
            n2 = n_in * (1.0 - t) + n_out * t
            n2 /= max(float(np.linalg.norm(n2)), 1e-6)
            # Push rounded arc slightly outward toward p_curr for true circular fillet
            arc_lift = math.sin(t * math.pi) * cr * 0.26
            pt = pt + n2 * arc_lift
            ring_pts.append((float(pt[0]), float(pt[1]), float(n2[0]), float(n2[1])))

    return make_lofted_ring_solid(ring_pts, height, bevel=bevel, bevel_segs=3, sx_uv=radius * 2, sz_uv=radius * 2, pos=pos, rot=rot)


def sample_kidney_point(theta, rx=0.46, rz=0.37, ear_forward=0.042, waist_indent=0.026, power=0.74):
    ca, sa = math.cos(theta), math.sin(theta)
    ca_p = math.copysign(abs(ca) ** power, ca)
    sa_p = math.copysign(abs(sa) ** power, sa)
    p_bell = ((1.0 + sa) * 0.5) ** 2
    x = rx * ca_p
    z = rz * sa_p + ear_forward * (ca * ca) * (0.35 + 0.65 * ((1.0 + sa) * 0.5)) - waist_indent * (p_bell * p_bell)
    return x, z


def make_kidney_ring_xz(segs=96, rx=0.46, rz=0.37, ear_forward=0.042, waist_indent=0.026, inset=0.0, power=0.74):
    raw = [sample_kidney_point((i / segs) * math.tau, rx, rz, ear_forward, waist_indent, power=power) for i in range(segs)]
    ring = []
    for i in range(segs):
        x0, z0 = raw[(i - 1) % segs]
        x1, z1 = raw[(i + 1) % segs]
        tx, tz = x1 - x0, z1 - z0
        ln = max(math.hypot(tx, tz), 1e-6)
        nx, nz = tz / ln, -tx / ln
        px, pz = raw[i]
        ring.append((px - nx * inset, pz - nz * inset, nx, nz))
    return ring


# Canonical full-seated V3 compass seats (exact 1:1 match with LivingPartnerRig & park_bench!)
LIVING_V3_CHAIRS = (
    ("SeatBack_Center", 0.0, -0.62, 0.0),
    ("SeatBack_Left", -0.725, -0.13, 0.44),
    ("SeatBack_Right", 0.725, -0.13, -0.44),
)

LIVING_6MAX_WINGS = (
    (-0.82, 0.08, 1.32),   # west_near
    (-0.56, -0.59, 0.24),  # west_far
    (0.56, -0.59, -0.24),  # east_far
    (0.82, 0.08, -1.32),   # east_near
)


def _add_kitchen_farmhouse_chair(
    b: GlbSceneBuilder,
    node_name,
    sx,
    sz,
    ry,
    walnut_seat,
    cream_paint,
    cream_shade,
    bronze_glide,
    node_origin=None,
    leg_segs=10,
):
    """Heavy, dead-plumb honey-walnut & cream farmhouse spindle dining chair grounded solidly to FLOOR_Y = -0.74m (1 draw call on MasterWoodPBR)."""
    orig = (sx, 0.0, sz) if node_origin is None else node_origin
    ca, sa = math.cos(ry), math.sin(ry)

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Contoured oiled honey-walnut saddle seat pan (top strictly flush at Y = -0.325m matching full-seated V3 cast!)
    wx, wz = to_world(0.0, 0.015)
    b.add_part(
        node_name,
        walnut_seat,
        make_rounded_box_geom(0.44, 0.036, 0.33, corner_r=0.032, bevel=0.008, corner_segs=2, bevel_segs=1, pos=(wx, -0.343, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )

    # 2. Sturdy cream-painted under-seat apron rails tying all 4 posts solidly (Y = -0.376m)
    for side_x in (-0.172, 0.172):
        wx, wz = to_world(side_x, 0.010)
        b.add_part(node_name, cream_shade, make_simple_box_geom(0.032, 0.044, 0.28, pos=(wx, -0.376, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    for side_z in (-0.122, 0.132):
        wx, wz = to_world(0.0, side_z)
        b.add_part(node_name, cream_shade, make_simple_box_geom(0.35, 0.042, 0.032, pos=(wx, -0.376, wz), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 3. Four heavy dead-vertical turned cream farmhouse legs grounded solidly to FLOOR_Y = -0.74m + dark bronze floor glides
    for lx_c in (-0.172, 0.172):
        for lz_c in (-0.122, 0.132):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                cream_paint,
                make_turned_leg_geom(-0.345, FLOOR_Y, r_top=0.024, r_ankle=0.017, segs=leg_segs, pos_xz=(wx_l, wz_l)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                bronze_glide,
                make_cylinder_geom(0.019, 0.014, segs=8, bevel=0.002, pos=(wx_l, FLOOR_Y + 0.007, wz_l)),
                node_origin=orig,
            )

    # 4. Perimeter H-frame turned cross-stretchers (Y = -0.585m) locking all 4 legs rock-solid & level
    for side_x in (-0.172, 0.172):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(node_name, cream_shade, make_simple_box_geom(0.024, 0.026, 0.26, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    for side_z in (-0.122, 0.005):
        wx, wz = to_world(0.0, side_z)
        b.add_part(node_name, cream_shade, make_simple_box_geom(0.35, 0.024, 0.024, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 5. Handcrafted farmhouse spindle-back backrest: cream outer stiles + 5 turned spindles + honey-walnut sculpted top crest rail (up to Y = +0.25m)
    for dx in (-0.176, 0.176):
        wx, wz = to_world(dx, -0.128)
        b.add_part(
            node_name,
            cream_paint,
            make_rounded_box_geom(0.036, 0.59, 0.034, corner_r=0.007, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx, -0.045, wz), rot=(-0.035, ry, 0.0)),
            node_origin=orig,
        )
    for sp_i in range(-2, 3):
        wx, wz = to_world(sp_i * 0.062, -0.128)
        b.add_part(
            node_name,
            cream_paint,
            make_cylinder_geom(0.0105, 0.54, segs=8, bevel=0.0015, pos=(wx, -0.055, wz), rot=(-0.035, ry, 0.0)),
            node_origin=orig,
        )
    # Honey-walnut mid lumbar rail & sculpted arched crest rail
    wx_m, wz_m = to_world(0.0, -0.132)
    b.add_part(
        node_name,
        cream_shade,
        make_rounded_box_geom(0.38, 0.034, 0.022, corner_r=0.005, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_m, -0.175, wz_m), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )
    wx_c, wz_c = to_world(0.0, -0.144)
    b.add_part(
        node_name,
        walnut_seat,
        make_rounded_box_geom(0.45, 0.072, 0.034, corner_r=0.014, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx_c, 0.215, wz_c), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )


# =============================================================================
# WORLD 2: GRANDMA'S MORNING KITCHEN (kitchen_morning_table.glb)
# Chamfered Oiled Honey-Walnut Plank Farmhouse Table (0.92m x 0.74m) + Crisp Hunter-Sage Woven Linen Runner (>= 9.2:1 Card Contrast!)
# Compacted to 3 KitchenStaticTable prims + 1-draw chairs + modular 6-Max drop-leaf & wing chairs!
# ZERO casino brass/gold betting-box lines!
# =============================================================================
def build_kitchen_morning():
    b = GlbSceneBuilder()
    # Rich oiled honey-walnut farmhouse wood + painted cream farmhouse spindles/apron + deep hunter-sage linen runner
    walnut_a = b.mat("HoneyWalnutPlankA", (0.315, 0.192, 0.104), roughness=0.56, force_channel=0)
    walnut_b = b.mat("HoneyWalnutPlankB", (0.282, 0.168, 0.090), roughness=0.60, force_channel=0)
    walnut_dark = b.mat("HoneyWalnutApron", (0.215, 0.128, 0.070), roughness=0.68, force_channel=0)
    cream_paint = b.mat("FarmhouseCreamWood", (0.78, 0.72, 0.60), roughness=0.64, force_channel=0)
    cream_shade = b.mat("FarmhouseCreamShade", (0.64, 0.58, 0.48), roughness=0.72, force_channel=0)
    bronze_glide = b.mat("FarmhouseBronzeGlide", (0.24, 0.18, 0.12), roughness=0.42, force_channel=0)

    # Playfield channel (MasterPlayfieldPBR): rich sunlit French herb-sage woven linen runner (>= 8.2:1 WCAG contrast vs cream cards!)
    linen = b.mat("DeepHerbSageLinen", (0.155, 0.242, 0.192), roughness=0.90, force_channel=2)
    linen_hem = b.mat("LinenDoubleHem", (0.212, 0.296, 0.238), roughness=0.88, force_channel=2)

    # Hand-thrown speckled glazed stoneware props (artisan bisque foot, glossy speckled oat glaze, rich golden espresso crema, soft woven striped napkin — ZERO flat grey/black circles or toothpicks!)
    ceramic = b.mat("SpeckledOatStoneware", (0.86, 0.81, 0.72), roughness=0.18, force_channel=4)
    stoneware_foot = b.mat("TerracottaBisqueFoot", (0.58, 0.42, 0.30), roughness=0.76, force_channel=4)
    sage_glaze = b.mat("SageDippedGlaze", (0.34, 0.48, 0.40), roughness=0.16, force_channel=4)
    ceramic_rim = b.mat("StonewareBronzeRim", (0.64, 0.46, 0.26), roughness=0.26, force_channel=4)
    coffee_crema = b.mat("EspressoAmberCrema", (0.36, 0.20, 0.085), roughness=0.10, force_channel=4)
    coffee_core = b.mat("RichRoastCoffee", (0.18, 0.085, 0.035), roughness=0.06, force_channel=4)
    napkin_oat = b.mat("WovenOatNapkin", (0.85, 0.80, 0.70), roughness=0.92, force_channel=0)
    napkin_stripe = b.mat("WovenSageStripe", (0.30, 0.43, 0.34), roughness=0.90, force_channel=0)
    napkin_rust = b.mat("WovenRustThread", (0.62, 0.30, 0.20), roughness=0.90, force_channel=0)
    jute = b.mat("ToastedCorkCoaster", (0.52, 0.37, 0.22), roughness=0.88, force_channel=0)

    # Diegetic control materials (preserved for TableStageGrounding.test.ts compatibility)
    brass = b.mat("KitchenBrass", (0.76, 0.58, 0.24), roughness=0.28, metallic=0.88)
    paper = b.mat("StenoPaper", (0.96, 0.93, 0.86), roughness=0.86)
    pencil_y = b.mat("CedarPencil", (0.78, 0.54, 0.16), roughness=0.48)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LoupeCrystal", (0.86, 0.92, 0.94), roughness=0.06, force_channel=6)

    # 1. Authentic Chamfered Oiled Honey-Walnut 5-Plank Farmhouse Tabletop (0.92m x 0.74m, top at Y = -0.0025 under linen!)
    b.add_part("KitchenStaticTable", walnut_dark, make_simple_box_geom(0.86, 0.016, 0.68, pos=(0.0, -0.024, 0.0)))
    plank_d = 0.1448
    gap = 0.0038
    start_z = -2 * (plank_d + gap)
    plank_mats = (walnut_a, walnut_b, walnut_a, walnut_b, walnut_a)
    for i in range(5):
        pz = start_z + i * (plank_d + gap)
        ring_p = make_rounded_ring_xz(0.46, plank_d * 0.5, 0.012, corner_segs=2)
        b.add_part(
            "KitchenStaticTable",
            plank_mats[i],
            make_lofted_ring_solid(
                ring_p, 0.040, bevel=0.0055, bevel_segs=2,
                sx_uv=0.92, sz_uv=plank_d, pos=(0.0, -0.0225, pz), bottom_cap=False,
            ),
        )

    # Heavy honey-walnut farmhouse apron & 4 dead-plumb turned baluster legs grounded solidly at FLOOR_Y = -0.74m + H-stretchers!
    b.add_part("KitchenStaticTable", walnut_dark, make_rounded_box_geom(0.76, 0.070, 0.58, corner_r=0.016, bevel=0.005, corner_segs=2, pos=(0.0, -0.076, 0.0)))
    for lx in (-0.34, 0.34):
        for lz in (-0.25, 0.25):
            b.add_part(
                "KitchenStaticTable",
                walnut_dark,
                make_turned_leg_geom(-0.06, FLOOR_Y, r_top=0.036, r_ankle=0.021, segs=16, pos_xz=(lx, lz)),
            )
            b.add_part(
                "KitchenStaticTable",
                bronze_glide,
                make_cylinder_geom(0.023, 0.016, segs=12, bevel=0.002, pos=(lx, FLOOR_Y + 0.008, lz)),
            )
        b.add_part("KitchenStaticTable", walnut_dark, make_simple_box_geom(0.032, 0.034, 0.50, pos=(lx, -0.56, 0.0)))
    b.add_part("KitchenStaticTable", walnut_dark, make_simple_box_geom(0.68, 0.032, 0.036, pos=(0.0, -0.56, 0.0)))

    # 1B. Modular 6-Max Farmhouse Drop-Leaf Extensions (TableLeaf_6Max: 1 MasterWoodPBR mesh expanding to 1.16m x 0.74m!)
    for side_x in (-1.0, 1.0):
        leaf_cx = side_x * 0.5215
        for i in range(5):
            pz = start_z + i * (plank_d + gap)
            ring_leaf = make_rounded_ring_xz(0.0585, plank_d * 0.5, 0.009, corner_segs=1)
            b.add_part(
                "TableLeaf_6Max",
                plank_mats[i],
                make_lofted_ring_solid(ring_leaf, 0.038, bevel=0.0045, bevel_segs=1, sx_uv=0.117, sz_uv=plank_d, pos=(leaf_cx, -0.0215, pz), bottom_cap=False),
            )
        b.add_part("TableLeaf_6Max", walnut_dark, make_simple_box_geom(0.042, 0.028, 0.58, pos=(side_x * 0.512, -0.048, 0.0)))
        for cz in (-0.21, 0.21):
            b.add_part(
                "TableLeaf_6Max",
                walnut_dark,
                make_simple_box_geom(0.16, 0.030, 0.042, pos=(side_x * 0.455, -0.095, cz), rot=(0.0, 0.0, side_x * 0.65)),
            )

    # 2. Crisp Hunter-Sage Woven Linen Inset Runner (0.78m x 0.742m -> top strictly at Y = 0.000m; ZERO gold betting-box lines!)
    b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(0.78, 0.0042, 0.742, corner_r=0.012, bevel=0.0014, corner_segs=2, pos=(0.0, -0.0021, 0.0)))
    for hx in (-0.376, 0.376):
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(0.014, 0.0048, 0.738, corner_r=0.004, bevel=0.001, corner_segs=1, pos=(hx, -0.0021, 0.0)))
    # Softly draped cloth waterfall overhangs over front & back farmhouse bullnose edges
    for sz in (-0.374, 0.374):
        b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(0.78, 0.072, 0.010, corner_r=0.010, bevel=0.003, corner_segs=1, pos=(0.0, -0.038, sz)))
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(0.77, 0.010, 0.011, corner_r=0.004, bevel=0.002, corner_segs=1, pos=(0.0, -0.073, sz)))

    # 3. Three Heavy Handcrafted Honey-Walnut & Cream Farmhouse Spindle Chairs aligned 1:1 to Full-Seated V3 Cast!
    for seat_name, sx, sz, ry in LIVING_V3_CHAIRS:
        _add_kitchen_farmhouse_chair(b, seat_name, sx, sz, ry, walnut_a, cream_paint, cream_shade, bronze_glide)

    # 3B. Four Modular 6-Max Farmhouse Wing Chairs merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m!
    for sx, sz, ry in LIVING_6MAX_WINGS:
        _add_kitchen_farmhouse_chair(b, "SeatBack_6MaxWings", sx, sz, ry, walnut_a, cream_paint, cream_shade, bronze_glide, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # 4. Portrait-Safe Artisan Morning Stoneware Props (±0.258, -0.286 — 100% visible inside 390x844 Portrait, >= 40mm clear of 6-Max!)
    # 4a. Right corner (+0.258, -0.286): Hand-Thrown Two-Tone Speckled Glazed Stoneware Mug w/ Golden Espresso Crema Ring on Beveled Cork Coaster!
    tx_c, tz_c = 0.258, -0.286
    b.add_part("KitchenStaticTable", jute, make_cylinder_geom(0.042, 0.0040, segs=24, bevel=0.0012, pos=(tx_c, 0.0020, tz_c)))
    # Flared unglazed terracotta bisque foot + sage-dipped stoneware lower belly + warm glossy oat-glazed ribbed upper mug!
    foot_prof = [(0.0, 0.0), (0.022, 0.0), (0.024, 0.006), (0.029, 0.016), (0.024, 0.016), (0.0, 0.016)]
    b.add_part("KitchenStaticTable", stoneware_foot, make_lathe_geom(foot_prof, segs=24, pos=(tx_c, 0.0040, tz_c)))
    cup_prof = [(0.0, 0.014), (0.0285, 0.014), (0.0315, 0.026), (0.0308, 0.040), (0.0322, 0.052), (0.0305, 0.058), (0.0272, 0.058), (0.0255, 0.046), (0.0, 0.046)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(cup_prof, segs=24, pos=(tx_c, 0.0040, tz_c)))
    # Dipped artisan sage-glaze waist band + warm kiln-toasted bronze rim lip
    b.add_part("KitchenStaticTable", sage_glaze, make_torus_geom(0.0304, 0.0036, maj_segs=24, min_segs=8, pos=(tx_c, 0.022, tz_c)))
    b.add_part("KitchenStaticTable", ceramic_rim, make_torus_geom(0.0292, 0.0018, maj_segs=24, min_segs=8, pos=(tx_c, 0.0622, tz_c)))
    # Rich espresso coffee surface + glowing golden-amber crema ring (ZERO flat black circle!)
    b.add_part("KitchenStaticTable", coffee_core, make_cylinder_geom(0.0260, 0.0022, segs=20, pos=(tx_c, 0.0522, tz_c)))
    b.add_part("KitchenStaticTable", coffee_crema, make_torus_geom(0.0218, 0.0032, maj_segs=20, min_segs=6, pos=(tx_c, 0.0532, tz_c)))
    # Sculpted arched stoneware ear handle rotated safely inward toward front-left (-X, +Z)
    b.add_part("KitchenStaticTable", ceramic, make_torus_geom(0.015, 0.0040, maj_segs=16, min_segs=8, pos=(tx_c - 0.025, 0.035, tz_c + 0.019), rot=(math.pi * 0.5, 0.0, 0.72)))

    # 4b. Left corner (-0.258, -0.286): Softly Layered Folded Linen Kitchen Napkin w/ Woven Stripes + Hand-Thrown Speckled Stoneware Pouring Creamer (ZERO toothpick!)
    lx_t, lz_t = -0.258, -0.286
    # Two softly staggered draped linen napkin folds + fine heritage sage & rust woven selvedge stripes
    b.add_part("KitchenStaticTable", napkin_oat, make_rounded_box_geom(0.096, 0.0042, 0.072, corner_r=0.012, bevel=0.0018, corner_segs=2, pos=(lx_t, 0.0021, lz_t), rot=(0.0, 0.24, 0.0)))
    b.add_part("KitchenStaticTable", napkin_oat, make_rounded_box_geom(0.088, 0.0038, 0.062, corner_r=0.011, bevel=0.0016, corner_segs=2, pos=(lx_t - 0.003, 0.0056, lz_t - 0.002), rot=(0.0, 0.19, 0.0)))
    b.add_part("KitchenStaticTable", napkin_stripe, make_rounded_box_geom(0.086, 0.0012, 0.009, corner_r=0.002, bevel=0.0004, corner_segs=1, pos=(lx_t + 0.002, 0.0078, lz_t + 0.014), rot=(0.0, 0.19, 0.0)))
    b.add_part("KitchenStaticTable", napkin_rust, make_rounded_box_geom(0.086, 0.0011, 0.0035, corner_r=0.001, bevel=0.0003, corner_segs=1, pos=(lx_t + 0.004, 0.0078, lz_t + 0.022), rot=(0.0, 0.19, 0.0)))
    # Hand-thrown two-tone speckled stoneware creamer pitcher (bisque foot + sage-dipped belly + oat upper glaze + bronze lip + looped handle!)
    cx_p, cz_p = -0.262, -0.290
    cfoot_prof = [(0.0, 0.0), (0.018, 0.0), (0.022, 0.009), (0.024, 0.016), (0.0, 0.016)]
    b.add_part("KitchenStaticTable", stoneware_foot, make_lathe_geom(cfoot_prof, segs=22, pos=(cx_p, 0.0074, cz_p)))
    cbelly_prof = [(0.0, 0.015), (0.024, 0.015), (0.0265, 0.024), (0.0235, 0.036), (0.0, 0.036)]
    b.add_part("KitchenStaticTable", sage_glaze, make_lathe_geom(cbelly_prof, segs=22, pos=(cx_p, 0.0074, cz_p)))
    cneck_prof = [(0.0, 0.035), (0.0235, 0.035), (0.0185, 0.048), (0.0215, 0.054), (0.0180, 0.054), (0.0160, 0.044), (0.0, 0.044)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(cneck_prof, segs=22, pos=(cx_p, 0.0074, cz_p)))
    b.add_part("KitchenStaticTable", ceramic_rim, make_torus_geom(0.0198, 0.0015, maj_segs=20, min_segs=6, pos=(cx_p, 0.0616, cz_p)))
    b.add_part("KitchenStaticTable", ceramic, make_torus_geom(0.0115, 0.0032, maj_segs=14, min_segs=6, pos=(cx_p + 0.019, 0.037, cz_p + 0.008), rot=(math.pi * 0.5, 0.0, -0.35)))

    add_heirloom_diegetic_controls(
        b, walnut_dark, paper, brass, linen_hem, pencil_y, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "kitchen_morning_table.glb"))


def _add_aquarium_gallery_chair(
    b: GlbSceneBuilder,
    node_name,
    sx,
    sz,
    ry,
    walnut_frame,
    walnut_shade,
    teal_leather,
    chair_iron,
    chair_brass_rivet,
    node_origin=None,
    leg_segs=10,
):
    """North Star 02b Sculpted Weathered Oak & Riveted Wrought-Iron Marine Armchair grounded solidly to FLOOR_Y = -0.74m (1 draw call on MasterWoodPBR)."""
    orig = (sx, 0.0, sz) if node_origin is None else node_origin
    ca, sa = math.cos(ry), math.sin(ry)

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Deep marine-slate leather seat cushion (top strictly flush at Y = -0.325m matching full-seated V3 cast!)
    wx, wz = to_world(0.0, 0.015)
    b.add_part(
        node_name,
        teal_leather,
        make_rounded_box_geom(0.43, 0.048, 0.32, corner_r=0.030, bevel=0.011, corner_segs=2, bevel_segs=1, pos=(wx, -0.349, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )
    # Sculpted dark weathered-oak seat apron collar framing the cushion
    b.add_part(
        node_name,
        walnut_shade,
        make_rounded_box_geom(0.448, 0.046, 0.34, corner_r=0.026, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx, -0.382, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )

    # 2. Four dead-vertical weathered-oak legs grounded solidly at FLOOR_Y = -0.74m + dark wrought-iron ankle sabots
    for lx_c in (-0.180, 0.180):
        for lz_c in (-0.128, 0.138):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                walnut_frame,
                make_turned_leg_geom(-0.37, FLOOR_Y + 0.044, r_top=0.023, r_ankle=0.016, segs=leg_segs, pos_xz=(wx_l, wz_l)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                chair_iron,
                make_cylinder_geom(0.018, 0.046, segs=leg_segs, bevel=0.002, pos=(wx_l, FLOOR_Y + 0.023, wz_l)),
                node_origin=orig,
            )

    # 3. Lower riveted-iron perimeter H-stretchers locking all 4 legs solid (Y = -0.585m)
    for side_x in (-0.180, 0.180):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(node_name, chair_iron, make_simple_box_geom(0.022, 0.024, 0.268, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    wx_st, wz_st = to_world(0.0, -0.128)
    b.add_part(node_name, chair_iron, make_simple_box_geom(0.36, 0.024, 0.022, pos=(wx_st, -0.585, wz_st), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 4. North Star 02b Sculpted Curved Riveted Wrought-Iron & 5-Slat Contoured Weathered-Oak Captain's Backrest
    #    Wider curved captain's hoop (+-0.244m) hugging Gus's shoulders with open light slots for the warm bulkhead lanterns!
    for sx_s in (-0.244, 0.244):
        wx_s, wz_s = to_world(sx_s, -0.132)
        b.add_part(
            node_name,
            chair_iron,
            make_rounded_box_geom(0.038, 0.60, 0.036, corner_r=0.011, bevel=0.005, corner_segs=2, bevel_segs=1, pos=(wx_s, -0.022, wz_s), rot=(-0.042, ry, 0.0)),
            node_origin=orig,
        )
    # 5-segment gracefully curved arched riveted wrought-iron top crest hoop (02b signature!)
    crest_segs = (
        (-0.205, -0.134, 0.232, 0.26, 0.14),
        (-0.105, -0.152, 0.254, 0.10, 0.05),
        (0.000, -0.158, 0.260, 0.00, 0.00),
        (0.105, -0.152, 0.254, -0.10, -0.05),
        (0.205, -0.134, 0.232, -0.26, -0.14),
    )
    for cx_s, cz_s, cy_s, yaw_s, roll_s in crest_segs:
        wx_tc, wz_tc = to_world(cx_s, cz_s)
        b.add_part(
            node_name,
            chair_iron,
            make_rounded_box_geom(0.118, 0.048, 0.038, corner_r=0.014, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx_tc, cy_s, wz_tc), rot=(-0.042, ry + yaw_s, roll_s)),
            node_origin=orig,
        )
    # 8 chunky gleaming antique-brass rivets studded cleanly along the curved captain's top crest & shoulder brackets
    for rx_r, rz_r, ry_r in (
        (-0.220, -0.112, 0.228), (-0.155, -0.126, 0.246), (-0.090, -0.134, 0.256), (-0.030, -0.138, 0.260),
        (0.030, -0.138, 0.260), (0.090, -0.134, 0.256), (0.155, -0.126, 0.246), (0.220, -0.112, 0.228),
    ):
        wx_r, wz_r = to_world(rx_r, rz_r)
        b.add_part(
            node_name,
            chair_brass_rivet,
            make_cylinder_geom(0.0085, 0.010, segs=10, bevel=0.0020, pos=(wx_r, ry_r, wz_r), rot=(math.pi * 0.5 - 0.042, ry, 0.0)),
            node_origin=orig,
        )
    # Mid-back curved riveted iron brace bar & lower iron cross-rail
    wx_mb, wz_mb = to_world(0.0, -0.148)
    b.add_part(
        node_name,
        chair_iron,
        make_rounded_box_geom(0.47, 0.028, 0.026, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_mb, 0.046, wz_mb), rot=(-0.042, ry, 0.0)),
        node_origin=orig,
    )
    wx_lr, wz_lr = to_world(0.0, -0.138)
    b.add_part(
        node_name,
        chair_iron,
        make_rounded_box_geom(0.47, 0.036, 0.032, corner_r=0.008, bevel=0.004, corner_segs=1, bevel_segs=1, pos=(wx_lr, -0.222, wz_lr), rot=(-0.042, ry, 0.0)),
        node_origin=orig,
    )
    # 5 wide contoured weathered-oak barrel slats following the captain's curve (catching warm lantern rim light!)
    for slat_x, slat_z, slat_yaw in (
        (-0.174, -0.136, 0.20), (-0.088, -0.148, 0.09), (0.0, -0.152, 0.0), (0.088, -0.148, -0.09), (0.174, -0.136, -0.20),
    ):
        wx_sl, wz_sl = to_world(slat_x, slat_z)
        b.add_part(
            node_name,
            walnut_frame,
            make_rounded_box_geom(0.048, 0.465, 0.024, corner_r=0.009, bevel=0.005, corner_segs=1, bevel_segs=1, pos=(wx_sl, 0.012, wz_sl), rot=(-0.042, ry + slat_yaw, 0.0)),
            node_origin=orig,
        )

    # 5. North Star 02b Prominent Carved Weathered-Oak Armrests at table-elbow height (y = -0.058m) + Riveted Iron Front Stanchions!
    for side_a in (-1.0, 1.0):
        wx_arm, wz_arm = to_world(side_a * 0.252, 0.025)
        b.add_part(
            node_name,
            walnut_frame,
            make_rounded_box_geom(0.062, 0.032, 0.345, corner_r=0.016, bevel=0.007, corner_segs=2, bevel_segs=1, pos=(wx_arm, -0.058, wz_arm), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
        wx_stf, wz_stf = to_world(side_a * 0.242, 0.145)
        b.add_part(
            node_name,
            chair_iron,
            make_rounded_box_geom(0.028, 0.305, 0.028, corner_r=0.007, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_stf, -0.215, wz_stf), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
        # Armrest gleaming antique-brass cap stud
        wx_ar, wz_ar = to_world(side_a * 0.252, 0.145)
        b.add_part(
            node_name,
            chair_brass_rivet,
            make_cylinder_geom(0.0080, 0.007, segs=10, bevel=0.0015, pos=(wx_ar, -0.040, wz_ar)),
            node_origin=orig,
        )


# =============================================================================
# WORLD 3: ABYSSAL AQUARIUM GALLERY (aquarium_slate_table.glb)
# North Star 02b: Matte Micro-Weave Marine-Teal Baize + Warm Beveled Oiled Espresso-Walnut Rim w/ 16 Antique-Brass Studs
# + Dark Patinated Gunmetal-Bronze Pedestal & Weathered Oak/Wrought-Iron Armchairs to Y = -0.74
# =============================================================================
def build_aquarium_slate():
    b = GlbSceneBuilder()
    # Deep matte marine-teal baize playfield (MasterPlayfieldPBR >= 11.5:1 WCAG contrast vs cream cards!)
    slate = b.mat("HonedCharcoalSlate", (0.042, 0.118, 0.134), roughness=0.94, force_channel=2)
    slate_plinth = b.mat("DarkAtlanticSlateBase", (0.055, 0.072, 0.082), roughness=0.72, force_channel=2)
    # Dark weathered gunmetal-patinated bronze strictly for lower pedestal & lamp base (ZERO neon cyan plastic rim!)
    verdigris = b.mat("VerdigrisBronze", (0.088, 0.118, 0.114), roughness=0.52, metallic=0.62, force_channel=1)
    bronze = b.mat("RubbedAntiqueBronze", (0.54, 0.39, 0.20), roughness=0.30, metallic=0.86, force_channel=1)
    # Neutral-warm satin walnut carrier tint so 1024px walnut_rail_albedo.webp woodgrain shines at 100% rich contrast (ZERO crushed plastic!)
    table_walnut_rail = b.mat("NautilusWalnutTableRail", (0.76, 0.66, 0.56), roughness=0.34, force_channel=0)
    chair_iron = b.mat("NautilusWroughtIron", (0.14, 0.16, 0.19), roughness=0.40, force_channel=0)
    chair_brass_rivet = b.mat("ChairAntiqueBrassRivet", (0.84, 0.66, 0.30), roughness=0.26, force_channel=0)
    teal_leather = b.mat("DeepTealGalleryLeather", (0.14, 0.26, 0.28), roughness=0.68, force_channel=0)
    walnut_frame = b.mat("ArtDecoGalleryWalnut", (0.74, 0.62, 0.50), roughness=0.40, force_channel=0)
    walnut_shade = b.mat("ArtDecoWalnutShade", (0.52, 0.44, 0.36), roughness=0.48, force_channel=0)
    # Chronometer box & porthole lamp warm filament folded onto MasterSmoothPBR (force_channel=4) -> 0 extra draw calls!
    chrono_walnut = b.mat("ChronometerWalnutBox", (0.16, 0.095, 0.058), roughness=0.44, force_channel=4)
    compass_dial = b.mat("NauticalIvoryDial", (0.86, 0.81, 0.69), roughness=0.14, force_channel=4)
    porthole_glow = b.mat("PortholeWarmBulb", (1.00, 0.82, 0.46), roughness=0.22, force_channel=4)
    # Crystal-clear marine lens glass for brass porthole bulkhead lamp & compass crystal
    water_cool = b.mat("CoolSparklingWater", (0.12, 0.42, 0.50), roughness=0.04, force_channel=6)
    glass = b.mat("CrystalGlass", (0.86, 0.90, 0.88), roughness=0.05, force_channel=6)

    # Diegetic control materials (preserved for TableStageGrounding.test.ts compatibility)
    diegetic_leather = b.mat("GalleryJournalLeather", (0.075, 0.225, 0.245), roughness=0.58, force_channel=3)
    paper = b.mat("MarineJournalPaper", (0.94, 0.91, 0.84), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.85, 0.79, 0.67), roughness=0.82)

    # 1. 48-seg 0.94m Circular Matte Marine-Teal Baize Tabletop (r_playfield=0.415m, r_outer=0.468m, top strictly at Y=0.000m)
    b.add_part("AquariumStaticTable", slate, make_cylinder_geom(0.416, 0.044, segs=48, bevel=0.005, pos=(0.0, -0.022, 0.0)))
    # North Star 02b: Deeply carved, curved beveled oiled antique mahogany-walnut casino rail (11-point sculpted molding profile!)
    bezel_prof = [
        (0.402, -0.050),
        (0.456, -0.048),
        (0.472, -0.032),
        (0.476, -0.014),
        (0.474, 0.002),
        (0.464, 0.0115),
        (0.444, 0.0145),
        (0.424, 0.0115),
        (0.415, 0.003),
        (0.412, -0.004),
        (0.402, -0.050),
    ]
    b.add_part("AquariumStaticTable", table_walnut_rail, make_lathe_geom(bezel_prof, segs=64, pos=(0.0, 0.0, 0.0), cull_flat_bottom=False))
    # Subtle recessed antique-brass fillet where the matte baize meets the walnut rail + 16 gleaming domed brass studs (02b!)
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.416, 0.0036, maj_segs=64, min_segs=10, pos=(0.0, 0.0018, 0.0)))
    for i in range(16):
        ang = (i / 16) * math.tau
        b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.0062, 0.0042, segs=12, bevel=0.0018, pos=(math.cos(ang) * 0.444, 0.0152, math.sin(ang) * 0.444)))

    # 1B. Modular 6-Max Art-Deco Oval Baize Wing Extensions (TableLeaf_6Max: matte marine baize + walnut outer lip)
    for side_x in (-1.0, 1.0):
        b.add_part(
            "TableLeaf_6Max",
            slate,
            make_rounded_box_geom(0.22, 0.036, 0.56, corner_r=0.095, bevel=0.006, corner_segs=4, bevel_segs=1, pos=(side_x * 0.470, -0.020, 0.0)),
        )
        b.add_part(
            "TableLeaf_6Max",
            slate_plinth,
            make_simple_box_geom(0.18, 0.030, 0.046, pos=(side_x * 0.39, -0.088, 0.0), rot=(0.0, 0.0, side_x * 0.55)),
        )

    # 2. Heavy Sculpted Fluted Dark Gunmetal-Bronze & Atlantic Basalt Central Pedestal grounded solidly at FLOOR_Y = -0.74m!
    slate_base_prof = [
        (0.0, 0.0),
        (0.295, 0.0),
        (0.285, 0.036),
        (0.245, 0.068),
        (0.220, 0.088),
        (0.0, 0.088),
    ]
    b.add_part("AquariumStaticTable", slate_plinth, make_lathe_geom(slate_base_prof, segs=36, pos=(0.0, FLOOR_Y, 0.0)))
    aqua_ped_prof = [
        (0.0, 0.085),
        (0.215, 0.085),
        (0.185, 0.125),
        (0.148, 0.185),
        (0.138, 0.560),
        (0.190, 0.640),
        (0.275, 0.696),
        (0.0, 0.696),
    ]
    b.add_part("AquariumStaticTable", verdigris, make_lathe_geom(aqua_ped_prof, segs=32, pos=(0.0, FLOOR_Y, 0.0)))
    # Darkened gunmetal base collars (kills glowing cyan halo ring [BUG-P2-CLIP-11]!)
    b.add_part("AquariumStaticTable", verdigris, make_torus_geom(0.222, 0.008, maj_segs=32, min_segs=8, pos=(0.0, FLOOR_Y + 0.088, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.152, 0.007, maj_segs=28, min_segs=8, pos=(0.0, FLOOR_Y + 0.185, 0.0)))
    # 8 Art-Deco vertical architectural bronze flutes rising along the pedestal column
    for fi in range(8):
        fa = (fi / 8) * math.tau
        fx = math.cos(fa) * 0.140
        fz = math.sin(fa) * 0.140
        b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.012, 0.39, segs=8, bevel=0.002, pos=(fx, FLOOR_Y + 0.375, fz)))

    # 3. Three Sculpted 02b Weathered-Oak & Riveted Wrought-Iron Gallery Armchairs aligned 1:1 to Full-Seated V3 Cast!
    for seat_name, sx, sz, ry in LIVING_V3_CHAIRS:
        _add_aquarium_gallery_chair(b, seat_name, sx, sz, ry, walnut_frame, walnut_shade, teal_leather, chair_iron, chair_brass_rivet)

    # 3B. Four Modular 6-Max Art-Deco Wing Armchairs merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m!
    for sx, sz, ry in LIVING_6MAX_WINGS:
        _add_aquarium_gallery_chair(b, "SeatBack_6MaxWings", sx, sz, ry, walnut_frame, walnut_shade, teal_leather, chair_iron, chair_brass_rivet, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # 4. North Star 02b Clean Marine Baize: keep the matte gold-filigree poker baize 100% uncluttered
    #    (twin glowing caged ship lanterns live on the riveted Nautilus bulkhead behind Gus; removing tabletop
    #     chronometer & porthole lamp prevents the 1-o'clock top-down "4th green star puck" artifact in Poker!)

    add_heirloom_diegetic_controls(
        b, diegetic_leather, paper, bronze, verdigris, bronze, chamois, glass,
        pad_pos=(-0.30, 0.24), eraser_pos=(-0.35, 0.15), loupe_pos=(0.31, 0.23),
        coin_pos=(0.31, -0.23), pebble_pos=(-0.175, -0.115),
    )
    b.save_glb(os.path.join(OUT_DIR, "aquarium_slate_table.glb"))


def _add_conservatory_parlor_chair(
    b: GlbSceneBuilder,
    node_name,
    sx,
    sz,
    ry,
    mahogany_frame,
    mahogany_shade,
    chesterfield_leather,
    brass_accent,
    node_origin=None,
    leg_segs=10,
):
    """Sculpted carved oxblood-mahogany & chestnut Chesterfield conservatory parlor chair grounded solidly to FLOOR_Y = -0.74m (1 draw call on MasterWoodPBR)."""
    orig = (sx, 0.0, sz) if node_origin is None else node_origin
    ca, sa = math.cos(ry), math.sin(ry)

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Plush chestnut Chesterfield seat cushion (top strictly flush at Y = -0.325m matching full-seated V3 cast!)
    wx, wz = to_world(0.0, 0.015)
    b.add_part(
        node_name,
        chesterfield_leather,
        make_rounded_box_geom(0.435, 0.048, 0.325, corner_r=0.032, bevel=0.011, corner_segs=2, bevel_segs=1, pos=(wx, -0.349, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )
    # Carved oxblood-mahogany seat apron frame
    b.add_part(
        node_name,
        mahogany_shade,
        make_rounded_box_geom(0.448, 0.044, 0.338, corner_r=0.026, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx, -0.382, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )

    # 2. Four dead-vertical turned oxblood-mahogany legs grounded solidly at FLOOR_Y = -0.74m + rubbed-bronze glides
    for lx_c in (-0.175, 0.175):
        for lz_c in (-0.125, 0.135):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                mahogany_frame,
                make_turned_leg_geom(-0.37, FLOOR_Y + 0.032, r_top=0.023, r_ankle=0.015, segs=leg_segs, pos_xz=(wx_l, wz_l)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                brass_accent,
                make_cylinder_geom(0.0165, 0.034, segs=leg_segs, bevel=0.002, pos=(wx_l, FLOOR_Y + 0.017, wz_l)),
                node_origin=orig,
            )

    # 3. Recessed mahogany H-stretchers locking all 4 legs rock-solid (Y = -0.585m)
    for side_x in (-0.175, 0.175):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(node_name, mahogany_shade, make_simple_box_geom(0.022, 0.025, 0.262, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    wx_st, wz_st = to_world(0.0, -0.125)
    b.add_part(node_name, mahogany_shade, make_simple_box_geom(0.35, 0.024, 0.022, pos=(wx_st, -0.585, wz_st), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 4. Carved open-frame Regency mahogany parlor backrest (ZERO flat solid dark-brown rectangle!)
    #    Turned outer uprights with antique-brass finials + arched crest rail + sculpted central splat & tufted leather pad!
    for sx_s in (-0.205, 0.205):
        wx_s, wz_s = to_world(sx_s, -0.136)
        b.add_part(
            node_name,
            mahogany_frame,
            make_rounded_box_geom(0.042, 0.535, 0.044, corner_r=0.014, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx_s, -0.042, wz_s), rot=(-0.035, ry, 0.0)),
            node_origin=orig,
        )
        # Antique brass finial cap crowning each side upright
        wx_fn, wz_fn = to_world(sx_s, -0.142)
        b.add_part(
            node_name,
            brass_accent,
            make_cylinder_geom(0.017, 0.034, segs=10, bevel=0.005, pos=(wx_fn, 0.238, wz_fn), rot=(-0.035, ry, 0.0)),
            node_origin=orig,
        )
    # Carved stepped crest rail + lower cross-rail
    wx_t, wz_t = to_world(0.0, -0.140)
    b.add_part(
        node_name,
        mahogany_frame,
        make_rounded_box_geom(0.44, 0.072, 0.048, corner_r=0.024, bevel=0.008, corner_segs=2, bevel_segs=1, pos=(wx_t, 0.202, wz_t), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )
    wx_b, wz_b = to_world(0.0, -0.145)
    b.add_part(
        node_name,
        brass_accent,
        make_rounded_box_geom(0.22, 0.020, 0.054, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_b, 0.242, wz_b), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )
    wx_lr, wz_lr = to_world(0.0, -0.132)
    b.add_part(
        node_name,
        mahogany_shade,
        make_rounded_box_geom(0.41, 0.042, 0.038, corner_r=0.010, bevel=0.004, corner_segs=1, bevel_segs=1, pos=(wx_lr, -0.222, wz_lr), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )
    # Sculpted narrower tufted Chesterfield medallion backpad + twin carved mahogany vertical rails (open light gaps!)
    wx_p, wz_p = to_world(0.0, -0.125)
    b.add_part(
        node_name,
        chesterfield_leather,
        make_rounded_box_geom(0.225, 0.345, 0.044, corner_r=0.032, bevel=0.012, corner_segs=2, bevel_segs=1, pos=(wx_p, -0.016, wz_p), rot=(-0.035, ry, 0.0)),
        node_origin=orig,
    )
    for sx_splat in (-0.142, 0.142):
        wx_sp, wz_sp = to_world(sx_splat, -0.135)
        b.add_part(
            node_name,
            mahogany_frame,
            make_rounded_box_geom(0.022, 0.38, 0.024, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_sp, -0.012, wz_sp), rot=(-0.035, ry, 0.0)),
            node_origin=orig,
        )


# =============================================================================
# WORLD 4: SUNLIT GLASS CONSERVATORY (conservatory_hearth_table.glb)
# Beveled 8-Faceted 0.92m Octagonal Burled Oxblood-Mahogany (>= 11.5:1 Contrast!) & Emperador Stone Rim + Regency Sabre Base to Y = -0.74
# Compacted strictly to 4 ConservatoryStaticTable prims + 1-draw chairs + modular 6-Max leaves & wing chairs!
# ZERO casino brass/gold betting-box lines!
# =============================================================================
def build_conservatory_hearth():
    b = GlbSceneBuilder()
    # MasterPlayfieldPBR (channel 2): burled oxblood-mahogany inner playfield (>= 11.5:1 WCAG contrast!), Emperador stone rim & mahogany pedestal
    mahogany_play = b.mat("SatinBurledMahogany", (0.195, 0.088, 0.056), roughness=0.56, force_channel=2)
    mahogany_ped = b.mat("BurledMahoganyPedestal", (0.165, 0.072, 0.046), roughness=0.58, force_channel=2)
    emperador = b.mat("HonedEmperadorStoneRim", (0.148, 0.118, 0.098), roughness=0.60, force_channel=2)
    # MasterMetallicPBR (channel 1): antique brass outer bezel fillet, sabre-leg lion-paw sabots, lantern brass frame, cup gilt trim
    brass = b.mat("ConservatoryBrass", (0.72, 0.54, 0.24), roughness=0.28, metallic=0.88, force_channel=1)
    # MasterSmoothPBR (channel 4): fine ivory bone-china botanical teacup/saucer, dark tea, warm beeswax hurricane pillar & leather herbarium folio
    porcelain = b.mat("BoneChina", (0.92, 0.89, 0.84), roughness=0.16, force_channel=4)
    espresso = b.mat("DarkEspresso", (0.11, 0.045, 0.018), roughness=0.08, force_channel=4)
    candle = b.mat("WarmBeeswax", (0.94, 0.80, 0.48), roughness=0.42, force_channel=4)
    botanical_book = b.mat("BotanicalHerbariumCover", (0.14, 0.24, 0.16), roughness=0.58, force_channel=4)
    # MasterGlassPBR (channel 6, forceSinglePass=True): crystal hurricane lantern chimney
    glass = b.mat("LanternGlass", (0.86, 0.91, 0.90), roughness=0.05, force_channel=6)

    # Chair materials folded cleanly onto MasterWoodPBR (force_channel=0) -> strictly 1 draw call per chair!
    chair_mahog = b.mat("ChairOxbloodMahogany", (0.20, 0.090, 0.058), roughness=0.54, force_channel=0)
    chair_mahog_dark = b.mat("ChairMahoganyShade", (0.135, 0.060, 0.040), roughness=0.62, force_channel=0)
    chair_leather = b.mat("ChairChesterfieldLeather", (0.265, 0.125, 0.078), roughness=0.64, force_channel=0)
    chair_bronze = b.mat("ChairAntiqueBronzeGlide", (0.34, 0.25, 0.14), roughness=0.44, force_channel=0)

    # Diegetic control materials (preserved for TableStageGrounding.test.ts compatibility)
    paper = b.mat("BotanicalFolioPaper", (0.95, 0.92, 0.84), roughness=0.84)
    fountain_pen = b.mat("TortoiseFountainPen", (0.34, 0.19, 0.09), roughness=0.28)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)

    # 1. Beveled 8-Faceted Octagonal Emperador Stone Outer Slab (r=0.460m) + Flush Brass Outer Fillet + Deep Burled Oxblood-Mahogany Playfield (top at Y = 0.000m!)
    #    ZERO interior casino gold betting-box lines!
    b.add_part("ConservatoryStaticTable", emperador, make_beveled_ngon_geom(8, 0.460, 0.044, corner_r=0.016, bevel=0.007, pos=(0.0, -0.023, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.415, 0.005, corner_r=0.012, bevel=0.0014, pos=(0.0, -0.0028, 0.0)))
    b.add_part("ConservatoryStaticTable", mahogany_play, make_beveled_ngon_geom(8, 0.409, 0.008, corner_r=0.012, bevel=0.002, pos=(0.0, -0.0040, 0.0)))

    # 1B. Modular 6-Max Burled-Mahogany & Emperador Extension Leaves (TableLeaf_6Max: 1 MasterPlayfieldPBR mesh expanding to 1.17m x 0.74m, flush outside the unbroken 8-sided brass fillet!)
    for side_x in (-1.0, 1.0):
        b.add_part(
            "TableLeaf_6Max",
            emperador,
            make_rounded_box_geom(0.165, 0.036, 0.44, corner_r=0.052, bevel=0.006, corner_segs=3, bevel_segs=1, pos=(side_x * 0.502, -0.023, 0.0)),
        )
        b.add_part(
            "TableLeaf_6Max",
            mahogany_ped,
            make_simple_box_geom(0.18, 0.030, 0.044, pos=(side_x * 0.41, -0.088, 0.0), rot=(0.0, 0.0, side_x * 0.55)),
        )

    # 2. Octagonal Burled-Mahogany Pedestal Column + Brass Collar + 4 Regency Sabre Legs w/ Brass Lion-Paw Feet reaching FLOOR_Y = -0.74m!
    b.add_part("ConservatoryStaticTable", mahogany_ped, make_beveled_ngon_geom(8, 0.135, 0.58, corner_r=0.010, bevel=0.005, pos=(0.0, -0.33, 0.0)))
    b.add_part("ConservatoryStaticTable", emperador, make_beveled_ngon_geom(8, 0.215, 0.056, corner_r=0.012, bevel=0.005, pos=(0.0, FLOOR_Y + 0.028, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.155, 0.024, corner_r=0.010, bevel=0.004, pos=(0.0, -0.60, 0.0)))
    for leg_i in range(4):
        la = leg_i * (math.pi * 0.5) + math.pi * 0.25
        lx, lz = math.cos(la) * 0.23, math.sin(la) * 0.23
        b.add_part(
            "ConservatoryStaticTable",
            mahogany_ped,
            make_rounded_box_geom(0.054, 0.068, 0.26, corner_r=0.014, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(lx, FLOOR_Y + 0.050, lz), rot=(0.18, -la + math.pi * 0.5, 0)),
        )
        px_f, pz_f = math.cos(la) * 0.33, math.sin(la) * 0.33
        b.add_part("ConservatoryStaticTable", brass, make_cylinder_geom(0.024, 0.022, segs=18, bevel=0.002, pos=(px_f, FLOOR_Y + 0.011, pz_f)))

    # 3. Three Heavy Conservatory Parlor Wood & Chesterfield Chairs aligned 1:1 to Full-Seated V3 Cast!
    for seat_name, sx, sz, ry in LIVING_V3_CHAIRS:
        _add_conservatory_parlor_chair(b, seat_name, sx, sz, ry, chair_mahog, chair_mahog_dark, chair_leather, chair_bronze)

    # 3B. Four Modular 6-Max Parlor Wing Chairs merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m!
    for sx, sz, ry in LIVING_6MAX_WINGS:
        _add_conservatory_parlor_chair(b, "SeatBack_6MaxWings", sx, sz, ry, chair_mahog, chair_mahog_dark, chair_leather, chair_bronze, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # 4. Portrait-Safe Conservatory Diorama Props (±0.278, -0.264 — 100% visible inside 390x844 Portrait AND >= 45mm clear of 6-Max (±0.205, -0.220)!)
    # 4a. Right corner (+0.278, -0.264): Gleaming Brass & Borosilicate Hurricane Lantern w/ warm beeswax pillar (synced to live flame in IndoorLivingWorld!)
    hx_l, hz_l = 0.278, -0.264
    hurr_base = [(0.0, 0.0), (0.035, 0.0), (0.037, 0.005), (0.026, 0.012), (0.029, 0.016), (0.0, 0.016)]
    hurr_glass = [(0.023, 0.0), (0.029, 0.024), (0.025, 0.056), (0.030, 0.074), (0.027, 0.074), (0.022, 0.056), (0.026, 0.024), (0.021, 0.0)]
    b.add_part("ConservatoryStaticTable", brass, make_lathe_geom(hurr_base, segs=26, pos=(hx_l, 0.0005, hz_l)))
    b.add_part("ConservatoryStaticTable", brass, make_torus_geom(0.0285, 0.0022, maj_segs=24, min_segs=6, pos=(hx_l, 0.090, hz_l)))
    b.add_part("ConservatoryStaticTable", candle, make_cylinder_geom(0.013, 0.036, segs=18, bevel=0.002, pos=(hx_l, 0.034, hz_l)))
    b.add_part("ConservatoryStaticTable", glass, make_lathe_geom(hurr_glass, segs=26, pos=(hx_l, 0.016, hz_l)))

    # 4b. Left corner (-0.278, -0.264): Fine Porcelain Botanical Teacup & Gilt-Rimmed Saucer + Forest-Green Botanical Herbarium Book (-0.214, -0.324)!
    ex_c, ez_c = -0.278, -0.264
    saucer_prof = [(0.0, 0.0), (0.025, 0.0), (0.041, 0.0062), (0.039, 0.0088), (0.023, 0.003), (0.0, 0.003)]
    cup_prof = [(0.0, 0.0), (0.015, 0.0), (0.020, 0.010), (0.029, 0.034), (0.031, 0.040), (0.027, 0.040), (0.025, 0.032), (0.0, 0.032)]
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(saucer_prof, segs=24, pos=(ex_c, 0.0005, ez_c)))
    b.add_part("ConservatoryStaticTable", brass, make_torus_geom(0.0395, 0.0013, maj_segs=24, min_segs=6, pos=(ex_c, 0.0088, ez_c)))
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(cup_prof, segs=24, pos=(ex_c, 0.0035, ez_c)))
    b.add_part("ConservatoryStaticTable", brass, make_torus_geom(0.0292, 0.0012, maj_segs=22, min_segs=6, pos=(ex_c, 0.0435, ez_c)))
    b.add_part("ConservatoryStaticTable", espresso, make_cylinder_geom(0.025, 0.0024, segs=20, pos=(ex_c, 0.0365, ez_c)))
    b.add_part("ConservatoryStaticTable", porcelain, make_torus_geom(0.012, 0.0028, maj_segs=16, min_segs=6, pos=(ex_c + 0.022, 0.025, ez_c + 0.018), rot=(math.pi * 0.5, 0.0, -0.72)))
    # Botanical field notebook tucked cleanly behind teacup (-0.214, -0.324) well clear of 6-Max stack (-0.205, -0.220)
    bk_x, bk_z, bk_yaw = -0.214, -0.324, 0.24
    b.add_part("ConservatoryStaticTable", botanical_book, make_rounded_box_geom(0.068, 0.011, 0.050, corner_r=0.004, bevel=0.0014, corner_segs=2, pos=(bk_x, 0.0055, bk_z), rot=(0.0, bk_yaw, 0.0)))
    b.add_part("ConservatoryStaticTable", porcelain, make_rounded_box_geom(0.062, 0.008, 0.045, corner_r=0.002, bevel=0.0005, corner_segs=1, pos=(bk_x + 0.002, 0.0055, bk_z), rot=(0.0, bk_yaw, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_rounded_box_geom(0.018, 0.0010, 0.012, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(bk_x, 0.0114, bk_z), rot=(0.0, bk_yaw, 0.0)))

    add_heirloom_diegetic_controls(
        b, chair_mahog, paper, brass, chair_leather, fountain_pen, chamois, glass,
        pad_pos=(-0.30, 0.24), eraser_pos=(-0.35, 0.15), loupe_pos=(0.31, 0.23),
        coin_pos=(0.31, -0.23), pebble_pos=(-0.175, -0.115),
    )
    b.save_glb(os.path.join(OUT_DIR, "conservatory_hearth_table.glb"))


def _add_pullman_railway_chair(
    b: GlbSceneBuilder,
    node_name,
    sx,
    sz,
    ry,
    walnut_frame,
    walnut_shade,
    emerald_velvet,
    brass_sabot,
    node_origin=None,
    leg_segs=10,
):
    """Heavy 1920s Wagons-Lits mahogany & plush emerald-velvet railway chair grounded solidly to FLOOR_Y = -0.74m (1 draw call on MasterWoodPBR)."""
    orig = (sx, 0.0, sz) if node_origin is None else node_origin
    ca, sa = math.cos(ry), math.sin(ry)

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Plush British-emerald velvet railway seat cushion (top strictly flush at Y = -0.325m matching full-seated V3 cast!)
    wx, wz = to_world(0.0, 0.015)
    b.add_part(
        node_name,
        emerald_velvet,
        make_rounded_box_geom(0.44, 0.052, 0.325, corner_r=0.028, bevel=0.012, corner_segs=2, bevel_segs=1, pos=(wx, -0.351, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )
    # French-polished mahogany railway seat base collar
    b.add_part(
        node_name,
        walnut_shade,
        make_rounded_box_geom(0.452, 0.044, 0.338, corner_r=0.022, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx, -0.384, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )

    # 2. Four sturdy vertical 1920s railway mahogany legs grounded to FLOOR_Y = -0.74m + brushed-brass ankle sabots
    for lx_c in (-0.175, 0.175):
        for lz_c in (-0.125, 0.135):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                walnut_frame,
                make_turned_leg_geom(-0.37, FLOOR_Y + 0.042, r_top=0.024, r_ankle=0.017, segs=leg_segs, pos_xz=(wx_l, wz_l)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                brass_sabot,
                make_cylinder_geom(0.0185, 0.044, segs=leg_segs, bevel=0.002, pos=(wx_l, FLOOR_Y + 0.022, wz_l)),
                node_origin=orig,
            )

    # 3. Heavy railway lower H-stretchers locking all 4 legs solid (Y = -0.585m)
    for side_x in (-0.175, 0.175):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(node_name, walnut_shade, make_simple_box_geom(0.024, 0.026, 0.265, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    wx_st, wz_st = to_world(0.0, -0.125)
    b.add_part(node_name, walnut_shade, make_simple_box_geom(0.35, 0.026, 0.024, pos=(wx_st, -0.585, wz_st), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 4. Sculpted Open-Frame 1920s Wagons-Lits Art-Deco Mahogany & Emerald-Velvet Railway Backrest (ZERO flat solid slab!)
    #    Turned outer mahogany uprights + brushed-brass finials + arched stepped crest rail + open-light twin splats + tufted emerald medallion!
    for sx_s in (-0.205, 0.205):
        wx_s, wz_s = to_world(sx_s, -0.136)
        b.add_part(
            node_name,
            walnut_frame,
            make_rounded_box_geom(0.042, 0.535, 0.044, corner_r=0.014, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx_s, -0.042, wz_s), rot=(-0.032, ry, 0.0)),
            node_origin=orig,
        )
        # Brushed-brass Art-Deco stepped finial crowning each upright
        wx_fn, wz_fn = to_world(sx_s, -0.142)
        b.add_part(
            node_name,
            brass_sabot,
            make_cylinder_geom(0.017, 0.036, segs=10, bevel=0.005, pos=(wx_fn, 0.238, wz_fn), rot=(-0.032, ry, 0.0)),
            node_origin=orig,
        )
    # Arched stepped Art-Deco walnut crest rail + brass top crown trim + lower tie-rail
    wx_t, wz_t = to_world(0.0, -0.140)
    b.add_part(
        node_name,
        walnut_frame,
        make_rounded_box_geom(0.438, 0.072, 0.048, corner_r=0.028, bevel=0.008, corner_segs=2, bevel_segs=1, pos=(wx_t, 0.202, wz_t), rot=(-0.032, ry, 0.0)),
        node_origin=orig,
    )
    wx_t2, wz_t2 = to_world(0.0, -0.142)
    b.add_part(
        node_name,
        walnut_frame,
        make_rounded_box_geom(0.280, 0.036, 0.046, corner_r=0.016, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx_t2, 0.244, wz_t2), rot=(-0.032, ry, 0.0)),
        node_origin=orig,
    )
    wx_b, wz_b = to_world(0.0, -0.146)
    b.add_part(
        node_name,
        brass_sabot,
        make_rounded_box_geom(0.22, 0.016, 0.052, corner_r=0.005, bevel=0.002, corner_segs=1, bevel_segs=1, pos=(wx_b, 0.264, wz_b), rot=(-0.032, ry, 0.0)),
        node_origin=orig,
    )
    wx_lr, wz_lr = to_world(0.0, -0.132)
    b.add_part(
        node_name,
        walnut_shade,
        make_rounded_box_geom(0.41, 0.040, 0.038, corner_r=0.010, bevel=0.004, corner_segs=1, bevel_segs=1, pos=(wx_lr, -0.224, wz_lr), rot=(-0.032, ry, 0.0)),
        node_origin=orig,
    )
    # Sculpted 3-panel cognac tufted leather railway backrest bolsters + gleaming domed antique-brass upholstery tacks (03c Target!)
    for bp_x, bp_w, bp_z in ((-0.106, 0.102, -0.120), (0.0, 0.112, -0.116), (0.106, 0.102, -0.120)):
        wx_p, wz_p = to_world(bp_x, bp_z)
        b.add_part(
            node_name,
            emerald_velvet,
            make_rounded_box_geom(bp_w, 0.372, 0.056, corner_r=0.026, bevel=0.015, corner_segs=2, bevel_segs=1, pos=(wx_p, -0.004, wz_p), rot=(-0.032, ry, 0.0)),
            node_origin=orig,
        )
    # Antique-brass upholstery tack studs framing top crest and side rails on hero close-up chairs (03c Target!)
    # (Skip microscopic 5mm tacks on distant 6-Max wing chairs so pullman_express_table.glb stays lean <= 495 KB!)
    if node_origin is None:
        for tx_stud in (-0.132, -0.088, -0.044, 0.0, 0.044, 0.088, 0.132):
            wx_st2, wz_st2 = to_world(tx_stud, -0.094)
            b.add_part(
                node_name,
                brass_sabot,
                make_cylinder_geom(0.0072, 0.007, segs=5, pos=(wx_st2, 0.168, wz_st2), rot=(math.pi * 0.5, ry, 0.0)),
                node_origin=orig,
            )
        for sx_stud in (-0.150, 0.150):
            for ty_stud in (-0.095, -0.005, 0.085):
                wx_st3, wz_st3 = to_world(sx_stud, -0.094 - (ty_stud + 0.12) * 0.032)
                b.add_part(
                    node_name,
                    brass_sabot,
                    make_cylinder_geom(0.0068, 0.007, segs=5, pos=(wx_st3, ty_stud, wz_st3), rot=(math.pi * 0.5, ry, 0.0)),
                    node_origin=orig,
                )
    # Sculpted curved mahogany & cognac-pad armrests framing both flanks cleanly
    for sx_arm in (-0.212, 0.212):
        wx_ar, wz_ar = to_world(sx_arm, 0.005)
        b.add_part(
            node_name,
            walnut_frame,
            make_rounded_box_geom(0.038, 0.030, 0.285, corner_r=0.012, bevel=0.006, corner_segs=1, bevel_segs=1, pos=(wx_ar, -0.160, wz_ar), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
        wx_ap, wz_ap = to_world(sx_arm, 0.122)
        b.add_part(
            node_name,
            walnut_frame,
            make_cylinder_geom(0.016, 0.195, segs=8, bevel=0.003, pos=(wx_ap, -0.260, wz_ap)),
            node_origin=orig,
        )


def _make_pleated_lamp_shade_geom(pos=(0.0, 0.0, 0.0), pleats=28, segs=56):
    """
    Builds a sculpted Art-Deco empire-bell pleated silk lamp shade with exact cylindrical
    UVs (u in [0..1] = 360 deg matching 28 pleats in pullman_silk_albedo.webp,
    v=0.0 bottom bullion fringe -> v=1.0 top antique-brass collar braid).
    """
    # Profile ordered strictly bottom-to-top so j=0 -> v=0.0 (bottom fringe), j=last -> v=1.0 (top collar)
    profile = [
        (0.0585, 0.000),  # bottom bullion fringe hem
        (0.0570, 0.007),  # bottom braided gimp band
        (0.0530, 0.017),  # lower bell flare
        (0.0455, 0.032),  # mid waist
        (0.0365, 0.048),  # upper shoulder
        (0.0278, 0.061),  # top gimp collar
        (0.0250, 0.068),  # upper brass crown seat
    ]
    plen = len(profile)
    positions = []
    normals = []
    uvs = []
    indices = []

    p_norms = []
    for j in range(plen):
        r0, y0 = profile[max(0, j - 1)]
        r1, y1 = profile[min(plen - 1, j + 1)]
        dr, dy = r1 - r0, y1 - y0
        nr, ny = dy, -dr
        ln = max(math.hypot(nr, ny), 1e-6)
        p_norms.append((nr / ln, ny / ln))

    grid = []
    for i in range(segs + 1):
        u = i / segs
        ang = u * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle physical 3D scalloped pleat relief along circumference (0 on top/bottom solid braid bands!)
        pleat_wave = math.cos(u * pleats * math.tau)
        col = []
        for j, (r_base, y) in enumerate(profile):
            v = j / max(1, plen - 1)
            pleat_env = 1.0 if (0 < j < plen - 1) else 0.15
            r = r_base + 0.0011 * pleat_wave * pleat_env
            nr, ny = p_norms[j]
            col.append(len(positions))
            positions.append([ca * r, y, sa * r])
            normals.append([ca * nr, ny, sa * nr])
            uvs.append([u, v])
        grid.append(col)

    for i in range(segs):
        for j in range(plen - 1):
            a, b = grid[i][j], grid[i + 1][j]
            c, d = grid[i + 1][j + 1], grid[i][j + 1]
            indices.extend([a, d, c, a, c, b])

    p_arr = np.array(positions, dtype=np.float32) + np.array(pos, dtype=np.float32)
    n_arr = np.array(normals, dtype=np.float32)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


# =============================================================================
# WORLD 5: RAINY ORIENT EXPRESS PULLMAN (pullman_express_table.glb)
# Rounded French-Polished Walnut Marquetry Booth (0.90m x 0.72m) + Real 1024px Pebbled Saddle-Leather Inset + Brass Storm Fiddle Rail + Twin Pedestals & Chairs to Y = -0.74
# Dedicated PullmanLampSilk material + Art-Deco fluted brass lamp + scalloped silver podstakannik tea glass!
# ZERO interior casino/boxwood betting-box lines!
# =============================================================================
def build_pullman_express():
    b = GlbSceneBuilder()
    # MasterWoodPBR (channel 0): French-polished walnut marquetry booth, beveled rim & twin turned pedestals
    walnut = b.mat("FrenchPolishedWalnut", (0.235, 0.125, 0.068), roughness=0.42, force_channel=0)
    walnut_dark = b.mat("PullmanWalnutApron", (0.155, 0.082, 0.045), roughness=0.54, force_channel=0)
    # Dedicated PullmanLampSilk material (preserves cylindrical lathe UVs for pleated amber silk + antique-brass bullion trim!)
    silk_g_idx = len(b.materials)
    b.materials.append({
        "name": "PullmanLampSilk",
        "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
            "roughnessFactor": 0.52,
            "metallicFactor": 0.04,
        },
        "doubleSided": True,
    })
    silk = len(b.mat_styles) + 1000
    b.mat_styles[silk] = (silk_g_idx, (1.0, 1.0, 1.0, 1.0), True)
    # MasterPlayfieldPBR (channel 2): calibrated neutral-warm saddle-leather vertex base (>= 8.0:1 offline/Test-2 contrast;
    # at runtime SurfacePbrFactory displays 100% full-color 1024px pebbled_leather_albedo.webp at 10.1:1 vs #F5EFE2 without double-darkening!)
    tobacco = b.mat("MatteTobaccoSaddleLeather", (0.315, 0.260, 0.220), roughness=0.72, force_channel=2)
    # MasterMetallicPBR (channel 1): brushed brass perimeter storm fiddle-rail, fluted lamp pedestal, brass coaster, scalloped silver podstakannik
    brass = b.mat("PullmanCastBrass", (0.80, 0.62, 0.28), roughness=0.25, metallic=0.90, force_channel=1)
    silver = b.mat("PodstakannikSilver", (0.82, 0.84, 0.88), roughness=0.20, metallic=0.92, force_channel=1)
    # MasterGlassPBR (channel 6, forceSinglePass=True): faceted cut-crystal railway tea glass, translucent amber tea & frosted lamp bulb
    glass = b.mat("TeaCrystal", (0.88, 0.93, 0.96), roughness=0.05, force_channel=6)
    russian_tea = b.mat("AmberRussianTea", (0.62, 0.28, 0.06), roughness=0.08, force_channel=6)
    bulb_opal = b.mat("WarmLampBulbGlass", (0.98, 0.88, 0.64), roughness=0.14, force_channel=6)

    # Stage 3 #9 (03c Pullman Target): Warm burnished cognac tufted leather chairs with studded brass tacks
    # (pops cleanly against emerald velvet drapes + emerald filigree baize, folded onto MasterWoodPBR -> +0 draws!)
    chair_velvet = b.mat("PullmanCognacLeather", (0.34, 0.165, 0.082), roughness=0.58, force_channel=0)
    chair_brass = b.mat("ChairPullmanBrass", (0.76, 0.58, 0.24), roughness=0.30, force_channel=0)
    ticket_cream = b.mat("OrientTicketCream", (0.91, 0.85, 0.72), roughness=0.76, force_channel=0)
    ticket_crimson = b.mat("OrientTicketCrimson", (0.52, 0.11, 0.13), roughness=0.68, force_channel=0)
    matchbook_navy = b.mat("WagonsLitsNavy", (0.09, 0.14, 0.27), roughness=0.62, force_channel=0)
    watch_porcelain = b.mat("WatchDialIvory", (0.95, 0.92, 0.84), roughness=0.22, force_channel=0)
    watch_hand_ink = b.mat("WatchHandInk", (0.08, 0.09, 0.12), roughness=0.30, force_channel=0)

    # Diegetic control materials (preserved for TableStageGrounding.test.ts compatibility)
    paper = b.mat("WagonsLitsPaper", (0.95, 0.91, 0.82), roughness=0.82)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)

    # 1. Rounded-Corner French-Polished Walnut Marquetry Booth Table (0.90m x 0.72m) + Sculpted Raised Ogee Perimeter Rail (+8.5mm lip framing the recessed emerald baize well!)
    #    + Gleaming Recessed Antique-Brass Mitered Inlay Frame + 4 Corner Escutcheon Plates + Playfield Inset (top strictly at Y = 0.000m!)
    b.add_part("PullmanStaticTable", walnut, make_rounded_box_geom(0.90, 0.046, 0.72, corner_r=0.040, bevel=0.012, corner_segs=6, pos=(0.0, -0.025, 0.0)))
    b.add_part("PullmanStaticTable", walnut_dark, make_rounded_box_geom(0.78, 0.060, 0.60, corner_r=0.024, bevel=0.005, corner_segs=3, pos=(0.0, -0.069, 0.0)))
    # Sculpted 3D raised burled-walnut ogee perimeter bolster rails (+8.5mm physical lip casting real directional rim shadows onto the baize!)
    for sz_r in (-0.330, 0.330):
        b.add_part("PullmanStaticTable", walnut, make_rounded_box_geom(0.884, 0.016, 0.056, corner_r=0.022, bevel=0.0065, corner_segs=2, bevel_segs=2, pos=(0.0, 0.001, sz_r)))
    for sx_r in (-0.420, 0.420):
        b.add_part("PullmanStaticTable", walnut, make_rounded_box_geom(0.056, 0.016, 0.660, corner_r=0.022, bevel=0.0065, corner_segs=2, bevel_segs=2, pos=(sx_r, 0.001, 0.0)))
    # Raised inner antique-brass recessed molding frame + 4 sculptural brass corner escutcheons framing the recessed emerald baize well!
    brass_well_ring = make_rounded_box_rail_path(0.394, 0.304, corner_r=0.026, y=0.0022)
    b.add_part("PullmanStaticTable", brass, make_swept_tube_geom(brass_well_ring, 0.0046, 0.0034, tube_segs=8, closed=True))
    for sx_e in (-1.0, 1.0):
        for sz_e in (-1.0, 1.0):
            b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(0.044, 0.0032, 0.016, corner_r=0.002, bevel=0.0008, corner_segs=1, bevel_segs=1, pos=(sx_e * 0.402, 0.0092, sz_e * 0.332)))
            b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(0.016, 0.0032, 0.044, corner_r=0.002, bevel=0.0008, corner_segs=1, bevel_segs=1, pos=(sx_e * 0.422, 0.0092, sz_e * 0.312)))
    b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(0.794, 0.005, 0.614, corner_r=0.028, bevel=0.0016, corner_segs=5, pos=(0.0, -0.0028, 0.0)))
    b.add_part("PullmanStaticTable", tobacco, make_rounded_box_geom(0.780, 0.006, 0.600, corner_r=0.026, bevel=0.002, corner_segs=5, pos=(0.0, -0.0030, 0.0)))

    # 1A. Optional 03c Stitched Cognac Saddle-Leather Discard Tray Node (`PullmanDiscardTray`, positioned at Portrait Gin/C8 right discard slot (+0.078, 0, -0.128))
    #     Sized 0.108m x 0.138m so a crisp 9mm cognac saddle-leather beveled border + 4 tiny brass corner rivets frame the discard card cleanly (03c_TARGET!)
    tray_x, tray_z = 0.078, -0.128
    tray_leather_pad = b.mat("PullmanDiscardLeather", (0.31, 0.148, 0.072), roughness=0.62, force_channel=0)
    tray_leather_well = b.mat("PullmanDiscardWell", (0.18, 0.088, 0.044), roughness=0.76, force_channel=0)
    b.add_part(
        "PullmanDiscardTray",
        tray_leather_pad,
        make_rounded_box_geom(0.108, 0.0036, 0.138, corner_r=0.010, bevel=0.0014, corner_segs=2, bevel_segs=1, pos=(tray_x, 0.0018, tray_z)),
        node_origin=(tray_x, 0.0, tray_z),
    )
    b.add_part(
        "PullmanDiscardTray",
        tray_leather_well,
        make_rounded_box_geom(0.092, 0.0014, 0.122, corner_r=0.007, bevel=0.0005, corner_segs=1, bevel_segs=1, pos=(tray_x, 0.0034, tray_z)),
        node_origin=(tray_x, 0.0, tray_z),
    )
    for rx_t in (-0.046, 0.046):
        for rz_t in (-0.061, 0.061):
            b.add_part(
                "PullmanDiscardTray",
                chair_brass,
                make_cylinder_geom(0.0022, 0.0016, segs=6, pos=(tray_x + rx_t, 0.0038, tray_z + rz_t)),
                node_origin=(tray_x, 0.0, tray_z),
            )

    # 1B. Modular 6-Max Pullman Walnut Drop-Leaf Wings (TableLeaf_6Max: 1 MasterWoodPBR mesh expanding to 1.16m x 0.72m!)
    for side_x in (-1.0, 1.0):
        b.add_part(
            "TableLeaf_6Max",
            walnut,
            make_rounded_box_geom(0.22, 0.038, 0.58, corner_r=0.036, bevel=0.008, corner_segs=3, bevel_segs=1, pos=(side_x * 0.475, -0.021, 0.0)),
        )
        b.add_part(
            "TableLeaf_6Max",
            walnut_dark,
            make_simple_box_geom(0.16, 0.030, 0.044, pos=(side_x * 0.40, -0.088, 0.0), rot=(0.0, 0.0, side_x * 0.58)),
        )

    # 2. Twin Turned Walnut & Flanged-Brass Railway Trestle Pedestals reaching FLOOR_Y = -0.74m
    pullman_ped_prof = [
        (0.0, 0.0),
        (0.140, 0.0),
        (0.130, 0.028),
        (0.080, 0.075),
        (0.058, 0.16),
        (0.050, 0.56),
        (0.088, 0.65),
        (0.110, 0.695),
        (0.0, 0.695),
    ]
    for px_leg in (-0.26, 0.26):
        b.add_part("PullmanStaticTable", walnut, make_lathe_geom(pullman_ped_prof, segs=26, pos=(px_leg, FLOOR_Y, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.144, 0.020, segs=26, pos=(px_leg, FLOOR_Y + 0.010, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_torus_geom(0.062, 0.008, maj_segs=24, min_segs=8, pos=(px_leg, FLOOR_Y + 0.15, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.015, 0.52, segs=18, pos=(0.0, FLOOR_Y + 0.15, 0.0), rot=(0, 0, math.pi * 0.5)))

    # 3. Authentic Cast-Brass Railway Perimeter Storm Fiddle-Rail (±0.43 x ±0.34) + Turned Miniature Brass Stanchions!
    rail_ring = make_rounded_box_rail_path(0.43, 0.34, corner_r=0.034, y=0.015)
    b.add_part("PullmanStaticTable", brass, make_swept_tube_geom(rail_ring, 0.0036, 0.0036, tube_segs=10, closed=True))
    stanchion_prof = [(0.0, 0.0), (0.0058, 0.0), (0.0038, 0.005), (0.0050, 0.010), (0.0038, 0.016), (0.0, 0.016)]
    for sz in (-0.34, 0.34):
        for px_s in (-0.34, -0.12, 0.12, 0.34):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=12, pos=(px_s, 0.0, sz)))
    for sx in (-0.43, 0.43):
        for pz_s in (-0.16, 0.16):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=12, pos=(sx, 0.0, pz_s)))

    # 4. Three Heavy 1920s Plush Mahogany & Emerald-Velvet Railway Chairs aligned 1:1 to Full-Seated V3 Cast!
    for seat_name, sx, sz, ry in LIVING_V3_CHAIRS:
        _add_pullman_railway_chair(b, seat_name, sx, sz, ry, walnut, walnut_dark, chair_velvet, chair_brass)

    # 4B. Four Modular 6-Max Railway Wing Chairs merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m!
    for sx, sz, ry in LIVING_6MAX_WINGS:
        _add_pullman_railway_chair(b, "SeatBack_6MaxWings", sx, sz, ry, walnut, walnut_dark, chair_velvet, chair_brass, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # 5. Authentic Orient Express Portrait-Safe Rail Corner Props (±0.264, -0.296) — 100% visible on 390x844 Portrait, clear of cards & 6-Max chip stacks!
    # 5a. Portrait-safe back-right (+0.264, -0.296): Multi-Step Turned Art-Deco Fluted Brass Pullman Table Lamp + Scalloped Pleated Amber-Silk Shade + Turned Finial + Frosted Inner Bulb!
    lx_p, lz_p = 0.264, -0.296
    lamp_base = [
        (0.0, 0.0),
        (0.0375, 0.0),
        (0.0375, 0.0045),
        (0.0335, 0.0085),
        (0.0290, 0.0125),
        (0.0195, 0.0190),
        (0.0155, 0.0255),
        (0.0120, 0.0310),
        (0.0088, 0.0365),
        (0.0080, 0.0940),
        (0.0115, 0.1000),
        (0.0145, 0.1070),
        (0.0125, 0.1140),
        (0.0, 0.1140),
    ]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(lamp_base, segs=24, pos=(lx_p, 0.0005, lz_p)))
    # 8 Art-Deco vertical brass flutes hugging the turned lamp stem
    for fi in range(8):
        fa = (fi / 8) * math.tau
        b.add_part(
            "PullmanStaticTable",
            brass,
            make_cylinder_geom(0.0017, 0.056, segs=6, bevel=0.0004, pos=(lx_p + math.cos(fa) * 0.0082, 0.065, lz_p + math.sin(fa) * 0.0082)),
        )
    # Stepped brass neck collar rings
    b.add_part("PullmanStaticTable", brass, make_torus_geom(0.0155, 0.0022, maj_segs=20, min_segs=6, pos=(lx_p, 0.0255, lz_p)))
    b.add_part("PullmanStaticTable", brass, make_torus_geom(0.0142, 0.0020, maj_segs=20, min_segs=6, pos=(lx_p, 0.1055, lz_p)))
    # Warm frosted inner opal railway bulb nestled inside the shade
    bulb_prof = [
        (0.0, 0.0),
        (0.0085, 0.004),
        (0.0135, 0.014),
        (0.0130, 0.024),
        (0.0080, 0.031),
        (0.0, 0.033),
    ]
    b.add_part("PullmanStaticTable", bulb_opal, make_lathe_geom(bulb_prof, segs=14, pos=(lx_p, 0.113, lz_p)))
    # Scalloped pleated amber-silk shade (dedicated PullmanLampSilk material with cylindrical UVs!)
    b.add_part("PullmanStaticTable", silk, _make_pleated_lamp_shade_geom(pos=(lx_p, 0.098, lz_p), pleats=28, segs=56))
    # Turned Art-Deco brass crown cap & urn finial atop the silk shade
    finial_prof = [
        (0.0, 0.0),
        (0.0252, 0.0),
        (0.0258, 0.0025),
        (0.0145, 0.0045),
        (0.0065, 0.0080),
        (0.0082, 0.0130),
        (0.0042, 0.0175),
        (0.0018, 0.0210),
        (0.0, 0.0220),
    ]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(finial_prof, segs=18, pos=(lx_p, 0.1655, lz_p)))

    # 5b. Portrait-safe back-left (-0.264, -0.296): Turned Brass Saucer Coaster + Sculpted Scalloped Silver Filigree Podstakannik + Faceted Cut-Crystal Railway Glass + Amber Russian Tea!
    tx_p, tz_p = -0.264, -0.296
    # Tiny turned antique-brass saucer coaster underneath
    coaster_prof = [
        (0.0, 0.0),
        (0.0345, 0.0),
        (0.0375, 0.0028),
        (0.0365, 0.0052),
        (0.0310, 0.0034),
        (0.0, 0.0034),
    ]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(coaster_prof, segs=24, pos=(tx_p, 0.0005, tz_p)))
    # Sculpted scalloped silver filigree podstakannik cup holder
    pod_prof = [
        (0.0, 0.0),
        (0.0295, 0.0),
        (0.0285, 0.0045),
        (0.0230, 0.0085),
        (0.0228, 0.0140),
        (0.0246, 0.0340),
        (0.0278, 0.0395),
        (0.0268, 0.0420),
        (0.0234, 0.0415),
        (0.0222, 0.0100),
        (0.0, 0.0100),
    ]
    b.add_part("PullmanStaticTable", silver, make_lathe_geom(pod_prof, segs=24, pos=(tx_p, 0.0038, tz_p)))
    # 8 delicate sculpted vertical silver filigree ribs + beaded upper/lower silver collars
    for fi in range(8):
        fa = (fi / 8) * math.tau
        b.add_part(
            "PullmanStaticTable",
            silver,
            make_cylinder_geom(0.0018, 0.028, segs=6, bevel=0.0004, pos=(tx_p + math.cos(fa) * 0.0242, 0.0275, tz_p + math.sin(fa) * 0.0242)),
        )
    b.add_part("PullmanStaticTable", silver, make_torus_geom(0.0270, 0.0018, maj_segs=24, min_segs=6, pos=(tx_p, 0.0445, tz_p)))
    # Graceful swept Art-Deco C-scroll silver handle rotated safely inward toward front-right clear of West rival paws!
    b.add_part("PullmanStaticTable", silver, make_torus_geom(0.0142, 0.0026, maj_segs=18, min_segs=6, pos=(tx_p + 0.025, 0.029, tz_p + 0.016), rot=(math.pi * 0.5, 0.0, -0.58)))
    # Rich translucent amber Russian tea inside the crystal glass
    b.add_part("PullmanStaticTable", russian_tea, make_cylinder_geom(0.0196, 0.044, segs=18, pos=(tx_p, 0.0355, tz_p)))
    # Faceted 12-sided cut-crystal railway glass rising cleanly out of the silver filigree holder
    crystal_prof = [
        (0.0, 0.0),
        (0.0205, 0.0),
        (0.0218, 0.028),
        (0.0235, 0.062),
        (0.0242, 0.065),
        (0.0222, 0.065),
        (0.0206, 0.008),
        (0.0, 0.008),
    ]
    b.add_part("PullmanStaticTable", glass, make_lathe_geom(crystal_prof, segs=12, pos=(tx_p, 0.0105, tz_p)))

    # 5c. Storytelling Pullman Diorama Corner Props (+0 extra draw calls — merged into PullmanStaticTable, 100% Portrait-safe, 0% playfield overlap!):
    # (1) Conductor's Turned Brass Pocket Watch + Porcelain Dial + Fob Chain on right rail (+0.246, -0.198) catching the warm brass lamp!
    wx_p, wz_p = 0.246, -0.198
    watch_case_prof = [
        (0.0, 0.0),
        (0.0215, 0.0),
        (0.0245, 0.0030),
        (0.0248, 0.0068),
        (0.0228, 0.0092),
        (0.0195, 0.0092),
        (0.0192, 0.0074),
        (0.0, 0.0074),
    ]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(watch_case_prof, segs=24, pos=(wx_p, 0.0005, wz_p)))
    b.add_part("PullmanStaticTable", watch_porcelain, make_cylinder_geom(0.0190, 0.0014, segs=24, pos=(wx_p, 0.0082, wz_p)))
    # Crisp porcelain dial hour/minute hands (angled at 10:10) + center pin
    b.add_part("PullmanStaticTable", watch_hand_ink, make_rounded_box_geom(0.0014, 0.0008, 0.0115, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(wx_p - 0.0036, 0.0092, wz_p - 0.0025), rot=(0.0, 0.95, 0.0)))
    b.add_part("PullmanStaticTable", watch_hand_ink, make_rounded_box_geom(0.0011, 0.0008, 0.0155, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(wx_p + 0.0048, 0.0093, wz_p - 0.0032), rot=(0.0, -0.92, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0018, 0.0016, segs=10, pos=(wx_p, 0.0093, wz_p)))
    # Winding crown & top bow loop
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0036, 0.0065, segs=12, pos=(wx_p + 0.004, 0.0052, wz_p - 0.0265), rot=(math.pi * 0.5, 0.0, -0.16)))
    b.add_part("PullmanStaticTable", brass, make_torus_geom(0.0062, 0.0014, maj_segs=16, min_segs=6, pos=(wx_p + 0.005, 0.0052, wz_p - 0.0325), rot=(0.0, 0.16, 0.0)))
    # Graceful curved linked brass fob chain curling toward the lamp base
    fob_pts = [
        (wx_p + 0.006, 0.0024, wz_p - 0.038),
        (wx_p + 0.018, 0.0022, wz_p - 0.056),
        (wx_p + 0.004, 0.0022, wz_p - 0.072),
        (wx_p - 0.014, 0.0022, wz_p - 0.064),
    ]
    b.add_part("PullmanStaticTable", brass, make_swept_tube_geom(fob_pts, 0.0016, 0.0016, tube_segs=8, closed=False))

    # (2) Folded Vintage Orient Express Railway Ticket tucked beside the tea glass (-0.242, -0.205) — 100% visible in 390x844 Portrait left corner!
    tk_x, tk_z, tk_yaw = -0.242, -0.205, 0.36
    b.add_part("PullmanStaticTable", ticket_cream, make_rounded_box_geom(0.074, 0.0022, 0.038, corner_r=0.0022, bevel=0.0004, corner_segs=2, pos=(tk_x, 0.0015, tk_z), rot=(0.0, tk_yaw, 0.0)))
    # Slight folded top flap & embossed crimson-burgundy Wagons-Lits header band
    b.add_part("PullmanStaticTable", ticket_cream, make_rounded_box_geom(0.066, 0.0014, 0.034, corner_r=0.0018, bevel=0.0003, corner_segs=2, pos=(tk_x + 0.002, 0.0033, tk_z + 0.001), rot=(0.0, tk_yaw + 0.09, 0.025)))
    b.add_part("PullmanStaticTable", ticket_crimson, make_rounded_box_geom(0.062, 0.0008, 0.0085, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(tk_x - 0.002, 0.0042, tk_z - 0.007), rot=(0.0, tk_yaw + 0.09, 0.025)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0024, 0.0012, segs=10, pos=(tk_x + 0.024, 0.0042, tk_z + 0.003)))

    # (3) Vintage Art-Deco Wagons-Lits Navy & Gold Matchbook beside the tea coaster (-0.190, -0.302)
    mb_x, mb_z, mb_yaw = -0.190, -0.302, -0.38
    b.add_part("PullmanStaticTable", matchbook_navy, make_rounded_box_geom(0.038, 0.0068, 0.048, corner_r=0.0025, bevel=0.0006, corner_segs=2, pos=(mb_x, 0.0036, mb_z), rot=(0.0, mb_yaw, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(0.022, 0.0008, 0.014, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(mb_x, 0.0072, mb_z - 0.004), rot=(0.0, mb_yaw, 0.0)))
    b.add_part("PullmanStaticTable", ticket_crimson, make_rounded_box_geom(0.034, 0.0010, 0.0065, corner_r=0.0, bevel=0.0, corner_segs=1, pos=(mb_x + 0.006, 0.0072, mb_z + 0.015), rot=(0.0, mb_yaw, 0.0)))

    add_heirloom_diegetic_controls(
        b, walnut, paper, brass, tobacco, brass, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "pullman_express_table.glb"))


def make_rounded_box_rail_path(hx, hz, corner_r=0.044, y=0.018):
    r = min(corner_r, hx * 0.5, hz * 0.5)
    cx, cz = hx - r, hz - r
    quads = [
        (cx, cz, 0.0, math.pi * 0.5),
        (-cx, cz, math.pi * 0.5, math.pi),
        (-cx, -cz, math.pi, math.pi * 1.5),
        (cx, -cz, math.pi * 1.5, math.pi * 2.0),
    ]
    pts = []
    for qx, qz, a0, a1 in quads:
        for s in range(7):
            a = a0 + (a1 - a0) * (s / 7)
            pts.append((qx + math.cos(a) * r, y, qz + math.sin(a) * r))
    return pts


def _add_velvet_club_chair(
    b: GlbSceneBuilder,
    node_name,
    sx,
    sz,
    ry,
    walnut_frame,
    walnut_shade,
    emerald_leather,
    brass_sabot,
    node_origin=None,
    leg_segs=10,
):
    """Heavy 1920s Art-Deco sculpted walnut & deep-emerald leather club chair grounded solidly to FLOOR_Y = -0.74m (1 draw call on MasterWoodPBR)."""
    orig = (sx, 0.0, sz) if node_origin is None else node_origin
    ca, sa = math.cos(ry), math.sin(ry)

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Plush deep-emerald Art-Deco club leather seat cushion (top strictly flush at Y = -0.325m matching full-seated V3 cast!)
    wx, wz = to_world(0.0, 0.015)
    b.add_part(
        node_name,
        emerald_leather,
        make_rounded_box_geom(0.445, 0.052, 0.33, corner_r=0.036, bevel=0.013, corner_segs=2, bevel_segs=1, pos=(wx, -0.351, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )
    # Sculpted walnut Art-Deco seat apron collar
    b.add_part(
        node_name,
        walnut_shade,
        make_rounded_box_geom(0.458, 0.044, 0.342, corner_r=0.030, bevel=0.006, corner_segs=2, bevel_segs=1, pos=(wx, -0.384, wz), rot=(0.0, ry, 0.0)),
        node_origin=orig,
    )

    # 2. Four dead-vertical fluted Art-Deco walnut legs grounded solidly at FLOOR_Y = -0.74m + gilded-brass ankle sabots
    for lx_c in (-0.175, 0.175):
        for lz_c in (-0.125, 0.135):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                walnut_frame,
                make_turned_leg_geom(-0.37, FLOOR_Y + 0.044, r_top=0.024, r_ankle=0.016, segs=leg_segs, pos_xz=(wx_l, wz_l)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                brass_sabot,
                make_cylinder_geom(0.018, 0.046, segs=leg_segs, bevel=0.002, pos=(wx_l, FLOOR_Y + 0.023, wz_l)),
                node_origin=orig,
            )

    # 3. Clean Art-Deco walnut H-stretchers locking all 4 legs solid (Y = -0.585m)
    for side_x in (-0.175, 0.175):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(node_name, walnut_shade, make_simple_box_geom(0.024, 0.026, 0.265, pos=(wx, -0.585, wz), rot=(0.0, ry, 0.0)), node_origin=orig)
    wx_st, wz_st = to_world(0.0, -0.125)
    b.add_part(node_name, walnut_shade, make_simple_box_geom(0.35, 0.026, 0.024, pos=(wx_st, -0.585, wz_st), rot=(0.0, ry, 0.0)), node_origin=orig)

    # 4. Sculpted Curved Art-Deco Open-Frame Jazz Club Backrest (ZERO flat rectangular slab!)
    #    Curved walnut side stiles with gilded brass cap finials + stepped Art-Deco scalloped crest + open-flanked oval emerald leather medallion!
    for sx_s in (-0.208, 0.208):
        wx_s, wz_s = to_world(sx_s, -0.134)
        b.add_part(
            node_name,
            walnut_frame,
            make_rounded_box_geom(0.044, 0.520, 0.046, corner_r=0.018, bevel=0.007, corner_segs=2, bevel_segs=1, pos=(wx_s, -0.048, wz_s), rot=(-0.036, ry, 0.0)),
            node_origin=orig,
        )
        # Sculpted curved club side-wing bolster curving gently inward
        wx_w, wz_w = to_world(sx_s * 0.96, -0.095)
        b.add_part(
            node_name,
            walnut_shade,
            make_rounded_box_geom(0.034, 0.240, 0.072, corner_r=0.014, bevel=0.005, corner_segs=2, bevel_segs=1, pos=(wx_w, -0.185, wz_w), rot=(-0.036, ry, 0.0)),
            node_origin=orig,
        )
        wx_fn, wz_fn = to_world(sx_s, -0.140)
        b.add_part(
            node_name,
            brass_sabot,
            make_cylinder_geom(0.018, 0.034, segs=10, bevel=0.005, pos=(wx_fn, 0.226, wz_fn), rot=(-0.036, ry, 0.0)),
            node_origin=orig,
        )
    # Stepped Art-Deco arched walnut crest crown + gilded sunburst brass fillet + lower stretcher rail
    wx_t, wz_t = to_world(0.0, -0.140)
    b.add_part(
        node_name,
        walnut_frame,
        make_rounded_box_geom(0.436, 0.068, 0.048, corner_r=0.032, bevel=0.008, corner_segs=2, bevel_segs=1, pos=(wx_t, 0.194, wz_t), rot=(-0.036, ry, 0.0)),
        node_origin=orig,
    )
    wx_t2, wz_t2 = to_world(0.0, -0.143)
    b.add_part(
        node_name,
        walnut_frame,
        make_rounded_box_geom(0.265, 0.042, 0.046, corner_r=0.020, bevel=0.007, corner_segs=2, bevel_segs=1, pos=(wx_t2, 0.238, wz_t2), rot=(-0.036, ry, 0.0)),
        node_origin=orig,
    )
    wx_b, wz_b = to_world(0.0, -0.147)
    b.add_part(
        node_name,
        brass_sabot,
        make_rounded_box_geom(0.195, 0.018, 0.052, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_b, 0.260, wz_b), rot=(-0.036, ry, 0.0)),
        node_origin=orig,
    )
    wx_lr, wz_lr = to_world(0.0, -0.132)
    b.add_part(
        node_name,
        walnut_shade,
        make_rounded_box_geom(0.415, 0.042, 0.040, corner_r=0.010, bevel=0.004, corner_segs=1, bevel_segs=1, pos=(wx_lr, -0.222, wz_lr), rot=(-0.036, ry, 0.0)),
        node_origin=orig,
    )
    # Sculpted rounded oval emerald-leather tufted medallion cushion + twin vertical Art-Deco fluted walnut ribs (open airy silhouette!)
    wx_p, wz_p = to_world(0.0, -0.123)
    b.add_part(
        node_name,
        emerald_leather,
        make_rounded_box_geom(0.236, 0.352, 0.052, corner_r=0.072, bevel=0.015, corner_segs=3, bevel_segs=1, pos=(wx_p, -0.018, wz_p), rot=(-0.036, ry, 0.0)),
        node_origin=orig,
    )
    for sx_splat in (-0.150, 0.150):
        wx_sp, wz_sp = to_world(sx_splat, -0.135)
        b.add_part(
            node_name,
            brass_sabot,
            make_rounded_box_geom(0.015, 0.365, 0.018, corner_r=0.005, bevel=0.002, corner_segs=1, bevel_segs=1, pos=(wx_sp, -0.018, wz_sp), rot=(-0.036, ry, 0.0)),
            node_origin=orig,
        )


# =============================================================================
# WORLD 6: MIDNIGHT JAZZ & VELVET PARLOR (velvet_club_table.glb) — ONLY 1/6 FELT!
# Continuous 72-Seg Regency Kidney (0.92m x 0.74m) British Racing-Emerald Wool Baize (>= 11.5:1 Contrast!) + Continuous Tufted Saddle-Leather Bolster + Twin Pedestals & Art-Deco Club Chairs to Y = -0.74
# Compacted strictly to 4 VelvetClubStaticTable prims + 1-draw chairs + modular 6-Max leaves & wing chairs!
# ZERO stamped casino brass betting-box grid lines!
# =============================================================================
def build_velvet_club():
    b = GlbSceneBuilder()
    # MasterPlayfieldPBR (channel 2): British racing-emerald wool baize (>= 11.5:1 WCAG contrast vs cream cards!)
    baize = b.mat("BritishEmeraldWoolBaize", (0.056, 0.215, 0.140), roughness=0.94, force_channel=2)
    # MasterWoodPBR (channel 0): Regency mahogany chassis, twin pedestals, tufted saddle-leather bolster, walnut bell dish, warm beeswax votive pillar
    walnut = b.mat("ClubOiledWalnut", (0.185, 0.100, 0.058), roughness=0.48, force_channel=0)
    walnut_dark = b.mat("ClubWalnutShade", (0.125, 0.068, 0.040), roughness=0.58, force_channel=0)
    tufted = b.mat("TuftedEspressoLeather", (0.185, 0.102, 0.068), roughness=0.62, force_channel=0)
    votive_wax = b.mat("VotiveBeeswax", (0.95, 0.82, 0.52), roughness=0.40, force_channel=0)
    napkin_ivory = b.mat("CocktailLinenNapkin", (0.90, 0.85, 0.74), roughness=0.86, force_channel=0)
    # MasterMetallicPBR (channel 1): antique-brass bolster tacks, tripod castors, candle dish & cocktail coaster
    brass = b.mat("FounderBrass", (0.78, 0.59, 0.25), roughness=0.25, metallic=0.90, force_channel=1)
    # MasterGlassPBR (channel 6, forceSinglePass=True): faceted crystal votive candle-lamp, cut-crystal tumbler & amber bourbon
    glass = b.mat("CrystalVotiveGlass", (0.88, 0.91, 0.90), roughness=0.05, force_channel=6)
    bourbon_amber = b.mat("AmberBourbonMeniscus", (0.72, 0.34, 0.06), roughness=0.06, force_channel=6)

    # Chair materials folded cleanly onto MasterWoodPBR (force_channel=0) -> strictly 1 draw call per chair!
    chair_emerald = b.mat("ClubEmeraldLeatherChair", (0.062, 0.210, 0.150), roughness=0.60, force_channel=0)
    chair_brass = b.mat("ClubChairGiltBrass", (0.58, 0.44, 0.20), roughness=0.38, force_channel=0)

    # Diegetic control materials (preserved for TableStageGrounding.test.ts compatibility)
    paper = b.mat("ClubLedgerPaper", (0.95, 0.91, 0.83), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)

    # 1. Continuous 72-seg mathematical Regency Kidney Mahogany Chassis (0.92m x 0.74m, rx=0.46, rz=0.37) + Emerald Wool Baize Playfield!
    #    ZERO stamped casino gold betting-box grid lines!
    outer_ring = make_kidney_ring_xz(segs=72, rx=0.46, rz=0.37, ear_forward=0.042, waist_indent=0.026, inset=0.0, power=0.72)
    apron_ring = make_kidney_ring_xz(segs=56, rx=0.425, rz=0.335, ear_forward=0.036, waist_indent=0.022, inset=0.0, power=0.72)
    baize_ring = make_kidney_ring_xz(segs=72, rx=0.420, rz=0.338, ear_forward=0.036, waist_indent=0.022, inset=0.0, power=0.72)

    b.add_part("VelvetClubStaticTable", walnut, make_lofted_ring_solid(outer_ring, 0.044, bevel=0.011, bevel_segs=2, sx_uv=0.92, sz_uv=0.74, pos=(0.0, -0.025, 0.0)))
    b.add_part("VelvetClubStaticTable", walnut_dark, make_lofted_ring_solid(apron_ring, 0.062, bevel=0.005, bevel_segs=1, sx_uv=0.85, sz_uv=0.67, pos=(0.0, -0.072, 0.0)))
    b.add_part("VelvetClubStaticTable", baize, make_lofted_ring_solid(baize_ring, 0.008, bevel=0.002, bevel_segs=1, sx_uv=0.84, sz_uv=0.68, pos=(0.0, -0.0040, 0.0)))

    # 1B. Modular 6-Max Seamless Curved Oval Regency Extension (TableLeaf_6Max: ZERO protruding flat brown planks!)
    #     Smooth curved emerald-baize oval extension ring tucked cleanly under/around the Regency silhouette!
    oval_6max_ring = make_kidney_ring_xz(segs=72, rx=0.525, rz=0.382, ear_forward=0.036, waist_indent=0.018, inset=0.0, power=0.72)
    b.add_part(
        "TableLeaf_6Max",
        walnut_dark,
        make_lofted_ring_solid(oval_6max_ring, 0.038, bevel=0.010, bevel_segs=2, sx_uv=1.05, sz_uv=0.76, pos=(0.0, -0.030, 0.0)),
    )

    # 2. Plump Continuous 60-point Swept Tufted Saddle-Leather Padded Bolster Rail + Gleaming Inner Antique-Brass Piping Ring!
    bolster_pts = []
    piping_pts = []
    bolster_samples = 60
    for k in range(bolster_samples):
        t = k / (bolster_samples - 1)
        th = math.pi * (0.86 + t * 1.28)
        bx_p, bz_p = sample_kidney_point(th, rx=0.442, rz=0.352, ear_forward=0.038, waist_indent=0.024, power=0.72)
        bolster_pts.append((bx_p, 0.014, bz_p))
        px_i, pz_i = sample_kidney_point(th, rx=0.415, rz=0.330, ear_forward=0.035, waist_indent=0.022, power=0.72)
        piping_pts.append((px_i, 0.0042, pz_i))
    b.add_part("VelvetClubStaticTable", tufted, make_swept_tube_geom(bolster_pts, radius_x=0.032, radius_y=0.020, tube_segs=14, closed=False))
    b.add_part("VelvetClubStaticTable", brass, make_swept_tube_geom(piping_pts, radius_x=0.0046, radius_y=0.0036, tube_segs=8, closed=False))

    # 21 Bold Domed Antique-Brass Upholstery Tacks along outer rim of the plush continuous leather bolster
    for k in range(21):
        t = 0.03 + (k / 20.0) * 0.94
        th = math.pi * (0.86 + t * 1.28)
        tx_p, tz_p = sample_kidney_point(th, rx=0.456, rz=0.365, ear_forward=0.040, waist_indent=0.025, power=0.72)
        b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.0056, 0.0055, segs=10, bevel=0.0018, pos=(tx_p, 0.025, tz_p)))

    # 3. Twin Turned Regency Mahogany Baluster Pedestals + Stretcher + Splayed Tripod Legs w/ Brass Castors reaching FLOOR_Y = -0.74m!
    club_ped_prof = [
        (0.0, 0.10),
        (0.072, 0.10),
        (0.062, 0.18),
        (0.088, 0.28),
        (0.056, 0.44),
        (0.075, 0.54),
        (0.102, 0.65),
        (0.0, 0.65),
    ]
    for px_c in (-0.24, 0.24):
        b.add_part("VelvetClubStaticTable", walnut, make_lathe_geom(club_ped_prof, segs=26, pos=(px_c, FLOOR_Y, -0.01)))
        for leg_k in range(3):
            la = leg_k * (math.tau / 3.0) + (0.0 if px_c < 0 else math.pi)
            lx = px_c + math.cos(la) * 0.145
            lz = -0.01 + math.sin(la) * 0.145
            b.add_part(
                "VelvetClubStaticTable",
                walnut,
                make_rounded_box_geom(0.046, 0.064, 0.20, corner_r=0.014, bevel=0.005, corner_segs=2, bevel_segs=1, pos=(lx, FLOOR_Y + 0.050, lz), rot=(0.24, -la + math.pi * 0.5, 0)),
            )
            cx_f = px_c + math.cos(la) * 0.215
            cz_f = -0.01 + math.sin(la) * 0.215
            b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.020, 0.022, segs=16, pos=(cx_f, FLOOR_Y + 0.011, cz_f)))
    b.add_part("VelvetClubStaticTable", walnut, make_cylinder_geom(0.022, 0.48, segs=18, pos=(0.0, FLOOR_Y + 0.20, -0.01), rot=(0, 0, math.pi * 0.5)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.028, 0.007, maj_segs=20, min_segs=8, pos=(0.0, FLOOR_Y + 0.20, -0.01), rot=(0, 0, math.pi * 0.5)))

    # 4. Three Heavy Art-Deco Sculpted Walnut & Deep-Emerald Leather Club Chairs aligned 1:1 to Full-Seated V3 Cast!
    for seat_name, sx, sz, ry in LIVING_V3_CHAIRS:
        _add_velvet_club_chair(b, seat_name, sx, sz, ry, walnut, walnut_dark, chair_emerald, chair_brass)

    # 4B. Four Modular 6-Max Art-Deco Club Wing Chairs merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m!
    for sx, sz, ry in LIVING_6MAX_WINGS:
        _add_velvet_club_chair(b, "SeatBack_6MaxWings", sx, sz, ry, walnut, walnut_dark, chair_emerald, chair_brass, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # 5. Portrait-Safe 1920s Midnight Jazz Salon Corner Diorama Props (±0.266, -0.260 — 100% visible inside 390x844 Portrait AND >= 40mm clear of 6-Max (±0.205, -0.220)!)
    # 5a. Right corner (+0.266, -0.260): Art-Deco Faceted Crystal Candle-Lamp on stepped antique-brass saucer + glowing beeswax pillar (synced to live flame!)
    vx_c, vz_c = 0.266, -0.260
    lamp_dish = [(0.0, 0.0), (0.038, 0.0), (0.040, 0.005), (0.032, 0.011), (0.028, 0.014), (0.0, 0.014)]
    b.add_part("VelvetClubStaticTable", brass, make_lathe_geom(lamp_dish, segs=24, pos=(vx_c, 0.0005, vz_c)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.035, 0.0018, maj_segs=24, min_segs=6, pos=(vx_c, 0.006, vz_c)))
    b.add_part("VelvetClubStaticTable", votive_wax, make_cylinder_geom(0.017, 0.040, segs=18, bevel=0.002, pos=(vx_c, 0.034, vz_c)))
    votive_prof = [(0.0, 0.0), (0.025, 0.0), (0.031, 0.026), (0.029, 0.056), (0.026, 0.060), (0.023, 0.060), (0.021, 0.008), (0.0, 0.008)]
    b.add_part("VelvetClubStaticTable", glass, make_lathe_geom(votive_prof, segs=12, pos=(vx_c, 0.014, vz_c)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.028, 0.0016, maj_segs=24, min_segs=6, pos=(vx_c, 0.074, vz_c)))

    # 5b. Left corner (-0.266, -0.260): Cut-Crystal Rocks Tumbler w/ Amber Bourbon on Hammered Brass Coaster + Folded Cream Linen Cocktail Napkin (>= 50mm clear of 6-Max west_far!)
    bx_c, bz_c = -0.266, -0.260
    b.add_part("VelvetClubStaticTable", napkin_ivory, make_rounded_box_geom(0.082, 0.0028, 0.078, corner_r=0.005, bevel=0.0008, corner_segs=2, pos=(bx_c - 0.004, 0.0015, bz_c - 0.004), rot=(0.0, 0.24, 0.0)))
    b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.037, 0.0042, segs=24, bevel=0.0012, pos=(bx_c, 0.0045, bz_c)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.0345, 0.0016, maj_segs=24, min_segs=6, pos=(bx_c, 0.0072, bz_c)))
    tumbler_prof = [(0.0, 0.0), (0.024, 0.0), (0.0275, 0.048), (0.0285, 0.054), (0.0255, 0.054), (0.0225, 0.011), (0.0, 0.011)]
    b.add_part("VelvetClubStaticTable", glass, make_lathe_geom(tumbler_prof, segs=12, pos=(bx_c, 0.0068, bz_c)))
    b.add_part("VelvetClubStaticTable", bourbon_amber, make_cylinder_geom(0.0228, 0.024, segs=18, pos=(bx_c, 0.028, bz_c)))
    # Sculpted crystal ice cube resting slightly canted inside the amber rocks glass
    b.add_part("VelvetClubStaticTable", glass, make_rounded_box_geom(0.016, 0.015, 0.016, corner_r=0.003, bevel=0.0018, corner_segs=1, pos=(bx_c + 0.004, 0.034, bz_c - 0.003), rot=(0.18, 0.55, -0.14)))

    add_heirloom_diegetic_controls(
        b, chair_emerald, paper, brass, walnut, brass, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "velvet_club_table.glb"))


if __name__ == "__main__":
    import sys
    targets = set(sys.argv[1:]) if len(sys.argv) > 1 else {"kitchen", "aquarium", "conservatory", "pullman", "velvet"}
    if "kitchen" in targets:
        build_kitchen_morning()
    if "aquarium" in targets:
        build_aquarium_slate()
    if "conservatory" in targets:
        build_conservatory_hearth()
    if "pullman" in targets:
        build_pullman_express()
    if "velvet" in targets:
        build_velvet_club()
    print(f"BUILT WORLD TABLE GLBS: {sorted(targets)}")
