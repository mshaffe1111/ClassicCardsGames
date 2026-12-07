import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import common_utils as cu


def setup_studio_render(res_x, res_y, transparent=True, samples=64):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    if hasattr(scene, "eevee"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = samples
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
        scene.view_settings.exposure = -0.25
    except Exception:
        try:
            scene.view_settings.view_transform = "Filmic"
            scene.view_settings.exposure = -0.35
        except Exception:
            pass
    return scene


def add_studio_lights(col, target=(0, 0, 0), bg_color=(0.12, 0.14, 0.18, 1.0), bg_strength=0.38):
    world = bpy.data.worlds.new("StudioWorld")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = bg_color
        bg.inputs[1].default_value = bg_strength

    def add_area(name, loc, energy, size, color, rot_target):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        col.objects.link(lobj)
        lobj.location = loc
        direction = Vector(rot_target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    add_area("KeyLight", (1.6, -2.2, 1.6), 72.0, 1.6, (1.0, 0.93, 0.82), target)
    add_area("FillLight", (-1.9, -1.7, 0.9), 34.0, 2.0, (0.76, 0.88, 1.0), target)
    add_area("RimLight", (0.2, 2.1, 1.5), 88.0, 1.4, (1.0, 0.84, 0.56), target)


def add_camera(col, loc, target, lens=52.0):
    cdata = bpy.data.cameras.new("StudioCam")
    cdata.lens = lens
    cobj = bpy.data.objects.new("StudioCam", cdata)
    col.objects.link(cobj)
    cobj.location = loc
    direction = Vector(target) - Vector(loc)
    cobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cobj
    return cobj


def make_sphere_uv(name, radius, loc, scale=(1, 1, 1), rot=(0, 0, 0), col=None, mat=None, segs=36):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=segs // 2, radius=radius)
    obj = cu.create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    obj.location = loc
    obj.scale = scale
    obj.rotation_euler = rot
    return obj


def build_suit_mesh(name, suit, scale, col, mat):
    bm = bmesh.new()
    pts = []
    if suit == "heart":
        for i in range(44):
            t = (2.0 * math.pi * i) / 44.0
            x = 16 * (math.sin(t) ** 3)
            y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            pts.append((x * 0.045 * scale, y * 0.045 * scale))
    elif suit == "diamond":
        pts = [(0, 0.88 * scale), (0.64 * scale, 0), (0, -0.88 * scale), (-0.64 * scale, 0)]
    elif suit == "spade":
        for i in range(40):
            t = (2.0 * math.pi * i) / 40.0
            x = 16 * (math.sin(t) ** 3)
            y = -(13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t))
            pts.append((x * 0.042 * scale, (y * 0.042 + 0.14) * scale))
        pts.extend([(0.16 * scale, -0.68 * scale), (-0.16 * scale, -0.68 * scale)])
    else:  # club
        lobes = [(0.0, 0.34, 0.30), (-0.30, -0.08, 0.28), (0.30, -0.08, 0.28)]
        bm.free()
        parent = bpy.data.objects.new(name, None)
        cu.link_obj(parent, col)
        for li, (cx, cy, r) in enumerate(lobes):
            lobe = make_sphere_uv(f"{name}_Lobe{li}", r * scale, (cx * scale, 0.0, cy * scale), (1.0, 0.45, 1.0), col=col, mat=mat, segs=24)
            lobe.parent = parent
        stem = cu.make_rounded_rect_prism(f"{name}_Stem", 0.22 * scale, 0.42 * scale, 0.16 * scale, corner_r=0.04 * scale, bevel_w=0.02 * scale, col=col, mat=mat)
        stem.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        stem.location = (0.0, 0.08 * scale, -0.34 * scale)
        stem.parent = parent
        return parent

    d = 0.14 * scale
    front = [bm.verts.new((x, -d * 0.5, y)) for (x, y) in pts]
    back = [bm.verts.new((x, d * 0.5, y)) for (x, y) in pts]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], back[i], back[j], front[j]))
    obj = cu.create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    cu.add_bevel(obj, width=0.025 * scale, segments=3)
    return obj


