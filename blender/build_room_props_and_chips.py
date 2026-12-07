"""
Blender 5.3.0 — Signature Bespoke 3D Parlor Room Props + Upgraded Inlaid Casino Clay Chips!
Exports:
  - public/models/props_reef.glb         (Brass maritime pocket compass + sea-glass tumbler on brass coaster)
  - public/models/props_catcafe.glb      (Fluted porcelain Parisian espresso cup, saucer, brass spoon + warm amber table candle)
  - public/models/props_conservatory.glb (Forged wrought-iron & amber glass botanical lantern + antique gold pocket watch)
  - public/models/props_diner.glb        (1950s Art Deco chrome-and-emerald banker's table lamp + cut-crystal rocks tumbler)
  - public/models/clay_chips.glb         (Upgraded tournament casino clay chips with recessed ivory-gold center medallions!)
"""
import math
import os
import bpy
import bmesh

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.35, metallic=0.0, coat=0.0, emission=None, emission_strength=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if emission is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 0.99 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
    return mat


def smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def add_lathe(name, profile, segs, mat, loc=(0, 0, 0), rot=(0, 0, 0)):
    bm = bmesh.new()
    grid = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(a), math.sin(a)
        grid.append([bm.verts.new((ca * r, sa * r, z)) for (r, z) in profile])
    plen = len(profile)
    for i in range(segs):
        ni = (i + 1) % segs
        for j in range(plen - 1):
            bm.faces.new((grid[i][j], grid[ni][j], grid[ni][j + 1], grid[i][j + 1]))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    smooth(obj)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"Exported {filename} ({os.path.getsize(path)} bytes)")


# -----------------------------------------------------------------------------
# 1. REEF: Sculpted Brass Maritime Pocket Compass (left) + Sea-Glass Tumbler on Brass Coaster (right)
# -----------------------------------------------------------------------------
def build_props_reef():
    reset_scene()
    m_brass = make_mat("ReefBrass", (0.82, 0.62, 0.25), roughness=0.22, metallic=0.92)
    m_brass_dark = make_mat("ReefBronze", (0.42, 0.30, 0.14), roughness=0.32, metallic=0.88)
    m_dial = make_mat("CompassDial", (0.06, 0.16, 0.22), roughness=0.25, metallic=0.15, coat=0.7)
    m_ivory = make_mat("CompassRose", (0.94, 0.89, 0.76), roughness=0.35, metallic=0.05)
    m_crimson = make_mat("CompassNeedle", (0.82, 0.14, 0.14), roughness=0.28, metallic=0.35)
    m_glass = make_mat("SeaGlass", (0.34, 0.78, 0.76), roughness=0.10, metallic=0.08, coat=0.95)
    m_amber_liq = make_mat("RumAmber", (0.64, 0.30, 0.06), roughness=0.12, metallic=0.05, coat=0.90)

    # Left prop: Maritime Brass Pocket Compass at (-0.82, 0.34) in Three.js -> Blender (-0.82, -0.34, 0)
    cx, cy = -0.78, 0.42  # Blender Y+ becomes Three.js Z- (so cy=0.42 -> z=-0.42 near upper-left rail!)
    # Beveled brass casing
    add_lathe("CompassBody", [
        (0.001, 0.0), (0.058, 0.0), (0.062, 0.006), (0.062, 0.018),
        (0.056, 0.022), (0.048, 0.022), (0.046, 0.015), (0.001, 0.015)
    ], 48, m_brass, loc=(cx, cy, 0.001))
    # Compass face
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.046, depth=0.002, location=(cx, cy, 0.017))
    d = bpy.context.active_object; d.name = "CompassFace"; d.data.materials.append(m_dial); smooth(d)
    # 4-point ivory star rose
    for ang in (0.0, math.pi * 0.5):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, cy, 0.0188))
        st = bpy.context.active_object; st.scale = (0.036, 0.004, 0.0012); st.rotation_euler = (0, 0, ang)
        st.data.materials.append(m_ivory)
    # Crimson magnetic needle
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.0055, depth=0.034, location=(cx + 0.010, cy + 0.010, 0.0205), rotation=(math.pi * 0.5, 0, -math.pi * 0.25))
    nd = bpy.context.active_object; nd.scale = (1.0, 0.35, 1.0); nd.data.materials.append(m_crimson)
    # Center brass cap pin + suspension ring
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.005, location=(cx, cy, 0.021))
    bpy.context.active_object.data.materials.append(m_brass)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.016, minor_radius=0.0032, location=(cx - 0.058, cy + 0.038, 0.012), rotation=(0.15, 0, 0.6))
    t = bpy.context.active_object; t.data.materials.append(m_brass_dark); smooth(t)

    # Right prop: Cut-Crystal Sea-Glass Tumbler on machined brass coaster at (0.82, 0.24) -> Three.js (0.82, 0, -0.24)
    gx, gy = 0.80, 0.36
    add_lathe("BrassCoaster", [
        (0.001, 0.0), (0.068, 0.0), (0.070, 0.005), (0.064, 0.007), (0.056, 0.004), (0.001, 0.004)
    ], 48, m_brass, loc=(gx, gy, 0.001))
    # Faceted 10-sided heavy glass tumbler
    add_lathe("SeaGlassTumbler", [
        (0.001, 0.005), (0.042, 0.005), (0.046, 0.020), (0.052, 0.088),
        (0.048, 0.092), (0.045, 0.088), (0.038, 0.022), (0.001, 0.022)
    ], 12, m_glass, loc=(gx, gy, 0.002))
    # Warm golden liquid inside
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.041, depth=0.036, location=(gx, gy, 0.042))
    lq = bpy.context.active_object; lq.data.materials.append(m_amber_liq); smooth(lq)

    export_glb("props_reef.glb")


