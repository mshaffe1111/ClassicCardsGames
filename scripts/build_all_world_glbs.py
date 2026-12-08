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
    add_heirloom_diegetic_controls,
    make_cylinder_geom,
    make_lathe_geom,
    make_lofted_ring_solid,
    make_rounded_box_geom,
    make_swept_tube_geom,
    make_torus_geom,
    make_turned_leg_geom,
    make_uv_quad_geom,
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


def sample_kidney_point(theta, rx=0.88, rz=0.55, ear_forward=0.14, waist_indent=0.085):
    ca, sa = math.cos(theta), math.sin(theta)
    p_bell = ((1.0 + sa) * 0.5) ** 2
    x = rx * ca
    z = rz * sa + ear_forward * (ca * ca) * (0.35 + 0.65 * ((1.0 + sa) * 0.5)) - waist_indent * (p_bell * p_bell)
    return x, z


def make_kidney_ring_xz(segs=96, rx=0.88, rz=0.55, ear_forward=0.14, waist_indent=0.085, inset=0.0):
    raw = [sample_kidney_point((i / segs) * math.tau, rx, rz, ear_forward, waist_indent) for i in range(segs)]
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
# Roasted Honey-Walnut Farmhouse Table + Deep Heritage Herb-Sage Woven Linen Runner (>= 9.4:1 Card Contrast!)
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
    paper = b.mat("StenoPaper", (0.96, 0.93, 0.86), roughness=0.86)
    pencil_y = b.mat("CedarPencil", (0.78, 0.54, 0.16), roughness=0.48)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LoupeCrystal", (0.80, 0.89, 0.92), roughness=0.08)

    # Smooth rounded-corner chamfered farmhouse tabletop (1.78m x 1.08m, top at Y = -0.0025 under linen!)
    b.add_part("KitchenStaticTable", pine, make_rounded_box_geom(1.78, 0.044, 1.08, corner_r=0.042, bevel=0.011, corner_segs=8, pos=(0.0, -0.0245, 0.0)))
    b.add_part("KitchenStaticTable", pine_dark, make_rounded_box_geom(1.56, 0.082, 0.88, corner_r=0.024, bevel=0.006, pos=(0.0, -0.084, 0.0)))

    # 4 Sculpted 32-seg Turned Baluster Farmhouse Legs reaching exact FLOOR_Y = -0.74m!
    for lx in (-0.73, 0.73):
        for lz in (-0.41, 0.41):
            b.add_part("KitchenStaticTable", pine_dark, make_turned_leg_geom(-0.06, FLOOR_Y, r_top=0.042, r_ankle=0.024, segs=32, pos_xz=(lx, lz)))

    # Deep Heritage Herb-Sage Woven Linen Runner (1.16m wide -> entire central card playfield sits on high-contrast calm linen!)
    b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(1.16, 0.004, 1.09, corner_r=0.016, bevel=0.0016, pos=(0.0, -0.001, 0.0)))
    for hx in (-0.562, 0.562):
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(0.018, 0.0046, 1.085, corner_r=0.004, bevel=0.001, pos=(hx, -0.0005, 0.0)))
    # Softly draped cloth waterfall overhangs over front & back farmhouse bullnose edges
    for sz in (-0.546, 0.546):
        b.add_part("KitchenStaticTable", linen, make_rounded_box_geom(1.16, 0.095, 0.010, corner_r=0.012, bevel=0.0035, pos=(0.0, -0.050, sz)))
        b.add_part("KitchenStaticTable", linen_hem, make_rounded_box_geom(1.15, 0.012, 0.012, corner_r=0.004, bevel=0.002, pos=(0.0, -0.094, sz)))

    # 3 Windsor Spindle-Back Farmhouse Dining Chairs (-Z) — complete with sculpted saddle seats & 4 splayed legs to FLOOR_Y = -0.74m!
    for seat_name, sx in (("SeatBack_Center", 0.0), ("SeatBack_Left", -0.45), ("SeatBack_Right", 0.45)):
        orig = (sx, 0.0, -0.88)
        b.add_part(seat_name, pine_dark, make_rounded_box_geom(0.43, 0.034, 0.39, corner_r=0.036, bevel=0.009, pos=(sx, -0.32, -0.78)), node_origin=orig)
        b.add_part(seat_name, pine, make_rounded_box_geom(0.45, 0.056, 0.028, corner_r=0.018, bevel=0.008, pos=(sx, 0.27, -0.945), rot=(-0.09, 0, 0)), node_origin=orig)
        for sp_i in range(-2, 3):
            b.add_part(seat_name, pine_dark, make_cylinder_geom(0.0105, 0.56, segs=18, pos=(sx + sp_i * 0.078, -0.03, -0.915), rot=(-0.09, 0, 0)), node_origin=orig)
        for lx_c in (-0.16, 0.16):
            for lz_c in (-0.14, 0.14):
                b.add_part(
                    seat_name,
                    pine_dark,
                    make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.021, r_ankle=0.013, segs=20, pos_xz=(sx + lx_c, -0.78 + lz_c)),
                    node_origin=orig,
                )

    # Refined Outer Farmhouse Props (strictly on outer roasted-wood wings, zero bulky bricks!)
    # 1. Far-right wing (+0.75, -0.26): 36-seg lathed stoneware coffee mug on braided jute coaster + fluted stoneware creamer (+0.76, -0.41)
    b.add_part("KitchenStaticTable", jute, make_cylinder_geom(0.058, 0.005, segs=32, pos=(0.75, 0.0025, -0.25)))
    mug_prof = [(0.0, 0.0), (0.040, 0.0), (0.044, 0.012), (0.045, 0.082), (0.041, 0.086), (0.038, 0.074), (0.0, 0.074)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(mug_prof, segs=36, pos=(0.75, 0.005, -0.25)))
    b.add_part("KitchenStaticTable", coffee, make_cylinder_geom(0.038, 0.003, segs=28, pos=(0.75, 0.080, -0.25)))
    b.add_part("KitchenStaticTable", ceramic, make_torus_geom(0.024, 0.0055, maj_segs=24, min_segs=10, pos=(0.795, 0.046, -0.25), rot=(math.pi * 0.5, 0, 0)))

    creamer_prof = [(0.0, 0.0), (0.028, 0.0), (0.036, 0.022), (0.030, 0.048), (0.034, 0.064), (0.029, 0.064), (0.0, 0.054)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(creamer_prof, segs=32, pos=(0.76, 0.0, -0.41)))

    # 2. Far-left wing (-0.76, -0.38): Lathed lidded stoneware honey/sugar pot with brass acorn finial
    jar_prof = [(0.0, 0.0), (0.038, 0.0), (0.048, 0.026), (0.044, 0.058), (0.036, 0.066), (0.042, 0.072), (0.012, 0.082), (0.0, 0.084)]
    b.add_part("KitchenStaticTable", ceramic, make_lathe_geom(jar_prof, segs=36, pos=(-0.76, 0.0, -0.38)))
    b.add_part("KitchenStaticTable", brass, make_cylinder_geom(0.008, 0.014, segs=20, bevel=0.003, pos=(-0.76, 0.088, -0.38)))

    add_heirloom_diegetic_controls(
        b, pine_dark, paper, brass, linen_hem, pencil_y, chamois, glass,
        pad_pos=(-0.68, 0.02), coin_pos=(0.60, 0.02), pebble_pos=(-0.27, -0.19),
    )
    b.save_glb(os.path.join(OUT_DIR, "kitchen_morning_table.glb"))


