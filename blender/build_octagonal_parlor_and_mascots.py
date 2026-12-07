"""
Blender 5.3.0 — THE CLASSICS Original Luxury Octagonal Marquetry Parlor Table,
Precision Tournament Clay Chips, and 4 Sculpted Animated 3D Parlor Mascot Busts!
"""
import math
import os
import json
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.45, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def smooth_obj(obj, subd=0):
    bpy.context.view_layer.objects.active = obj
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if subd > 0:
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = subd
        mod.render_levels = subd
        bpy.ops.object.modifier_apply(modifier=mod.name)


def export_glb(filepath):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"Exported {filepath} ({os.path.getsize(filepath)} bytes)")


def add_sphere(name, loc, scale, mat, segs=24, rings=16, parent=None, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cylinder(name, loc, radius, depth, mat, verts=28, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cone(name, loc, r1, r2, depth, mat, verts=24, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if parent:
        obj.parent = parent
    return obj


def add_torus(name, loc, major_r, minor_r, mat, parent=None, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=32, minor_segments=14,
        major_radius=major_r, minor_radius=minor_r,
        location=loc, rotation=rot,
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    if parent:
        obj.parent = parent
    return obj


# ============================================================================
# 1. ORIGINAL OCTAGONAL ANTIQUE MARQUETRY PARLOR CARD TABLE (parlor_table.glb)
#    NOT a generic round poker donut! 8 faceted mahogany rails, inlaid brass
#    miter corner brackets, sunken corner brass coaster wells, stitched bolster!
# ============================================================================
def build_octagonal_parlor_table():
    reset_scene()
    mat_felt = make_mat("FeltMat", (0.06, 0.25, 0.21), roughness=0.92, metallic=0.0)
    mat_wood = make_mat("HardwoodMat", (0.20, 0.10, 0.05), roughness=0.34, metallic=0.04, coat=0.5)
    mat_bolster = make_mat("BolsterLeatherMat", (0.11, 0.06, 0.04), roughness=0.42, metallic=0.04, coat=0.25)
    mat_brass = make_mat("AntiqueBrassMat", (0.76, 0.58, 0.24), roughness=0.26, metallic=0.90)

    # Rotate octagon by 22.5 deg (pi/8) so flat sides face the player (South) and opponent (North)!
    OCT_ROT = math.pi / 8.0
    INNER_R = 1.18   # generous octagonal wool felt playfield
    RAIL_R = 1.33    # satin inlaid mahogany octagonal frame
    BOLSTER_R = 1.50 # plush hand-stitched espresso-leather octagonal armrest

    # 1. Octagonal Felt Surface (clean planar UVs 0..1 across [-INNER_R..+INNER_R] so felt texture & inlay map 1:1!)
    bm = bmesh.new()
    # Center vertex + concentric rings for smooth lighting & exact octagonal edge
    rings = [0.26, 0.58, 0.88, INNER_R]
    center_v = bm.verts.new((0.0, 0.0, 0.0))
    ring_verts = []
    segs = 32  # 4 subdivisions per octagon edge for crisp planar normals
    for rr in rings:
        rv = []
        for i in range(segs):
            # Octagonal radius interpolation for outer ring, circular blend inner
            t_blend = (rr / INNER_R) ** 2.2
            ang = OCT_ROT + (2.0 * math.pi * i) / segs
            # Distance to octagon edge at angle ang
            sector = ((ang - OCT_ROT) % (math.pi / 4.0)) - (math.pi / 8.0)
            oct_scale = math.cos(math.pi / 8.0) / max(0.01, math.cos(sector))
            r_eff = rr * (1.0 - t_blend + t_blend * oct_scale)
            rv.append(bm.verts.new((math.cos(ang) * r_eff, math.sin(ang) * r_eff, 0.0)))
        ring_verts.append(rv)

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((center_v, ring_verts[0][i], ring_verts[0][ni]))
    for r_idx in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ring_verts[r_idx][i], ring_verts[r_idx + 1][i], ring_verts[r_idx + 1][ni], ring_verts[r_idx][ni]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    uv_extent = INNER_R * 1.03
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = 0.5 + co.x / (2.0 * uv_extent)
            v = 0.5 + co.y / (2.0 * uv_extent)
            loop[uv_layer].uv = (u, v)

    felt_mesh = bpy.data.meshes.new("FeltSurface")
    bm.to_mesh(felt_mesh)
    bm.free()
    felt_obj = bpy.data.objects.new("FeltSurface", felt_mesh)
    bpy.context.collection.objects.link(felt_obj)
    felt_obj.data.materials.append(mat_felt)
    smooth_obj(felt_obj)

    def make_oct_profile_ring(name, profile_rz, mat, smooth_sub=False):
        """Sweeps a 2D (radius_scale_from_oct_apothem, z) profile cleanly around the 8-sided octagon."""
        bm2 = bmesh.new()
        n_sides = 8
        verts_grid = []
        # Create 8 sharp mitered corners (with tight chamfered corners = 16 verts around)
        corner_angles = []
        for k in range(n_sides):
            base_a = OCT_ROT + k * (math.pi / 4.0)
            corner_angles.append(base_a - 0.032)
            corner_angles.append(base_a + 0.032)
        n_ang = len(corner_angles)
        for ang in corner_angles:
            sector = ((ang - OCT_ROT) % (math.pi / 4.0)) - (math.pi / 8.0)
            oct_scale = math.cos(math.pi / 8.0) / max(0.01, math.cos(sector))
            ring_v = []
            for (r_base, z_val) in profile_rz:
                r = r_base * oct_scale
                ring_v.append(bm2.verts.new((math.cos(ang) * r, math.sin(ang) * r, z_val)))
            verts_grid.append(ring_v)

        p_len = len(profile_rz)
        for i in range(n_ang):
            ni = (i + 1) % n_ang
            for j in range(p_len):
                nj = (j + 1) % p_len
                bm2.faces.new((verts_grid[i][j], verts_grid[ni][j], verts_grid[ni][nj], verts_grid[i][nj]))

        uv2 = bm2.loops.layers.uv.new("UVMap")
        for f in bm2.faces:
            for l in f.loops:
                co = l.vert.co
                l[uv2].uv = (co.x * 0.55 + 0.5, co.y * 0.55 + 0.5)

        m = bpy.data.meshes.new(name)
        bm2.to_mesh(m)
        bm2.free()
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)
        smooth_obj(o, subd=1 if smooth_sub else 0)
        return o

    # 2. Inner Brass Marquetry Trim Bezel right where baize meets mahogany rail
    make_oct_profile_ring(
        "InnerRailBrassTrim",
        [
            (INNER_R - 0.008, 0.000),
            (INNER_R + 0.010, 0.000),
            (INNER_R + 0.010, 0.014),
            (INNER_R - 0.004, 0.012),
        ],
        mat_brass,
    )

    # 3. Sculpted Stepped Octagonal Mahogany Marquetry Rail (classic antique card table wood!)
    make_oct_profile_ring(
        "HardwoodOctagonalRail",
        [
            (INNER_R + 0.006, -0.045),
            (RAIL_R + 0.025, -0.045),
            (RAIL_R + 0.025, 0.036),
            (RAIL_R - 0.015, 0.044),
            (INNER_R + 0.032, 0.040),
            (INNER_R + 0.008, 0.014),
        ],
        mat_wood,
    )

    # 4. Plush Padded Espresso-Leather Octagonal Bolster Cushion along outer edge
    make_oct_profile_ring(
        "BolsterLeatherCushion",
        [
            (RAIL_R + 0.015, -0.035),
            (BOLSTER_R + 0.010, -0.025),
            (BOLSTER_R + 0.024, 0.018),
            (BOLSTER_R - 0.005, 0.056),
            (RAIL_R + 0.068, 0.062),
            (RAIL_R + 0.018, 0.036),
        ],
        mat_bolster,
        smooth_sub=True,
    )

    # 5. Eight Mitered Antique-Brass Corner Escutcheon Plates + Sunken Brass Coaster Wells at the 4 diagonal corners!
    for k in range(8):
        ang = OCT_ROT + k * (math.pi / 4.0) + (math.pi / 8.0)
        # Corner vertex angle is actually OCT_ROT + k*(pi/4)
        c_ang = OCT_ROT + k * (math.pi / 4.0)
        # Distance to corner on mahogany rail center
        r_corner = (INNER_R + RAIL_R) * 0.505 / math.cos(math.pi / 8.0)
        cx = math.cos(c_ang) * r_corner
        cy = math.sin(c_ang) * r_corner
        # Brass corner decorative diamond stud plate
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, cy, 0.045), rotation=(0, 0, c_ang + math.pi / 4.0))
        plate = bpy.context.active_object
        plate.name = f"BrassCornerPlate_{k}"
        plate.scale = (0.048, 0.048, 0.006)
        plate.data.materials.append(mat_brass)
        smooth_obj(plate)

        # On the 4 diagonal corners (odd k), add a recessed antique-brass drink/chip coaster bezel!
        if k % 2 == 1:
            r_well = (INNER_R + RAIL_R) * 0.495 / math.cos(math.pi / 8.0) * 0.96
            wx = math.cos(c_ang) * r_well
            wy = math.sin(c_ang) * r_well
            add_torus(f"BrassCoasterRim_{k}", (wx, wy, 0.045), 0.042, 0.0055, mat_brass)

    # 6. Octagonal Pedestal Apron underneath
    add_cylinder("PedestalApron", (0, 0, -0.14), 1.08, 0.22, mat_wood, verts=8, rot=(0, 0, OCT_ROT))

    export_glb(os.path.join(OUT_DIR, "parlor_table.glb"))


# ============================================================================
# 2. PRECISION CASINO CLAY CHIPS (clay_chips.glb) — authentic solid milled
#    tournament clay chips with recessed center brass emblem (NOT hollow donuts!)
# ============================================================================
def build_precision_clay_chips():
    reset_scene()
    mat_crimson = make_mat("ChipCrimson", (0.58, 0.09, 0.11), roughness=0.48, metallic=0.02)
    mat_emerald = make_mat("ChipEmerald", (0.07, 0.34, 0.20), roughness=0.48, metallic=0.02)
    mat_ivory = make_mat("ChipIvory", (0.88, 0.84, 0.75), roughness=0.46, metallic=0.02)
    mat_navy = make_mat("ChipNavy", (0.09, 0.16, 0.34), roughness=0.48, metallic=0.02)
    mat_brass = make_mat("ChipEmblemBrass", (0.80, 0.62, 0.26), roughness=0.25, metallic=0.88)

    def make_single_chip(name, loc, body_mat, spot_mat):
        # Authentic 39mm diameter x 3.3mm height ratio scaled cleanly
        r = 0.021
        h = 0.0038
        chip = add_cylinder(name, loc, r, h, body_mat, verts=32)
        # Subtle ivory center inlay medallion (flush, NOT a hollow hole!)
        inlay = add_cylinder(f"{name}_Inlay", (loc[0], loc[1], loc[2] + h * 0.44), r * 0.56, 0.0008, mat_ivory, verts=28)
        inlay.parent = None
        emb = add_cylinder(f"{name}_Emblem", (loc[0], loc[1], loc[2] + h * 0.50), r * 0.30, 0.0006, mat_brass, verts=24)
        # 6 crisp edge-spot stripes
        for s in range(6):
            a = (math.pi * 2.0 * s) / 6.0
            sx = loc[0] + math.cos(a) * (r * 0.90)
            sy = loc[1] + math.sin(a) * (r * 0.90)
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx, sy, loc[2]), rotation=(0, 0, a))
            spot = bpy.context.active_object
            spot.name = f"{name}_Spot_{s}"
            spot.scale = (0.0052, 0.0042, h * 1.02)
            spot.data.materials.append(spot_mat)
        return chip

    # Neat stack of 6 crimson/navy/ivory chips + 1 relaxed offset emerald chip beside it
    stack_mats = [mat_navy, mat_crimson, mat_ivory, mat_crimson, mat_emerald, mat_crimson]
    for i, m in enumerate(stack_mats):
        jitter_x = math.sin(i * 2.1) * 0.0012
        jitter_y = math.cos(i * 1.7) * 0.0012
        make_single_chip(f"ChipStack_{i}", (jitter_x, jitter_y, 0.0019 + i * 0.0039), m, mat_ivory if m != mat_ivory else mat_crimson)

    # Second neat 3-chip emerald/gold accent stack slightly forward-left
    for i, m in enumerate([mat_emerald, mat_ivory, mat_emerald]):
        make_single_chip(f"ChipSide_{i}", (-0.048, 0.012, 0.0019 + i * 0.0039), m, mat_ivory if m != mat_ivory else mat_emerald)

    export_glb(os.path.join(OUT_DIR, "clay_chips.glb"))


