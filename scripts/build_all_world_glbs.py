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
    ("SeatBack_Center", 0.0, -0.60, 0.0),
    ("SeatBack_Left", -0.66, -0.02, math.pi * 0.5),
    ("SeatBack_Right", 0.66, -0.02, -math.pi * 0.5),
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


# =============================================================================
# WORLD 2: GRANDMA'S MORNING KITCHEN (kitchen_morning_table.glb)
# Roasted Honey-Walnut Farmhouse Table (0.90m x 0.72m) + Deep Heritage Herb-Sage Woven Linen Runner (>= 9.4:1 Card Contrast!)
# =============================================================================
def build_kitchen_morning():
    b = GlbSceneBuilder()
    # Warm roasted honey-walnut farmhouse timber + deep heritage herb-sage woven linen so cream cards pop effortlessly!
    pine = b.mat("RoastedHoneyPine", (0.29, 0.175, 0.098), roughness=0.66)
    pine_dark = b.mat("PineApron", (0.22, 0.13, 0.072), roughness=0.72)
    linen = b.mat("DeepHerbSageLinen", (0.145, 0.225, 0.185), roughness=0.92)
    linen_hem = b.mat("LinenDoubleHem", (0.19, 0.27, 0.22), roughness=0.90)
    ceramic = b.mat("CreamStoneware", (0.90, 0.86, 0.78), roughness=0.24)
    coffee = b.mat("MorningCoffee", (0.09, 0.04, 0.018), roughness=0.12)
    jute = b.mat("BraidedJuteCoaster", (0.48, 0.35, 0.20), roughness=0.92)
    brass = b.mat("KitchenBrass", (0.76, 0.58, 0.24), roughness=0.28, metallic=0.88)
    brass_inlay = b.mat("BrassTrim", (0.76, 0.58, 0.24), roughness=0.28, metallic=0.88)
    paper = b.mat("StenoPaper", (0.96, 0.93, 0.86), roughness=0.86)
    pencil_y = b.mat("CedarPencil", (0.78, 0.54, 0.16), roughness=0.48)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LoupeCrystal", (0.80, 0.89, 0.92), roughness=0.08)

    # Smooth rounded-corner chamfered farmhouse tabletop (0.90m x 0.72m, top at Y = -0.0025 under linen!)
    b.add_part("KitchenStaticTable", pine, make_rounded_box_geom(0.90, 0.044, 0.72, corner_r=0.032, bevel=0.010, corner_segs=8, pos=(0.0, -0.0245, 0.0)))
    b.add_part("KitchenStaticTable", pine_dark, make_rounded_box_geom(0.76, 0.072, 0.58, corner_r=0.020, bevel=0.005, pos=(0.0, -0.080, 0.0)))

    # 4 Sculpted 32-seg Turned Baluster Farmhouse Legs reaching exact FLOOR_Y = -0.74m!
    for lx in (-0.34, 0.34):
        for lz in (-0.25, 0.25):
            b.add_part("KitchenStaticTable", pine_dark, make_turned_leg_geom(-0.06, FLOOR_Y, r_top=0.036, r_ankle=0.021, segs=32, pos_xz=(lx, lz)))

    # Deep Heritage Herb-Sage Woven Linen Runner (0.78m x 0.725m -> top strictly at Y = 0.000m!)
    b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(0.78, 0.004, 0.725, corner_r=0.012, bevel=0.0014, pos=(0.0, -0.0020, 0.0)))
    for hx in (-0.376, 0.376):
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(0.014, 0.0046, 0.72, corner_r=0.004, bevel=0.001, pos=(hx, -0.0020, 0.0)))
    # Softly draped cloth waterfall overhangs over front & back farmhouse bullnose edges
    for sz in (-0.364, 0.364):
        b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(0.78, 0.075, 0.010, corner_r=0.010, bevel=0.003, pos=(0.0, -0.040, sz)))
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(0.77, 0.010, 0.011, corner_r=0.004, bevel=0.002, pos=(0.0, -0.076, sz)))

    # Physical satin-brass bay dividers (Center Well + 4 Bays)
    add_rectangular_inlay_dividers(b, brass_inlay, half_w=0.372, half_d=0.292)

    # 3 Windsor Spindle-Back Farmhouse Dining Chairs in true compass positions grounded to FLOOR_Y = -0.74m!
    for seat_name, sx, sz, ry in COMPASS_CHAIRS:
        orig = (sx, 0.0, sz)
        saddle_pos = place_compass_chair_origin_and_world((0.0, -0.32, 0.04), sx, sz, ry)
        crest_pos = place_compass_chair_origin_and_world((0.0, 0.27, -0.105), sx, sz, ry)
        b.add_part(seat_name, pine_dark, make_rounded_box_geom(0.39, 0.032, 0.36, corner_r=0.032, bevel=0.008, pos=saddle_pos, rot=(0, ry, 0)), node_origin=orig)
        b.add_part(seat_name, pine, make_rounded_box_geom(0.41, 0.052, 0.026, corner_r=0.016, bevel=0.007, pos=crest_pos, rot=(-0.09, ry, 0)), node_origin=orig)
        for sp_i in range(-2, 3):
            sp_pos = place_compass_chair_origin_and_world((sp_i * 0.070, -0.03, -0.078), sx, sz, ry)
            b.add_part(seat_name, pine_dark, make_cylinder_geom(0.0095, 0.56, segs=18, pos=sp_pos, rot=(-0.09, ry, 0)), node_origin=orig)
        for lx_c in (-0.145, 0.145):
            for lz_c in (-0.13, 0.13):
                leg_w = place_compass_chair_origin_and_world((lx_c, 0.0, 0.04 + lz_c), sx, sz, ry)
                b.add_part(
                    seat_name,
                    pine_dark,
                    make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.020, r_ankle=0.012, segs=20, pos_xz=(leg_w[0], leg_w[2])),
                    node_origin=orig,
                )

    # Relocated & Scaled Outer Corner Rim Props (|x| in [0.32..0.39], |z| in [0.22..0.28])
    # 1. Far-right corner (+0.37, -0.26): compact stoneware coffee mug on braided jute coaster + creamer (+0.32, -0.29)
    b.add_part("KitchenStaticTable", jute, make_cylinder_geom(0.042, 0.004, segs=32, pos=(0.37, 0.002, -0.26)))
    mug_prof = [(0.0, 0.0), (0.029, 0.0), (0.032, 0.009), (0.033, 0.060), (0.030, 0.064), (0.027, 0.054), (0.0, 0.054)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(mug_prof, segs=36, pos=(0.37, 0.004, -0.26)))
    b.add_part("KitchenStaticTable", coffee, make_cylinder_geom(0.027, 0.0025, segs=28, pos=(0.37, 0.058, -0.26)))
    b.add_part("KitchenStaticTable", ceramic, make_torus_geom(0.018, 0.004, maj_segs=24, min_segs=10, pos=(0.402, 0.034, -0.26), rot=(math.pi * 0.5, 0, 0)))

    creamer_prof = [(0.0, 0.0), (0.021, 0.0), (0.027, 0.016), (0.022, 0.036), (0.025, 0.048), (0.021, 0.048), (0.0, 0.040)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(creamer_prof, segs=32, pos=(0.32, 0.0, -0.30)))

    # 2. Far-left corner (-0.36, -0.26): Lathed lidded stoneware honey/sugar pot with brass acorn finial
    jar_prof = [(0.0, 0.0), (0.028, 0.0), (0.036, 0.020), (0.033, 0.044), (0.027, 0.050), (0.031, 0.054), (0.009, 0.062), (0.0, 0.064)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(jar_prof, segs=36, pos=(-0.36, 0.0, -0.26)))
    b.add_part("KitchenStaticTable", brass, make_cylinder_geom(0.006, 0.011, segs=20, bevel=0.002, pos=(-0.36, 0.066, -0.26)))

    add_heirloom_diegetic_controls(
        b, pine_dark, paper, brass, linen_hem, pencil_y, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "kitchen_morning_table.glb"))


