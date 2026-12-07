"""
Blender 5.3.0 — Sculpted Recessed Machined-Bronze Center Pond Basin (`pond_tray.glb`)
matching our approved Hero Concept Mockup! Clean beveled outer lip, gently recessed
concave metallic-velvet cradle holding our spiral ribbon Pond of cards.
"""
import math
import os
import bpy
import bmesh

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.35, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def smooth_obj(obj):
    bpy.context.view_layer.objects.active = obj
    for p in obj.data.polygons:
        p.use_smooth = True


def build_pond_basin():
    reset_scene()
    mat_bronze = make_mat("PondBezelBrass", (0.76, 0.58, 0.25), roughness=0.25, metallic=0.90)
    mat_basin = make_mat("PondZoneFloor", (0.04, 0.16, 0.18), roughness=0.42, metallic=0.12, coat=0.45)

    # Lathe a luxury machined beveled bronze basin rim (r_inner=0.215, r_outer=0.268, low profile h=11mm so cards read crisply!)
    profile = [
        (0.212, 0.0005),
        (0.228, 0.0020),
        (0.244, 0.0095),
        (0.256, 0.0110),
        (0.266, 0.0095),
        (0.274, 0.0010),
        (0.274, 0.0000),
        (0.212, 0.0000),
    ]
    segs = 72
    bm = bmesh.new()
    grid = []
    for i in range(segs):
        a = (2.0 * math.pi * i) / segs
        ca, sa = math.cos(a), math.sin(a)
        row = [bm.verts.new((ca * r, sa * r, z)) for (r, z) in profile]
        grid.append(row)
    plen = len(profile)
    for i in range(segs):
        ni = (i + 1) % segs
        for j in range(plen):
            nj = (j + 1) % plen
            bm.faces.new((grid[i][j], grid[ni][j], grid[ni][nj], grid[i][nj]))
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for l in f.loops:
            l[uv].uv = (l.vert.co.x * 1.8 + 0.5, l.vert.co.y * 1.8 + 0.5)
    m = bpy.data.meshes.new("PondBasinBrassRim")
    bm.to_mesh(m)
    bm.free()
    rim = bpy.data.objects.new("PondBasinBrassRim", m)
    bpy.context.collection.objects.link(rim)
    rim.data.materials.append(mat_bronze)
    smooth_obj(rim)

    # Recessed dark satin basin floor (receives Pond cards & subtle glass/velvet sheen!)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.228, depth=0.002, location=(0, 0, 0.0012))
    floor = bpy.context.active_object
    floor.name = "PondZone"
    floor.data.materials.append(mat_basin)
    smooth_obj(floor)

    filepath = os.path.join(OUT_DIR, "pond_tray.glb")
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"Exported sculpted Pond Basin {filepath} ({os.path.getsize(filepath)} bytes)")


if __name__ == "__main__":
    build_pond_basin()