# -----------------------------------------------------------------------------
# 2. CAT CAFE: Parisian Porcelain Espresso Cup & Saucer + Brass Spoon + Glowing Table Candle Lamp
# -----------------------------------------------------------------------------
def build_props_catcafe():
    reset_scene()
    m_porc = make_mat("ParisPorcelain", (0.96, 0.93, 0.86), roughness=0.14, metallic=0.02, coat=0.90)
    m_gold = make_mat("ParisGoldTrim", (0.86, 0.67, 0.28), roughness=0.20, metallic=0.92)
    m_espresso = make_mat("RichEspresso", (0.14, 0.07, 0.03), roughness=0.10, metallic=0.05, coat=0.85)
    m_crema = make_mat("EspressoCrema", (0.52, 0.30, 0.14), roughness=0.35, metallic=0.02)
    m_brass = make_mat("CafeBrass", (0.78, 0.58, 0.24), roughness=0.24, metallic=0.90)
    m_amber_glow = make_mat("CandleShade", (0.98, 0.72, 0.30), roughness=0.22, metallic=0.02,
                            emission=(1.0, 0.68, 0.24), emission_strength=2.4)

    # Left prop: Warm Parisian Brass Table Candle Lamp at (-0.78, 0.42)
    lx, ly = -0.78, 0.42
    add_lathe("CandleBase", [
        (0.001, 0.0), (0.052, 0.0), (0.048, 0.009), (0.024, 0.018),
        (0.012, 0.032), (0.010, 0.068), (0.028, 0.078), (0.036, 0.084), (0.001, 0.084)
    ], 40, m_brass, loc=(lx, ly, 0.001))
    # Frosted amber glowing glass hurricane shade
    add_lathe("CandleGlobe", [
        (0.034, 0.082), (0.046, 0.112), (0.044, 0.154), (0.036, 0.172), (0.032, 0.172)
    ], 36, m_amber_glow, loc=(lx, ly, 0.001))
    # Brass crown gallery top ring
    add_lathe("CandleCrown", [
        (0.035, 0.168), (0.040, 0.174), (0.034, 0.178), (0.030, 0.172)
    ], 32, m_brass, loc=(lx, ly, 0.001))

    # Right prop: Fluted Parisian Porcelain Espresso Cup, Saucer & Brass Spoon at (0.80, 0.36)
    ex, ey = 0.80, 0.36
    # Porcelain saucer
    add_lathe("EspressoSaucer", [
        (0.001, 0.0), (0.044, 0.0), (0.074, 0.011), (0.078, 0.015), (0.072, 0.016), (0.038, 0.006), (0.001, 0.006)
    ], 48, m_porc, loc=(ex, ey, 0.001))
    # Gold saucer rim ring
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.0022, location=(ex, ey, 0.016))
    sr = bpy.context.active_object; sr.data.materials.append(m_gold); smooth(sr)
    # Demitasse cup
    add_lathe("EspressoCup", [
        (0.001, 0.007), (0.026, 0.007), (0.034, 0.022), (0.042, 0.062),
        (0.040, 0.066), (0.037, 0.062), (0.030, 0.022), (0.001, 0.016)
    ], 40, m_porc, loc=(ex, ey, 0.001))
    # Gold cup rim + curved handle
    bpy.ops.mesh.primitive_torus_add(major_radius=0.041, minor_radius=0.0020, location=(ex, ey, 0.065))
    cr = bpy.context.active_object; cr.data.materials.append(m_gold); smooth(cr)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.016, minor_radius=0.0038, location=(ex + 0.046, ey, 0.040), rotation=(math.pi * 0.5, 0, 0))
    ch = bpy.context.active_object; ch.data.materials.append(m_porc); smooth(ch)
    # Espresso crema surface
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.036, depth=0.004, location=(ex, ey, 0.054))
    cf = bpy.context.active_object; cf.data.materials.append(m_crema); smooth(cf)
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.028, depth=0.0045, location=(ex, ey, 0.0545))
    cd = bpy.context.active_object; cd.data.materials.append(m_espresso); smooth(cd)
    # Tiny brass demitasse spoon resting on saucer
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(ex - 0.036, ey - 0.032, 0.015), rotation=(0, 0.14, 0.65))
    sp = bpy.context.active_object; sp.scale = (0.045, 0.004, 0.0018); sp.data.materials.append(m_gold)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.009, location=(ex - 0.054, ey - 0.046, 0.017), rotation=(0, 0, 0.65))
    sb = bpy.context.active_object; sb.scale = (1.3, 0.85, 0.35); sb.data.materials.append(m_gold); smooth(sb)

    export_glb("props_catcafe.glb")