# ============================================================================
# 3. FOUR SCULPTED 3D ANIMATED PARLOR CHARACTER BUSTS (mascot_*.glb)
#    Luxury collectible painted ceramic/velvet tabletop figurines seated
#    physically across the octagonal mahogany rail! Named bones/groups:
#    BodyRoot, HeadRoot, EarL, EarR, EyeL, EyeR, Accessory
# ============================================================================
def build_base_bust(coat_color, trim_color, shirt_color, tie_color):
    mat_pedestal = make_mat("BustWoodBase", (0.14, 0.07, 0.04), roughness=0.30, metallic=0.05, coat=0.55)
    mat_brass = make_mat("BustBrass", (0.82, 0.64, 0.26), roughness=0.22, metallic=0.92)
    mat_coat = make_mat("BustCoat", coat_color, roughness=0.68, metallic=0.02)
    mat_trim = make_mat("BustTrim", trim_color, roughness=0.35, metallic=0.45)
    mat_shirt = make_mat("BustShirt", shirt_color, roughness=0.52, metallic=0.0)
    mat_tie = make_mat("BustTie", tie_color, roughness=0.38, metallic=0.06, coat=0.2)

    root = bpy.data.objects.new("MascotRoot", None)
    bpy.context.collection.objects.link(root)

    # Turned walnut & brass tabletop figurine pedestal base (sits solidly behind the card rack!)
    add_cylinder("PedestalBase", (0, 0, 0.012), 0.105, 0.024, mat_pedestal, verts=36, parent=root)
    add_torus("PedestalBrassRing", (0, 0, 0.024), 0.098, 0.006, mat_brass, parent=root)

    body = bpy.data.objects.new("BodyRoot", None)
    body.parent = root
    body.location = (0, 0, 0.024)
    bpy.context.collection.objects.link(body)

    # Sculpted shoulders & velvet parlor waistcoat torso
    add_sphere("Torso", (0, 0, 0.095), (0.118, 0.088, 0.112), mat_coat, parent=body)
    # Crisp shirt front V-insert
    add_sphere("ShirtFront", (0, -0.058, 0.112), (0.046, 0.042, 0.072), mat_shirt, parent=body)
    # Tailored jacket lapels (Left & Right)
    add_sphere("LapelL", (-0.046, -0.068, 0.120), (0.024, 0.018, 0.058), mat_trim, parent=body, rot=(0.15, 0.25, -0.25))
    add_sphere("LapelR", (0.046, -0.068, 0.120), (0.024, 0.018, 0.058), mat_trim, parent=body, rot=(0.15, -0.25, 0.25))
    # Satin bow tie (center knot + two sculpted wings)
    add_sphere("BowTieCenter", (0, -0.092, 0.158), (0.015, 0.012, 0.014), mat_tie, parent=body)
    add_cone("BowTieWingL", (-0.024, -0.090, 0.158), 0.018, 0.005, 0.032, mat_tie, parent=body, rot=(0, math.pi / 2.0, 0.12))
    add_cone("BowTieWingR", (0.024, -0.090, 0.158), 0.018, 0.005, 0.032, mat_tie, parent=body, rot=(0, -math.pi / 2.0, -0.12))
    # Brass waistcoat buttons
    for bz in (0.082, 0.112):
        add_sphere(f"Button_{bz:.2f}", (0, -0.092, bz), (0.007, 0.005, 0.007), mat_brass, parent=body)

    head = bpy.data.objects.new("HeadRoot", None)
    head.parent = body
    head.location = (0, 0, 0.215)
    bpy.context.collection.objects.link(head)

    return root, body, head, mat_brass


