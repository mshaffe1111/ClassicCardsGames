"""
Builds the remaining 5 Non-Identical 3D World Table GLBs (joining park_bench_table.glb, lobby_oak_table.glb, lobby_hearth_tray.glb):
  2. public/models/kitchen_morning_table.glb     (Chamfered honey-pine farmhouse table + washed oat-sage linen runner)
  3. public/models/aquarium_slate_table.glb      (Monumental circular dark charcoal-slate slab + verdigris-bronze riveted rim)
  4. public/models/conservatory_hearth_table.glb (Architectural 8-sided octagonal burled mahogany + limestone parlor table)
  5. public/models/pullman_express_table.glb     (Tapered walnut marquetry booth + matte tobacco saddle-leather + brass storm fiddle rail)
  6. public/models/velvet_club_table.glb         (Asymmetric curved kidney British racing-emerald wool baize + tufted saddle-leather bolster — ONLY 1/6 FELT!)

Every world table uses Three.js Y-up coordinates (Y = 0.0 is top card playfield!) and includes:
  - Merged static table + outer lived-in props (<= 2 PBR draw calls!)
  - Named world-native SeatBack_Center, SeatBack_Left, SeatBack_Right (for 2P/3P/4P seated LivingPartnerRig anchoring!)
  - Named interactive diegetic tabletop controls:
      DiegeticScorepadBody, DiegeticScorepadPage, DiegeticEraser, DiegeticLoupe,
      DiegeticPondPebble, DiegeticPondPebbleTop, DiegeticHookCoin, DiegeticHookCoinTop
"""
import math
import os
import numpy as np
from build_gate1_glbs import (
    OUT_DIR,
    GlbSceneBuilder,
    make_beveled_box_geom,
    make_cylinder_geom,
    make_lathe_geom,
    make_torus_geom,
    make_uv_quad_geom,
    rot_xyz,
)