# -----------------------------------------------------------------------------
# 3. CONSERVATORY: Forged Wrought-Iron & Amber Botanical Lantern + Antique Gold Pocket Watch
# -----------------------------------------------------------------------------
def build_props_conservatory():
    reset_scene()
    m_iron = make_mat("WroughtIron", (0.10, 0.13, 0.12), roughness=0.45, metallic=0.82)
    m_gold = make_mat("AntiqueGold", (0.86, 0.66, 0.26), roughness=0.22, metallic=0.92)
    m_ivory = make_mat("WatchDial", (0.95, 0.91, 0.80), roughness=0.26, metallic=0.05, coat=0.65)
    m_ink = make_mat("WatchHands", (0.08, 0.10, 0.14), roughness=0.30, metallic=0.40)
    m_glow = make_mat("LanternGlow", (0.98, 0.82, 0.42), roughness=0.25, metallic=0.02,
                      emission=(1.0, 0.78, 0.36), emission_strength=2.5)

    # Left prop: Victorian Wrought-Iron Botanical Lantern at (-0.78, 0.42)
    lx, ly = -0.78, 0.42
    # Hexagonal iron base & cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.056, depth=0.016, location=(lx, ly, 0.008))
    bpy.context.active_object.data.materials.append(m_iron)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.044, depth=0.110, location=(lx, ly, 0.072))
    gl = bpy.context.active_object; gl.data.materials.append(m_glow)
    # 6 vertical wrought-iron ribs
    for i in range(6):
        a = (math.pi * 2.0 * i) / 6.0
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.004, depth=0.118,
                                            location=(lx + math.cos(a) * 0.048, ly + math.sin(a) * 0.048, 0.074))
        bpy.context.active_object.data.materials.append(m_iron)
    # Domed iron lantern roof & brass ring
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.060, radius2=0.018, depth=0.044, location=(lx, ly, 0.150))
    bpy.context.active_object.data.materials.append(m_iron)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.016, minor_radius=0.0032, location=(lx, ly, 0.184), rotation=(math.pi * 0.5, 0, 0))
    t = bpy.context.active_object; t.data.materials.append(m_gold); smooth(t)

    # Right prop: Antique Gold Pocket Watch with opened lid & coiled fob chain at (0.80, 0.36)
    wx, wy = 0.80, 0.36
    add_lathe("WatchCase", [
        (0.001, 0.0), (0.048, 0.0), (0.054, 0.007), (0.054, 0.015), (0.048, 0.019), (0.042, 0.016), (0.001, 0.016)
    ], 48, m_gold, loc=(wx, wy, 0.001))
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=0.043, depth=0.002, location=(wx, wy, 0.017))
    wd = bpy.context.active_object; wd.data.materials.append(m_ivory); smooth(wd)
    # Hands
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx + 0.008, wy + 0.008, 0.019), rotation=(0, 0, 0.78))
    h1 = bpy.context.active_object; h1.scale = (0.026, 0.003, 0.0015); h1.data.materials.append(m_ink)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(wx - 0.008, wy + 0.005, 0.0195), rotation=(0, 0, -0.45))
    h2 = bpy.context.active_object; h2.scale = (0.020, 0.0035, 0.0015); h2.data.materials.append(m_ink)
    # Winding crown & curled gold chain links
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.007, depth=0.014, location=(wx, wy + 0.058, 0.010), rotation=(math.pi * 0.5, 0, 0))
    bpy.context.active_object.data.materials.append(m_gold)
    for k in range(7):
        ca = -0.3 + k * 0.36
        bpy.ops.mesh.primitive_torus_add(major_radius=0.0075, minor_radius=0.0020,
                                         location=(wx + 0.016 + math.cos(ca) * 0.052, wy + 0.068 + math.sin(ca) * 0.024, 0.004),
                                         rotation=(0.2, 0.1 * k, ca))
        lk = bpy.context.active_object; lk.data.materials.append(m_gold); smooth(lk)

    export_glb("props_conservatory.glb")