def render_crest(out_path):
    cu.clear_scene()
    col = cu.ensure_collection("CrestStudio")
    setup_studio_render(1600, 600, transparent=True, samples=64)
    add_studio_lights(col, target=(0, 0, 0.04))
    # Pulled back camera so top suit medallions AND lower ribbon banner fit 100% uncropped!
    add_camera(col, (0.0, -4.35, 0.06), (0.0, 0.0, 0.02), lens=46.0)

    gold = cu.make_pbr_mat("CrestGold", (0.86, 0.64, 0.20, 1.0), metallic=0.94, roughness=0.22, coat=0.3)
    crimson = cu.make_pbr_mat("CrestCrimson", (0.58, 0.09, 0.14, 1.0), roughness=0.26, coat=0.55)
    teal = cu.make_pbr_mat("CrestTeal", (0.03, 0.24, 0.30, 1.0), roughness=0.24, coat=0.60)
    obsidian = cu.make_pbr_mat("CrestObsidian", (0.10, 0.12, 0.18, 1.0), roughness=0.22, coat=0.65)

    # Smooth 96-segment ornate gold filigree bezel ring
    bm_ring = bmesh.new()
    segs_u = 96
    segs_v = 20
    rx, rz = 1.04, 0.42
    r_tube = 0.038
    grid = []
    for iu in range(segs_u):
        u = (2.0 * math.pi * iu) / segs_u
        cx = rx * math.cos(u)
        cz = rz * math.sin(u)
        nx = math.cos(u)
        nz = math.sin(u)
        ring = []
        for iv in range(segs_v):
            v = (2.0 * math.pi * iv) / segs_v
            scallop = 1.0 + 0.08 * math.sin(24.0 * u)
            off_r = r_tube * scallop * math.cos(v)
            off_y = r_tube * 1.15 * math.sin(v)
            ring.append(bm_ring.verts.new((cx + nx * off_r, off_y, cz + nz * off_r)))
        grid.append(ring)
    for iu in range(segs_u):
        iu2 = (iu + 1) % segs_u
        for iv in range(segs_v):
            iv2 = (iv + 1) % segs_v
            bm_ring.faces.new((grid[iu][iv], grid[iu2][iv], grid[iu2][iv2], grid[iu][iv2]))
    cu.create_mesh_object("CrestGoldRing", bm_ring, col=col, mat=gold, smooth=True)

    # Inner deep jewel-teal enamel oval plaque
    plaque_prof = [(0.0, -0.022), (0.98, -0.022), (1.02, 0.0), (0.98, 0.022), (0.0, 0.022)]
    plaque = cu.make_lathe_object("CrestPlaque", plaque_prof, segments=96, col=col, mat=teal)
    plaque.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    plaque.scale = (1.0, 0.40, 1.0)

    # 4 Fanned Suit Medallions on golden mounts crowning the top of the crest (fully inside frame!)
    suits = [
        ("spade", -0.34, 0.43, obsidian, 0.24),
        ("heart", -0.11, 0.49, crimson, 0.08),
        ("club", 0.11, 0.49, obsidian, -0.08),
        ("diamond", 0.34, 0.43, crimson, -0.24),
    ]
    for s_name, sx, sz, smat, rot_z in suits:
        mount = make_sphere_uv(f"CrestMount_{s_name}", 0.092, (sx, -0.01, sz), (1.0, 0.32, 1.0), col=col, mat=gold)
        sobj = build_suit_mesh(f"CrestSuit_{s_name}", s_name, 0.11, col, smat)
        sobj.location = (sx, -0.045, sz)
        sobj.rotation_euler = (0.0, rot_z, 0.0)

    # Sweeping lower crimson & gold-trimmed ribbon banner cleanly positioned inside bottom margin
    bm_rib = bmesh.new()
    rib_segs = 36
    rib_rows = []
    for i in range(rib_segs + 1):
        t = (i / rib_segs) * 2.0 - 1.0
        x = t * 0.84
        y = -0.14 + 0.06 * (t * t)
        z_mid = -0.37 - 0.03 * math.cos(t * math.pi * 0.5)
        h = 0.082
        rib_rows.append((
            bm_rib.verts.new((x, y, z_mid - h)),
            bm_rib.verts.new((x, y, z_mid + h)),
        ))
    for i in range(rib_segs):
        bm_rib.faces.new((rib_rows[i][0], rib_rows[i + 1][0], rib_rows[i + 1][1], rib_rows[i][1]))
    rib = cu.create_mesh_object("CrestRibbon", bm_rib, col=col, mat=crimson, smooth=True)
    sol = rib.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.022
    cu.add_bevel(rib, width=0.005, segments=2)

    # Gold trim rails along top and bottom of ribbon
    for rz_off, tag in [(0.082, "Top"), (-0.082, "Bot")]:
        pts = []
        for i in range(rib_segs + 1):
            t = (i / rib_segs) * 2.0 - 1.0
            x = t * 0.84
            y = -0.15 + 0.06 * (t * t)
            z = -0.37 - 0.03 * math.cos(t * math.pi * 0.5) + rz_off
            pts.append((x, y, z))
        cu.make_tube_along_points(f"RibbonTrim_{tag}", pts, [0.010] * len(pts), segments=10, cap_ends=True, col=col, mat=gold)

    for sx in (-1.04, 1.04):
        make_sphere_uv(f"CrestGem_{sx}", 0.058, (sx, -0.03, 0.0), (1.0, 0.6, 1.0), col=col, mat=gold)

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def add_eye_pair(col, head_loc, eye_x, eye_y, eye_z, iris_mat, eye_r=0.075):
    white = cu.make_pbr_mat("MascotEyeWhite", (0.94, 0.94, 0.94, 1.0), roughness=0.08, coat=0.9)
    pupil = cu.make_pbr_mat("MascotPupil", (0.04, 0.05, 0.07, 1.0), roughness=0.04, coat=1.0)
    for side, sx in [("L", -1.0), ("R", 1.0)]:
        ex = head_loc[0] + sx * eye_x
        ey = head_loc[1] + eye_y
        ez = head_loc[2] + eye_z
        make_sphere_uv(f"EyeW_{side}", eye_r, (ex, ey, ez), (1.0, 0.72, 1.1), col=col, mat=white)
        make_sphere_uv(f"EyeI_{side}", eye_r * 0.72, (ex * 0.96 + sx * 0.005, ey - eye_r * 0.34, ez), (1.0, 0.6, 1.08), col=col, mat=iris_mat)
        make_sphere_uv(f"EyeP_{side}", eye_r * 0.44, (ex * 0.96 + sx * 0.005, ey - eye_r * 0.56, ez), (1.0, 0.5, 1.08), col=col, mat=pupil)
        make_sphere_uv(f"EyeSpark_{side}", eye_r * 0.20, (ex + sx * 0.015, ey - eye_r * 0.72, ez + eye_r * 0.25), col=col, mat=white)