def add_expressive_eyes(head, x_off, y_off, z_off, iris_color, size=0.022):
    mat_sclera = make_mat("EyeSclera", (0.96, 0.94, 0.90), roughness=0.14, coat=0.8)
    mat_iris = make_mat("EyeIris", iris_color, roughness=0.12, coat=0.9)
    mat_pupil = make_mat("EyePupil", (0.02, 0.02, 0.03), roughness=0.06, coat=1.0)
    mat_catch = make_mat("EyeCatchlight", (1.0, 1.0, 1.0), roughness=0.05, emission=(1.0, 0.98, 0.92), emission_strength=1.4)

    for side, sx in (("L", -x_off), ("R", x_off)):
        eye_root = bpy.data.objects.new(f"Eye{side}", None)
        eye_root.parent = head
        eye_root.location = (sx, y_off, z_off)
        bpy.context.collection.objects.link(eye_root)
        add_sphere(f"EyeWhite_{side}", (0, 0, 0), (size, size * 0.85, size * 1.05), mat_sclera, parent=eye_root)
        add_sphere(f"EyeIris_{side}", (0, -size * 0.56, 0), (size * 0.72, size * 0.45, size * 0.76), mat_iris, parent=eye_root)
        add_sphere(f"EyePupil_{side}", (0, -size * 0.78, 0), (size * 0.44, size * 0.30, size * 0.48), mat_pupil, parent=eye_root)
        add_sphere(f"EyeHighlight_{side}", (size * 0.24, -size * 0.95, size * 0.28), (size * 0.18, size * 0.14, size * 0.18), mat_catch, parent=eye_root)


