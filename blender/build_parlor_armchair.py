"""
Blender 5.3.0 — Sculpted 3D Luxury Parlor Club Armchair (`parlor_armchair.glb`)
Tufted curved espresso-leather backrest, beveled mahogany wrap-around rail, and brass upholstery
nailhead studs that physically cradles each opponent character behind their walnut card rack!
"""
import math
import os
import bpy
import bmesh

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.45, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def smooth_obj(obj, subd=0):
    bpy.context.view_layer.objects.active = obj
    for p in obj.data.polygons:
        p.use_smooth = True
    if subd > 0:
        m = obj.modifiers.new("Subsurf", "SUBSURF")
        m.levels = subd
        m.render_levels = subd
        bpy.ops.object.modifier_apply(modifier=m.name)


def build_armchair():
    reset_scene()
    mat_leather = make_mat("ArmchairLeather", (0.12, 0.07, 0.05), roughness=0.42, coat=0.25)
    mat_wood = make_mat("ArmchairMahogany", (0.20, 0.10, 0.05), roughness=0.30, coat=0.55)
    mat_brass = make_mat("ArmchairBrass", (0.80, 0.62, 0.25), roughness=0.24, metallic=0.90)

    # Curved barrel-back club armchair hugging behind the character (in +Y Blender = -Z Three.js)
    bm = bmesh.new()
    segs = 32
    arc_span = math.pi * 0.92
    grid = []
    for i in range(segs + 1):
        t = i / segs
        a = -arc_span * 0.5 + t * arc_span
        # Rounded barrel backrest arching gently higher at shoulders, sweeping gracefully down to armrests
        arch = 0.255 - 0.125 * ((t - 0.5) * 2.0) ** 2
        rx = 0.235
        ry = 0.145
        row = []
        for (dr, dz) in [(0.0, 0.0), (0.042, 0.0), (0.046, arch), (0.014, arch + 0.022), (-0.004, arch + 0.008)]:
            px = math.sin(a) * (rx + dr)
            py = 0.04 + math.cos(a) * (ry + dr)
            row.append(bm.verts.new((px, py, dz)))
        grid.append(row)
    plen = 5
    for i in range(segs):
        for j in range(plen):
            nj = (j + 1) % plen
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][nj], grid[i][nj]))
    m = bpy.data.meshes.new("ArmchairLeatherBack")
    bm.to_mesh(m)
    bm.free()
    obj = bpy.data.objects.new("ArmchairLeatherBack", m)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_leather)
    smooth_obj(obj, subd=1)

    # Curved carved mahogany wood trim along the crest of the club chair + brass nailhead rivets!
    bm2 = bmesh.new()
    grid2 = []
    for i in range(segs + 1):
        t = i / segs
        a = -arc_span * 0.5 + t * arc_span
        arch = 0.255 - 0.125 * ((t - 0.5) * 2.0) ** 2 + 0.020
        rx, ry = 0.255, 0.165
        row = []
        for k in range(8):
            ta = (2.0 * math.pi * k) / 8.0
            rad = 0.015
            px = math.sin(a) * (rx + math.cos(ta) * rad)
            py = 0.04 + math.cos(a) * (ry + math.cos(ta) * rad)
            pz = arch + math.sin(ta) * rad
            row.append(bm2.verts.new((px, py, pz)))
        grid2.append(row)
    for i in range(segs):
        for j in range(8):
            nj = (j + 1) % 8
            bm2.faces.new((grid2[i][j], grid2[i + 1][j], grid2[i + 1][nj], grid2[i][nj]))
    m2 = bpy.data.meshes.new("ArmchairMahoganyCrest")
    bm2.to_mesh(m2)
    bm2.free()
    obj2 = bpy.data.objects.new("ArmchairMahoganyCrest", m2)
    bpy.context.collection.objects.link(obj2)
    obj2.data.materials.append(mat_wood)
    smooth_obj(obj2)

    # 13 Antique-brass upholstery nailhead studs framing the inner curve
    for i in range(13):
        t = 0.08 + 0.84 * (i / 12.0)
        a = -arc_span * 0.5 + t * arc_span
        arch = 0.255 - 0.125 * ((t - 0.5) * 2.0) ** 2
        px = math.sin(a) * 0.238
        py = 0.04 + math.cos(a) * 0.148
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.0065, location=(px, py, arch))
        st = bpy.context.active_object
        st.name = f"ArmchairBrassStud_{i}"
        st.data.materials.append(mat_brass)
        smooth_obj(st)

    filepath = os.path.join(OUT_DIR, "parlor_armchair.glb")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"Exported 3D Parlor Armchair {filepath} ({os.path.getsize(filepath)} bytes)")


if __name__ == "__main__":
    build_armchair()