# =============================================================================
# WORLD 3: ABYSSAL AQUARIUM GALLERY (aquarium_slate_table.glb)
# 72-Seg 0.90m Circular Honed Pelagic Charcoal-Slate Slab (>= 11.6:1 Contrast!) + Stepped Verdigris-Bronze Pedestal to Y = -0.74
# =============================================================================
def build_aquarium_slate():
    b = GlbSceneBuilder()
    slate = b.mat("HonedCharcoalSlate", (0.11, 0.155, 0.185), roughness=0.78)
    verdigris = b.mat("VerdigrisBronze", (0.20, 0.39, 0.36), roughness=0.36, metallic=0.80)
    bronze = b.mat("RubbedAntiqueBronze", (0.56, 0.40, 0.21), roughness=0.26, metallic=0.88)
    brass_inlay = b.mat("BrassTrim", (0.58, 0.44, 0.23), roughness=0.28, metallic=0.88)
    cognac = b.mat("CognacClubLeather", (0.38, 0.19, 0.095), roughness=0.58)
    walnut_leg = b.mat("DarkGalleryWalnut", (0.16, 0.10, 0.065), roughness=0.52)
    amber_tea = b.mat("AmberIcedTea", (0.56, 0.28, 0.07), roughness=0.14)
    paper = b.mat("MarineJournalPaper", (0.94, 0.91, 0.84), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.85, 0.79, 0.67), roughness=0.82)
    glass = b.mat("CrystalGlass", (0.78, 0.90, 0.94), roughness=0.06)

    # 72-seg 0.90m diameter circular honed slate playfield (r_playfield=0.40m, r_outer=0.45m) + Art Deco verdigris-bronze bezel!
    b.add_part("AquariumStaticTable", slate, make_cylinder_geom(0.40, 0.044, segs=72, bevel=0.005, pos=(0.0, -0.022, 0.0)))
    b.add_part("AquariumStaticTable", verdigris, make_torus_geom(0.422, 0.028, maj_segs=72, min_segs=20, pos=(0.0, -0.009, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.396, 0.005, maj_segs=72, min_segs=12, pos=(0.0, 0.0012, 0.0)))
    for i in range(24):
        ang = (i / 24) * math.tau
        b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.005, 0.005, segs=16, bevel=0.0015, pos=(math.cos(ang) * 0.422, 0.019, math.sin(ang) * 0.422)))

    # Circular inlaid verdigris-brass ring (r=0.205m) + 4 radial ribs (±45°, ±135°)
    add_circular_inlay_dividers(b, brass_inlay, inner_r=0.205, outer_r=0.392, segs=48)

    # Stepped Art Deco Fluted Bronze & Slate Central Pedestal reaching exact FLOOR_Y = -0.74m!
    aqua_ped_prof = [
        (0.0, 0.0),
        (0.28, 0.0),
        (0.27, 0.035),
        (0.22, 0.065),
        (0.20, 0.10),
        (0.15, 0.16),
        (0.14, 0.56),
        (0.19, 0.64),
        (0.25, 0.695),
        (0.0, 0.695),
    ]
    b.add_part("AquariumStaticTable", verdigris, make_lathe_geom(aqua_ped_prof, segs=56, pos=(0.0, FLOOR_Y, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.22, 0.010, maj_segs=56, min_segs=12, pos=(0.0, FLOOR_Y + 0.065, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.15, 0.008, maj_segs=48, min_segs=12, pos=(0.0, FLOOR_Y + 0.16, 0.0)))

    # 3 Radial Cognac-Leather Art Deco Lounge Armchairs in true compass positions grounded to FLOOR_Y = -0.74m!
    for seat_name, sx, sz, ry in COMPASS_CHAIRS:
        orig = (sx, 0.0, sz)
        back_pos = place_compass_chair_origin_and_world((0.0, 0.07, -0.09), sx, sz, ry)
        cs_pos = place_compass_chair_origin_and_world((0.0, -0.30, 0.04), sx, sz, ry)
        b.add_part(seat_name, cognac, make_rounded_box_geom(0.42, 0.35, 0.076, corner_r=0.036, bevel=0.016, pos=back_pos, rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, cognac, make_rounded_box_geom(0.42, 0.075, 0.36, corner_r=0.032, bevel=0.014, pos=cs_pos, rot=(0, ry, 0)), node_origin=orig)
        for side in (-0.185, 0.185):
            arm_pos = place_compass_chair_origin_and_world((side, -0.15, 0.04), sx, sz, ry)
            b.add_part(seat_name, cognac, make_rounded_box_geom(0.068, 0.20, 0.30, corner_r=0.020, bevel=0.012, pos=arm_pos, rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.155, 0.155):
            for dz_l in (-0.135, 0.135):
                leg_w = place_compass_chair_origin_and_world((dx_l, 0.0, 0.04 + dz_l), sx, sz, ry)
                b.add_part(seat_name, walnut_leg, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.020, r_ankle=0.013, segs=20, pos_xz=(leg_w[0], leg_w[2])), node_origin=orig)

    # Relocated & Scaled Diagonal Bezel Alcove Props (|x|, |z| ≈ 0.27..0.30)
    # 1. Far-left bezel (-0.28, -0.28): antique-brass Nautilus marine chronometer
    chrono_prof = [(0.0, 0.0), (0.036, 0.0), (0.039, 0.006), (0.036, 0.018), (0.031, 0.023), (0.0, 0.023)]
    b.add_part("AquariumStaticTable", walnut_leg, make_lathe_geom(chrono_prof, segs=40, pos=(-0.28, 0.0, -0.28)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.031, 0.0035, maj_segs=40, min_segs=12, pos=(-0.28, 0.023, -0.28)))
    b.add_part("AquariumStaticTable", glass, make_cylinder_geom(0.028, 0.003, segs=36, pos=(-0.28, 0.025, -0.28)))

    # 2. Far-right bezel (+0.28, -0.28): cut-crystal tumbler on bronze-slate coaster
    b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.038, 0.004, segs=36, pos=(0.28, 0.002, -0.28)))
    tumbler_prof = [(0.0, 0.0), (0.025, 0.0), (0.029, 0.058), (0.030, 0.062), (0.027, 0.062), (0.024, 0.009), (0.0, 0.009)]
    b.add_part("AquariumStaticTable", glass, make_lathe_geom(tumbler_prof, segs=36, pos=(0.28, 0.004, -0.28)))
    b.add_part("AquariumStaticTable", amber_tea, make_cylinder_geom(0.024, 0.032, segs=32, pos=(0.28, 0.027, -0.28)))

    add_heirloom_diegetic_controls(
        b, cognac, paper, bronze, verdigris, bronze, chamois, glass,
        pad_pos=(-0.30, 0.24), eraser_pos=(-0.35, 0.15), loupe_pos=(0.31, 0.23),
        coin_pos=(0.31, -0.23), pebble_pos=(-0.175, -0.115),
    )
    b.save_glb(os.path.join(OUT_DIR, "aquarium_slate_table.glb"))


# =============================================================================
# WORLD 4: SUNLIT GLASS CONSERVATORY (conservatory_hearth_table.glb)
# Beveled 8-Faceted 0.92m Octagonal Deep Claret Burled-Mahogany (>= 11.9:1 Contrast!) & Emperador Stone Table + Regency Base to Y = -0.74
# =============================================================================
def build_conservatory_hearth():
    b = GlbSceneBuilder()
    mahogany = b.mat("SatinBurledMahogany", (0.21, 0.095, 0.062), roughness=0.64)
    limestone = b.mat("HonedEmperadorStoneRim", (0.16, 0.125, 0.105), roughness=0.58)
    brass = b.mat("ConservatoryBrass", (0.78, 0.59, 0.25), roughness=0.25, metallic=0.90)
    brass_inlay = b.mat("BrassTrim", (0.78, 0.59, 0.25), roughness=0.25, metallic=0.90)
    porcelain = b.mat("BoneChina", (0.94, 0.92, 0.88), roughness=0.16)
    tea = b.mat("EarlGreyTea", (0.16, 0.07, 0.03), roughness=0.12)
    candle = b.mat("WarmBeeswax", (0.95, 0.83, 0.54), roughness=0.42)
    chesterfield = b.mat("ChesterfieldLeather", (0.29, 0.14, 0.095), roughness=0.56)
    paper = b.mat("BotanicalFolioPaper", (0.95, 0.92, 0.84), roughness=0.84)
    fountain_pen = b.mat("TortoiseFountainPen", (0.34, 0.19, 0.09), roughness=0.28)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LanternGlass", (0.82, 0.91, 0.93), roughness=0.06)

    # Beveled 8-sided Octagonal Stone Perimeter Slab (0.92m dia, r_outer=0.46) + Flush Brass Octagonal Fillet + Deep Burled-Mahogany Inner Playfield (top strictly at Y = 0.000m)!
    b.add_part("ConservatoryStaticTable", limestone, make_beveled_ngon_geom(8, 0.46, 0.044, corner_r=0.016, bevel=0.007, pos=(0.0, -0.024, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.418, 0.006, corner_r=0.012, bevel=0.0015, pos=(0.0, -0.0032, 0.0)))
    b.add_part("ConservatoryStaticTable", mahogany, make_beveled_ngon_geom(8, 0.410, 0.008, corner_r=0.012, bevel=0.002, pos=(0.0, -0.0040, 0.0)))

    # Octagonal inlaid brass well (r=0.21m) + 4 diagonal brass ribs
    add_octagonal_inlay_dividers(b, brass_inlay, inner_r=0.210, outer_r=0.365)

    # Octagonal Mahogany Column + Brass Collar + 4 Regency Sabre Legs w/ Brass Lion-Paw Feet reaching FLOOR_Y = -0.74m!
    b.add_part("ConservatoryStaticTable", mahogany, make_beveled_ngon_geom(8, 0.14, 0.58, corner_r=0.010, bevel=0.005, pos=(0.0, -0.33, 0.0)))
    b.add_part("ConservatoryStaticTable", limestone, make_beveled_ngon_geom(8, 0.21, 0.056, corner_r=0.012, bevel=0.005, pos=(0.0, FLOOR_Y + 0.028, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.16, 0.026, corner_r=0.010, bevel=0.004, pos=(0.0, -0.60, 0.0)))
    for leg_i in range(4):
        la = leg_i * (math.pi * 0.5) + math.pi * 0.25
        lx, lz = math.cos(la) * 0.23, math.sin(la) * 0.23
        b.add_part(
            "ConservatoryStaticTable",
            mahogany,
            make_rounded_box_geom(0.056, 0.072, 0.26, corner_r=0.015, bevel=0.006, pos=(lx, FLOOR_Y + 0.052, lz), rot=(0.18, -la + math.pi * 0.5, 0)),
        )
        px_f, pz_f = math.cos(la) * 0.33, math.sin(la) * 0.33
        b.add_part("ConservatoryStaticTable", brass, make_cylinder_geom(0.026, 0.022, segs=24, pos=(px_f, FLOOR_Y + 0.011, pz_f)))

    # 3 Carved Mahogany & Chesterfield Conservatory Armchairs in true compass positions grounded to FLOOR_Y = -0.74m!
    for seat_name, sx, sz, ry in COMPASS_CHAIRS:
        orig = (sx, 0.0, sz)
        frame_pos = place_compass_chair_origin_and_world((0.0, 0.08, -0.09), sx, sz, ry)
        pad_pos = place_compass_chair_origin_and_world((0.0, 0.08, -0.07), sx, sz, ry)
        cs_pos = place_compass_chair_origin_and_world((0.0, -0.31, 0.04), sx, sz, ry)
        b.add_part(seat_name, mahogany, make_rounded_box_geom(0.41, 0.36, 0.052, corner_r=0.028, bevel=0.009, pos=frame_pos, rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, chesterfield, make_rounded_box_geom(0.35, 0.28, 0.062, corner_r=0.024, bevel=0.012, pos=pad_pos, rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, chesterfield, make_rounded_box_geom(0.40, 0.068, 0.36, corner_r=0.028, bevel=0.011, pos=cs_pos, rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.15, 0.15):
            for dz_l in (-0.135, 0.135):
                leg_w = place_compass_chair_origin_and_world((dx_l, 0.0, 0.04 + dz_l), sx, sz, ry)
                b.add_part(seat_name, mahogany, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.020, r_ankle=0.013, segs=20, pos_xz=(leg_w[0], leg_w[2])), node_origin=orig)

    # Relocated & Scaled Outer Corner Stone-Ledge Props (±0.30, -0.26)
    # 1. Far-right stone ledge (+0.30, -0.26): bone-china teacup & gilt-rimmed saucer
    saucer_prof = [(0.0, 0.0), (0.032, 0.0), (0.052, 0.007), (0.049, 0.010), (0.028, 0.003), (0.0, 0.003)]
    cup_prof = [(0.0, 0.0), (0.016, 0.0), (0.021, 0.011), (0.033, 0.036), (0.034, 0.042), (0.030, 0.042), (0.028, 0.034), (0.0, 0.034)]
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(saucer_prof, segs=36, pos=(0.30, 0.001, -0.26)))
    b.add_part("ConservatoryStaticTable", brass, make_torus_geom(0.050, 0.0013, maj_segs=36, min_segs=8, pos=(0.30, 0.009, -0.26)))
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(cup_prof, segs=36, pos=(0.30, 0.004, -0.26)))
    b.add_part("ConservatoryStaticTable", tea, make_cylinder_geom(0.028, 0.0025, segs=28, pos=(0.30, 0.038, -0.26)))
    b.add_part("ConservatoryStaticTable", porcelain, make_torus_geom(0.013, 0.003, maj_segs=22, min_segs=10, pos=(0.331, 0.026, -0.26), rot=(math.pi * 0.5, 0, 0)))

    # 2. Far-left stone ledge (-0.30, -0.26): antique-brass & borosilicate hurricane candle holder
    hurr_base = [(0.0, 0.0), (0.038, 0.0), (0.040, 0.005), (0.028, 0.012), (0.031, 0.016), (0.0, 0.016)]
    hurr_glass = [(0.025, 0.0), (0.031, 0.024), (0.026, 0.058), (0.032, 0.078), (0.029, 0.078), (0.024, 0.058), (0.028, 0.024), (0.023, 0.0)]
    b.add_part("ConservatoryStaticTable", brass, make_lathe_geom(hurr_base, segs=36, pos=(-0.30, 0.001, -0.26)))
    b.add_part("ConservatoryStaticTable", candle, make_cylinder_geom(0.014, 0.040, segs=24, bevel=0.0025, pos=(-0.30, 0.036, -0.26)))
    b.add_part("ConservatoryStaticTable", glass, make_lathe_geom(hurr_glass, segs=36, pos=(-0.30, 0.016, -0.26)))

    add_heirloom_diegetic_controls(
        b, mahogany, paper, brass, chesterfield, fountain_pen, chamois, glass,
        pad_pos=(-0.30, 0.24), eraser_pos=(-0.35, 0.15), loupe_pos=(0.31, 0.23),
        coin_pos=(0.31, -0.23), pebble_pos=(-0.175, -0.115),
    )
    b.save_glb(os.path.join(OUT_DIR, "conservatory_hearth_table.glb"))


# =============================================================================
# WORLD 5: RAINY ORIENT EXPRESS PULLMAN (pullman_express_table.glb)
# Rounded French-Polished Walnut Booth (0.90m x 0.72m) + Deep Matte Espresso-Tobacco Leather (>= 11.4:1 Contrast!) + Twin Pedestals & Banquettes to Y = -0.74
# =============================================================================
def build_pullman_express():
    b = GlbSceneBuilder()
    walnut = b.mat("FrenchPolishedWalnut", (0.21, 0.11, 0.062), roughness=0.38)
    tobacco = b.mat("MatteTobaccoSaddleLeather", (0.22, 0.135, 0.082), roughness=0.84)
    brass = b.mat("PullmanCastBrass", (0.80, 0.61, 0.25), roughness=0.22, metallic=0.92)
    boxwood_inlay = b.mat("WoodInlay", (0.68, 0.54, 0.30), roughness=0.45)
    velvet = b.mat("PullmanEmeraldVelvet", (0.08, 0.23, 0.18), roughness=0.88)
    silk = b.mat("PleatedAmberSilk", (0.95, 0.69, 0.30), roughness=0.60)
    silver = b.mat("PodstakannikSilver", (0.80, 0.82, 0.85), roughness=0.18, metallic=0.94)
    russian_tea = b.mat("AmberRussianTea", (0.52, 0.22, 0.05), roughness=0.12)
    paper = b.mat("WagonsLitsPaper", (0.95, 0.91, 0.82), roughness=0.82)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("TeaCrystal", (0.80, 0.89, 0.92), roughness=0.06)

    # Smooth 36-seg rounded-corner Walnut Marquetry Booth Table (0.90m x 0.72m) + Flush Brass Trim + Deep Tobacco Leather Inset (top strictly at Y = 0.000m)!
    b.add_part("PullmanStaticTable", walnut, make_rounded_box_geom(0.90, 0.044, 0.72, corner_r=0.040, bevel=0.012, corner_segs=8, pos=(0.0, -0.024, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(0.795, 0.005, 0.615, corner_r=0.028, bevel=0.0015, corner_segs=6, pos=(0.0, -0.0028, 0.0)))
    b.add_part("PullmanStaticTable", tobacco, make_rounded_box_geom(0.78, 0.006, 0.60, corner_r=0.026, bevel=0.002, corner_segs=6, pos=(0.0, -0.0030, 0.0)))

    # Boxwood bay dividers (Center Well + 4 Bays)
    add_rectangular_inlay_dividers(b, boxwood_inlay, half_w=0.372, half_d=0.292)

    # Twin Turned Walnut & Flanged-Brass Railway Trestle Pedestals reaching FLOOR_Y = -0.74m
    pullman_ped_prof = [
        (0.0, 0.0),
        (0.14, 0.0),
        (0.13, 0.028),
        (0.08, 0.075),
        (0.058, 0.16),
        (0.050, 0.56),
        (0.088, 0.65),
        (0.11, 0.695),
        (0.0, 0.695),
    ]
    for px_leg in (-0.26, 0.26):
        b.add_part("PullmanStaticTable", walnut, make_lathe_geom(pullman_ped_prof, segs=36, pos=(px_leg, FLOOR_Y, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.144, 0.020, segs=36, pos=(px_leg, FLOOR_Y + 0.010, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_torus_geom(0.062, 0.008, maj_segs=32, min_segs=10, pos=(px_leg, FLOOR_Y + 0.15, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.016, 0.52, segs=24, pos=(0.0, FLOOR_Y + 0.15, 0.0), rot=(0, 0, math.pi * 0.5)))

    # Scaled Cast-Brass Railway Storm Fiddle Gallery Rail (±0.43 x ±0.34) + Turned Miniature Brass Stanchions!
    rail_ring = make_rounded_box_rail_path(0.43, 0.34, corner_r=0.034, y=0.015)
    b.add_part("PullmanStaticTable", brass, make_swept_tube_geom(rail_ring, 0.0038, 0.0038, tube_segs=12, closed=True))
    stanchion_prof = [(0.0, 0.0), (0.006, 0.0), (0.004, 0.005), (0.0052, 0.010), (0.004, 0.016), (0.0, 0.016)]
    for sz in (-0.34, 0.34):
        for px_s in (-0.34, -0.12, 0.12, 0.34):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=16, pos=(px_s, 0.0, sz)))
    for sx in (-0.43, 0.43):
        for pz_s in (-0.16, 0.16):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=16, pos=(sx, 0.0, pz_s)))

    # 3 High-Backed Emerald-Velvet Wagons-Lits Train Banquette Seats in true compass positions grounded to FLOOR_Y = -0.74m!
    for seat_name, sx, sz, ry in COMPASS_CHAIRS:
        orig = (sx, 0.0, sz)
        frame_pos = place_compass_chair_origin_and_world((0.0, 0.10, -0.095), sx, sz, ry)
        pad_pos = place_compass_chair_origin_and_world((0.0, 0.10, -0.065), sx, sz, ry)
        seat_pos = place_compass_chair_origin_and_world((0.0, -0.29, 0.045), sx, sz, ry)
        plinth_pos = place_compass_chair_origin_and_world((0.0, -0.535, 0.03), sx, sz, ry)
        b.add_part(seat_name, walnut, make_rounded_box_geom(0.42, 0.48, 0.052, corner_r=0.024, bevel=0.009, pos=frame_pos, rot=(0, ry, 0)), node_origin=orig)
        b.add_part(seat_name, velvet, make_rounded_box_geom(0.39, 0.40, 0.072, corner_r=0.028, bevel=0.015, pos=pad_pos, rot=(0, ry, 0)), node_origin=orig)
        b.add_part(seat_name, velvet, make_rounded_box_geom(0.41, 0.088, 0.34, corner_r=0.024, bevel=0.014, pos=seat_pos, rot=(0, ry, 0)), node_origin=orig)
        b.add_part(seat_name, walnut, make_rounded_box_geom(0.41, 0.41, 0.32, corner_r=0.014, bevel=0.007, pos=plinth_pos, rot=(0, ry, 0)), node_origin=orig)

    # Relocated & Scaled Corner Storm-Rail Alcove Props (±0.37, -0.26)
    # 1. Far-right (+0.36, -0.26): Orient Express Brass & Pleated Amber-Silk Table Lamp
    lamp_base = [(0.0, 0.0), (0.038, 0.0), (0.035, 0.008), (0.016, 0.018), (0.009, 0.028), (0.008, 0.115), (0.015, 0.125), (0.0, 0.125)]
    lamp_shade = [(0.024, 0.070), (0.030, 0.070), (0.064, 0.004), (0.066, 0.0), (0.060, 0.0), (0.024, 0.067)]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(lamp_base, segs=36, pos=(0.36, 0.001, -0.26)))
    b.add_part("PullmanStaticTable", silk, make_lathe_geom(lamp_shade, segs=40, pos=(0.36, 0.108, -0.26)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.007, 0.009, segs=20, bevel=0.002, pos=(0.36, 0.181, -0.26)))

    # 2. Far-left (-0.37, -0.26): Silver Filigree Podstakannik Tea-Glass Holder + Crystal Glass + Amber Tea
    pod_prof = [
        (0.0, 0.0),
        (0.031, 0.0),
        (0.027, 0.006),
        (0.024, 0.010),
        (0.025, 0.036),
        (0.028, 0.040),
        (0.024, 0.040),
        (0.023, 0.010),
        (0.0, 0.010),
    ]
    b.add_part("PullmanStaticTable", silver, make_lathe_geom(pod_prof, segs=36, pos=(-0.37, 0.001, -0.26)))
    b.add_part("PullmanStaticTable", silver, make_torus_geom(0.016, 0.003, maj_segs=24, min_segs=10, pos=(-0.342, 0.025, -0.26), rot=(math.pi * 0.5, 0, 0)))
    b.add_part("PullmanStaticTable", russian_tea, make_cylinder_geom(0.020, 0.040, segs=28, pos=(-0.37, 0.033, -0.26)))
    b.add_part("PullmanStaticTable", glass, make_cylinder_geom(0.023, 0.062, segs=32, pos=(-0.37, 0.040, -0.26)))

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


# =============================================================================
# WORLD 6: VELVET PARLOR / CLASSIC CLUB (velvet_club_table.glb) — ONLY 1/6 FELT!
# Continuous 96-Seg Regency Kidney (0.92m x 0.74m) British Racing-Emerald Baize (>= 9.9:1 Contrast!) + Continuous Swept Leather Bolster + Twin Pedestals to Y = -0.74
# =============================================================================
def build_velvet_club():
    b = GlbSceneBuilder()
    baize = b.mat("BritishEmeraldWoolBaize", (0.068, 0.235, 0.155), roughness=0.94)
    walnut = b.mat("ClubOiledWalnut", (0.19, 0.105, 0.062), roughness=0.44)
    tufted = b.mat("TuftedEspressoLeather", (0.18, 0.095, 0.065), roughness=0.56)
    oxblood = b.mat("OxbloodClubArmchair", (0.28, 0.075, 0.082), roughness=0.54)
    brass = b.mat("FounderBrass", (0.79, 0.60, 0.24), roughness=0.24, metallic=0.90)
    brass_inlay = b.mat("BrassTrim", (0.79, 0.60, 0.24), roughness=0.24, metallic=0.90)
    whiskey = b.mat("SingleMaltAmber", (0.60, 0.32, 0.08), roughness=0.14)
    paper = b.mat("ClubLedgerPaper", (0.95, 0.91, 0.83), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("CrystalRocksGlass", (0.82, 0.90, 0.93), roughness=0.06)

    # Continuous 96-seg mathematical Regency Kidney Walnut Chassis (0.92m x 0.74m, rx=0.46, rz=0.37) + Emerald Wool Baize Playfield!
    outer_ring = make_kidney_ring_xz(segs=96, rx=0.46, rz=0.37, ear_forward=0.042, waist_indent=0.026, inset=0.0, power=0.72)
    apron_ring = make_kidney_ring_xz(segs=72, rx=0.425, rz=0.335, ear_forward=0.036, waist_indent=0.022, inset=0.0, power=0.72)
    baize_ring = make_kidney_ring_xz(segs=96, rx=0.420, rz=0.338, ear_forward=0.036, waist_indent=0.022, inset=0.0, power=0.72)

    b.add_part("VelvetClubStaticTable", walnut, make_lofted_ring_solid(outer_ring, 0.044, bevel=0.011, bevel_segs=3, sx_uv=0.92, sz_uv=0.74, pos=(0.0, -0.025, 0.0)))
    b.add_part("VelvetClubStaticTable", walnut, make_lofted_ring_solid(apron_ring, 0.062, bevel=0.005, bevel_segs=2, sx_uv=0.85, sz_uv=0.67, pos=(0.0, -0.072, 0.0)))
    b.add_part("VelvetClubStaticTable", baize, make_lofted_ring_solid(baize_ring, 0.008, bevel=0.002, bevel_segs=2, sx_uv=0.84, sz_uv=0.68, pos=(0.0, -0.0040, 0.0)))

    # Swept Regency brass inlay (Center Well ±0.175 x ±0.120 + 4 bay separators)
    add_rectangular_inlay_dividers(b, brass_inlay, half_w=0.372, half_d=0.292)

    # Continuous 76-point Swept Tufted Saddle-Leather Padded Bolster Rail around the outer kidney arc
    bolster_pts = []
    bolster_samples = 76
    for k in range(bolster_samples):
        t = k / (bolster_samples - 1)
        th = math.pi * (0.86 + t * 1.28)
        bx_p, bz_p = sample_kidney_point(th, rx=0.442, rz=0.352, ear_forward=0.038, waist_indent=0.024, power=0.72)
        bolster_pts.append((bx_p, 0.011, bz_p))
    b.add_part("VelvetClubStaticTable", tufted, make_swept_tube_geom(bolster_pts, radius_x=0.026, radius_y=0.015, tube_segs=16, closed=False))

    # 21 Domed Antique-Brass Upholstery Tacks along outer rim of the continuous leather bolster
    for k in range(21):
        t = 0.03 + (k / 20.0) * 0.94
        th = math.pi * (0.86 + t * 1.28)
        tx_p, tz_p = sample_kidney_point(th, rx=0.456, rz=0.365, ear_forward=0.040, waist_indent=0.025, power=0.72)
        b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.004, 0.004, segs=14, bevel=0.0015, pos=(tx_p, 0.019, tz_p)))

    # Twin Turned Regency Walnut Baluster Pedestals + Stretcher + Splayed Tripod Legs w/ Brass Castors reaching FLOOR_Y = -0.74m!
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
        b.add_part("VelvetClubStaticTable", walnut, make_lathe_geom(club_ped_prof, segs=36, pos=(px_c, FLOOR_Y, -0.01)))
        for leg_k in range(3):
            la = leg_k * (math.tau / 3.0) + (0.0 if px_c < 0 else math.pi)
            lx = px_c + math.cos(la) * 0.145
            lz = -0.01 + math.sin(la) * 0.145
            b.add_part(
                "VelvetClubStaticTable",
                walnut,
                make_rounded_box_geom(0.046, 0.064, 0.20, corner_r=0.014, bevel=0.005, pos=(lx, FLOOR_Y + 0.050, lz), rot=(0.24, -la + math.pi * 0.5, 0)),
            )
            cx_f = px_c + math.cos(la) * 0.215
            cz_f = -0.01 + math.sin(la) * 0.215
            b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.020, 0.022, segs=20, pos=(cx_f, FLOOR_Y + 0.011, cz_f)))
    b.add_part("VelvetClubStaticTable", walnut, make_cylinder_geom(0.022, 0.48, segs=24, pos=(0.0, FLOOR_Y + 0.20, -0.01), rot=(0, 0, math.pi * 0.5)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.028, 0.007, maj_segs=28, min_segs=10, pos=(0.0, FLOOR_Y + 0.20, -0.01), rot=(0, 0, math.pi * 0.5)))

    # 3 Tufted Oxblood-Leather Gentlemen's Club Armchairs in true compass positions grounded to FLOOR_Y = -0.74m!
    for seat_name, sx, sz, ry in COMPASS_CHAIRS:
        orig = (sx, 0.0, sz)
        back_pos = place_compass_chair_origin_and_world((0.0, 0.08, -0.09), sx, sz, ry)
        cs_pos = place_compass_chair_origin_and_world((0.0, -0.30, 0.045), sx, sz, ry)
        b.add_part(seat_name, oxblood, make_rounded_box_geom(0.43, 0.36, 0.082, corner_r=0.040, bevel=0.018, pos=back_pos, rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, oxblood, make_rounded_box_geom(0.42, 0.078, 0.36, corner_r=0.030, bevel=0.014, pos=cs_pos, rot=(0, ry, 0)), node_origin=orig)
        for side in (-0.185, 0.185):
            arm_pos = place_compass_chair_origin_and_world((side, -0.16, 0.045), sx, sz, ry)
            b.add_part(seat_name, oxblood, make_rounded_box_geom(0.072, 0.19, 0.30, corner_r=0.022, bevel=0.014, pos=arm_pos, rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.155, 0.155):
            for dz_l in (-0.135, 0.135):
                leg_w = place_compass_chair_origin_and_world((dx_l, 0.0, 0.045 + dz_l), sx, sz, ry)
                b.add_part(seat_name, walnut, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.021, r_ankle=0.014, segs=20, pos_xz=(leg_w[0], leg_w[2])), node_origin=orig)

    # Relocated & Scaled Far Corner Bolster Props (±0.35, -0.25)
    # 1. Far-left (-0.35, -0.25): crystal lowball rocks glass in turned brass coaster well
    b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.036, 0.005, segs=36, pos=(-0.35, 0.0025, -0.25)))
    rocks_prof = [(0.0, 0.0), (0.027, 0.0), (0.029, 0.050), (0.027, 0.050), (0.024, 0.009), (0.0, 0.009)]
    b.add_part("VelvetClubStaticTable", glass, make_lathe_geom(rocks_prof, segs=36, pos=(-0.35, 0.005, -0.25)))
    b.add_part("VelvetClubStaticTable", whiskey, make_cylinder_geom(0.024, 0.021, segs=32, pos=(-0.35, 0.021, -0.25)))

    # 2. Far-right (+0.35, -0.25): Antique-Brass Parlor Call-Bell & Walnut Token Dish
    dish_prof = [(0.0, 0.0), (0.036, 0.0), (0.042, 0.007), (0.037, 0.009), (0.028, 0.003), (0.0, 0.003)]
    bell_prof = [(0.0, 0.003), (0.022, 0.003), (0.021, 0.014), (0.012, 0.022), (0.005, 0.026), (0.007, 0.031), (0.0, 0.032)]
    b.add_part("VelvetClubStaticTable", walnut, make_lathe_geom(dish_prof, segs=36, pos=(0.35, 0.001, -0.25)))
    b.add_part("VelvetClubStaticTable", brass, make_lathe_geom(bell_prof, segs=36, pos=(0.35, 0.003, -0.25)))

    add_heirloom_diegetic_controls(
        b, oxblood, paper, brass, walnut, brass, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "velvet_club_table.glb"))


if __name__ == "__main__":
    build_kitchen_morning()
    build_aquarium_slate()
    build_conservatory_hearth()
    build_pullman_express()
    build_velvet_club()
    print("ALL 5 ADDITIONAL HIGH-SUBDIVISION GROUNDED WORLD TABLE GLBS BUILT!")