def build_mochi_3d():
    """Mochi: Calico Parisian Parlor Cat in emerald velvet jacket & turquoise silk bowtie."""
    reset_scene()
    root, body, head, mat_brass = build_base_bust(
        coat_color=(0.07, 0.28, 0.22),
        trim_color=(0.68, 0.52, 0.22),
        shirt_color=(0.95, 0.91, 0.82),
        tie_color=(0.14, 0.62, 0.68),
    )
    mat_cream = make_mat("MochiCream", (0.94, 0.87, 0.76), roughness=0.72)
    mat_ginger = make_mat("MochiGinger", (0.78, 0.42, 0.16), roughness=0.72)
    mat_espresso = make_mat("MochiDark", (0.18, 0.12, 0.09), roughness=0.74)
    mat_pink = make_mat("MochiPink", (0.86, 0.48, 0.50), roughness=0.52)
    mat_whisker = make_mat("WhiskerMat", (0.95, 0.93, 0.88), roughness=0.4)

    # Plush feline head + fluffy cheek tufts
    add_sphere("HeadCranium", (0, 0, 0.032), (0.104, 0.095, 0.092), mat_cream, parent=head)
    add_sphere("CheekL", (-0.068, -0.035, 0.004), (0.052, 0.044, 0.038), mat_cream, parent=head)
    add_sphere("CheekR", (0.068, -0.035, 0.004), (0.052, 0.044, 0.038), mat_cream, parent=head)
    # Calico ginger & dark espresso forehead patches
    add_sphere("CalicoPatchL", (-0.048, -0.025, 0.072), (0.058, 0.064, 0.048), mat_ginger, parent=head)
    add_sphere("CalicoPatchR", (0.052, -0.010, 0.068), (0.052, 0.058, 0.045), mat_espresso, parent=head)
    # Cute feline muzzle puffs + pink triangular nose
    add_sphere("MuzzleL", (-0.022, -0.088, 0.008), (0.026, 0.022, 0.020), mat_cream, parent=head)
    add_sphere("MuzzleR", (0.022, -0.088, 0.008), (0.026, 0.022, 0.020), mat_cream, parent=head)
    add_sphere("Nose", (0, -0.104, 0.022), (0.014, 0.010, 0.010), mat_pink, parent=head)

    # Expressive amber-emerald cat eyes
    add_expressive_eyes(head, 0.044, -0.078, 0.042, iris_color=(0.24, 0.62, 0.42), size=0.022)

    # Articulated cat ears (EarL, EarR)
    for side, sx, mat_e, rz in (("L", -0.066, mat_ginger, 0.28), ("R", 0.066, mat_espresso, -0.28)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, -0.005, 0.098)
        ear.rotation_euler = (0.14, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"EarOuter_{side}", (0, 0, 0.038), 0.036, 0.005, 0.078, mat_e, verts=20, parent=ear, scale=(1.0, 0.62, 1.0))
        add_cone(f"EarInner_{side}", (0, -0.008, 0.034), 0.022, 0.003, 0.056, mat_pink, verts=16, parent=ear, scale=(1.0, 0.55, 1.0))

    # Crisp porcelain whiskers
    for side_sign in (-1, 1):
        for wi, wz in enumerate((0.015, 0.007, -0.001)):
            add_cylinder(
                f"Whisker_{side_sign}_{wi}",
                (side_sign * 0.068, -0.082, wz),
                0.0018, 0.075, mat_whisker, verts=8, parent=head,
                rot=(0, math.pi / 2.0 + side_sign * (wi - 1) * 0.14, side_sign * 0.18),
            )

    # Cozy paws resting forward at the bottom of the waistcoat
    add_sphere("PawL", (-0.078, -0.086, 0.040), (0.030, 0.034, 0.022), mat_cream, parent=body)
    add_sphere("PawR", (0.078, -0.086, 0.040), (0.030, 0.034, 0.022), mat_cream, parent=body)

    export_glb(os.path.join(OUT_DIR, "mascot_mochi.glb"))


