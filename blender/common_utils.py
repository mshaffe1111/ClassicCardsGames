import bpy
import bmesh
import math
import os
import json
import traceback
from mathutils import Vector, Matrix, Euler


def get_run_id(argv):
    if "--" in argv:
        args = argv[argv.index("--") + 1 :]
    else:
        args = argv
    for i, a in enumerate(args):
        if a == "--run-id" and i + 1 < len(args):
            return args[i + 1]
    return "manual"


def run_with_guard(job_name, repo_root, run_id, fn):
    out_dir = os.path.join(repo_root, "assets-build", "blender")
    os.makedirs(out_dir, exist_ok=True)
    log_path = os.path.join(out_dir, f"{job_name}.log")
    done_path = os.path.join(out_dir, f"{job_name}.done.json")

    lines = [f"[{job_name}] starting runId={run_id}", f"blender={bpy.app.version_string}"]
    try:
        details = fn(lines)
        lines.append(f"[{job_name}] completed successfully")
        with open(log_path, "w", encoding="utf-8") as lf:
            lf.write("\n".join(lines) + "\n")
        payload = {
            "runId": run_id,
            "job": job_name,
            "status": "ok",
            "details": details or {},
        }
        with open(done_path, "w", encoding="utf-8") as df:
            json.dump(payload, df, indent=2)
    except Exception:
        tb = traceback.format_exc()
        lines.append(f"[{job_name}] FAILED:\n{tb}")
        with open(log_path, "w", encoding="utf-8") as lf:
            lf.write("\n".join(lines) + "\n")
        payload = {
            "runId": run_id,
            "job": job_name,
            "status": "error",
            "error": tb,
        }
        with open(done_path, "w", encoding="utf-8") as df:
            json.dump(payload, df, indent=2)
        raise


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def ensure_collection(name, parent=None):
    if name in bpy.data.collections:
        col = bpy.data.collections[name]
    else:
        col = bpy.data.collections.new(name)
        if parent is None:
            bpy.context.scene.collection.children.link(col)
        else:
            parent.children.link(col)
    return col


def link_obj(obj, col=None):
    if col is None:
        col = bpy.context.scene.collection
    if obj.name not in col.objects:
        col.objects.link(obj)
    return obj


def set_bsdf_input(bsdf, candidates, value):
    for name in candidates:
        sock = bsdf.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return True
    return False


def make_pbr_mat(
    name,
    base_color=(0.8, 0.8, 0.8, 1.0),
    metallic=0.0,
    roughness=0.4,
    specular=0.5,
    coat=0.0,
    coat_roughness=0.1,
    emission=None,
    emission_strength=0.0,
    alpha=1.0,
    transmission=0.0,
    ior=1.45,
    subsurface=0.0,
):
    if name in bpy.data.materials:
        mat = bpy.data.materials[name]
    else:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = None
    for n in nt.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bsdf = n
            break
    if bsdf is None:
        nt.nodes.clear()
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    if len(base_color) == 3:
        base_color = (base_color[0], base_color[1], base_color[2], 1.0)
    set_bsdf_input(bsdf, ("Base Color",), base_color)
    set_bsdf_input(bsdf, ("Metallic",), metallic)
    set_bsdf_input(bsdf, ("Roughness",), roughness)
    set_bsdf_input(bsdf, ("Specular IOR Level", "Specular"), specular)
    set_bsdf_input(bsdf, ("Coat Weight", "Clearcoat"), coat)
    set_bsdf_input(bsdf, ("Coat Roughness", "Clearcoat Roughness"), coat_roughness)
    set_bsdf_input(bsdf, ("Alpha",), alpha)
    set_bsdf_input(bsdf, ("Transmission Weight", "Transmission"), transmission)
    set_bsdf_input(bsdf, ("IOR",), ior)
    set_bsdf_input(bsdf, ("Subsurface Weight", "Subsurface"), subsurface)
    if emission is not None:
        if len(emission) == 3:
            emission = (emission[0], emission[1], emission[2], 1.0)
        set_bsdf_input(bsdf, ("Emission Color", "Emission"), emission)
        set_bsdf_input(bsdf, ("Emission Strength",), emission_strength)
    else:
        set_bsdf_input(bsdf, ("Emission Strength",), 0.0)

    if alpha < 0.999 or transmission > 0.01:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    return mat


