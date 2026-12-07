"""
Blender 5.3.0 — 4 COMPLETELY DISTINCT Luxury Parlor Tables (One Unique Shape & Material Per Room!)
+ 3D Physical Brass Hook Challenge Coin (`hook_coin.glb`)!
  1. table_reef.glb         — Octagonal Brushed-Bronze & Teak Nautical Chart Table w/ Riveted Porthole Rail
  2. table_catcafe.glb      — Scalloped 12-Lobe Parisian Grand Salon Walnut & Gilded-Brass Table w/ Claret Velvet Bolster
  3. table_conservatory.glb — Hexagonal Victorian Wrought-Iron & Veined-Marble Conservatory Table w/ Brass Filigree Corners
  4. table_diner.glb        — 1950s Mid-Century Stadium/Capsule Fluted-Walnut & Triple-Chrome VIP Lounge Table w/ Oxblood Bolster
  5. hook_coin.glb          — Heavy Milled Antique-Brass "HOOK" Challenge Medallion
"""
import math
import os
import bpy
import bmesh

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


def add_cylinder(name, loc, radius, depth, mat, verts=28, rot=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    smooth_obj(obj)
    return obj


def add_torus(name, loc, major_r, minor_r, mat, rot=(0, 0, 0), scale=(1, 1, 1)):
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
    return obj


def build_shaped_felt_and_rings(shape_fn, felt_mat, rings_spec, uv_extent=1.22, segs=96):
    """
    shape_fn(angle, r_scale) -> (x, y) in table horizontal plane.
    Creates FeltSurface with clean 1:1 planar UVMap centered at (0.5, 0.5) plus swept 3D rail/bolster/trim rings.
    """
    # 1. FeltSurface (concentric mesh so normals and specular sheen are buttery smooth)
    bm = bmesh.new()
    c_v = bm.verts.new((0.0, 0.0, 0.0))
    radii = [0.24, 0.52, 0.78, 1.00]
    ring_v = []
    for rr in radii:
        row = []
        for i in range(segs):
            ang = (2.0 * math.pi * i) / segs
            x, y = shape_fn(ang, rr)
            row.append(bm.verts.new((x, y, 0.0)))
        ring_v.append(row)

    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((c_v, ring_v[0][i], ring_v[0][ni]))
    for r_idx in range(len(radii) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((ring_v[r_idx][i], ring_v[r_idx + 1][i], ring_v[r_idx + 1][ni], ring_v[r_idx][ni]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = 0.5 + co.x / (2.0 * uv_extent)
            v = 0.5 + co.y / (2.0 * uv_extent)
            loop[uv_layer].uv = (u, v)

    fmesh = bpy.data.meshes.new("FeltSurface")
    bm.to_mesh(fmesh)
    bm.free()
    fobj = bpy.data.objects.new("FeltSurface", fmesh)
    bpy.context.collection.objects.link(fobj)
    fobj.data.materials.append(felt_mat)
    smooth_obj(fobj)

    # 2. Swept Rail / Trim / Bolster rings
    for (name, profile_rz, mat, subd, r_segs) in rings_spec:
        bm2 = bmesh.new()
        grid = []
        for i in range(r_segs):
            ang = (2.0 * math.pi * i) / r_segs
            row = []
            for (r_fac, z_val) in profile_rz:
                x, y = shape_fn(ang, r_fac)
                row.append(bm2.verts.new((x, y, z_val)))
            grid.append(row)
        plen = len(profile_rz)
        for i in range(r_segs):
            ni = (i + 1) % r_segs
            for j in range(plen):
                nj = (j + 1) % plen
                bm2.faces.new((grid[i][j], grid[ni][j], grid[ni][nj], grid[i][nj]))
        uv2 = bm2.loops.layers.uv.new("UVMap")
        for face in bm2.faces:
            for loop in face.loops:
                co = loop.vert.co
                loop[uv2].uv = (co.x * 0.55 + 0.5, co.y * 0.55 + 0.5)
        m = bpy.data.meshes.new(name)
        bm2.to_mesh(m)
        bm2.free()
        o = bpy.data.objects.new(name, m)
        bpy.context.collection.objects.link(o)
        o.data.materials.append(mat)
        smooth_obj(o, subd=subd)


def polygon_shape(n_sides, rot_offset, base_r, corner_soft=0.0):
    half_sec = math.pi / n_sides
    def fn(ang, r_scale):
        sector = ((ang - rot_offset) % (2.0 * half_sec)) - half_sec
        poly_r = math.cos(half_sec) / max(0.05, math.cos(sector))
        # Blend circle in center -> crisp polygon at outer rim
        blend = min(1.0, max(0.0, (r_scale ** 1.6) * (1.0 - corner_soft)))
        r = base_r * r_scale * (1.0 - blend + blend * poly_r)
        return math.cos(ang) * r, math.sin(ang) * r
    return fn


# ============================================================================
# TABLE 1: SUNKEN CORAL REEF — Octagonal Teak & Brushed-Bronze Nautical Chart Table
# ============================================================================
def build_table_reef():
    reset_scene()
    mat_felt = make_mat("FeltMat", (0.04, 0.24, 0.22), roughness=0.92)
    mat_wood = make_mat("HardwoodMat", (0.20, 0.11, 0.06), roughness=0.34, coat=0.45)
    mat_bolster = make_mat("BolsterLeatherMat", (0.07, 0.08, 0.09), roughness=0.42, coat=0.25)
    mat_brass = make_mat("AntiqueBrassMat", (0.76, 0.58, 0.25), roughness=0.26, metallic=0.90)

    oct_rot = math.pi / 8.0
    shape_fn = polygon_shape(8, oct_rot, 1.15)
    build_shaped_felt_and_rings(
        shape_fn,
        mat_felt,
        [
            ("InnerRailBrassTrim", [(0.992, 0.0), (1.012, 0.0), (1.012, 0.014), (0.995, 0.012)], mat_brass, 0, 64),
            ("HardwoodOctagonalRail", [(1.008, -0.045), (1.165, -0.045), (1.165, 0.036), (1.140, 0.045), (1.032, 0.040), (1.010, 0.014)], mat_wood, 0, 64),
            ("BolsterLeatherCushion", [(1.155, -0.035), (1.295, -0.025), (1.310, 0.018), (1.285, 0.056), (1.210, 0.060), (1.160, 0.036)], mat_bolster, 1, 64),
        ],
        uv_extent=1.22,
        segs=64,
    )

    # 8 Heavy Brushed-Bronze Nautical Corner Plates + 16 Porthole Rivets + 4 Diagonal Coaster Wells
    for k in range(8):
        c_ang = oct_rot + k * (math.pi / 4.0)
        cx, cy = shape_fn(c_ang, 1.088)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, cy, 0.044), rotation=(0, 0, c_ang + math.pi / 4.0))
        plate = bpy.context.active_object
        plate.name = f"BrassCornerPlate_{k}"
        plate.scale = (0.062, 0.062, 0.007)
        plate.data.materials.append(mat_brass)
        smooth_obj(plate)
        # Brass rivet stud on each corner
        add_cylinder(f"BrassRivet_{k}", (cx, cy, 0.050), 0.011, 0.008, mat_brass, verts=16)
        if k % 2 == 1:
            wx, wy = shape_fn(c_ang, 1.075)
            add_torus(f"BrassCoasterRim_{k}", (wx, wy, 0.046), 0.042, 0.006, mat_brass)

    add_cylinder("PedestalApron", (0, 0, -0.14), 1.06, 0.22, mat_wood, verts=8, rot=(0, 0, oct_rot))
    export_glb(os.path.join(OUT_DIR, "table_reef.glb"))


# ============================================================================
# TABLE 2: CAT CAFE PARLOR — Scalloped 12-Flute Parisian Grand Salon Walnut Table
#          with Gilded Brass Beading & Deep Claret-Velvet Bolster
# ============================================================================
def build_table_catcafe():
    reset_scene()
    mat_felt = make_mat("FeltMat", (0.05, 0.28, 0.17), roughness=0.92)
    mat_wood = make_mat("HardwoodMat", (0.24, 0.12, 0.06), roughness=0.30, coat=0.55)
    mat_bolster = make_mat("BolsterVelvetClaret", (0.26, 0.05, 0.08), roughness=0.68, metallic=0.02)
    mat_brass = make_mat("AntiqueBrassMat", (0.84, 0.65, 0.28), roughness=0.22, metallic=0.92)

    def scalloped_fn(ang, r_scale):
        # Gentle luxurious 12-petal Parisian scallop along the outer table contour
        wave = 1.0 + 0.028 * (r_scale ** 2.2) * math.cos(12.0 * ang)
        r = 1.16 * r_scale * wave
        return math.cos(ang) * r, math.sin(ang) * r

    build_shaped_felt_and_rings(
        scalloped_fn,
        mat_felt,
        [
            ("InnerGildedBrassBead", [(0.990, 0.0), (1.014, 0.0), (1.014, 0.015), (0.996, 0.014)], mat_brass, 0, 96),
            ("HardwoodParisianRail", [(1.010, -0.048), (1.175, -0.048), (1.175, 0.036), (1.148, 0.048), (1.036, 0.042), (1.012, 0.015)], mat_wood, 0, 96),
            ("OuterGildedTrim", [(1.166, 0.034), (1.184, 0.034), (1.184, 0.046), (1.166, 0.046)], mat_brass, 0, 96),
            ("BolsterVelvetCushion", [(1.174, -0.034), (1.300, -0.024), (1.318, 0.020), (1.288, 0.058), (1.215, 0.062), (1.176, 0.038)], mat_bolster, 1, 96),
        ],
        uv_extent=1.22,
        segs=96,
    )

    # 12 Gilded Fleur/Rosette Brass Medallions tucked into each scalloped crest!
    for k in range(12):
        ang = (2.0 * math.pi * k) / 12.0
        mx, my = scalloped_fn(ang, 1.095)
        add_torus(f"BrassSalonRosette_{k}", (mx, my, 0.046), 0.024, 0.005, mat_brass)
        add_cylinder(f"BrassSalonStud_{k}", (mx, my, 0.047), 0.010, 0.006, mat_brass, verts=16)

    add_cylinder("PedestalApron", (0, 0, -0.14), 1.08, 0.22, mat_wood, verts=24)
    export_glb(os.path.join(OUT_DIR, "table_catcafe.glb"))


# ============================================================================
# TABLE 3: MOONLIT CONSERVATORY — Hexagonal Victorian Wrought-Iron & Veined Dark
#          Marble Conservatory Table with Forged Iron Corner Clasps
# ============================================================================
def build_table_conservatory():
    reset_scene()
    mat_felt = make_mat("FeltMat", (0.04, 0.21, 0.16), roughness=0.92)
    mat_marble = make_mat("MarbleEmeraldRail", (0.08, 0.12, 0.11), roughness=0.18, metallic=0.04, coat=0.85)
    mat_iron = make_mat("WroughtIronBolster", (0.06, 0.07, 0.08), roughness=0.38, metallic=0.82)
    mat_brass = make_mat("AntiqueBrassMat", (0.78, 0.62, 0.28), roughness=0.25, metallic=0.90)

    # Rotate hexagon so flat edges face South (player) & North (opponent) cleanly!
    hex_rot = math.pi / 6.0
    shape_fn = polygon_shape(6, hex_rot, 1.14)
    build_shaped_felt_and_rings(
        shape_fn,
        mat_felt,
        [
            ("InnerBrassInlay", [(0.990, 0.0), (1.012, 0.0), (1.012, 0.014), (0.994, 0.012)], mat_brass, 0, 72),
            ("MarbleHexRail", [(1.008, -0.045), (1.168, -0.045), (1.168, 0.036), (1.142, 0.046), (1.032, 0.042), (1.010, 0.014)], mat_marble, 0, 72),
            ("WroughtIronOuterRim", [(1.162, -0.038), (1.285, -0.026), (1.300, 0.022), (1.270, 0.056), (1.202, 0.060), (1.165, 0.036)], mat_iron, 0, 72),
        ],
        uv_extent=1.22,
        segs=72,
    )

    # 6 Victorian Forged Brass & Iron Botanical Finial Clasps on the 6 Hexagon Corners
    for k in range(6):
        c_ang = hex_rot + k * (math.pi / 3.0)
        cx, cy = shape_fn(c_ang, 1.090)
        add_torus(f"BrassVictorianCorner_{k}", (cx, cy, 0.047), 0.046, 0.007, mat_brass)
        add_cylinder(f"IronCornerBoss_{k}", (cx, cy, 0.048), 0.024, 0.012, mat_iron, verts=18)
        add_cylinder(f"BrassCornerCap_{k}", (cx, cy, 0.056), 0.012, 0.008, mat_brass, verts=16)

    add_cylinder("PedestalApron", (0, 0, -0.14), 1.04, 0.22, mat_iron, verts=6, rot=(0, 0, hex_rot))
    export_glb(os.path.join(OUT_DIR, "table_conservatory.glb"))


# ============================================================================
# TABLE 4: RETRO ARCADE DINER / MID-CENTURY JAZZ LOUNGE — Elongated Rounded-Stadium
#          Fluted-Walnut & Triple-Ribbed Brushed-Chrome VIP Table w/ Oxblood Bolster
# ============================================================================
def build_table_diner():
    reset_scene()
    mat_felt = make_mat("FeltMat", (0.06, 0.14, 0.24), roughness=0.92)
    mat_wood = make_mat("HardwoodMat", (0.22, 0.11, 0.05), roughness=0.30, coat=0.55)
    mat_chrome = make_mat("BrushedChromeTrim", (0.82, 0.85, 0.88), roughness=0.18, metallic=0.96)
    mat_bolster = make_mat("BolsterOxbloodLeather", (0.28, 0.05, 0.06), roughness=0.36, coat=0.35)

    def stadium_fn(ang, r_scale):
        # Sleek mid-century rounded-rectangle / wide VIP card-club stadium (wider in X, streamlined in Z!)
        ca = math.cos(ang)
        sa = math.sin(ang)
        # Superellipse (n=2.8) stretched 1.18x horizontally for unmistakable mid-century lounge silhouette!
        p = 2.8
        denom = (abs(ca) ** p + abs(sa) ** p) ** (1.0 / p)
        se = 1.0 / max(0.01, denom)
        blend = min(1.0, r_scale ** 1.5)
        factor = (1.0 - blend) + blend * se
        rx = 1.24 * r_scale * factor * ca
        ry = 1.06 * r_scale * factor * sa
        return rx, ry

    build_shaped_felt_and_rings(
        stadium_fn,
        mat_felt,
        [
            ("InnerChromeBead", [(0.990, 0.0), (1.014, 0.0), (1.014, 0.015), (0.995, 0.013)], mat_chrome, 0, 96),
            ("HardwoodFlutedWalnutRail", [(1.010, -0.048), (1.168, -0.048), (1.168, 0.036), (1.142, 0.046), (1.032, 0.040), (1.012, 0.014)], mat_wood, 0, 96),
            ("MidChromeRibbon", [(1.160, 0.036), (1.178, 0.036), (1.178, 0.048), (1.160, 0.048)], mat_chrome, 0, 96),
            ("BolsterOxbloodCushion", [(1.172, -0.034), (1.298, -0.024), (1.314, 0.020), (1.286, 0.056), (1.212, 0.060), (1.176, 0.036)], mat_bolster, 1, 96),
            ("OuterChromeBumper", [(1.302, 0.008), (1.320, 0.008), (1.320, 0.024), (1.302, 0.024)], mat_chrome, 0, 96),
        ],
        uv_extent=1.28,
        segs=96,
    )

    # 4 Brushed-Chrome Recessed Cocktail/Chip Wells on the 4 sleek stadium shoulders
    for ang in (0.68, math.pi - 0.68, math.pi + 0.68, -0.68):
        wx, wy = stadium_fn(ang, 1.090)
        add_torus(f"ChromeCoasterWell_{ang:.2f}", (wx, wy, 0.047), 0.044, 0.0065, mat_chrome)

    add_cylinder("PedestalApron", (0, 0, -0.14), 1.08, 0.22, mat_wood, verts=32, scale=(1.14, 0.96, 1.0))
    export_glb(os.path.join(OUT_DIR, "table_diner.glb"))


# ============================================================================
# 5. PHYSICAL 3D BRASS "HOOK" CHALLENGE MEDALLION (`hook_coin.glb`)
# ============================================================================
def build_hook_coin():
    reset_scene()
    mat_brass = make_mat("HookCoinBrass", (0.86, 0.67, 0.26), roughness=0.20, metallic=0.94, coat=0.35)
    mat_enamel = make_mat("HookCoinEnamel", (0.58, 0.10, 0.12), roughness=0.24, metallic=0.05, coat=0.75)

    add_cylinder("HookCoinBody", (0, 0, 0.006), 0.042, 0.010, mat_brass, verts=36)
    add_torus("HookCoinRimTop", (0, 0, 0.011), 0.039, 0.0035, mat_brass)
    add_cylinder("HookCoinEnamelTop", (0, 0, 0.0105), 0.033, 0.0022, mat_enamel, verts=32)
    # Sculpted brass star/hook crest embossed on top
    add_torus("HookCoinCrest", (0, 0, 0.0125), 0.017, 0.0030, mat_brass)
    add_cylinder("HookCoinCenterGem", (0, 0, 0.013), 0.007, 0.003, mat_brass, verts=16)

    export_glb(os.path.join(OUT_DIR, "hook_coin.glb"))


if __name__ == "__main__":
    build_table_reef()
    build_table_catcafe()
    build_table_conservatory()
    build_table_diner()
    build_hook_coin()
    print("ALL 4 DISTINCT BLENDER TABLES + 3D HOOK COIN EXPORTED!")