def build_barnaby_3d():
    """Barnaby: Sea Otter Captain in navy double-breasted peacoat & brass-braided captain's cap."""
    reset_scene()
    root, body, head, mat_brass = build_base_bust(
        coat_color=(0.07, 0.13, 0.25),
        trim_color=(0.76, 0.58, 0.22),
        shirt_color=(0.94, 0.91, 0.85),
        tie_color=(0.68, 0.14, 0.16),
    )
    mat_fur = make_mat("OtterBrown", (0.38, 0.24, 0.14), roughness=0.76)
    mat_snout = make_mat("OtterCream", (0.86, 0.78, 0.65), roughness=0.72)
    mat_nose = make_mat("OtterNose", (0.10, 0.08, 0.08), roughness=0.22, coat=0.6)
    mat_navy = make_mat("CapNavy", (0.06, 0.11, 0.22), roughness=0.45)
    mat_visor = make_mat("CapVisor", (0.04, 0.05, 0.07), roughness=0.14, coat=0.85)
    mat_whisker = make_mat("OtterWhisker", (0.94, 0.91, 0.84), roughness=0.45)

    # Warm round sea-otter head + plump cream whiskers snout
    add_sphere("HeadCranium", (0, 0, 0.030), (0.108, 0.098, 0.094), mat_fur, parent=head)
    add_sphere("FaceMask", (0, -0.046, 0.018), (0.076, 0.064, 0.062), mat_snout, parent=head)
    add_sphere("SnoutL", (-0.026, -0.094, 0.008), (0.032, 0.028, 0.024), mat_snout, parent=head)
    add_sphere("SnoutR", (0.026, -0.094, 0.008), (0.032, 0.028, 0.024), mat_snout, parent=head)
    add_sphere("OtterNose", (0, -0.114, 0.024), (0.024, 0.015, 0.016), mat_nose, parent=head)

    add_expressive_eyes(head, 0.044, -0.078, 0.046, iris_color=(0.32, 0.20, 0.10), size=0.020)

    # Rounded otter ears
    for side, sx in (("L", -0.092), ("R", 0.092)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, 0.006, 0.058)
        bpy.context.collection.objects.link(ear)
        add_sphere(f"OtterEar_{side}", (0, 0, 0), (0.026, 0.018, 0.028), mat_fur, parent=ear)

    # Captain's Cap with glossy visor & brass anchor band!
    cap = bpy.data.objects.new("Accessory", None)
    cap.parent = head
    cap.location = (0, -0.005, 0.102)
    cap.rotation_euler = (-0.12, 0, 0)
    bpy.context.collection.objects.link(cap)
    add_cylinder("CapBand", (0, 0, 0.006), 0.088, 0.032, mat_navy, verts=32, parent=cap)
    add_cylinder("CapCrown", (0, 0.006, 0.036), 0.106, 0.038, mat_navy, verts=32, parent=cap, scale=(1.04, 1.0, 1.0))
    add_torus("CapGoldBraid", (0, 0, 0.012), 0.089, 0.006, mat_brass, parent=cap)
    add_sphere("CapVisor", (0, -0.072, -0.004), (0.078, 0.054, 0.009), mat_visor, parent=cap, rot=(0.24, 0, 0))
    add_sphere("CapBadge", (0, -0.089, 0.026), (0.018, 0.008, 0.018), mat_brass, parent=cap)

    for side_sign in (-1, 1):
        for wi, wz in enumerate((0.014, 0.005, -0.004)):
            add_cylinder(
                f"Whisker_{side_sign}_{wi}",
                (side_sign * 0.072, -0.088, wz),
                0.0020, 0.072, mat_whisker, verts=8, parent=head,
                rot=(0, math.pi / 2.0 + side_sign * (wi - 1) * 0.12, side_sign * 0.14),
            )

    add_sphere("PawL", (-0.078, -0.086, 0.040), (0.032, 0.035, 0.022), mat_fur, parent=body)
    add_sphere("PawR", (0.078, -0.086, 0.040), (0.032, 0.035, 0.022), mat_fur, parent=body)

    export_glb(os.path.join(OUT_DIR, "mascot_barnaby.glb"))