def build_smooth_pointed_ear(name, height, base_r, loc, rot, col, mat):
    prof = [
        (0.0, height),
        (base_r * 0.22, height * 0.88),
        (base_r * 0.55, height * 0.55),
        (base_r * 0.88, height * 0.20),
        (base_r, 0.0),
        (0.0, 0.0),
    ]
    ear = cu.make_lathe_object(name, prof, segments=24, col=col, mat=mat)
    ear.location = loc
    ear.rotation_euler = rot
    cu.add_subsurf(ear, levels=1)
    return ear


def render_mascot(mascot_id, out_path):
    cu.clear_scene()
    col = cu.ensure_collection(f"Mascot_{mascot_id}")
    setup_studio_render(768, 768, transparent=True, samples=64)
    add_studio_lights(col, target=(0, 0, 0.10))
    add_camera(col, (0.0, -2.25, 0.16), (0.0, 0.0, 0.06), lens=54.0)

    brass = cu.make_pbr_mat("M_Brass", (0.86, 0.64, 0.22, 1.0), metallic=0.92, roughness=0.22)
    cream = cu.make_pbr_mat("M_Cream", (0.90, 0.82, 0.70, 1.0), roughness=0.62, subsurface=0.10)
    pink = cu.make_pbr_mat("M_Pink", (0.86, 0.40, 0.46, 1.0), roughness=0.38)

    if mascot_id == "mochi":
        caramel = cu.make_pbr_mat("M_Caramel", (0.82, 0.40, 0.14, 1.0), roughness=0.62, subsurface=0.10)
        espresso = cu.make_pbr_mat("M_Espresso", (0.20, 0.12, 0.09, 1.0), roughness=0.60)
        teal = cu.make_pbr_mat("M_Teal", (0.07, 0.48, 0.54, 1.0), roughness=0.38, coat=0.20)
        iris = cu.make_pbr_mat("M_EmeraldIris", (0.12, 0.62, 0.34, 1.0), roughness=0.10, coat=0.8)

        # Rounded bust torso (no flat sawed-off bottom!)
        make_sphere_uv("Torso", 0.35, (0, 0.04, -0.26), (1.14, 0.86, 1.02), col=col, mat=teal)
        make_sphere_uv("Head", 0.33, (0, 0, 0.14), (1.12, 0.95, 0.98), col=col, mat=cream)
        make_sphere_uv("PatchL", 0.19, (-0.18, -0.05, 0.27), (1.0, 0.9, 0.95), col=col, mat=caramel)
        make_sphere_uv("PatchR", 0.18, (0.19, -0.05, 0.26), (0.95, 0.88, 0.92), col=col, mat=espresso)
        make_sphere_uv("CheekL", 0.095, (-0.085, -0.28, 0.04), (1.1, 0.8, 0.9), col=col, mat=cream)
        make_sphere_uv("CheekR", 0.095, (0.085, -0.28, 0.04), (1.1, 0.8, 0.9), col=col, mat=cream)
        make_sphere_uv("Nose", 0.040, (0, -0.35, 0.09), (1.2, 0.8, 0.85), col=col, mat=pink)

        # Smooth pointed cat ears with inner pink shell
        for sx, emat in [(-1.0, caramel), (1.0, espresso)]:
            build_smooth_pointed_ear(f"Ear_{sx}", 0.22, 0.115, (sx * 0.22, -0.02, 0.33), (0.15, sx * 0.42, 0.0), col, emat)
            build_smooth_pointed_ear(f"InnerEar_{sx}", 0.14, 0.068, (sx * 0.225, -0.06, 0.34), (0.15, sx * 0.42, 0.0), col, pink)

        add_eye_pair(col, (0, 0, 0.14), 0.14, -0.27, 0.04, iris, eye_r=0.076)
        for sx in (-1.0, 1.0):
            make_sphere_uv(f"Bow_{sx}", 0.088, (sx * 0.09, -0.27, -0.17), (1.3, 0.5, 0.85), (0, sx * 0.2, 0), col=col, mat=teal)
        make_sphere_uv("BowKnot", 0.046, (0, -0.29, -0.17), col=col, mat=brass)

        # Smile + whiskers
        cu.make_tube_along_points("Smile", [(-0.07, -0.33, 0.02), (0.0, -0.35, 0.00), (0.07, -0.33, 0.02)], [0.008, 0.008, 0.008], segments=8, col=col, mat=espresso)
        for sx in (-1.0, 1.0):
            for wz, ang in [(0.06, 0.08), (0.02, -0.08)]:
                cu.make_tube_along_points(f"Whisker_{sx}_{wz}", [(sx * 0.12, -0.30, wz), (sx * 0.36, -0.26, wz + ang)], [0.006, 0.003], segments=8, col=col, mat=espresso)

    elif mascot_id == "barnaby":
        umber = cu.make_pbr_mat("M_OtterUmber", (0.44, 0.26, 0.16, 1.0), roughness=0.60, subsurface=0.10)
        navy = cu.make_pbr_mat("M_CaptainNavy", (0.08, 0.15, 0.32, 1.0), roughness=0.45, coat=0.15)
        iris = cu.make_pbr_mat("M_WarmAmber", (0.48, 0.26, 0.08, 1.0), roughness=0.10, coat=0.8)
        dark_nose = cu.make_pbr_mat("M_DarkNose", (0.14, 0.10, 0.10, 1.0), roughness=0.25)
        visor_mat = cu.make_pbr_mat("M_Visor", (0.06, 0.08, 0.12, 1.0), roughness=0.22, coat=0.5)

        make_sphere_uv("Torso", 0.38, (0, 0.05, -0.28), (1.20, 0.86, 1.00), col=col, mat=navy)
        for sx in (-1.0, 1.0):
            make_sphere_uv(f"Button_{sx}", 0.036, (sx * 0.14, -0.28, -0.24), (1.0, 0.4, 1.0), col=col, mat=brass)

        make_sphere_uv("Head", 0.34, (0, 0, 0.12), (1.10, 0.96, 1.02), col=col, mat=umber)
        make_sphere_uv("Muzzle", 0.18, (0, -0.22, 0.02), (1.25, 0.85, 0.85), col=col, mat=cream)
        make_sphere_uv("Nose", 0.062, (0, -0.36, 0.08), (1.3, 0.8, 0.85), col=col, mat=dark_nose)

        # Tapered curved handlebar mustache (smooth rounded ends)
        for sx in (-1.0, 1.0):
            pts = [
                (sx * 0.01, -0.33, 0.00),
                (sx * 0.11, -0.34, -0.02),
                (sx * 0.21, -0.29, -0.05),
                (sx * 0.27, -0.24, -0.01),
                (sx * 0.28, -0.23, 0.02),
            ]
            st = cu.make_tube_along_points(f"Mustache_{sx}", pts, [0.044, 0.052, 0.036, 0.018, 0.006], segments=16, col=col, mat=cream)
            cu.add_subsurf(st, levels=1)
            make_sphere_uv(f"Ear_{sx}", 0.078, (sx * 0.33, 0.0, 0.14), (0.7, 0.6, 1.0), col=col, mat=umber)

        add_eye_pair(col, (0, 0, 0.12), 0.13, -0.28, 0.06, iris, eye_r=0.066)
        cap_prof = [(0.0, 0.0), (0.31, 0.0), (0.33, 0.06), (0.36, 0.16), (0.28, 0.22), (0.0, 0.24)]
        cap = cu.make_lathe_object("CaptainCap", cap_prof, segments=36, col=col, mat=navy)
        cap.location = (0.0, 0.0, 0.33)
        cap.rotation_euler = (-0.12, 0.0, 0.0)
        band = cu.make_lathe_object("CapBand", [(0.308, 0.0), (0.320, 0.0), (0.324, 0.042), (0.312, 0.042)], segments=36, col=col, mat=brass)
        band.location = (0.0, 0.0, 0.33)
        band.rotation_euler = (-0.12, 0.0, 0.0)
        make_sphere_uv("CapVisor", 0.26, (0.0, -0.20, 0.32), (1.15, 0.72, 0.18), (0.25, 0, 0), col=col, mat=visor_mat)
        make_sphere_uv("CapEmblem", 0.054, (0.0, -0.32, 0.43), (1.0, 0.4, 1.2), col=col, mat=brass)

    elif mascot_id == "vesper":
        russet = cu.make_pbr_mat("M_FoxRusset", (0.76, 0.28, 0.10, 1.0), roughness=0.56, subsurface=0.10)
        plum = cu.make_pbr_mat("M_PlumCoat", (0.32, 0.10, 0.30, 1.0), roughness=0.48, coat=0.15)
        dark = cu.make_pbr_mat("M_FoxTip", (0.14, 0.10, 0.10, 1.0), roughness=0.55)
        iris = cu.make_pbr_mat("M_GoldIris", (0.82, 0.54, 0.12, 1.0), roughness=0.08, coat=0.85)

        make_sphere_uv("Torso", 0.35, (0, 0.04, -0.28), (1.10, 0.85, 1.02), col=col, mat=plum)
        # Tailored folded cravat + gold lapel pin
        make_sphere_uv("Cravat", 0.12, (0, -0.24, -0.18), (0.70, 0.40, 1.25), col=col, mat=cream)
        make_sphere_uv("CravatPin", 0.032, (0, -0.29, -0.18), (1.0, 0.4, 1.2), col=col, mat=brass)

        make_sphere_uv("Head", 0.30, (0, 0, 0.14), (1.12, 0.94, 0.94), col=col, mat=russet)
        for sx in (-1.0, 1.0):
            make_sphere_uv(f"CheekTuft_{sx}", 0.155, (sx * 0.21, -0.06, 0.03), (1.25, 0.78, 0.76), (0, sx * -0.28, 0), col=col, mat=cream)
        snout = cu.make_lathe_object("Snout", [(0.0, 0.24), (0.04, 0.22), (0.11, 0.08), (0.15, 0.0), (0.0, 0.0)], segments=28, col=col, mat=russet)
        snout.location = (0.0, -0.18, 0.06)
        snout.rotation_euler = (math.pi * 0.54, 0.0, 0.0)
        make_sphere_uv("Nose", 0.044, (0, -0.42, 0.04), col=col, mat=dark)

        # Clean single-mesh fox ears (zero overlapping tip Z-fighting!)
        for sx in (-1.0, 1.0):
            build_smooth_pointed_ear(f"Ear_{sx}", 0.30, 0.11, (sx * 0.21, 0.0, 0.31), (0.10, sx * 0.30, 0.0), col, russet)
            build_smooth_pointed_ear(f"InnerEar_{sx}", 0.19, 0.062, (sx * 0.215, -0.045, 0.32), (0.10, sx * 0.30, 0.0), col, cream)

        add_eye_pair(col, (0, 0, 0.14), 0.13, -0.26, 0.05, iris, eye_r=0.066)
        mono = cu.make_lathe_object("Monocle", [(0.080, -0.008), (0.094, -0.008), (0.094, 0.008), (0.080, 0.008)], segments=32, col=col, mat=brass)
        mono.location = (0.13, -0.32, 0.19)
        mono.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        cu.make_tube_along_points("MonocleChain", [(0.22, -0.32, 0.18), (0.26, -0.24, 0.02), (0.20, -0.24, -0.20)], [0.007, 0.007, 0.007], segments=8, col=col, mat=brass)

    else:  # pip
        sage = cu.make_pbr_mat("M_OwlSage", (0.42, 0.28, 0.18, 1.0), roughness=0.64, subsurface=0.10)
        emerald = cu.make_pbr_mat("M_EmeraldBow", (0.09, 0.48, 0.26, 1.0), roughness=0.36, coat=0.25)
        iris = cu.make_pbr_mat("M_OwlAmber", (0.90, 0.56, 0.10, 1.0), roughness=0.08, coat=0.9)

        make_sphere_uv("Torso", 0.36, (0, 0.05, -0.27), (1.16, 0.88, 1.02), col=col, mat=sage)
        make_sphere_uv("Belly", 0.26, (0, -0.14, -0.26), (0.95, 0.72, 0.98), col=col, mat=cream)
        make_sphere_uv("Head", 0.34, (0, 0, 0.14), (1.14, 0.95, 0.98), col=col, mat=sage)
        for sx in (-1.0, 1.0):
            make_sphere_uv(f"Disc_{sx}", 0.165, (sx * 0.14, -0.23, 0.15), (1.05, 0.55, 1.05), col=col, mat=cream)
            build_smooth_pointed_ear(f"Tuft_{sx}", 0.22, 0.065, (sx * 0.24, 0.0, 0.34), (0.05, sx * 0.54, 0.0), col, sage)
        beak = cu.make_lathe_object("Beak", [(0.0, 0.12), (0.052, 0.0), (0.0, 0.0)], segments=18, col=col, mat=brass)
        beak.location = (0.0, -0.32, 0.09)
        beak.rotation_euler = (math.pi * 0.62, 0.0, 0.0)
        add_eye_pair(col, (0, 0, 0.14), 0.14, -0.29, 0.03, iris, eye_r=0.084)
        for sx in (-1.0, 1.0):
            rim = cu.make_lathe_object(f"Spec_{sx}", [(0.114, -0.010), (0.130, -0.010), (0.130, 0.010), (0.114, 0.010)], segments=32, col=col, mat=brass)
            rim.location = (sx * 0.145, -0.36, 0.17)
            rim.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
        cu.make_tube_along_points("SpecBridge", [(-0.03, -0.36, 0.18), (0.0, -0.37, 0.19), (0.03, -0.36, 0.18)], [0.009, 0.009, 0.009], segments=8, col=col, mat=brass)
        for sx in (-1.0, 1.0):
            make_sphere_uv(f"Bow_{sx}", 0.092, (sx * 0.095, -0.28, -0.16), (1.3, 0.5, 0.85), (0, sx * 0.2, 0), col=col, mat=emerald)
        make_sphere_uv("BowKnot", 0.046, (0, -0.30, -0.16), col=col, mat=brass)

    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def render_world_portal(world_id, out_path):
    blend_path = os.path.join(REPO_ROOT, "blender", "src", f"world_{world_id}.blend")
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    scene = bpy.context.scene
    setup_studio_render(768, 512, transparent=False, samples=48)

    col = cu.ensure_collection("PortalRender")
    world_sky = {
        "reef": (0.04, 0.24, 0.34, 1.0),
        "catcafe": (0.24, 0.12, 0.10, 1.0),
        "conservatory": (0.05, 0.14, 0.18, 1.0),
        "diner": (0.18, 0.08, 0.20, 1.0),
    }[world_id]

    walnut = cu.make_pbr_mat("PortalWalnut", (0.20, 0.09, 0.04, 1.0), roughness=0.34, coat=0.35)
    felt = cu.make_pbr_mat("PortalFelt", (0.07, 0.36, 0.38, 1.0), roughness=0.82)
    cu.make_lathe_object("PortalRimBase", [(1.08, -0.05), (1.08, 0.014), (1.52, 0.014), (1.55, -0.05)], segments=72, col=col, mat=walnut)
    cu.make_lathe_object("PortalFeltBase", [(0.0, 0.0), (1.08, 0.0), (1.08, -0.02), (0.0, -0.02)], segments=64, col=col, mat=felt)

    # Multi-prop hero camera framing so ALL signature props of each world appear cleanly together!
    cam_presets = {
        "reef": ((-0.42, -0.72, 0.42), (-1.22, -0.02, 0.12), 36.0),
        "catcafe": ((-0.42, -0.70, 0.40), (-1.21, 0.08, 0.11), 36.0),
        "conservatory": ((0.40, -0.68, 0.38), (1.21, 0.02, 0.12), 36.0),
        "diner": ((-0.38, -0.72, 0.42), (-1.21, 0.06, 0.12), 34.0),
    }
    cam_loc, target, lens = cam_presets[world_id]
    add_studio_lights(col, target=target, bg_color=world_sky, bg_strength=0.65)
    add_camera(col, cam_loc, target, lens=lens)

    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)


def main():
    run_id = cu.get_run_id(sys.argv)

    def run_job(lines):
        raw_dir = os.path.join(REPO_ROOT, "assets-build", "blender", "renders")
        os.makedirs(raw_dir, exist_ok=True)

        outputs = {}
        crest_raw = os.path.join(raw_dir, "crest_raw.png")
        render_crest(crest_raw)
        outputs["crest"] = crest_raw
        lines.append(f"Rendered {crest_raw}")

        for mid in ("mochi", "barnaby", "vesper", "pip"):
            mpath = os.path.join(raw_dir, f"mascot_{mid}_raw.png")
            render_mascot(mid, mpath)
            outputs[f"mascot_{mid}"] = mpath
            lines.append(f"Rendered {mpath}")

        for wid in ("reef", "catcafe", "conservatory", "diner"):
            wpath = os.path.join(raw_dir, f"world_{wid}_raw.png")
            render_world_portal(wid, wpath)
            outputs[f"world_{wid}"] = wpath
            lines.append(f"Rendered {wpath}")

        return outputs

    cu.run_with_guard("render_2d_art", REPO_ROOT, run_id, run_job)


if __name__ == "__main__":
    main()