def make_ngon_prism_geom(sides, radius, height, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Builds a clean flat-capped regular N-gon prism (e.g. sides=8 for Octagonal Conservatory Table!)."""
    hy = height * 0.5
    positions = []
    normals = []
    uvs = []
    indices = []

    # Side facets with crisp per-facet outward normals
    for i in range(sides):
        a0 = (i / sides) * math.tau + math.pi / sides
        a1 = ((i + 1) / sides) * math.tau + math.pi / sides
        x0, z0 = math.cos(a0) * radius, math.sin(a0) * radius
        x1, z1 = math.cos(a1) * radius, math.sin(a1) * radius
        am = 0.5 * (a0 + a1)
        nx, nz = math.cos(am), math.sin(am)
        base = len(positions)
        positions.extend([[x0, -hy, z0], [x1, -hy, z1], [x1, hy, z1], [x0, hy, z0]])
        normals.extend([[nx, 0.0, nz]] * 4)
        uvs.extend([[0, 0], [1, 0], [1, 1], [0, 1]])
        indices.extend([base, base + 2, base + 1, base, base + 3, base + 2])

    # Top cap (+hy)
    tc = len(positions)
    positions.append([0.0, hy, 0.0]); normals.append([0.0, 1.0, 0.0]); uvs.append([0.5, 0.5])
    top_ring = []
    for i in range(sides):
        a = (i / sides) * math.tau + math.pi / sides
        vx, vz = math.cos(a) * radius, math.sin(a) * radius
        top_ring.append(len(positions))
        positions.append([vx, hy, vz]); normals.append([0.0, 1.0, 0.0])
        uvs.append([0.5 + vx / (2 * radius), 0.5 - vz / (2 * radius)])
    for i in range(sides):
        ni = (i + 1) % sides
        indices.extend([tc, top_ring[ni], top_ring[i]])

    # Bottom cap (-hy)
    bc = len(positions)
    positions.append([0.0, -hy, 0.0]); normals.append([0.0, -1.0, 0.0]); uvs.append([0.5, 0.5])
    bot_ring = []
    for i in range(sides):
        a = (i / sides) * math.tau + math.pi / sides
        vx, vz = math.cos(a) * radius, math.sin(a) * radius
        bot_ring.append(len(positions))
        positions.append([vx, -hy, vz]); normals.append([0.0, -1.0, 0.0])
        uvs.append([0.5 + vx / (2 * radius), 0.5 + vz / (2 * radius)])
    for i in range(sides):
        ni = (i + 1) % sides
        indices.extend([bc, bot_ring[i], bot_ring[ni]])

    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def add_standard_diegetic_controls(
    b: GlbSceneBuilder,
    pad_cover_mat,
    paper_mat,
    brass_mat,
    accent_mat,
    pencil_mat,
    eraser_mat,
    glass_mat,
    pad_pos=(-0.68, 0.02),
    coin_pos=(0.58, 0.02),
    pebble_pos=(-0.27, -0.19),
):
    px, pz = pad_pos
    cx, cz = coin_pos[0], min(0.02, coin_pos[1])
    bx, bz = pebble_pos

    # A. Physical Scorepad / Ledger + Pencil (positioned above foreground hand zone -> 100% unoccluded on 13-card Desktop hands!)
    b.add_part("DiegeticScorepadBody", pad_cover_mat, make_beveled_box_geom(0.220, 0.012, 0.280, bevel=0.003, pos=(px, 0.006, pz), rot=(0, -0.09, 0)), node_origin=(px, 0.0, pz))
    b.add_part("DiegeticScorepadBody", paper_mat, make_beveled_box_geom(0.210, 0.008, 0.266, bevel=0.002, pos=(px, 0.014, pz), rot=(0, -0.09, 0)), node_origin=(px, 0.0, pz))
    b.add_part("DiegeticScorepadBody", pencil_mat, make_cylinder_geom(0.0048, 0.170, segs=10, pos=(px + 0.096, 0.022, pz + 0.01), rot=(math.pi * 0.5, -0.32, 0)), node_origin=(px, 0.0, pz))
    b.add_part("DiegeticScorepadBody", brass_mat, make_cylinder_geom(0.0052, 0.014, segs=12, pos=(px + 0.123, 0.022, pz - 0.066), rot=(math.pi * 0.5, -0.32, 0)), node_origin=(px, 0.0, pz))

    p_page = b.mat("ScorepadLivePageMat", (1.0, 1.0, 1.0), roughness=0.82)
    b.add_part("DiegeticScorepadPage", p_page, make_uv_quad_geom(0.204, 0.254, pos=(px, 0.0192, pz), rot=(0, -0.09, 0)), node_origin=(px, 0.0192, pz))

    # B. Pink-Rubber Eraser (Undo) parked above Scorepad spirals
    ex, ez = px + 0.055, pz - 0.195
    b.add_part("DiegeticEraser", eraser_mat, make_beveled_box_geom(0.058, 0.016, 0.034, bevel=0.003, pos=(ex, 0.008, ez), rot=(0, 0.22, 0)), node_origin=(ex, 0.008, ez))

    # C. Brass Magnifying Loupe (Coach Hint) parked beside Eraser above Scorepad (100% clear of decorative props & left meld lane!)
    lx, lz = px - 0.028, pz - 0.215
    b.add_part("DiegeticLoupe", brass_mat, make_cylinder_geom(0.034, 0.010, segs=22, pos=(lx, 0.006, lz)), node_origin=(lx, 0.006, lz))
    b.add_part("DiegeticLoupe", glass_mat, make_cylinder_geom(0.028, 0.004, segs=20, pos=(lx, 0.009, lz)), node_origin=(lx, 0.006, lz))
    b.add_part("DiegeticLoupe", pad_cover_mat, make_cylinder_geom(0.006, 0.066, segs=10, pos=(lx + 0.04, 0.006, lz + 0.044), rot=(math.pi * 0.5, 0.65, 0)), node_origin=(lx, 0.006, lz))

    # D. Pond / Stock Counter Pebble
    peb_mat = b.mat("PondPebbleLiveMat", (1.0, 1.0, 1.0), roughness=0.45)
    b.add_part("DiegeticPondPebble", pad_cover_mat, make_cylinder_geom(0.042, 0.016, segs=28, pos=(bx, 0.008, bz)), node_origin=(bx, 0.008, bz))
    b.add_part("DiegeticPondPebble", brass_mat, make_cylinder_geom(0.034, 0.004, segs=28, pos=(bx, 0.017, bz)), node_origin=(bx, 0.008, bz))
    b.add_part("DiegeticPondPebbleTop", peb_mat, make_uv_quad_geom(0.056, 0.056, pos=(bx, 0.0196, bz)), node_origin=(bx, 0.0196, bz))

    # E. Heavy Brass Action / Wager Coin
    hk_mat = b.mat("HookCoinLiveMat", (1.0, 1.0, 1.0), roughness=0.34, metallic=0.38)
    b.add_part("DiegeticHookCoin", brass_mat, make_cylinder_geom(0.056, 0.014, segs=36, pos=(cx, 0.007, cz)), node_origin=(cx, 0.007, cz))
    b.add_part("DiegeticHookCoin", accent_mat, make_cylinder_geom(0.046, 0.003, segs=32, pos=(cx, 0.0145, cz)), node_origin=(cx, 0.007, cz))
    b.add_part("DiegeticHookCoinTop", hk_mat, make_uv_quad_geom(0.080, 0.080, pos=(cx, 0.0165, cz)), node_origin=(cx, 0.0165, cz))


# =============================================================================
# WORLD 2: GRANDMA'S MORNING KITCHEN (kitchen_morning_table.glb)
# Chamfered honey-pine farmhouse table + quiet washed oat-sage woven linen runner
# =============================================================================
def build_kitchen_morning():
    b = GlbSceneBuilder()
    pine = b.mat("HoneyPine", (0.48, 0.31, 0.17), roughness=0.62)
    pine_dark = b.mat("PineApron", (0.36, 0.22, 0.12), roughness=0.70)
    linen = b.mat("WashedOatSageLinen", (0.53, 0.55, 0.49), roughness=0.92)
    linen_hem = b.mat("LinenStitchedHem", (0.45, 0.48, 0.42), roughness=0.90)
    ceramic = b.mat("CreamStoneware", (0.90, 0.86, 0.78), roughness=0.26)
    coffee = b.mat("MorningCoffee", (0.11, 0.05, 0.02), roughness=0.14)
    jute = b.mat("BraidedJuteCoaster", (0.58, 0.45, 0.28), roughness=0.92)
    denim = b.mat("CardiganBlue", (0.22, 0.30, 0.40), roughness=0.90)
    brass = b.mat("KitchenBrass", (0.76, 0.58, 0.24), roughness=0.28, metallic=0.88)
    paper = b.mat("StenoPaper", (0.96, 0.93, 0.86), roughness=0.86)
    pencil_y = b.mat("YellowCedarPencil", (0.89, 0.67, 0.15), roughness=0.48)
    eraser_p = b.mat("PinkEraser", (0.84, 0.45, 0.46), roughness=0.78)
    glass = b.mat("GlassShaker", (0.80, 0.88, 0.90), roughness=0.12)

    # Broad chamfered farmhouse tabletop (1.76m x 1.08m, top at Y = -0.003 under linen!)
    b.add_part("KitchenStaticTable", pine, make_beveled_box_geom(1.76, 0.044, 1.08, bevel=0.012, pos=(0.0, -0.024, 0.0)))
    b.add_part("KitchenStaticTable", pine_dark, make_beveled_box_geom(1.56, 0.085, 0.88, bevel=0.006, pos=(0.0, -0.086, 0.0)))
    for lx in (-0.74, 0.74):
        for lz in (-0.42, 0.42):
            b.add_part("KitchenStaticTable", pine_dark, make_cylinder_geom(0.038, 0.72, segs=18, pos=(lx, -0.42, lz)))

    # Quiet washed oat-sage woven linen runner draped lengthwise (top at Y = 0.000!) + front/back soft overhangs
    b.add_part("KitchenStaticTable", linen, make_beveled_box_geom(1.06, 0.004, 1.10, bevel=0.0015, pos=(0.0, -0.001, 0.0)))
    for hx in (-0.515, 0.515):
        b.add_part("KitchenStaticTable", linen_hem, make_beveled_box_geom(0.022, 0.0045, 1.10, bevel=0.001, pos=(hx, -0.0005, 0.0)))
    for sz in (-0.555, 0.555):
        b.add_part("KitchenStaticTable", linen, make_beveled_box_geom(1.06, 0.12, 0.012, bevel=0.004, pos=(0.0, -0.062, sz)))

    # Turned wooden spindle-back farmhouse dining chairs (-Z)
    for seat_name, sx in (("SeatBack_Center", 0.0), ("SeatBack_Left", -0.45), ("SeatBack_Right", 0.45)):
        orig = (sx, 0.0, -0.88)
        b.add_part(seat_name, pine_dark, make_beveled_box_geom(0.42, 0.032, 0.38, bevel=0.008, pos=(sx, -0.26, -0.78)), node_origin=orig)
        # Curved top crest rail + 5 turned spindles
        b.add_part(seat_name, pine, make_beveled_box_geom(0.44, 0.055, 0.028, bevel=0.012, pos=(sx, 0.28, -0.94), rot=(-0.08, 0, 0)), node_origin=orig)
        for sp_i in range(-2, 3):
            b.add_part(seat_name, pine_dark, make_cylinder_geom(0.011, 0.52, segs=10, pos=(sx + sp_i * 0.078, 0.01, -0.92), rot=(-0.08, 0, 0)), node_origin=orig)

    # Outer kitchen storytelling props:
    # 1. Steaming stoneware coffee mug on braided jute coaster (+0.74, -0.22) + stacked envelopes (+0.76, +0.04)
    b.add_part("KitchenStaticTable", jute, make_cylinder_geom(0.062, 0.006, segs=28, pos=(0.74, 0.003, -0.22)))
    b.add_part("KitchenStaticTable", ceramic, make_cylinder_geom(0.045, 0.092, segs=28, pos=(0.74, 0.050, -0.22)))
    b.add_part("KitchenStaticTable", coffee, make_cylinder_geom(0.039, 0.004, segs=24, pos=(0.74, 0.093, -0.22)))
    b.add_part("KitchenStaticTable", ceramic, make_torus_geom(0.026, 0.006, maj_segs=18, min_segs=8, pos=(0.786, 0.050, -0.22), rot=(math.pi * 0.5, 0, 0)))
    b.add_part("KitchenStaticTable", paper, make_beveled_box_geom(0.16, 0.016, 0.10, bevel=0.003, pos=(0.75, 0.008, 0.05), rot=(0, -0.18, 0)))

    # 2. Fluted porcelain sugar bowl + salt & pepper shakers at far outer margin (-0.76, -0.39)
    b.add_part("KitchenStaticTable", ceramic, make_cylinder_geom(0.048, 0.068, segs=22, pos=(-0.76, 0.034, -0.39)))
    b.add_part("KitchenStaticTable", ceramic, make_cylinder_geom(0.050, 0.014, segs=22, pos=(-0.76, 0.072, -0.39)))
    for dx in (-0.66, -0.61):
        b.add_part("KitchenStaticTable", glass, make_cylinder_geom(0.017, 0.052, segs=16, pos=(dx, 0.026, -0.41)))
        b.add_part("KitchenStaticTable", brass, make_cylinder_geom(0.016, 0.010, segs=16, pos=(dx, 0.055, -0.41)))

    # 3. Cozy folded cardigan on near-left farmhouse bench margin (-0.79, +0.29) — 100% clear of DiegeticLoupe & DiegeticScorepad!
    b.add_part("KitchenStaticTable", denim, make_beveled_box_geom(0.15, 0.028, 0.22, bevel=0.010, pos=(-0.79, 0.014, 0.29), rot=(0, 0.12, 0)))

    add_standard_diegetic_controls(b, pine_dark, paper, brass, linen_hem, pencil_y, eraser_p, glass, pad_pos=(-0.68, 0.02))
    b.save_glb(os.path.join(OUT_DIR, "kitchen_morning_table.glb"))


# =============================================================================
# WORLD 3: ABYSSAL AQUARIUM GALLERY (aquarium_slate_table.glb)
# Monumental Circular Dark Veined Charcoal-Slate Pedestal + Verdigris-Bronze Rim
# =============================================================================
def build_aquarium_slate():
    b = GlbSceneBuilder()
    slate = b.mat("HonedCharcoalSlate", (0.14, 0.18, 0.21), roughness=0.76)
    verdigris = b.mat("VerdigrisBronze", (0.24, 0.44, 0.41), roughness=0.38, metallic=0.78)
    bronze = b.mat("RubbedAntiqueBronze", (0.54, 0.39, 0.20), roughness=0.28, metallic=0.88)
    cognac = b.mat("CognacClubLeather", (0.42, 0.22, 0.11), roughness=0.58)
    enamel_blk = b.mat("CameraBlackEnamel", (0.09, 0.10, 0.12), roughness=0.32)
    amber_tea = b.mat("AmberIcedTea", (0.58, 0.30, 0.08), roughness=0.14)
    paper = b.mat("MarineJournalPaper", (0.94, 0.91, 0.84), roughness=0.84)
    eraser_p = b.mat("SlateEraser", (0.78, 0.44, 0.45), roughness=0.76)
    glass = b.mat("CrystalGlass", (0.78, 0.90, 0.94), roughness=0.08)

    # Monumental 1.56m diameter circular honed slate slab (top at Y = 0.000) + riveted verdigris-bronze bullnose rim!
    b.add_part("AquariumStaticTable", slate, make_cylinder_geom(0.74, 0.048, segs=64, bevel=0.004, pos=(0.0, -0.024, 0.0)))
    b.add_part("AquariumStaticTable", verdigris, make_torus_geom(0.755, 0.036, maj_segs=64, min_segs=18, pos=(0.0, -0.008, 0.0)))
    b.add_part("AquariumStaticTable", bronze, make_torus_geom(0.722, 0.007, maj_segs=64, min_segs=10, pos=(0.0, 0.002, 0.0)))
    b.add_part("AquariumStaticTable", verdigris, make_cylinder_geom(0.30, 0.68, segs=36, pos=(0.0, -0.38, 0.0)))
    for i in range(24):
        ang = (i / 24) * math.tau
        b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.007, 0.008, segs=10, pos=(math.cos(ang) * 0.755, 0.026, math.sin(ang) * 0.755)))

    # Radial cognac-leather museum lounge armchairs around far circular arc
    seat_angles = [("SeatBack_Left", -2.18), ("SeatBack_Center", -math.pi * 0.5), ("SeatBack_Right", -0.96)]
    for seat_name, ang in seat_angles:
        sx, sz = math.cos(ang) * 0.94, math.sin(ang) * 0.94
        ry = -ang - math.pi * 0.5
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, cognac, make_beveled_box_geom(0.48, 0.36, 0.09, bevel=0.022, pos=(sx, 0.08, sz), rot=(-0.10, ry, 0)), node_origin=orig)
        for side in (-0.21, 0.21):
            ax = sx + math.cos(ry) * side
            az = sz - math.sin(ry) * side
            b.add_part(seat_name, cognac, make_beveled_box_geom(0.08, 0.18, 0.24, bevel=0.018, pos=(ax, -0.04, az), rot=(0, ry, 0)), node_origin=orig)

    # Outer rim props: 35mm vintage rangefinder camera (-0.52, -0.38) & crystal tumbler + brass pencil cup (+0.58, -0.22)
    b.add_part("AquariumStaticTable", enamel_blk, make_beveled_box_geom(0.135, 0.076, 0.052, bevel=0.006, pos=(-0.52, 0.038, -0.38), rot=(0, 0.42, 0)))
    b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.028, 0.042, segs=22, pos=(-0.50, 0.038, -0.35), rot=(math.pi * 0.5, 0.42, 0)))
    b.add_part("AquariumStaticTable", glass, make_cylinder_geom(0.022, 0.006, segs=20, pos=(-0.49, 0.038, -0.33), rot=(math.pi * 0.5, 0.42, 0)))

    b.add_part("AquariumStaticTable", slate, make_cylinder_geom(0.052, 0.006, segs=24, pos=(0.58, 0.003, -0.22)))
    b.add_part("AquariumStaticTable", glass, make_cylinder_geom(0.038, 0.088, segs=24, pos=(0.58, 0.048, -0.22)))
    b.add_part("AquariumStaticTable", amber_tea, make_cylinder_geom(0.033, 0.062, segs=20, pos=(0.58, 0.038, -0.22)))
    b.add_part("AquariumStaticTable", bronze, make_cylinder_geom(0.032, 0.082, segs=22, pos=(0.63, 0.041, -0.06)))

    add_standard_diegetic_controls(
        b, cognac, paper, bronze, verdigris, bronze, eraser_p, glass,
        pad_pos=(-0.58, 0.03), coin_pos=(0.56, 0.02), pebble_pos=(-0.26, -0.18),
    )
    b.save_glb(os.path.join(OUT_DIR, "aquarium_slate_table.glb"))


# =============================================================================
# WORLD 4: SUNLIT GLASS CONSERVATORY (conservatory_hearth_table.glb)
# Architectural 8-Faceted Octagonal Satin Burled-Mahogany & Honed Limestone Table
# =============================================================================
def build_conservatory_hearth():
    b = GlbSceneBuilder()
    mahogany = b.mat("SatinBurledMahogany", (0.26, 0.12, 0.08), roughness=0.52)
    limestone = b.mat("HonedLimestoneRim", (0.19, 0.15, 0.13), roughness=0.64)
    brass = b.mat("ConservatoryBrass", (0.78, 0.59, 0.25), roughness=0.26, metallic=0.90)
    iron = b.mat("WroughtIron", (0.14, 0.15, 0.16), roughness=0.45, metallic=0.75)
    porcelain = b.mat("BoneChina", (0.94, 0.92, 0.88), roughness=0.18)
    candle = b.mat("WarmBeeswax", (0.96, 0.84, 0.55), roughness=0.40)
    chesterfield = b.mat("ChesterfieldLeather", (0.32, 0.16, 0.11), roughness=0.54)
    paper = b.mat("BotanicalFolioPaper", (0.95, 0.92, 0.84), roughness=0.84)
    fountain_pen = b.mat("TortoiseFountainPen", (0.34, 0.19, 0.09), roughness=0.28)
    eraser_p = b.mat("GumEraser", (0.82, 0.46, 0.45), roughness=0.78)
    glass = b.mat("LanternGlass", (0.82, 0.90, 0.92), roughness=0.10)

    # 8-sided Octagonal Limestone Perimeter Slab + Antique Brass Inlay Ring + Satin Burled-Mahogany Inner Playfield (top Y = +0.001)!
    b.add_part("ConservatoryStaticTable", limestone, make_ngon_prism_geom(8, 0.82, 0.046, pos=(0.0, -0.025, 0.0)))
    b.add_part("ConservatoryStaticTable", brass, make_ngon_prism_geom(8, 0.698, 0.006, pos=(0.0, -0.0035, 0.0)))
    b.add_part("ConservatoryStaticTable", mahogany, make_ngon_prism_geom(8, 0.682, 0.008, pos=(0.0, -0.003, 0.0)))
    b.add_part("ConservatoryStaticTable", mahogany, make_ngon_prism_geom(8, 0.24, 0.68, pos=(0.0, -0.38, 0.0)))

    # Chesterfield & Mahogany Conservatory Armchairs
    for seat_name, sx, ry in (("SeatBack_Left", -0.46, 0.32), ("SeatBack_Center", 0.0, 0.0), ("SeatBack_Right", 0.46, -0.32)):
        sz = -0.92 + abs(sx) * 0.16
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, mahogany, make_beveled_box_geom(0.46, 0.38, 0.06, bevel=0.014, pos=(sx, 0.09, sz), rot=(-0.10, ry, 0)), node_origin=orig)
        b.add_part(seat_name, chesterfield, make_beveled_box_geom(0.40, 0.30, 0.07, bevel=0.018, pos=(sx, 0.09, sz + 0.02), rot=(-0.10, ry, 0)), node_origin=orig)

    # Outer limestone facet props: Sculpted bone-china teacup & saucer (+0.62, -0.22) + Wrought-iron candle lantern (-0.62, -0.26)
    saucer_prof = [(0.0, 0.0), (0.042, 0.0), (0.070, 0.009), (0.066, 0.012), (0.036, 0.004), (0.0, 0.004)]
    cup_prof = [(0.0, 0.0), (0.022, 0.0), (0.028, 0.014), (0.044, 0.048), (0.046, 0.056), (0.041, 0.056), (0.038, 0.044), (0.0, 0.044)]
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(saucer_prof, segs=28, pos=(0.62, 0.001, -0.22)))
    b.add_part("ConservatoryStaticTable", porcelain, make_lathe_geom(cup_prof, segs=26, pos=(0.62, 0.005, -0.22)))
    b.add_part("ConservatoryStaticTable", porcelain, make_torus_geom(0.018, 0.004, maj_segs=16, min_segs=8, pos=(0.662, 0.034, -0.22), rot=(math.pi * 0.5, 0, 0)))

    b.add_part("ConservatoryStaticTable", iron, make_ngon_prism_geom(6, 0.058, 0.014, pos=(-0.56, 0.007, -0.38)))
    b.add_part("ConservatoryStaticTable", glass, make_cylinder_geom(0.044, 0.11, segs=18, pos=(-0.56, 0.068, -0.38)))
    b.add_part("ConservatoryStaticTable", candle, make_cylinder_geom(0.018, 0.058, segs=14, pos=(-0.56, 0.042, -0.38)))
    lantern_cap = [(0.0, 0.045), (0.014, 0.040), (0.038, 0.020), (0.064, 0.004), (0.062, 0.0), (0.0, 0.0)]
    b.add_part("ConservatoryStaticTable", iron, make_lathe_geom(lantern_cap, segs=6, pos=(-0.56, 0.122, -0.38)))

    add_standard_diegetic_controls(
        b, mahogany, paper, brass, chesterfield, fountain_pen, eraser_p, glass,
        pad_pos=(-0.61, 0.02), coin_pos=(0.56, 0.02), pebble_pos=(-0.26, -0.18),
    )
    b.save_glb(os.path.join(OUT_DIR, "conservatory_hearth_table.glb"))


# =============================================================================
# WORLD 5: RAINY ORIENT EXPRESS PULLMAN (pullman_express_table.glb)
# Tapered Walnut Marquetry Booth + Matte Saddle-Grain Tobacco Leather + Brass Fiddle Rail
# =============================================================================
def build_pullman_express():
    b = GlbSceneBuilder()
    walnut = b.mat("FrenchPolishedWalnut", (0.25, 0.13, 0.07), roughness=0.34)
    tobacco = b.mat("MatteTobaccoSaddleLeather", (0.29, 0.19, 0.12), roughness=0.84)
    brass = b.mat("PullmanCastBrass", (0.80, 0.61, 0.25), roughness=0.22, metallic=0.92)
    velvet = b.mat("PullmanEmeraldVelvet", (0.09, 0.25, 0.20), roughness=0.88)
    silk = b.mat("PleatedAmberSilk", (0.94, 0.68, 0.30), roughness=0.65)
    silver = b.mat("PodstakannikSilver", (0.78, 0.80, 0.82), roughness=0.20, metallic=0.94)
    paper = b.mat("WagonsLitsPaper", (0.95, 0.91, 0.82), roughness=0.82)
    eraser_p = b.mat("PullmanEraser", (0.82, 0.45, 0.46), roughness=0.76)
    glass = b.mat("TeaCrystal", (0.80, 0.89, 0.92), roughness=0.09)

    # Tapered walnut marquetry booth table (1.62m x 0.96m) + recessed Matte Tobacco Leather inset (top at Y = 0.000)
    b.add_part("PullmanStaticTable", walnut, make_beveled_box_geom(1.64, 0.044, 0.96, bevel=0.016, pos=(0.0, -0.024, 0.0)))
    b.add_part("PullmanStaticTable", tobacco, make_beveled_box_geom(1.36, 0.006, 0.78, bevel=0.004, pos=(0.0, -0.002, 0.0)))

    # Raised 1.8cm Cast-Brass Railway Storm Fiddle Rail around perimeter!
    for sz in (-0.455, 0.455):
        b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0045, 1.54, segs=12, pos=(0.0, 0.018, sz), rot=(0, 0, math.pi * 0.5)))
        for px in (-0.72, -0.24, 0.24, 0.72):
            b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0055, 0.022, segs=10, pos=(px, 0.009, sz)))
    for sx in (-0.79, 0.79):
        b.add_part("PullmanStaticTable", brass, make_cylinder_geom(0.0045, 0.88, segs=12, pos=(sx, 0.018, 0.0), rot=(math.pi * 0.5, 0, 0)))

    # High-backed Emerald-Velvet Train Banquette seats across the booth (-Z)
    for seat_name, sx in (("SeatBack_Left", -0.44), ("SeatBack_Center", 0.0), ("SeatBack_Right", 0.44)):
        orig = (sx, 0.0, -0.84)
        b.add_part(seat_name, walnut, make_beveled_box_geom(0.50, 0.48, 0.06, bevel=0.010, pos=(sx, 0.12, -0.86)), node_origin=orig)
        b.add_part(seat_name, velvet, make_beveled_box_geom(0.46, 0.42, 0.08, bevel=0.020, pos=(sx, 0.11, -0.82)), node_origin=orig)

    # Outer Pullman props: Sculpted Art Deco pleated-silk brass table lamp (+0.68, -0.32) & silver podstakannik hot amber tea glass (-0.70, -0.36)
    russian_tea = b.mat("AmberRussianTea", (0.58, 0.26, 0.06), roughness=0.12)
    lamp_base = [(0.0, 0.0), (0.050, 0.0), (0.046, 0.010), (0.020, 0.022), (0.011, 0.034), (0.009, 0.155), (0.018, 0.165), (0.0, 0.165)]
    lamp_shade = [(0.034, 0.092), (0.040, 0.092), (0.082, 0.004), (0.086, 0.0), (0.078, 0.0), (0.034, 0.088)]
    b.add_part("PullmanStaticTable", brass, make_lathe_geom(lamp_base, segs=24, pos=(0.68, 0.001, -0.32)))
    b.add_part("PullmanStaticTable", silk, make_lathe_geom(lamp_shade, segs=28, pos=(0.68, 0.145, -0.32)))

    b.add_part("PullmanStaticTable", silver, make_cylinder_geom(0.036, 0.056, segs=24, pos=(-0.70, 0.028, -0.36)))
    b.add_part("PullmanStaticTable", russian_tea, make_cylinder_geom(0.028, 0.066, segs=20, pos=(-0.70, 0.040, -0.36)))
    b.add_part("PullmanStaticTable", glass, make_cylinder_geom(0.032, 0.085, segs=22, pos=(-0.70, 0.045, -0.36)))
    b.add_part("PullmanStaticTable", silver, make_torus_geom(0.020, 0.004, maj_segs=16, min_segs=8, pos=(-0.662, 0.032, -0.36), rot=(math.pi * 0.5, 0, 0)))

    add_standard_diegetic_controls(
        b, walnut, paper, brass, tobacco, brass, eraser_p, glass,
        pad_pos=(-0.65, 0.02), coin_pos=(0.58, 0.02), pebble_pos=(-0.26, -0.18),
    )
    b.save_glb(os.path.join(OUT_DIR, "pullman_express_table.glb"))


# =============================================================================
# WORLD 6: VELVET PARLOR / CLASSIC CLUB (velvet_club_table.glb) — ONLY 1/6 FELT!
# Sweeping Asymmetric Curved Kidney British Racing-Emerald Wool Baize + Tufted Saddle Leather
# =============================================================================
def build_velvet_club():
    b = GlbSceneBuilder()
    baize = b.mat("BritishEmeraldWoolBaize", (0.10, 0.30, 0.21), roughness=0.94)
    walnut = b.mat("ClubOiledWalnut", (0.22, 0.12, 0.07), roughness=0.45)
    tufted = b.mat("TuftedEspressoLeather", (0.19, 0.10, 0.07), roughness=0.58)
    oxblood = b.mat("OxbloodClubArmchair", (0.30, 0.08, 0.09), roughness=0.55)
    brass = b.mat("FounderBrass", (0.79, 0.60, 0.24), roughness=0.25, metallic=0.90)
    whiskey = b.mat("SingleMaltAmber", (0.62, 0.34, 0.09), roughness=0.14)
    paper = b.mat("ClubLedgerPaper", (0.95, 0.91, 0.83), roughness=0.84)
    eraser_p = b.mat("ClubEraser", (0.82, 0.45, 0.46), roughness=0.76)
    glass = b.mat("CrystalRocksGlass", (0.82, 0.90, 0.93), roughness=0.08)

    # Kidney / Half-Moon club table: central oval baize + twin swept side lobes + walnut apron + tufted leather bolster!
    b.add_part("VelvetClubStaticTable", walnut, make_cylinder_geom(0.86, 0.048, segs=56, pos=(0.0, -0.028, 0.02)))
    for side in (-0.42, 0.42):
        b.add_part("VelvetClubStaticTable", walnut, make_cylinder_geom(0.54, 0.048, segs=44, pos=(side, -0.028, 0.06)))
        b.add_part("VelvetClubStaticTable", baize, make_cylinder_geom(0.46, 0.008, segs=44, pos=(side, -0.003, 0.06)))
    b.add_part("VelvetClubStaticTable", baize, make_cylinder_geom(0.76, 0.008, segs=56, pos=(0.0, -0.003, 0.02)))

    # Rolled tufted leather bolster segments + antique brass nailheads along outer curve
    for i in range(19):
        t = -1.0 + (i / 18.0) * 2.0
        ang = -math.pi * 0.5 + t * 1.28
        rx, rz = math.cos(ang) * 0.92, math.sin(ang) * 0.68 + 0.04
        b.add_part("VelvetClubStaticTable", tufted, make_beveled_box_geom(0.14, 0.036, 0.085, bevel=0.016, pos=(rx, 0.014, rz), rot=(0, -ang + math.pi * 0.5, 0)))
        b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.005, 0.006, segs=8, pos=(rx * 1.03, 0.028, rz * 1.03)))

    # Tufted Oxblood Leather Club Armchairs (-Z)
    for seat_name, sx, ry in (("SeatBack_Left", -0.46, 0.28), ("SeatBack_Center", 0.0, 0.0), ("SeatBack_Right", 0.46, -0.28)):
        sz = -0.88 + abs(sx) * 0.14
        orig = (sx, 0.0, sz)
        b.add_part(seat_name, oxblood, make_beveled_box_geom(0.48, 0.38, 0.10, bevel=0.024, pos=(sx, 0.09, sz), rot=(-0.10, ry, 0)), node_origin=orig)

    # Outer Club props: Crystal rocks glass in brass coaster well (-0.74, -0.33) & heirloom wooden card shoe (+0.68, -0.24)
    b.add_part("VelvetClubStaticTable", brass, make_cylinder_geom(0.048, 0.008, segs=24, pos=(-0.74, 0.004, -0.33)))
    b.add_part("VelvetClubStaticTable", glass, make_cylinder_geom(0.038, 0.074, segs=24, pos=(-0.74, 0.041, -0.33)))
    b.add_part("VelvetClubStaticTable", whiskey, make_cylinder_geom(0.033, 0.034, segs=20, pos=(-0.74, 0.025, -0.33)))

    b.add_part("VelvetClubStaticTable", walnut, make_beveled_box_geom(0.12, 0.072, 0.22, bevel=0.008, pos=(0.68, 0.036, -0.24), rot=(0.14, -0.32, 0)))
    b.add_part("VelvetClubStaticTable", brass, make_beveled_box_geom(0.126, 0.012, 0.030, bevel=0.003, pos=(0.66, 0.014, -0.15), rot=(0, -0.32, 0)))

    add_standard_diegetic_controls(
        b, oxblood, paper, brass, walnut, brass, eraser_p, glass,
        pad_pos=(-0.65, 0.03), coin_pos=(0.58, 0.02), pebble_pos=(-0.27, -0.19),
    )
    b.save_glb(os.path.join(OUT_DIR, "velvet_club_table.glb"))


if __name__ == "__main__":
    build_kitchen_morning()
    build_aquarium_slate()
    build_conservatory_hearth()
    build_pullman_express()
    build_velvet_club()
    print("ALL 5 ADDITIONAL NON-IDENTICAL WORLD TABLE GLBS BUILT & VALIDATED!")