def build_vesper_3d():
    """Vesper: Dapper Crimson Parlor Fox in burgundy velvet blazer & brass monocle."""
    reset_scene()
    root, body, head, mat_brass = build_base_bust(
        coat_color=(0.36, 0.07, 0.12),
        trim_color=(0.76, 0.58, 0.24),
        shirt_color=(0.95, 0.92, 0.84),
        tie_color=(0.12, 0.18, 0.30),
    )
    mat_red = make_mat("FoxCrimson", (0.76, 0.28, 0.10), roughness=0.70)
    mat_cream = make_mat("FoxCream", (0.95, 0.90, 0.80), roughness=0.72)
    mat_dark = make_mat("FoxTip", (0.10, 0.08, 0.08), roughness=0.62)
    mat_glass = make_mat("MonocleGlass", (0.85, 0.95, 1.0), roughness=0.06, coat=1.0)

    # Sleek tapered fox head & pointed snout + fluffy white cheek ruffs
    add_sphere("HeadCranium", (0, 0, 0.034), (0.098, 0.096, 0.088), mat_red, parent=head)
    add_sphere("CheekRuffL", (-0.076, -0.024, 0.002), (0.056, 0.044, 0.034), mat_cream, parent=head, rot=(0, 0, -0.25))
    add_sphere("CheekRuffR", (0.076, -0.024, 0.002), (0.056, 0.044, 0.034), mat_cream, parent=head, rot=(0, 0, 0.25))
    add_cone("FoxSnout", (0, -0.102, 0.012), 0.044, 0.014, 0.092, mat_red, verts=24, parent=head, rot=(math.pi / 2.0 + 0.10, 0, 0))
    add_sphere("FoxChin", (0, -0.096, -0.006), (0.032, 0.042, 0.020), mat_cream, parent=head)
    add_sphere("FoxNose", (0, -0.148, 0.018), (0.016, 0.014, 0.013), mat_dark, parent=head)

    add_expressive_eyes(head, 0.044, -0.076, 0.044, iris_color=(0.76, 0.54, 0.10), size=0.021)

    # Tall pointed black-tipped fox ears (EarL, EarR)
    for side, sx, rz in (("L", -0.064, 0.24), ("R", 0.064, -0.24)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, 0.004, 0.096)
        ear.rotation_euler = (0.10, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"FoxEarBase_{side}", (0, 0, 0.044), 0.036, 0.014, 0.088, mat_red, verts=20, parent=ear, scale=(1.0, 0.58, 1.0))
        add_cone(f"FoxEarTip_{side}", (0, 0, 0.096), 0.015, 0.003, 0.038, mat_dark, verts=16, parent=ear, scale=(1.0, 0.58, 1.0))
        add_cone(f"FoxEarInner_{side}", (0, -0.008, 0.036), 0.020, 0.004, 0.060, mat_cream, verts=16, parent=ear, scale=(1.0, 0.5, 1.0))

    # Signature Brass Monocle over right eye!
    mono = bpy.data.objects.new("Accessory", None)
    mono.parent = head
    mono.location = (0.044, -0.098, 0.044)
    bpy.context.collection.objects.link(mono)
    add_torus("MonocleRim", (0, 0, 0), 0.026, 0.0035, mat_brass, parent=mono, rot=(math.pi / 2.0, 0, 0))
    add_cylinder("MonocleLens", (0, 0, 0), 0.024, 0.002, mat_glass, verts=24, parent=mono, rot=(math.pi / 2.0, 0, 0))

    add_sphere("PawL", (-0.078, -0.086, 0.040), (0.028, 0.034, 0.020), mat_dark, parent=body)
    add_sphere("PawR", (0.078, -0.086, 0.040), (0.028, 0.034, 0.020), mat_dark, parent=body)

    export_glb(os.path.join(OUT_DIR, "mascot_vesper.glb"))