# =============================================================================
# WORLD 3: ABYSSAL AQUARIUM GALLERY (aquarium_slate_table.glb)
# 72-Seg Circular Honed Pelagic Charcoal-Slate Slab (>= 11.6:1 Contrast!) + Stepped Verdigris-Bronze Pedestal to Y = -0.74
# =============================================================================
def build_aquarium_slate():
    b = GlbSceneBuilder()
    slate = b.mat("HonedCharcoalSlate", (0.11, 0.155, 0.185), roughness=0.78)
    verdigris = b.mat("VerdigrisBronze", (0.20, 0.39, 0.36), roughness=0.36, metallic=0.80)
    bronze = b.mat("RubbedAntiqueBronze", (0.56, 0.40, 0.21), roughness=0.26, metallic=0.88)
    cognac = b.mat("CognacClubLeather", (0.38, 0.19, 0.095), roughness=0.58)
    walnut_leg = b.mat("DarkGalleryWalnut", (0.16, 0.10, 0.065), roughness=0.52)
    amber_tea = b.mat("AmberIcedTea", (0.56, 0.28, 0.07), roughness=0.14)
    paper = b.mat("MarineJournalPaper", (0.94, 0.91, 0.84), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.85, 0.79, 0.67), roughness=0.82)
    glass = b.mat("CrystalGlass", (0.78, 0.90, 0.94), roughness=0.06)

    # 72-seg 1.58m diameter circular honed slate playfield + stepped Art Deco verdigris-bronze & brass bezel!
    b.add_part("AquariumStaticTable", slate, make_cylinder_geom(0.745, 0.048, segs=72, bevel=0.005, pos=(0.0, -0.024, 0.0)))
    b.add_part("AquariumStaticTable", verdigris, make_torus_geom(0.760, 0.034, maj_segs=72, min_segs=20, pos=(0.0, -0.009, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.728, 0.0055, maj_segs=72, min_segs=12, pos=(0.0, 0.0012, 0.0)))
    for i in range(24):
        ang = (i / 24) * math.tau
        b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.0065, 0.006, segs=18, bevel=0.002, pos=(math.cos(ang) * 0.760, 0.024, math.sin(ang) * 0.760)))

    # Stepped Art Deco Fluted Bronze & Slate Central Pedestal reaching exact FLOOR_Y = -0.74m!
    aqua_ped_prof = [
        (0.0, 0.0),
        (0.40, 0.0),
        (0.39, 0.035),
        (0.32, 0.065),
        (0.30, 0.10),
        (0.23, 0.16),
        (0.21, 0.56),
        (0.28, 0.64),
        (0.36, 0.695),
        (0.0, 0.695),
    ]
    b.add_part("AquariumStaticTable", verdigris, make_lathe_geom(aqua_ped_prof, segs=56, pos=(0.0, FLOOR_Y, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.32, 0.012, maj_segs=56, min_segs=12, pos=(0.0, FLOOR_Y + 0.065, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.225, 0.010, maj_segs=48, min_segs=12, pos=(0.0, FLOOR_Y + 0.16, 0.0)))

    # 3 Radial Cognac-Leather Art Deco Lounge Armchairs — complete with barrel cushions & 4 walnut/brass legs to FLOOR_Y = -0.74m!
    seat_angles = [("SeatBack_Left", -2.18), ("SeatBack_Center", -math.pi * 0.5), ("SeatBack_Right", -0.96)]
    for seat_name, ang in seat_angles:
        sx, sz = math.cos(ang) * 0.94, math.sin(ang) * 0.94
        ry = -ang - math.pi * 0.5
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, cognac, make_rounded_box_geom(0.48, 0.38, 0.088, corner_r=0.042, bevel=0.018, pos=(sx, 0.07, sz), rot=(-0.10, ry, 0)), node_origin=orig)
        csx, csz = math.cos(ang) * 0.80, math.sin(ang) * 0.80
        b.add_part(seat_name, cognac, make_rounded_box_geom(0.48, 0.08, 0.40, corner_r=0.036, bevel=0.016, pos=(csx, -0.30, csz), rot=(0, ry, 0)), node_origin=orig)
        for side in (-0.21, 0.21):
            ax = csx + math.cos(ry) * side
            az = csz - math.sin(ry) * side
            b.add_part(seat_name, cognac, make_rounded_box_geom(0.076, 0.22, 0.34, corner_r=0.022, bevel=0.014, pos=(ax, -0.15, az), rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.18, 0.18):
            for dz_l in (-0.15, 0.15):
                fx = csx + math.cos(ry) * dx_l + math.sin(ry) * dz_l
                fz = csz - math.sin(ry) * dx_l + math.cos(ry) * dz_l
                b.add_part(seat_name, walnut_leg, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.022, r_ankle=0.014, segs=20, pos_xz=(fx, fz)), node_origin=orig)

    # Refined Outer Rim Props (zero blocky camera box!)
    # 1. Far-left rim (-0.55, -0.37): 40-seg lathed antique-brass Nautilus marine chronometer in mahogany ring
    chrono_prof = [(0.0, 0.0), (0.048, 0.0), (0.052, 0.008), (0.048, 0.024), (0.042, 0.030), (0.0, 0.030)]
    b.add_part("AquariumStaticTable", walnut_leg, make_lathe_geom(chrono_prof, segs=40, pos=(-0.55, 0.0, -0.37)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.041, 0.0045, maj_segs=40, min_segs=12, pos=(-0.55, 0.030, -0.37)))
    b.add_part("AquariumStaticTable", glass, make_cylinder_geom(0.038, 0.004, segs=36, pos=(-0.55, 0.032, -0.37)))

    # 2. Far-right rim (+0.58, -0.26): 40-seg lathed cut-crystal tumbler on inlaid bronze-slate coaster
    b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.050, 0.005, segs=36, pos=(0.58, 0.0025, -0.26)))
    tumbler_prof = [(0.0, 0.0), (0.034, 0.0), (0.039, 0.078), (0.040, 0.084), (0.036, 0.084), (0.032, 0.012), (0.0, 0.012)]
    b.add_part("AquariumStaticTable", glass, make_lathe_geom(tumbler_prof, segs=36, pos=(0.58, 0.005, -0.26)))
    b.add_part("AquariumStaticTable", amber_tea, make_cylinder_geom(0.032, 0.044, segs=32, pos=(0.58, 0.036, -0.26)))

    add_heirloom_diegetic_controls(
        b, cognac, paper, bronze, verdigris, bronze, chamois, glass,
        pad_pos=(-0.58, 0.03), coin_pos=(0.56, 0.02), pebble_pos=(-0.26, -0.18),
    )
    b.save_glb(os.path.join(OUT_DIR, "aquarium_slate_table.glb"))