def make_textured_pbr_mat(
    name,
    image,
    metallic=0.0,
    roughness=0.55,
    specular=0.45,
    coat=0.0,
):
    mat = make_pbr_mat(
        name,
        base_color=(1.0, 1.0, 1.0, 1.0),
        metallic=metallic,
        roughness=roughness,
        specular=specular,
        coat=coat,
    )
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.location = (-340, 260)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def create_procedural_image(name, width, height, pixel_fn):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name, width=width, height=height, alpha=True)
    pixels = pixel_fn(width, height)
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def smooth_shade(obj, angle_deg=42.0):
    if obj.type != "MESH":
        return
    for poly in obj.data.polygons:
        poly.use_smooth = True
    # Add weighted normal or edge split only via bevel/smooth
    mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod.keep_sharp = True


def add_bevel(obj, width=0.004, segments=3, angle_limit_deg=30.0):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_limit_deg)
    mod.harden_normals = False
    return mod


def add_subsurf(obj, levels=2):
    mod = obj.modifiers.new("Subsurf", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    return mod


def create_mesh_object(name, bm, col=None, mat=None, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj, col)
    if mat is not None:
        assign_material(obj, mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj


def make_lathe_object(name, profile_rz, segments=64, col=None, mat=None, smooth=True, close_caps=False):
    """
    profile_rz: list of (r, z) tuples. Rotates around Z axis.
    """
    bm = bmesh.new()
    rings = []
    for r, z in profile_rz:
        if r <= 1e-6:
            v = bm.verts.new((0.0, 0.0, z))
            rings.append([v])
        else:
            ring = []
            for i in range(segments):
                ang = (2.0 * math.pi * i) / segments
                ring.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
            rings.append(ring)

    for idx in range(len(rings) - 1):
        r0 = rings[idx]
        r1 = rings[idx + 1]
        if len(r0) == 1 and len(r1) == segments:
            c = r0[0]
            for i in range(segments):
                j = (i + 1) % segments
                bm.faces.new((c, r1[i], r1[j]))
        elif len(r0) == segments and len(r1) == 1:
            c = r1[0]
            for i in range(segments):
                j = (i + 1) % segments
                bm.faces.new((r0[i], c, r0[j]))
        elif len(r0) == segments and len(r1) == segments:
            for i in range(segments):
                j = (i + 1) % segments
                bm.faces.new((r0[i], r1[i], r1[j], r0[j]))

    if close_caps:
        if len(rings[0]) == segments:
            bm.faces.new(list(reversed(rings[0])))
        if len(rings[-1]) == segments:
            bm.faces.new(rings[-1])

    # Generate cylindrical/planar UVs
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            ang = (math.atan2(co.y, co.x) / (2.0 * math.pi)) + 0.5
            loop[uv_layer].uv = (ang, co.z * 2.0 + 0.5)

    return create_mesh_object(name, bm, col=col, mat=mat, smooth=smooth)


def make_extruded_profile(name, points_yz, x_min, x_max, col=None, mat=None, bevel_width=0.002):
    """
    Extrudes a 2D closed profile (y, z) along X from x_min to x_max.
    """
    bm = bmesh.new()
    front = [bm.verts.new((x_min, y, z)) for (y, z) in points_yz]
    back = [bm.verts.new((x_max, y, z)) for (y, z) in points_yz]
    n = len(points_yz)
    bm.faces.new(list(reversed(front)))
    bm.faces.new(back)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    span_x = max(1e-5, x_max - x_min)
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = ((co.x - x_min) / span_x, co.y * 4.0 + co.z * 4.0)

    obj = create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    if bevel_width > 0:
        add_bevel(obj, width=bevel_width, segments=3, angle_limit_deg=28.0)
    return obj


def make_tube_along_points(name, points, radii, segments=16, cap_ends=True, col=None, mat=None):
    """
    Creates a smooth sculpted tube with variable radius along 3D points.
    """
    bm = bmesh.new()
    n_pts = len(points)
    rings = []
    prev_normal = Vector((1.0, 0.0, 0.0))

    for idx, pt in enumerate(points):
        p = Vector(pt)
        if idx == 0:
            tangent = (Vector(points[1]) - p).normalized()
        elif idx == n_pts - 1:
            tangent = (p - Vector(points[-2])).normalized()
        else:
            tangent = (Vector(points[idx + 1]) - Vector(points[idx - 1])).normalized()
        if tangent.length < 1e-6:
            tangent = Vector((0.0, 0.0, 1.0))

        # Parallel transport frame
        nrm = prev_normal - tangent * prev_normal.dot(tangent)
        if nrm.length < 1e-4:
            ref = Vector((0.0, 1.0, 0.0)) if abs(tangent.y) < 0.85 else Vector((1.0, 0.0, 0.0))
            nrm = tangent.cross(ref).normalized()
        else:
            nrm.normalize()
        binrm = tangent.cross(nrm).normalized()
        prev_normal = nrm

        rad = radii[idx]
        ring = []
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            offset = (nrm * math.cos(ang) + binrm * math.sin(ang)) * rad
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n_pts - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        for s in range(segments):
            s2 = (s + 1) % segments
            bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))

    if cap_ends:
        c0 = bm.verts.new(Vector(points[0]))
        for s in range(segments):
            s2 = (s + 1) % segments
            bm.faces.new((c0, rings[0][s2], rings[0][s]))
        c1 = bm.verts.new(Vector(points[-1]))
        for s in range(segments):
            s2 = (s + 1) % segments
            bm.faces.new((c1, rings[-1][s], rings[-1][s2]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 2.0 + 0.5, co.z * 2.0 + 0.5)

    return create_mesh_object(name, bm, col=col, mat=mat, smooth=True)


def make_rounded_rect_prism(name, width, height, depth, corner_r=0.005, bevel_w=0.001, col=None, mat=None):
    """
    Creates a rounded-corner 3D slab centered in X/Y, sitting on Z in [-depth/2, +depth/2] or [0, depth].
    Oriented flat on XY plane (width along X, height along Y, thickness along Z).
    """
    bm = bmesh.new()
    hw = width * 0.5
    hh = height * 0.5
    r = min(corner_r, hw * 0.45, hh * 0.45)
    pts = []
    segs = 6
    corners = [
        (hw - r, hh - r, 0.0),
        (-(hw - r), hh - r, math.pi * 0.5),
        (-(hw - r), -(hh - r), math.pi),
        (hw - r, -(hh - r), math.pi * 1.5),
    ]
    for cx, cy, start_a in corners:
        for i in range(segs + 1):
            a = start_a + (math.pi * 0.5 * i) / segs
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))

    bot = [bm.verts.new((x, y, 0.0)) for (x, y) in pts]
    top = [bm.verts.new((x, y, depth)) for (x, y) in pts]
    bm.faces.new(list(reversed(bot)))
    bm.faces.new(top)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bot[i], bot[j], top[j], top[i]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = ((co.x / width) + 0.5, (co.y / height) + 0.5)

    obj = create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    if bevel_w > 0:
        add_bevel(obj, width=bevel_w, segments=2, angle_limit_deg=30.0)
    return obj


def export_collection_glb(col, filepath):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in col.all_objects:
        if obj.type in ("MESH", "EMPTY"):
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj

    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )
