"""
Blender 5.3.0 — AAA Sculpted 3D Parlor Mascot Characters + Velvet Armchairs
Builds continuous Subdivision-Surface-sculpted organic 3D characters with rich
painted procedural fur/plumage/velvet/tweed PBR textures baked & packed directly
into each GLB, seated inside curved velvet parlor armchairs right behind their
walnut card racks!

Named animation hierarchy per mascot:
  MascotRoot
    ├── ArmchairRoot (stationary curved leather/velvet armchair backrest)
    └── BodyRoot (breathing, leaning forward on turn/Hook, celebrating/recoiling)
          ├── Torso + Draped Jacket + Shirt + Satin Tie + Brass Buttons + Seated Paws
          └── HeadRoot (smooth head turn toward target/Pond/player, nods & shakes)
                ├── Continuous Sculpted Organic Skull + Cheeks + Muzzle + Nose/Beak
                ├── EarL / EarR (expressive twitching on Rack Tells!)
                ├── EyeL / EyeR (glassy dual-layer cornea + painted iris + warm catchlight)
                └── Accessory (Captain's Cap / Brass Monocle / Round Brass Spectacles)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"
TEX_DIR = r"C:\Users\mshaf\.gemini\antigravity\brain\7305f248-c868-4c70-ac0f-f060510bd1dd\scratch\mascot_textures"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(TEX_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_fur_texture_png(filename, base_rgb, patch_fn=None, stripe_amp=0.08, seed=1):
    """Generates a crisp 512x512 brushed fur / feather / velvet micro-fiber PNG using Blender's Image API."""
    img = bpy.data.images.new(filename, width=512, height=512, alpha=False)
    pixels = [0.0] * (512 * 512 * 4)
    # Fast deterministic fiber brush strokes in pure Python + math
    br, bg, bb = base_rgb
    for y in range(512):
        v = y / 511.0
        for x in range(512):
            u = x / 511.0
            # Fine vertical fur/weave brushing + subtle multi-frequency grain
            h1 = math.sin(u * 180.0 + math.sin(v * 28.0 + seed) * 1.4) * 0.5
            h2 = math.sin(u * 340.0 + v * 52.0 + seed * 3.1) * 0.3
            h3 = math.sin((u * 95.0 - v * 65.0) + seed * 7.3) * 0.2
            grain = (h1 + h2 + h3) * stripe_amp
            r, g, b = br, bg, bb
            if patch_fn:
                r, g, b = patch_fn(u, v, r, g, b)
            idx = (y * 512 + x) * 4
            pixels[idx] = max(0.0, min(1.0, r + grain))
            pixels[idx + 1] = max(0.0, min(1.0, g + grain))
            pixels[idx + 2] = max(0.0, min(1.0, b + grain))
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    filepath = os.path.join(TEX_DIR, filename)
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    return filepath


def make_textured_mat(name, tex_path=None, base_color=(0.8, 0.8, 0.8), roughness=0.72, metallic=0.0, coat=0.0, sheen=0.45, bump_strength=0.12):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
    if tex_path and os.path.exists(tex_path):
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(tex_path, check_existing=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if bump_strength > 0:
            bump = nt.nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = bump_strength
            bump.inputs["Distance"].default_value = 0.004
            nt.links.new(tex.outputs["Color"], bump.inputs["Height"])
            nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    else:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    return mat


def make_mat(name, color, roughness=0.45, metallic=0.0, coat=0.0, sheen=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = sheen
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


def add_sculpted_head(name, deform_fn, mat, parent, loc=(0, 0, 0.04), segs=36, rings=24):
    """Creates a continuous organic sculpted head mesh by displacing a high-res sphere with anatomical shaping + clean spherical UVs."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for v in bm.verts:
        nx, ny, nz = v.co.x, v.co.y, v.co.z
        sx, sy, sz = deform_fn(nx, ny, nz)
        v.co = Vector((sx, sy, sz))
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co.normalized()
            u = 0.5 + math.atan2(co.x, -co.y) / (2.0 * math.pi)
            v = 0.5 + math.asin(max(-1.0, min(1.0, co.z))) / math.pi
            loop[uv_layer].uv = (u, v)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.data.materials.append(mat)
    obj.parent = parent
    smooth_obj(obj, subd=1)
    return obj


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


def build_parlor_chair_and_torso(coat_rgb, vest_rgb, shirt_rgb, tie_rgb, chair_rgb, paw_mat, seed=1):
    """Builds a sculpted curved walnut-and-leather parlor armchair + tailored upper torso + seated paws resting forward."""
    coat_tex = make_fur_texture_png(f"coat_{seed}.png", coat_rgb, stripe_amp=0.055, seed=seed + 10)
    mat_coat = make_textured_mat(f"CoatMat_{seed}", coat_tex, coat_rgb, roughness=0.72, sheen=0.75, bump_strength=0.14)
    mat_vest = make_mat(f"VestMat_{seed}", vest_rgb, roughness=0.66, sheen=0.80)
    mat_shirt = make_mat(f"ShirtMat_{seed}", shirt_rgb, roughness=0.50, sheen=0.20)
    mat_tie = make_mat(f"TieMat_{seed}", tie_rgb, roughness=0.32, coat=0.35, sheen=0.45)
    mat_brass = make_mat(f"BrassMat_{seed}", (0.82, 0.64, 0.25), roughness=0.22, metallic=0.92)
    mat_wood = make_mat(f"ChairWood_{seed}", (0.16, 0.08, 0.04), roughness=0.32, coat=0.50)
    mat_chair = make_mat(f"ChairLeather_{seed}", chair_rgb, roughness=0.46, coat=0.22, sheen=0.35)

    root = bpy.data.objects.new("MascotRoot", None)
    bpy.context.collection.objects.link(root)

    # 1. Curved Club Armchair Backrest framing the character cleanly (like our approved mockups!)
    chair = bpy.data.objects.new("ArmchairRoot", None)
    chair.parent = root
    bpy.context.collection.objects.link(chair)

    bm = bmesh.new()
    segs = 28
    arc_start = -math.pi * 0.42
    arc_end = math.pi * 0.42
    # Curved wrap-around leather club chair back (positioned behind character in +Y Blender = -Z Three.js)
    grid = []
    for i in range(segs + 1):
        t = i / segs
        a = arc_start + t * (arc_end - arc_start)
        cx, cy = math.sin(a) * 0.165, 0.045 + math.cos(a) * 0.115
        # Height tapers gracefully down toward the armrests on left & right
        h_top = 0.245 - 0.095 * ((t - 0.5) * 2.0) ** 2
        row = []
        for (dr, dz) in [(0.0, 0.0), (0.028, 0.0), (0.032, h_top), (0.0, h_top + 0.012)]:
            px = math.sin(a) * (0.165 + dr)
            py = 0.045 + math.cos(a) * (0.115 + dr)
            row.append(bm.verts.new((px, py, dz)))
        grid.append(row)
    for i in range(segs):
        for j in range(4):
            nj = (j + 1) % 4
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][nj], grid[i][nj]))
    cmesh = bpy.data.meshes.new("ArmchairBack")
    bm.to_mesh(cmesh)
    bm.free()
    cobj = bpy.data.objects.new("ArmchairBack", cmesh)
    bpy.context.collection.objects.link(cobj)
    cobj.data.materials.append(mat_chair)
    cobj.parent = chair
    smooth_obj(cobj, subd=1)

    # Walnut chair rail rim cap along top of backrest
    add_torus("ChairWoodRim", (0, 0.08, 0.03), 0.165, 0.012, mat_wood, parent=chair, scale=(1.05, 0.85, 1.0))

    # 2. Articulated BodyRoot (breathes & leans forward toward the cards!)
    body = bpy.data.objects.new("BodyRoot", None)
    body.parent = root
    body.location = (0, 0, 0.01)
    bpy.context.collection.objects.link(body)

    # Continuous sculpted tailored shoulders + chest (broad natural gentleman/parlor posture!)
    def torso_deform(nx, ny, nz):
        # Broader across shoulders (z > 0.2), tapered toward waist, flat slightly at bottom
        w_x = 0.135 * (1.0 + 0.18 * max(0.0, nz)) * (1.0 - 0.18 * max(0.0, -nz))
        d_y = 0.092 * (1.0 - 0.12 * max(0.0, nz))
        h_z = 0.128
        return nx * w_x, ny * d_y, nz * h_z

    add_sculpted_head("TorsoSculpt", torso_deform, mat_vest, body, loc=(0, 0.005, 0.115), segs=28, rings=18)

    # Crisp collared dress-shirt V-plastron
    add_sphere("ShirtFront", (0, -0.068, 0.145), (0.046, 0.036, 0.068), mat_shirt, parent=body)
    add_torus("ShirtCollar", (0, -0.008, 0.212), 0.056, 0.014, mat_shirt, parent=body, rot=(0.24, 0, 0))

    # Tailored jacket sleeves curving naturally forward toward the walnut card rack!
    for side, sx in (("L", -1.0), ("R", 1.0)):
        add_sphere(f"Shoulder_{side}", (sx * 0.128, -0.005, 0.165), (0.054, 0.054, 0.058), mat_coat, parent=body)
        add_cylinder(
            f"UpperArm_{side}",
            (sx * 0.132, -0.042, 0.105),
            0.038, 0.115, mat_coat, verts=22, parent=body,
            rot=(0.68, sx * -0.18, sx * -0.25),
        )
        add_cylinder(
            f"Forearm_{side}",
            (sx * 0.104, -0.102, 0.052),
            0.032, 0.095, mat_coat, verts=22, parent=body,
            rot=(1.36, sx * 0.28, sx * 0.24),
        )
        # Crisp white shirt cuff + resting paw perched right beside the rack!
        add_cylinder(
            f"Cuff_{side}",
            (sx * 0.088, -0.140, 0.042),
            0.031, 0.018, mat_shirt, verts=20, parent=body,
            rot=(1.42, sx * 0.22, sx * 0.18),
        )
        add_sphere(f"Paw_{side}", (sx * 0.080, -0.162, 0.038), (0.032, 0.038, 0.022), paw_mat, parent=body)
        # Jacket lapels framing the velvet waistcoat
        add_sphere(f"Lapel_{side}", (sx * 0.054, -0.078, 0.155), (0.026, 0.018, 0.068), mat_coat, parent=body, rot=(0.15, sx * 0.28, sx * -0.22))

    # Crisp silk bow tie + waistcoat brass buttons
    add_sphere("BowTieKnot", (0, -0.088, 0.196), (0.014, 0.012, 0.013), mat_tie, parent=body)
    add_cone("BowTieL", (-0.026, -0.085, 0.196), 0.020, 0.005, 0.036, mat_tie, parent=body, rot=(0, math.pi / 2.0, 0.12))
    add_cone("BowTieR", (0.026, -0.085, 0.196), 0.020, 0.005, 0.036, mat_tie, parent=body, rot=(0, -math.pi / 2.0, -0.12))
    for bz in (0.102, 0.132, 0.160):
        add_sphere(f"VestBtn_{bz:.2f}", (0, -0.092, bz), (0.0065, 0.005, 0.0065), mat_brass, parent=body)

    # 3. Articulated HeadRoot
    head = bpy.data.objects.new("HeadRoot", None)
    head.parent = body
    head.location = (0, -0.006, 0.242)
    bpy.context.collection.objects.link(head)

    return root, body, head, mat_brass


def add_glass_eyes(head, x_off, y_off, z_off, iris_rgb, size=0.024):
    """Sculpted glossy dual-layer eyes with dark rim, luminous iris, deep pupil & crisp studio catchlights."""
    mat_sclera = make_mat("EyeSclera", (0.95, 0.93, 0.89), roughness=0.10, coat=0.95)
    mat_rim = make_mat("EyeLidRim", (0.05, 0.04, 0.04), roughness=0.45)
    mat_iris = make_mat("EyeIris", iris_rgb, roughness=0.08, coat=1.0)
    mat_pupil = make_mat("EyePupil", (0.015, 0.015, 0.02), roughness=0.04, coat=1.0)
    mat_catch = make_mat("EyeCatch", (1.0, 0.99, 0.96), roughness=0.02, emission=(1.0, 0.97, 0.90), emission_strength=2.2)

    for side, sx in (("L", -x_off), ("R", x_off)):
        er = bpy.data.objects.new(f"Eye{side}", None)
        er.parent = head
        er.location = (sx, y_off, z_off)
        bpy.context.collection.objects.link(er)
        # Subtle dark eye socket ring for soul & contrast
        add_torus(f"EyeLiner_{side}", (0, -size * 0.35, 0), size * 0.98, size * 0.14, mat_rim, parent=er, rot=(math.pi / 2.0, 0, 0))
        add_sphere(f"EyeBall_{side}", (0, 0, 0), (size, size * 0.86, size * 1.02), mat_sclera, parent=er)
        add_sphere(f"EyeIris_{side}", (0, -size * 0.50, 0), (size * 0.78, size * 0.48, size * 0.80), mat_iris, parent=er)
        add_sphere(f"EyePupil_{side}", (0, -size * 0.74, 0), (size * 0.50, size * 0.34, size * 0.52), mat_pupil, parent=er)
        add_sphere(f"EyeCatchMain_{side}", (size * 0.28, -size * 0.96, size * 0.30), (size * 0.19, size * 0.12, size * 0.19), mat_catch, parent=er)
        add_sphere(f"EyeCatchSub_{side}", (-size * 0.22, -size * 0.94, -size * 0.24), (size * 0.09, size * 0.07, size * 0.09), mat_catch, parent=er)


def export_packed_glb(filepath):
    bpy.ops.file.pack_all()
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=False,
        export_apply=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_yup=True,
    )
    print(f"Exported AAA 3D Mascot {filepath} ({os.path.getsize(filepath)} bytes)")


# ============================================================================
# 1. MOCHI — Sculpted Calico Parisian Parlor Cat in Emerald Velvet Waistcoat
# ============================================================================
def build_mochi():
    reset_scene()
    def calico_patch(u, v, r, g, b):
        # Asymmetric classic calico mask: warm ginger patch on right brow, espresso patch on left brow, snow-white muzzle & cheeks!
        if v > 0.52 and 0.50 < u < 0.82:
            # Warm ginger tabby patch
            stripe = 0.05 * math.sin(v * 70.0)
            return 0.78 + stripe, 0.44 + stripe * 0.6, 0.18
        if v > 0.50 and 0.18 < u <= 0.50:
            # Deep espresso-charcoal patch
            return 0.14, 0.11, 0.09
        if v > 0.66 and (u < 0.22 or u > 0.78):
            return 0.22, 0.16, 0.12
        return r, g, b

    fur_path = make_fur_texture_png("mochi_calico.png", (0.94, 0.90, 0.84), patch_fn=calico_patch, stripe_amp=0.05, seed=11)
    mat_fur = make_textured_mat("MochiFur", fur_path, (0.94, 0.90, 0.84), roughness=0.78, sheen=0.85, bump_strength=0.16)
    mat_cream = make_mat("MochiCream", (0.95, 0.91, 0.85), roughness=0.76, sheen=0.80)
    mat_ginger = make_mat("MochiGinger", (0.76, 0.41, 0.16), roughness=0.76, sheen=0.75)
    mat_espresso = make_mat("MochiDark", (0.15, 0.11, 0.09), roughness=0.78, sheen=0.70)
    mat_pink = make_mat("MochiNosePink", (0.86, 0.48, 0.50), roughness=0.38, coat=0.35)
    mat_whisker = make_mat("MochiWhisker", (0.96, 0.94, 0.90), roughness=0.35)

    root, body, head, mat_brass = build_parlor_chair_and_torso(
        coat_rgb=(0.94, 0.91, 0.85),  # crisp ivory rolled sleeves matching mockup!
        vest_rgb=(0.05, 0.28, 0.18),  # lush emerald velvet waistcoat!
        shirt_rgb=(0.96, 0.93, 0.87),
        tie_rgb=(0.09, 0.48, 0.46),   # satin teal bowtie!
        chair_rgb=(0.16, 0.10, 0.07),
        paw_mat=mat_cream,
        seed=1,
    )

    # Continuous sculpted organic feline head (fluffy cheek ruffs + gentle muzzle bridge + brow slope!)
    def cat_head_deform(nx, ny, nz):
        # Cheek fluff puffs out around lower sides (z in -0.4..0.1)
        cheek = math.exp(-((nz + 0.18) / 0.42) ** 2) * (abs(nx) ** 1.4) * 0.024
        # Soft protruding cat muzzle on front (-y)
        front = max(0.0, -ny)
        muzzle = (front ** 3.2) * math.exp(-((nz + 0.20) / 0.36) ** 2) * 0.032
        # Slight brow ridge
        brow = (front ** 2.0) * math.exp(-((nz - 0.32) / 0.24) ** 2) * 0.010
        rx = nx * (0.106 + cheek)
        ry = ny * (0.094 + muzzle + brow)
        rz = nz * 0.092
        return rx, ry, rz

    add_sculpted_head("MochiHead", cat_head_deform, mat_fur, head, loc=(0, 0, 0.044))
    # Plush whisker pads + cute sculpted pink cat nose
    add_sphere("MuzzlePadL", (-0.022, -0.098, 0.018), (0.027, 0.024, 0.021), mat_cream, parent=head)
    add_sphere("MuzzlePadR", (0.022, -0.098, 0.018), (0.027, 0.024, 0.021), mat_cream, parent=head)
    add_sphere("CatNose", (0, -0.118, 0.032), (0.014, 0.011, 0.010), mat_pink, parent=head)

    add_glass_eyes(head, 0.044, -0.082, 0.056, iris_rgb=(0.56, 0.42, 0.14), size=0.024)

    # Sculpted curved feline ears (left dark espresso, right warm ginger)
    for side, sx, mat_e, rz in (("L", -0.068, mat_espresso, 0.26), ("R", 0.068, mat_ginger, -0.26)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, 0.002, 0.112)
        ear.rotation_euler = (0.16, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"EarOuter_{side}", (0, 0, 0.040), 0.038, 0.007, 0.082, mat_e, verts=24, parent=ear, scale=(1.0, 0.62, 1.0))
        add_cone(f"EarInner_{side}", (0, -0.009, 0.034), 0.023, 0.004, 0.056, mat_pink, verts=18, parent=ear, scale=(1.0, 0.52, 1.0))

    for side_sign in (-1, 1):
        for wi, wz in enumerate((0.026, 0.017, 0.008)):
            add_cylinder(
                f"Whisker_{side_sign}_{wi}",
                (side_sign * 0.072, -0.092, wz),
                0.0016, 0.082, mat_whisker, verts=8, parent=head,
                rot=(0, math.pi / 2.0 + side_sign * (wi - 1) * 0.14, side_sign * 0.18),
            )

    export_packed_glb(os.path.join(OUT_DIR, "mascot_mochi.glb"))


# ============================================================================
# 2. BARNABY — Sculpted Sea Otter Captain in Navy Peacoat & Captain's Cap
# ============================================================================
def build_barnaby():
    reset_scene()
    def otter_patch(u, v, r, g, b):
        # Warm cream face/snout on front center (u near 0.5, v below 0.68), rich cocoa otter fur around crown & back
        dist_front = math.hypot((u - 0.5) * 2.2, (v - 0.44) * 1.5)
        if dist_front < 0.46:
            t = max(0.0, min(1.0, (0.46 - dist_front) / 0.18))
            return r * (1 - t) + 0.85 * t, g * (1 - t) + 0.77 * t, b * (1 - t) + 0.65 * t
        return r, g, b

    fur_path = make_fur_texture_png("barnaby_otter.png", (0.34, 0.23, 0.15), patch_fn=otter_patch, stripe_amp=0.055, seed=22)
    mat_fur = make_textured_mat("OtterFur", fur_path, (0.34, 0.23, 0.15), roughness=0.78, sheen=0.80, bump_strength=0.18)
    mat_snout = make_mat("OtterCream", (0.85, 0.77, 0.65), roughness=0.74, sheen=0.75)
    mat_paw = make_mat("OtterPaw", (0.32, 0.22, 0.14), roughness=0.76, sheen=0.65)
    mat_nose = make_mat("OtterNose", (0.09, 0.07, 0.07), roughness=0.18, coat=0.75)
    mat_cap_white = make_mat("CapCrownWhite", (0.90, 0.88, 0.82), roughness=0.45, sheen=0.35)
    mat_navy = make_mat("CapNavy", (0.06, 0.10, 0.20), roughness=0.42)
    mat_visor = make_mat("CapVisor", (0.03, 0.04, 0.06), roughness=0.12, coat=0.90)
    mat_whisker = make_mat("OtterWhisker", (0.94, 0.91, 0.85), roughness=0.4)

    root, body, head, mat_brass = build_parlor_chair_and_torso(
        coat_rgb=(0.08, 0.14, 0.26),  # rich navy double-breasted captain peacoat!
        vest_rgb=(0.06, 0.11, 0.22),
        shirt_rgb=(0.92, 0.90, 0.85),
        tie_rgb=(0.56, 0.12, 0.14),
        chair_rgb=(0.10, 0.13, 0.16),
        paw_mat=mat_paw,
        seed=2,
    )

    def otter_head_deform(nx, ny, nz):
        front = max(0.0, -ny)
        snout = (front ** 2.6) * math.exp(-((nz + 0.16) / 0.40) ** 2) * 0.046
        jowl = math.exp(-((nz + 0.22) / 0.45) ** 2) * (abs(nx) ** 1.3) * 0.022
        return nx * (0.108 + jowl), ny * (0.098 + snout), nz * 0.094

    add_sculpted_head("BarnabyHead", otter_head_deform, mat_fur, head, loc=(0, 0, 0.042))
    add_sphere("SnoutPadL", (-0.026, -0.106, 0.018), (0.034, 0.028, 0.024), mat_snout, parent=head)
    add_sphere("SnoutPadR", (0.026, -0.106, 0.018), (0.034, 0.028, 0.024), mat_snout, parent=head)
    add_sphere("OtterNose", (0, -0.128, 0.034), (0.024, 0.016, 0.016), mat_nose, parent=head)

    add_glass_eyes(head, 0.044, -0.084, 0.060, iris_rgb=(0.28, 0.18, 0.09), size=0.021)

    for side, sx in (("L", -0.094), ("R", 0.094)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, 0.008, 0.068)
        bpy.context.collection.objects.link(ear)
        add_sphere(f"OtterEar_{side}", (0, 0, 0), (0.026, 0.018, 0.028), mat_paw, parent=ear)

    # White-topped naval captain's cap with glossy black visor & gold anchor medallion (matching Mockup #2!)
    cap = bpy.data.objects.new("Accessory", None)
    cap.parent = head
    cap.location = (0, -0.005, 0.118)
    cap.rotation_euler = (-0.14, 0, 0)
    bpy.context.collection.objects.link(cap)
    add_cylinder("CapBand", (0, 0, 0.004), 0.090, 0.034, mat_navy, verts=32, parent=cap)
    add_cylinder("CapCrown", (0, 0.008, 0.036), 0.108, 0.038, mat_cap_white, verts=32, parent=cap, scale=(1.05, 1.0, 1.0))
    add_torus("CapGoldCord", (0, 0, 0.012), 0.091, 0.006, mat_brass, parent=cap)
    add_sphere("CapVisor", (0, -0.076, -0.006), (0.082, 0.056, 0.009), mat_visor, parent=cap, rot=(0.24, 0, 0))
    add_sphere("CapEmblem", (0, -0.092, 0.026), (0.018, 0.008, 0.020), mat_brass, parent=cap)

    for side_sign in (-1, 1):
        for wi, wz in enumerate((0.024, 0.015, 0.006)):
            add_cylinder(
                f"Whisker_{side_sign}_{wi}",
                (side_sign * 0.074, -0.098, wz),
                0.0018, 0.076, mat_whisker, verts=8, parent=head,
                rot=(0, math.pi / 2.0 + side_sign * (wi - 1) * 0.12, side_sign * 0.14),
            )

    export_packed_glb(os.path.join(OUT_DIR, "mascot_barnaby.glb"))


# ============================================================================
# 3. VESPER — Sculpted Dapper Crimson Fox in Burgundy Velvet & Brass Monocle
# ============================================================================
def build_vesper():
    reset_scene()
    def fox_patch(u, v, r, g, b):
        # Rich crimson-russet crown & brow, soft cream cheeks & chin below v=0.45
        if v < 0.42:
            t = max(0.0, min(1.0, (0.42 - v) / 0.14))
            return r * (1 - t) + 0.94 * t, g * (1 - t) + 0.89 * t, b * (1 - t) + 0.80 * t
        return r, g, b

    fur_path = make_fur_texture_png("vesper_fox.png", (0.72, 0.25, 0.09), patch_fn=fox_patch, stripe_amp=0.055, seed=33)
    mat_fur = make_textured_mat("FoxFur", fur_path, (0.72, 0.25, 0.09), roughness=0.74, sheen=0.82, bump_strength=0.16)
    mat_red = make_mat("FoxRusset", (0.72, 0.25, 0.09), roughness=0.74, sheen=0.75)
    mat_cream = make_mat("FoxCream", (0.94, 0.89, 0.80), roughness=0.74, sheen=0.70)
    mat_dark = make_mat("FoxBlack", (0.09, 0.08, 0.08), roughness=0.55, coat=0.25)
    mat_glass = make_mat("MonocleGlass", (0.86, 0.94, 1.0), roughness=0.04, coat=1.0)

    root, body, head, mat_brass = build_parlor_chair_and_torso(
        coat_rgb=(0.36, 0.06, 0.10),  # deep burgundy velvet smoking jacket!
        vest_rgb=(0.24, 0.04, 0.07),
        shirt_rgb=(0.94, 0.90, 0.83),
        tie_rgb=(0.10, 0.14, 0.24),
        chair_rgb=(0.20, 0.08, 0.06),
        paw_mat=mat_dark,
        seed=3,
    )

    def fox_head_deform(nx, ny, nz):
        front = max(0.0, -ny)
        # Sleek tapered fox muzzle projecting gracefully forward + swept cheek ruffs
        snout = (front ** 2.2) * math.exp(-((nz + 0.16) / 0.36) ** 2) * 0.072
        ruff = math.exp(-((nz + 0.18) / 0.32) ** 2) * (abs(nx) ** 1.5) * 0.036
        # Taper front width as snout projects
        taper = 1.0 - 0.38 * (front ** 2.4) * math.exp(-((nz + 0.16) / 0.38) ** 2)
        return nx * (0.098 * taper + ruff), ny * (0.094 + snout), nz * 0.088

    add_sculpted_head("VesperHead", fox_head_deform, mat_fur, head, loc=(0, 0, 0.044))
    add_sphere("FoxNose", (0, -0.162, 0.032), (0.015, 0.014, 0.013), mat_dark, parent=head)
    add_glass_eyes(head, 0.042, -0.078, 0.056, iris_rgb=(0.82, 0.56, 0.12), size=0.022)

    for side, sx, rz in (("L", -0.064, 0.22), ("R", 0.064, -0.22)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, 0.004, 0.108)
        ear.rotation_euler = (0.12, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"FoxEarBase_{side}", (0, 0, 0.048), 0.038, 0.014, 0.096, mat_red, verts=22, parent=ear, scale=(1.0, 0.58, 1.0))
        add_cone(f"FoxEarTip_{side}", (0, 0, 0.106), 0.015, 0.004, 0.040, mat_dark, verts=16, parent=ear, scale=(1.0, 0.58, 1.0))
        add_cone(f"FoxEarInner_{side}", (0, -0.009, 0.040), 0.020, 0.004, 0.064, mat_cream, verts=16, parent=ear, scale=(1.0, 0.48, 1.0))

    mono = bpy.data.objects.new("Accessory", None)
    mono.parent = head
    mono.location = (0.042, -0.104, 0.056)
    bpy.context.collection.objects.link(mono)
    add_torus("MonocleRim", (0, 0, 0), 0.028, 0.0038, mat_brass, parent=mono, rot=(math.pi / 2.0, 0, 0))
    add_cylinder("MonocleLens", (0, 0, 0), 0.026, 0.002, mat_glass, verts=24, parent=mono, rot=(math.pi / 2.0, 0, 0))

    export_packed_glb(os.path.join(OUT_DIR, "mascot_vesper.glb"))


# ============================================================================
# 4. PROFESSOR PIP — Sculpted Snowy Owl Scholar in Tweed & Brass Spectacles
# ============================================================================
def build_pip():
    reset_scene()
    def owl_patch(u, v, r, g, b):
        # Snowy white plumage speckled with subtle dark-slate snowy-owl feather flecks across crown & wings!
        fleck = math.sin(u * 48.0) * math.sin(v * 38.0)
        dist_face = math.hypot((u - 0.5) * 2.4, (v - 0.52) * 2.0)
        if dist_face > 0.42 and fleck > 0.62:
            return 0.28, 0.26, 0.24
        return r, g, b

    fur_path = make_fur_texture_png("pip_owl.png", (0.92, 0.90, 0.85), patch_fn=owl_patch, stripe_amp=0.045, seed=44)
    mat_plumage = make_textured_mat("OwlPlumage", fur_path, (0.92, 0.90, 0.85), roughness=0.78, sheen=0.82, bump_strength=0.16)
    mat_wing = make_mat("OwlWingWhite", (0.90, 0.88, 0.83), roughness=0.76, sheen=0.75)
    mat_beak = make_mat("OwlBeak", (0.14, 0.12, 0.11), roughness=0.22, coat=0.65)
    mat_tuft = make_mat("OwlTuft", (0.76, 0.72, 0.66), roughness=0.78)

    root, body, head, mat_brass = build_parlor_chair_and_torso(
        coat_rgb=(0.34, 0.28, 0.19),  # warm professor tweed jacket!
        vest_rgb=(0.24, 0.19, 0.13),
        shirt_rgb=(0.94, 0.91, 0.85),
        tie_rgb=(0.12, 0.34, 0.22),
        chair_rgb=(0.14, 0.11, 0.08),
        paw_mat=mat_wing,
        seed=4,
    )

    def owl_head_deform(nx, ny, nz):
        # Broad round snowy owl head with gentle heart-shaped facial disc indentation
        front = max(0.0, -ny)
        disc = (front ** 2.0) * 0.012
        return nx * 0.112, ny * (0.096 + disc), nz * 0.098

    add_sculpted_head("PipHead", owl_head_deform, mat_plumage, head, loc=(0, 0, 0.046))
    add_cone("OwlBeak", (0, -0.106, 0.032), 0.019, 0.003, 0.040, mat_beak, verts=16, parent=head, rot=(math.pi / 2.0 + 0.42, 0, 0))
    add_glass_eyes(head, 0.044, -0.084, 0.056, iris_rgb=(0.94, 0.68, 0.08), size=0.025)

    for side, sx, rz in (("L", -0.072, 0.44), ("R", 0.072, -0.44)):
        ear = bpy.data.objects.new(f"Ear{side}", None)
        ear.parent = head
        ear.location = (sx, -0.008, 0.114)
        ear.rotation_euler = (0.05, 0, rz)
        bpy.context.collection.objects.link(ear)
        add_cone(f"OwlTuft_{side}", (0, 0, 0.028), 0.024, 0.004, 0.058, mat_tuft, verts=16, parent=ear)

    specs = bpy.data.objects.new("Accessory", None)
    specs.parent = head
    specs.location = (0, -0.112, 0.056)
    bpy.context.collection.objects.link(specs)
    add_torus("SpecRimL", (-0.044, 0, 0), 0.032, 0.0038, mat_brass, parent=specs, rot=(math.pi / 2.0, 0, 0))
    add_torus("SpecRimR", (0.044, 0, 0), 0.032, 0.0038, mat_brass, parent=specs, rot=(math.pi / 2.0, 0, 0))
    add_cylinder("SpecBridge", (0, 0, 0.002), 0.0032, 0.024, mat_brass, verts=10, parent=specs, rot=(0, math.pi / 2.0, 0))

    export_packed_glb(os.path.join(OUT_DIR, "mascot_pip.glb"))


if __name__ == "__main__":
    build_mochi()
    build_barnaby()
    build_vesper()
    build_pip()
    print("ALL 4 AAA SCULPTED 3D MASCOTS WITH ARMCHAIRS & BAKED FUR TEXTURES EXPORTED!")