# -----------------------------------------------------------------------------
# 4. DINER (1950s Vinyl Jazz Lounge): Art Deco Chrome & Emerald Banker's Lamp + Cut-Crystal Old-Fashioned Glass
# -----------------------------------------------------------------------------
def build_props_diner():
    reset_scene()
    m_chrome = make_mat("ArtDecoChrome", (0.86, 0.88, 0.92), roughness=0.14, metallic=0.96)
    m_emerald_shade = make_mat("BankerEmerald", (0.06, 0.52, 0.28), roughness=0.15, metallic=0.05, coat=0.90,
                               emission=(0.12, 0.72, 0.36), emission_strength=1.5)
    m_bulb = make_mat("WarmBulb", (1.0, 0.88, 0.62), roughness=0.20, emission=(1.0, 0.84, 0.52), emission_strength=3.0)
    m_walnut = make_mat("CoasterWalnut", (0.20, 0.11, 0.06), roughness=0.35, metallic=0.05, coat=0.55)
    m_glass = make_mat("CrystalTumbler", (0.84, 0.90, 0.95), roughness=0.08, metallic=0.10, coat=0.95)
    m_bourbon = make_mat("BourbonAmber", (0.68, 0.28, 0.05), roughness=0.10, metallic=0.05, coat=0.90)

    # Left prop: Mini Art Deco Chrome & Emerald Banker's Table Lamp at (-0.78, 0.42)
    lx, ly = -0.78, 0.42
    add_lathe("LampBase", [
        (0.001, 0.0), (0.056, 0.0), (0.054, 0.010), (0.040, 0.016),
        (0.014, 0.024), (0.010, 0.135), (0.016, 0.142), (0.001, 0.142)
    ], 36, m_chrome, loc=(lx, ly, 0.001))
    # Horizontal curved emerald glass banker's shade
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=0.036, depth=0.115, location=(lx + 0.015, ly - 0.010, 0.148),
                                        rotation=(0.0, math.pi * 0.5, -0.35))
    sh = bpy.context.active_object; sh.scale = (0.75, 1.0, 1.0); sh.data.materials.append(m_emerald_shade); smooth(sh)
    # Warm under-glow diffuser
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.022, depth=0.095, location=(lx + 0.015, ly - 0.010, 0.136),
                                        rotation=(0.0, math.pi * 0.5, -0.35))
    bl = bpy.context.active_object; bl.data.materials.append(m_bulb); smooth(bl)

    # Right prop: Walnut-and-Chrome Coaster + Cut-Crystal Old-Fashioned Tumbler at (0.80, 0.36)
    gx, gy = 0.80, 0.36
    add_lathe("LoungeCoaster", [
        (0.001, 0.0), (0.068, 0.0), (0.068, 0.007), (0.058, 0.007), (0.001, 0.005)
    ], 48, m_walnut, loc=(gx, gy, 0.001))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.067, minor_radius=0.0025, location=(gx, gy, 0.007))
    cr = bpy.context.active_object; cr.data.materials.append(m_chrome); smooth(cr)
    add_lathe("RocksGlass", [
        (0.001, 0.006), (0.044, 0.006), (0.048, 0.018), (0.052, 0.076),
        (0.048, 0.079), (0.045, 0.076), (0.040, 0.020), (0.001, 0.020)
    ], 10, m_glass, loc=(gx, gy, 0.002))
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.042, depth=0.032, location=(gx, gy, 0.038))
    bq = bpy.context.active_object; bq.data.materials.append(m_bourbon); smooth(bq)

    export_glb("props_diner.glb")


# -----------------------------------------------------------------------------
# 5. UPGRADED LUXURY CASINO CLAY CHIPS (with recessed ivory-cream & gold-ring center medallions!)
# -----------------------------------------------------------------------------
def build_upgraded_clay_chips():
    reset_scene()
    m_crimson = make_mat("ChipCrimson", (0.72, 0.14, 0.14), roughness=0.42, metallic=0.04)
    m_emerald = make_mat("ChipEmerald", (0.12, 0.50, 0.32), roughness=0.42, metallic=0.04)
    m_navy = make_mat("ChipNavy", (0.11, 0.24, 0.48), roughness=0.42, metallic=0.04)
    m_ivory = make_mat("ChipSpotIvory", (0.95, 0.91, 0.80), roughness=0.38, metallic=0.02)
    m_gold = make_mat("ChipGoldRing", (0.86, 0.66, 0.26), roughness=0.22, metallic=0.88)

    def add_chip(cx, cy, cz, base_mat, rot_z=0.0):
        r = 0.0215
        h = 0.0036
        # Clay body
        bpy.ops.mesh.primitive_cylinder_add(vertices=36, radius=r, depth=h, location=(cx, cy, cz + h * 0.5))
        body = bpy.context.active_object; body.data.materials.append(base_mat); smooth(body)
        # 6 classic casino edge spots
        for k in range(6):
            a = rot_z + (math.pi * 2.0 * k) / 6.0
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx + math.cos(a) * (r * 0.86), cy + math.sin(a) * (r * 0.86), cz + h * 0.5),
                                            rotation=(0, 0, a))
            sp = bpy.context.active_object; sp.scale = (0.0065, 0.0044, h * 1.03); sp.data.materials.append(m_ivory)
        # Recessed ivory-parchment center medallion inlay + brushed gold inner ring + center gold pip!
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r * 0.56, depth=0.0005, location=(cx, cy, cz + h + 0.0001))
        inlay = bpy.context.active_object; inlay.data.materials.append(m_ivory); smooth(inlay)
        bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.57, minor_radius=0.00075, location=(cx, cy, cz + h + 0.0003))
        ring = bpy.context.active_object; ring.data.materials.append(m_gold); smooth(ring)
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=r * 0.19, depth=0.0006, location=(cx, cy, cz + h + 0.00035))
        crest = bpy.context.active_object; crest.data.materials.append(base_mat)

    # Tall crimson-gold 7-chip main stack + 5-chip emerald stack + 2-chip navy accent stack
    for i in range(7):
        add_chip(0.0, 0.0, i * 0.0037, m_crimson, rot_z=i * 0.38)
    for i in range(5):
        add_chip(0.048, -0.010, i * 0.0037, m_emerald, rot_z=i * 0.52 + 0.2)
    for i in range(3):
        add_chip(0.020, 0.044, i * 0.0037, m_navy, rot_z=i * 0.45 + 0.5)

    export_glb("clay_chips.glb")


if __name__ == "__main__":
    build_props_reef()
    build_props_catcafe()
    build_props_conservatory()
    build_props_diner()
    build_upgraded_clay_chips()
    print("ALL 4 SIGNATURE ROOM PROP SETS + UPGRADED CLAY CHIPS EXPORTED!")