def build_pip_3d():
    """Professor Pip: Snowy Owl Scholar in warm tweed jacket & round brass spectacles."""
    reset_scene()
    root, body, head, mat_brass = build_base_bust(
        coat_color=(0.24, 0.17, 0.11),
        trim_color=(0.56, 0.42, 0.24),
        shirt_color=(0.95, 0.92, 0.86),
        tie_color=(0.14, 0.36, 0.26),
    )
    mat_plumage = make_mat("OwlSnowy", (0.90, 0.88, 0.82), roughness=0.76)
    mat_tawny = make_mat("OwlTawny", (0.52, 0.40, 0.28), roughness=0.76)
    mat_beak = make_mat("OwlBeak", (0.86, 0.64, 0.16), roughness=0.30, coat=0.45)

    add_sphere("HeadCranium", (0, 0, 0.034), (0.106, 0.094, 0.096), mat_tawny, parent=head)
    # Heart-shaped snowy owl facial disc
    add_sphere("FaceDiscL", (-0.036, -0.062, 0.034), (0.056, 0.042, 0.058), mat_plumage, parent=head)
    add_sphere("FaceDiscR", (0.036, -0.062, 0.034), (0.056, 0.042, 0.058), mat_plumage, parent=head)
    # Sculpted curved golden beak
    add_cone("OwlBeak", (0, -0.102, 0.018), 0.020, 0.003, 0.042, mat_beak, verts=16, parent=head, rot=(math.pi / 2.0 + 0.35, 0, 0))

    add_expressive_eyes(head, 0.042, -0.082, 0.044, iris_color=(0.92, 0.62, 0.08), size=0.025)

    # Feathered ear tufts (EarL, EarR)
    for side, sx, rz in (("L", -0.072, 0.42), ("R", 0.072, -0.42)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, -0.010, 0.096)
        ear.rotation_euler = (0.05, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"OwlTuft_{side}", (0, 0, 0.032), 0.026, 0.004, 0.068, mat_tawny, verts=16, parent=ear)

    # Round antique brass professor spectacles
    specs = bpy.data.objects.new("Accessory", None)
    specs.parent = head
    specs.location = (0, -0.104, 0.044)
    bpy.context.collection.objects.link(specs)
    add_torus("SpecRimL", (-0.042, 0, 0), 0.031, 0.0035, mat_brass, parent=specs, rot=(math.pi / 2.0, 0, 0))
    add_torus("SpecRimR", (0.042, 0, 0), 0.031, 0.0035, mat_brass, parent=specs, rot=(math.pi / 2.0, 0, 0))
    add_cylinder("SpecBridge", (0, 0, 0.002), 0.003, 0.024, mat_brass, verts=10, parent=specs, rot=(0, math.pi / 2.0, 0))

    export_glb(os.path.join(OUT_DIR, "mascot_pip.glb"))


if __name__ == "__main__":
    build_octagonal_parlor_table()
    build_precision_clay_chips()
    build_mochi_3d()
    build_barnaby_3d()
    build_vesper_3d()
    build_pip_3d()
    print("ALL OCTAGONAL TABLE, PRECISION CHIPS, AND 4 SCULPTED 3D MASCOTS EXPORTED!")