# =============================================================================
# WORLD 4: SUNLIT GLASS CONSERVATORY (conservatory_hearth_table.glb)
# Beveled 8-Faceted Octagonal Deep Claret Burled-Mahogany (>= 11.9:1 Contrast!) & Emperador Stone Table + Regency Base to Y = -0.74
# =============================================================================
def build_conservatory_hearth():
    b = GlbSceneBuilder()
    mahogany = b.mat("SatinBurledMahogany", (0.21, 0.095, 0.062), roughness=0.64)
    limestone = b.mat("HonedEmperadorStoneRim", (0.16, 0.125, 0.105), roughness=0.58)
    brass = b.mat("ConservatoryBrass", (0.78, 0.59, 0.25), roughness=0.25, metallic=0.90)
    porcelain = b.mat("BoneChina", (0.94, 0.92, 0.88), roughness=0.16)
    tea = b.mat("EarlGreyTea", (0.16, 0.07, 0.03), roughness=0.12)
    candle = b.mat("WarmBeeswax", (0.95, 0.83, 0.54), roughness=0.42)
    chesterfield = b.mat("ChesterfieldLeather", (0.29, 0.14, 0.095), roughness=0.56)
    paper = b.mat("BotanicalFolioPaper", (0.95, 0.92, 0.84), roughness=0.84)
    fountain_pen = b.mat("TortoiseFountainPen", (0.34, 0.19, 0.09), roughness=0.28)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LanternGlass", (0.82, 0.91, 0.93), roughness=0.06)

    # Beveled 8-sided Octagonal Stone Perimeter Slab + Flush Brass Octagonal Fillet + Deep Burled-Mahogany Inner Playfield!
    b.add_part("ConservatoryStaticTable", limestone, make_beveled_ngon_geom(8, 0.83, 0.048, corner_r=0.022, bevel=0.008, pos=(0.0, -0.026, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.706, 0.006, corner_r=0.016, bevel=0.0015, pos=(0.0, -0.0032, 0.0)))
    b.add_part("ConservatoryStaticTable", mahogany, make_beveled_ngon_geom(8, 0.690, 0.008, corner_r=0.016, bevel=0.002, pos=(0.0, -0.003, 0.0)))

    # Octagonal Mahogany Column + Brass Collar + 4 Regency Sabre Legs w/ Brass Lion-Paw Feet reaching FLOOR_Y = -0.74m!
    b.add_part("ConservatoryStaticTable", mahogany, make_beveled_ngon_geom(8, 0.19, 0.58, corner_r=0.012, bevel=0.006, pos=(0.0, -0.33, 0.0)))
    b.add_part("ConservatoryStaticTable", limestone, make_beveled_ngon_geom(8, 0.28, 0.06, corner_r=0.014, bevel=0.006, pos=(0.0, FLOOR_Y + 0.03, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_beveled_ngon_geom(8, 0.215, 0.028, corner_r=0.012, bevel=0.004, pos=(0.0, -0.60, 0.0)))
    for leg_i in range(4):
        la = leg_i * (math.pi * 0.5) + math.pi * 0.25
        lx, lz = math.cos(la) * 0.34, math.sin(la) * 0.34
        b.add_part(
            "ConservatoryStaticTable",
            mahogany,
            make_rounded_box_geom(0.068, 0.082, 0.36, corner_r=0.018, bevel=0.007, pos=(lx, FLOOR_Y + 0.055, lz), rot=(0.18, -la + math.pi * 0.5, 0)),
        )
        px_f, pz_f = math.cos(la) * 0.49, math.sin(la) * 0.49
        b.add_part("ConservatoryStaticTable", brass, make_cylinder_geom(0.032, 0.024, segs=24, pos=(px_f, FLOOR_Y + 0.012, pz_f)))

    # 3 Carved Mahogany & Chesterfield Conservatory Armchairs — complete with seats & 4 turned legs to FLOOR_Y = -0.74m!
    for seat_name, sx, ry in (("SeatBack_Left", -0.46, 0.32), ("SeatBack_Center", 0.0, 0.0), ("SeatBack_Right", 0.46, -0.32)):
        sz = -0.92 + abs(sx) * 0.16
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, mahogany, make_rounded_box_geom(0.46, 0.39, 0.056, corner_r=0.032, bevel=0.010, pos=(sx, 0.08, sz), rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, chesterfield, make_rounded_box_geom(0.40, 0.31, 0.068, corner_r=0.028, bevel=0.014, pos=(sx + math.sin(ry) * 0.02, 0.08, sz + math.cos(ry) * 0.02), rot=(-0.10, ry, 0)), node_origin=orig)
        csx, csz = sx + math.sin(ry) * 0.15, sz + math.cos(ry) * 0.15
        b.add_part(seat_name, chesterfield, make_rounded_box_geom(0.45, 0.072, 0.40, corner_r=0.030, bevel=0.012, pos=(csx, -0.31, csz), rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.17, 0.17):
            for dz_l in (-0.15, 0.15):
                fx = csx + math.cos(ry) * dx_l + math.sin(ry) * dz_l
                fz = csz - math.sin(ry) * dx_l + math.cos(ry) * dz_l
                b.add_part(seat_name, mahogany, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.022, r_ankle=0.014, segs=20, pos_xz=(fx, fz)), node_origin=orig)

    # Refined Outer Stone-Rim Props (zero pitch-black 6-gon Atari lantern!)
    # 1. Far-right stone facet (+0.62, -0.24): 40-seg lathed fine bone-china teacup & gilt-rimmed saucer
    saucer_prof = [(0.0, 0.0), (0.044, 0.0), (0.072, 0.010), (0.068, 0.013), (0.038, 0.004), (0.0, 0.004)]
    cup_prof = [(0.0, 0.0), (0.022, 0.0), (0.029, 0.015), (0.045, 0.050), (0.047, 0.058), (0.042, 0.058), (0.039, 0.046), (0.0, 0.046)]
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(saucer_prof, segs=36, pos=(0.62, 0.001, -0.24)))
    b.add_part("ConservatoryStaticTable", brass, make_torus_geom(0.070, 0.0016, maj_segs=36, min_segs=8, pos=(0.62, 0.012, -0.24)))
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(cup_prof, segs=36, pos=(0.62, 0.005, -0.24)))
    b.add_part("ConservatoryStaticTable", tea, make_cylinder_geom(0.039, 0.003, segs=28, pos=(0.62, 0.051, -0.24)))
    b.add_part("ConservatoryStaticTable", porcelain, make_torus_geom(0.018, 0.004, maj_segs=22, min_segs=10, pos=(0.663, 0.035, -0.24), rot=(math.pi * 0.5, 0, 0)))

    # 2. Far-left stone facet (-0.56, -0.37): 40-seg lathed antique-brass & clear borosilicate hurricane candle holder
    hurr_base = [(0.0, 0.0), (0.052, 0.0), (0.054, 0.007), (0.038, 0.016), (0.042, 0.022), (0.0, 0.022)]
    hurr_glass = [(0.034, 0.0), (0.042, 0.032), (0.036, 0.078), (0.043, 0.105), (0.040, 0.105), (0.033, 0.078), (0.039, 0.032), (0.031, 0.0)]
    b.add_part("ConservatoryStaticTable", brass, make_lathe_geom(hurr_base, segs=36, pos=(-0.56, 0.001, -0.37)))
    b.add_part("ConservatoryStaticTable", candle, make_cylinder_geom(0.019, 0.054, segs=24, bevel=0.003, pos=(-0.56, 0.048, -0.37)))
    b.add_part("ConservatoryStaticTable", glass, make_lathe_geom(hurr_glass, segs=36, pos=(-0.56, 0.021, -0.37)))

    add_heirloom_diegetic_controls(
        b, mahogany, paper, brass, chesterfield, fountain_pen, chamois, glass,
        pad_pos=(-0.61, 0.02), coin_pos=(0.56, 0.02), pebble_pos=(-0.26, -0.18),
    )
    b.save_glb(os.path.join(OUT_DIR, "conservatory_hearth_table.glb"))


# =============================================================================
# WORLD 5: RAINY ORIENT EXPRESS PULLMAN (pullman_express_table.glb)
# Rounded French-Polished Walnut Booth + Deep Matte Espresso-Tobacco Leather (>= 11.4:1 Contrast!) + Twin Pedestals & Banquettes to Y = -0.74
# =============================================================================
def build_pullman_express():
    b = GlbSceneBuilder()
    walnut = b.mat("FrenchPolishedWalnut", (0.21, 0.11, 0.062), roughness=0.38)
    tobacco = b.mat("MatteTobaccoSaddleLeather", (0.22, 0.135, 0.082), roughness=0.84)
    brass = b.mat("PullmanCastBrass", (0.80, 0.61, 0.25), roughness=0.22, metallic=0.92)
    velvet = b.mat("PullmanEmeraldVelvet", (0.08, 0.23, 0.18), roughness=0.88)
    silk = b.mat("PleatedAmberSilk", (0.95, 0.69, 0.30), roughness=0.60)
    silver = b.mat("PodstakannikSilver", (0.80, 0.82, 0.85), roughness=0.18, metallic=0.94)
    russian_tea = b.mat("AmberRussianTea", (0.52, 0.22, 0.05), roughness=0.12)
    paper = b.mat("WagonsLitsPaper", (0.95, 0.91, 0.82), roughness=0.82)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("TeaCrystal", (0.80, 0.89, 0.92), roughness=0.06)

    # Smooth 36-seg rounded-corner Walnut Marquetry Booth Table + Flush Brass Trim + Deep Tobacco Leather Inset!
    b.add_part("PullmanStaticTable", walnut, make_rounded_box_geom(1.66, 0.046, 0.98, corner_r=0.056, bevel=0.014, corner_segs=8, pos=(0.0, -0.025, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_rounded_box_geom(1.40, 0.005, 0.80, corner_r=0.034, bevel=0.0015, corner_segs=6, pos=(0.0, -0.0028, 0.0)))
    b.add_part("PullmanStaticTable", tobacco, make_rounded_box_geom(1.38, 0.006, 0.78, corner_r=0.032, bevel=0.002, corner_segs=6, pos=(0.0, -0.002, 0.0)))

    # Twin Turned Walnut & Flanged-Brass Railway Trestle Pedestals reaching FLOOR_Y = -0.74m (previously had 0 legs!)
    pullman_ped_prof = [
        (0.0, 0.0),
        (0.18, 0.0),
        (0.17, 0.028),
        (0.10, 0.075),
        (0.072, 0.16),
        (0.062, 0.56),
        (0.11, 0.65),
        (0.14, 0.695),
        (0.0, 0.695),
    ]
    for px_leg in (-0.48, 0.48):
        b.add_part("PullmanStaticTable", walnut, make_lathe_geom(pullman_ped_prof, segs=36, pos=(px_leg, FLOOR_Y, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.185, 0.022, segs=36, pos=(px_leg, FLOOR_Y + 0.011, 0.0)))
        b.add_part("PullmanStaticTable", brass, make_torus_geom(0.076, 0.009, maj_segs=32, min_segs=10, pos=(px_leg, FLOOR_Y + 0.15, 0.0)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.020, 0.96, segs=24, pos=(0.0, FLOOR_Y + 0.15, 0.0), rot=(0, 0, math.pi * 0.5)))

    # Smooth Continuous Swept Cast-Brass Railway Storm Fiddle Gallery Rail + Turned Miniature Brass Stanchions!
    rail_ring = make_rounded_box_rail_path(0.79, 0.455, corner_r=0.044, y=0.018)
    b.add_part("PullmanStaticTable", brass, make_swept_tube_geom(rail_ring, 0.0044, 0.0044, tube_segs=12, closed=True))
    stanchion_prof = [(0.0, 0.0), (0.0075, 0.0), (0.005, 0.006), (0.0065, 0.012), (0.0048, 0.019), (0.0, 0.019)]
    for sz in (-0.455, 0.455):
        for px_s in (-0.68, -0.23, 0.23, 0.68):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=16, pos=(px_s, 0.0, sz)))
    for sx in (-0.79, 0.79):
        for pz_s in (-0.24, 0.24):
            b.add_part("PullmanStaticTable", brass, make_lathe_geom(stanchion_prof, segs=16, pos=(sx, 0.0, pz_s)))

    # 3 High-Backed Emerald-Velvet Wagons-Lits Train Banquette Seats — complete with plush seat & walnut banquette plinth to FLOOR_Y = -0.74m!
    for seat_name, sx in (("SeatBack_Left", -0.44), ("SeatBack_Center", 0.0), ("SeatBack_Right", 0.44)):
        orig = (sx, 0.0, -0.84)
        b.add_part(seat_name, walnut, make_rounded_box_geom(0.50, 0.52, 0.060, corner_r=0.028, bevel=0.010, pos=(sx, 0.10, -0.87)), node_origin=orig)
        b.add_part(seat_name, velvet, make_rounded_box_geom(0.46, 0.44, 0.082, corner_r=0.032, bevel=0.018, pos=(sx, 0.10, -0.825)), node_origin=orig)
        b.add_part(seat_name, velvet, make_rounded_box_geom(0.48, 0.095, 0.38, corner_r=0.028, bevel=0.016, pos=(sx, -0.29, -0.71)), node_origin=orig)
        b.add_part(seat_name, walnut, make_rounded_box_geom(0.49, 0.41, 0.36, corner_r=0.016, bevel=0.008, pos=(sx, -0.535, -0.73)), node_origin=orig)

    # Refined Outer Pullman Props:
    # 1. Far-right (+0.68, -0.32): 44-seg lathed Art Deco Orient Express Brass & Pleated Amber-Silk Table Lamp
    lamp_base = [(0.0, 0.0), (0.052, 0.0), (0.048, 0.010), (0.022, 0.024), (0.012, 0.038), (0.010, 0.155), (0.020, 0.168), (0.0, 0.168)]
    lamp_shade = [(0.032, 0.094), (0.040, 0.094), (0.086, 0.005), (0.088, 0.0), (0.080, 0.0), (0.032, 0.090)]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(lamp_base, segs=36, pos=(0.68, 0.001, -0.32)))
    b.add_part("PullmanStaticTable", silk, make_lathe_geom(lamp_shade, segs=40, pos=(0.68, 0.145, -0.32)))
    b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.009, 0.012, segs=20, bevel=0.003, pos=(0.68, 0.244, -0.32)))

    # 2. Far-left (-0.69, -0.35): Sculpted Silver Filigree Podstakannik Tea-Glass Holder + Crystal Glass + Amber Tea
    pod_prof = [
        (0.0, 0.0),
        (0.042, 0.0),
        (0.036, 0.008),
        (0.032, 0.014),
        (0.034, 0.048),
        (0.038, 0.054),
        (0.033, 0.054),
        (0.031, 0.014),
        (0.0, 0.014),
    ]
    b.add_part("PullmanStaticTable", silver, make_lathe_geom(pod_prof, segs=36, pos=(-0.69, 0.001, -0.35)))
    b.add_part("PullmanStaticTable", silver, make_torus_geom(0.021, 0.0038, maj_segs=24, min_segs=10, pos=(-0.652, 0.034, -0.35), rot=(math.pi * 0.5, 0, 0)))
    b.add_part("PullmanStaticTable", russian_tea, make_cylinder_geom(0.027, 0.054, segs=28, pos=(-0.69, 0.044, -0.35)))
    b.add_part("PullmanStaticTable", glass, make_cylinder_geom(0.0305, 0.082, segs=32, pos=(-0.69, 0.054, -0.35)))

    add_heirloom_diegetic_controls(
        b, walnut, paper, brass, tobacco, brass, chamois, glass,
        pad_pos=(-0.65, 0.02), coin_pos=(0.58, 0.02), pebble_pos=(-0.26, -0.18),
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
# Continuous 96-Seg Regency Kidney British Racing-Emerald Baize (>= 9.9:1 Contrast!) + Continuous Swept Leather Bolster + Twin Pedestals to Y = -0.74
# =============================================================================
def build_velvet_club():
    b = GlbSceneBuilder()
    baize = b.mat("BritishEmeraldWoolBaize", (0.068, 0.235, 0.155), roughness=0.94)
    walnut = b.mat("ClubOiledWalnut", (0.19, 0.105, 0.062), roughness=0.44)
    tufted = b.mat("TuftedEspressoLeather", (0.18, 0.095, 0.065), roughness=0.56)
    oxblood = b.mat("OxbloodClubArmchair", (0.28, 0.075, 0.082), roughness=0.54)
    brass = b.mat("FounderBrass", (0.79, 0.60, 0.24), roughness=0.24, metallic=0.90)
    whiskey = b.mat("SingleMaltAmber", (0.60, 0.32, 0.08), roughness=0.14)
    paper = b.mat("ClubLedgerPaper", (0.95, 0.91, 0.83), roughness=0.84)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("CrystalRocksGlass", (0.82, 0.90, 0.93), roughness=0.06)

    # Continuous 96-seg mathematical Regency Kidney Walnut Chassis + Continuous Recessed Emerald Wool Baize Playfield!
    outer_ring = make_kidney_ring_xz(segs=96, rx=0.93, rz=0.59, ear_forward=0.14, waist_indent=0.085, inset=0.0)
    apron_ring = make_kidney_ring_xz(segs=72, rx=0.86, rz=0.53, ear_forward=0.13, waist_indent=0.075, inset=0.0)
    baize_ring = make_kidney_ring_xz(segs=96, rx=0.855, rz=0.525, ear_forward=0.13, waist_indent=0.075, inset=0.0)

    b.add_part("VelvetClubStaticTable", walnut, make_lofted_ring_solid(outer_ring, 0.048, bevel=0.012, bevel_segs=3, sx_uv=1.86, sz_uv=1.20, pos=(0.0, -0.027, 0.0)))
    b.add_part("VelvetClubStaticTable", walnut, make_lofted_ring_solid(apron_ring, 0.066, bevel=0.006, bevel_segs=2, sx_uv=1.72, sz_uv=1.08, pos=(0.0, -0.076, 0.0)))
    b.add_part("VelvetClubStaticTable", baize, make_lofted_ring_solid(baize_ring, 0.008, bevel=0.002, bevel_segs=2, sx_uv=1.70, sz_uv=1.06, pos=(0.0, -0.0025, 0.0)))

    # Continuous 76-point Swept Tufted Saddle-Leather Padded Bolster Rail around the outer kidney arc (ZERO 19 disconnected bricks!)
    bolster_pts = []
    bolster_samples = 76
    # Sweep from near-right lobe (+0.80, +0.26) around far rival curve (-Z) to near-left lobe (-0.80, +0.26)
    # In our clockwise-from-+Y parameterization: theta = -0.14*pi -> -1.0*pi -> -1.14*pi? Let's trace theta from 0.86*pi to 2.14*pi!
    # At theta = 0.86*pi: cos < 0 (left -X), sin > 0 (+Z near). At theta = 1.5*pi: cos = 0, sin = -1 (-Z far). At theta = 2.14*pi: cos > 0 (+X right), sin > 0 (+Z near)!
    for k in range(bolster_samples):
        t = k / (bolster_samples - 1)
        th = math.pi * (0.86 + t * 1.28)
        bx_p, bz_p = sample_kidney_point(th, rx=0.895, rz=0.558, ear_forward=0.135, waist_indent=0.080)
        bolster_pts.append((bx_p, 0.013, bz_p))
    b.add_part("VelvetClubStaticTable", tufted, make_swept_tube_geom(bolster_pts, radius_x=0.044, radius_y=0.022, tube_segs=18, closed=False))

    # 25 Gleaming Domed Antique-Brass Upholstery Tacks along outer rim of the continuous leather bolster
    for k in range(25):
        t = 0.03 + (k / 24.0) * 0.94
        th = math.pi * (0.86 + t * 1.28)
        tx_p, tz_p = sample_kidney_point(th, rx=0.925, rz=0.582, ear_forward=0.138, waist_indent=0.082)
        b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.0052, 0.005, segs=16, bevel=0.002, pos=(tx_p, 0.025, tz_p)))

    # Twin Turned Regency Walnut Baluster Pedestals + Stretcher + Splayed Tripod Legs w/ Brass Castors reaching FLOOR_Y = -0.74m!
    club_ped_prof = [
        (0.0, 0.10),
        (0.095, 0.10),
        (0.082, 0.18),
        (0.115, 0.28),
        (0.074, 0.44),
        (0.098, 0.54),
        (0.135, 0.65),
        (0.0, 0.65),
    ]
    for px_c in (-0.44, 0.44):
        b.add_part("VelvetClubStaticTable", walnut, make_lathe_geom(club_ped_prof, segs=36, pos=(px_c, FLOOR_Y, -0.02)))
        for leg_k in range(3):
            la = leg_k * (math.tau / 3.0) + (0.0 if px_c < 0 else math.pi)
            lx = px_c + math.cos(la) * 0.20
            lz = -0.02 + math.sin(la) * 0.20
            b.add_part(
                "VelvetClubStaticTable",
                walnut,
                make_rounded_box_geom(0.056, 0.072, 0.26, corner_r=0.016, bevel=0.006, pos=(lx, FLOOR_Y + 0.055, lz), rot=(0.24, -la + math.pi * 0.5, 0)),
            )
            cx_f = px_c + math.cos(la) * 0.30
            cz_f = -0.02 + math.sin(la) * 0.30
            b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.024, 0.024, segs=20, pos=(cx_f, FLOOR_Y + 0.012, cz_f)))
    b.add_part("VelvetClubStaticTable", walnut, make_cylinder_geom(0.028, 0.88, segs=24, pos=(0.0, FLOOR_Y + 0.20, -0.02), rot=(0, 0, math.pi * 0.5)))
    b.add_part("VelvetClubStaticTable", brass, make_torus_geom(0.034, 0.008, maj_segs=28, min_segs=10, pos=(0.0, FLOOR_Y + 0.20, -0.02), rot=(0, 0, math.pi * 0.5)))

    # 3 Tufted Oxblood-Leather Gentlemen's Club Armchairs — complete with barrel arms, seats & 4 turned legs to FLOOR_Y = -0.74m!
    for seat_name, sx, ry in (("SeatBack_Left", -0.46, 0.28), ("SeatBack_Center", 0.0, 0.0), ("SeatBack_Right", 0.46, -0.28)):
        sz = -0.88 + abs(sx) * 0.14
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, oxblood, make_rounded_box_geom(0.49, 0.40, 0.096, corner_r=0.046, bevel=0.020, pos=(sx, 0.08, sz), rot=(-0.10, ry, 0)), node_origin=orig)
        csx, csz = sx + math.sin(ry) * 0.15, sz + math.cos(ry) * 0.15
        b.add_part(seat_name, oxblood, make_rounded_box_geom(0.48, 0.085, 0.41, corner_r=0.034, bevel=0.016, pos=(csx, -0.30, csz), rot=(0, ry, 0)), node_origin=orig)
        for side in (-0.21, 0.21):
            ax = csx + math.cos(ry) * side
            az = csz - math.sin(ry) * side
            b.add_part(seat_name, oxblood, make_rounded_box_geom(0.082, 0.21, 0.35, corner_r=0.026, bevel=0.016, pos=(ax, -0.16, az), rot=(0, ry, 0)), node_origin=orig)
        for dx_l in (-0.18, 0.18):
            for dz_l in (-0.15, 0.15):
                fx = csx + math.cos(ry) * dx_l + math.sin(ry) * dz_l
                fz = csz - math.sin(ry) * dx_l + math.cos(ry) * dz_l
                b.add_part(seat_name, walnut, make_turned_leg_geom(-0.33, FLOOR_Y, r_top=0.023, r_ankle=0.015, segs=20, pos_xz=(fx, fz)), node_origin=orig)

    # Refined Outer Club Props (zero giant brown brick on the baize!)
    # 1. Far-left (-0.70, -0.29): 36-seg lathed crystal lowball rocks glass in turned brass coaster well
    b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.048, 0.006, segs=36, pos=(-0.70, 0.003, -0.29)))
    rocks_prof = [(0.0, 0.0), (0.036, 0.0), (0.039, 0.068), (0.036, 0.068), (0.032, 0.012), (0.0, 0.012)]
    b.add_part("VelvetClubStaticTable", glass, make_lathe_geom(rocks_prof, segs=36, pos=(-0.70, 0.006, -0.29)))
    b.add_part("VelvetClubStaticTable", whiskey, make_cylinder_geom(0.0325, 0.028, segs=32, pos=(-0.70, 0.028, -0.29)))

    # 2. Far-right (+0.69, -0.26): Compact 40-seg lathed Antique-Brass Parlor Call-Bell & Walnut Token Dish
    dish_prof = [(0.0, 0.0), (0.048, 0.0), (0.056, 0.010), (0.050, 0.012), (0.038, 0.004), (0.0, 0.004)]
    bell_prof = [(0.0, 0.004), (0.030, 0.004), (0.028, 0.018), (0.016, 0.030), (0.006, 0.034), (0.009, 0.041), (0.0, 0.042)]
    b.add_part("VelvetClubStaticTable", walnut, make_lathe_geom(dish_prof, segs=36, pos=(0.69, 0.001, -0.26)))
    b.add_part("VelvetClubStaticTable", brass, make_lathe_geom(bell_prof, segs=36, pos=(0.69, 0.004, -0.26)))

    add_heirloom_diegetic_controls(
        b, oxblood, paper, brass, walnut, brass, chamois, glass,
        pad_pos=(-0.64, 0.03), coin_pos=(0.58, 0.02), pebble_pos=(-0.27, -0.19),
    )
    b.save_glb(os.path.join(OUT_DIR, "velvet_club_table.glb"))


if __name__ == "__main__":
    build_kitchen_morning()
    build_aquarium_slate()
    build_conservatory_hearth()
    build_pullman_express()
    build_velvet_club()
    print("ALL 5 ADDITIONAL HIGH-SUBDIVISION GROUNDED WORLD TABLE GLBS BUILT!")
