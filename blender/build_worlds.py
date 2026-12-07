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

RIM_Z = 0.014  # Matches parlor_table.glb outer hardwood diorama ledge


def assert_perimeter_radius(name, x, y, min_r=1.15):
    r = math.hypot(x, y)
    if r < min_r:
        raise ValueError(f"Prop '{name}' radius {r:.3f}m violates perimeter minimum {min_r:.3f}m!")
    return r


def rim_polar(deg_from_back, radius=1.24, z=RIM_Z):
    """
    Returns Blender (x, y, z) on the upper-left (-deg) or upper-right (+deg)
    curved hardwood table rim visible in Mobile Portrait (390x844), Seated, and Top-Down.
    Three.js coordinates map to (x, z, -y).
    """
    rad = math.radians(deg_from_back)
    return (radius * math.sin(rad), radius * math.cos(rad), z)


def place_at(obj, loc, rot=(0.0, 0.0, 0.0)):
    obj.location = loc
    obj.rotation_euler = rot
    return obj


def make_organic_rock(col, name, pos, rx, ry, rz, seed_phase, mat):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        p = v.co
        ang = math.atan2(p.y, p.x)
        elev = math.asin(max(-1.0, min(1.0, p.z)))
        disp = (
            1.0
            + 0.16 * math.sin(3.0 * ang + seed_phase) * math.cos(2.0 * elev)
            + 0.09 * math.cos(5.0 * ang - seed_phase * 1.3)
            + 0.06 * math.sin(7.0 * elev + seed_phase * 0.7)
        )
        z = p.z * rz * disp
        if z < 0.0:
            z *= 0.18  # Flat seated bottom resting naturally on table rim
        v.co = Vector((p.x * rx * disp, p.y * ry * disp, max(0.0, z)))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 4.0 + 0.5, co.y * 4.0 + 0.5)

    obj = cu.create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    cu.add_subsurf(obj, levels=1)
    place_at(obj, pos)
    return obj


def build_staghorn_branch(col, name, ctrl_pts, base_r, tip_r, mat):
    # Smoothly subdivide spline and append rounded bulbous polyp cap (ZERO pointy cones!)
    n = len(ctrl_pts)
    dense_pts = []
    dense_rads = []
    steps = 12
    for i in range(steps + 1):
        u = i / steps
        f_idx = u * (n - 1)
        i0 = min(n - 2, int(f_idx))
        frac = f_idx - i0
        p0 = Vector(ctrl_pts[i0])
        p1 = Vector(ctrl_pts[i0 + 1])
        # Subtle smoothstep easing
        pt = p0.lerp(p1, frac)
        dense_pts.append(tuple(pt))
        r = base_r * (1.0 - u) + tip_r * u
        if u > 0.85:
            # Slight organic staghorn polyp swelling before rounded dome end
            r *= 1.0 + 0.18 * math.sin((u - 0.85) / 0.15 * math.pi * 0.65)
        dense_rads.append(r)

    # Append 2 rounded hemispherical cap rings so SUBSURF creates a smooth bulbous tip
    end_p = Vector(dense_pts[-1])
    prev_p = Vector(dense_pts[-2])
    dir_v = (end_p - prev_p).normalized()
    end_r = dense_rads[-1]
    dense_pts.append(tuple(end_p + dir_v * (end_r * 0.55)))
    dense_rads.append(end_r * 0.72)
    dense_pts.append(tuple(end_p + dir_v * (end_r * 0.92)))
    dense_rads.append(end_r * 0.28)

    arm = cu.make_tube_along_points(name, dense_pts, dense_rads, segments=10, cap_ends=True, col=col, mat=mat)
    cu.add_subsurf(arm, levels=1)
    return arm


def build_sea_fan(col, name, pos, rot_z, scale, mat):
    assert_perimeter_radius(name, pos[0], pos[1])
    bm = bmesh.new()
    u_segs = 14
    v_segs = 10
    grid = []
    for iv in range(v_segs + 1):
        v = iv / v_segs  # 0 at base stalk, 1 at ruffled outer edge
        row = []
        for iu in range(u_segs + 1):
            u = (iu / u_segs) * 2.0 - 1.0  # -1..1 fan spread
            fan_ang = u * (0.15 + 0.95 * math.pow(v, 0.7))
            rad = (0.012 + 0.145 * v) * scale
            ruffle = 0.012 * scale * math.sin(iu * 1.4 + v * 3.0) * v
            x = rad * math.sin(fan_ang)
            y = ruffle + 0.018 * scale * math.sin(v * math.pi)
            z = rad * math.cos(fan_ang * 0.75)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            bm.faces.new((grid[iv][iu], grid[iv + 1][iu], grid[iv + 1][iu + 1], grid[iv][iu + 1]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 6.0 + 0.5, co.z * 6.0)

    fan = cu.create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    sol = fan.modifiers.new("Solidify", "SOLIDIFY")
    sol.thickness = 0.0025 * scale
    cu.add_subsurf(fan, levels=1)
    place_at(fan, pos, (0.08, 0.0, rot_z))
    return fan


def build_sculpted_coral_cluster(col, base_pos, scale, mat_coral, mat_fan, mat_sand, mat_moss, tag):
    bx, by, bz = base_pos
    assert_perimeter_radius(f"Coral_{tag}", bx, by)

    # Sculpted layered rocks with sand/moss variation (ZERO flat grey pancakes!)
    make_organic_rock(col, f"ReefRockSand_{tag}", (bx, by, bz), 0.095 * scale, 0.082 * scale, 0.036 * scale, 0.4, mat_sand)
    make_organic_rock(col, f"ReefRockMossA_{tag}", (bx - 0.036 * scale, by + 0.022 * scale, bz + 0.004 * scale), 0.056 * scale, 0.048 * scale, 0.042 * scale, 1.9, mat_moss)
    make_organic_rock(col, f"ReefRockMossB_{tag}", (bx + 0.042 * scale, by - 0.018 * scale, bz + 0.002 * scale), 0.046 * scale, 0.042 * scale, 0.030 * scale, 3.1, mat_sand)

    # Smooth SUBSURF organic staghorn coral branches with rounded bulbous tips
    branches = [
        ([(0.0, 0.0, 0.022), (0.012, 0.008, 0.068), (0.034, 0.020, 0.122), (0.048, 0.028, 0.172)], 0.016, 0.009),
        ([(0.020, 0.014, 0.086), (0.006, 0.038, 0.132), (-0.008, 0.054, 0.178)], 0.012, 0.008),
        ([(0.0, 0.0, 0.022), (-0.018, -0.010, 0.074), (-0.040, -0.024, 0.138), (-0.054, -0.016, 0.186)], 0.015, 0.0085),
        ([(-0.024, -0.015, 0.096), (-0.018, 0.016, 0.142), (-0.022, 0.030, 0.182)], 0.011, 0.0075),
        ([(0.004, -0.004, 0.022), (0.010, -0.032, 0.066), (0.020, -0.048, 0.116)], 0.013, 0.008),
        ([(-0.010, 0.008, 0.024), (-0.026, 0.036, 0.072), (-0.038, 0.052, 0.118)], 0.011, 0.007),
    ]
    for bi, (pts, br, tr) in enumerate(branches):
        wpts = [(bx + p[0] * scale, by + p[1] * scale, bz + p[2] * scale) for p in pts]
        build_staghorn_branch(col, f"CoralBranch_{tag}_{bi}", wpts, br * scale, tr * scale, mat_coral)

    # Organic ruffled sea-fan frond anchored into rock outcrop
    build_sea_fan(col, f"SeaFan_{tag}", (bx - 0.026 * scale, by + 0.020 * scale, bz + 0.018 * scale), 0.55, scale * 0.85, mat_fan)


def build_fluted_shell(col, name, pos, rot_z, scale, mat, tilt_x=0.14):
    assert_perimeter_radius(name, pos[0], pos[1])
    bm = bmesh.new()
    u_segs = 24
    v_segs = 14
    verts_grid = []
    for iv in range(v_segs + 1):
        v = iv / v_segs
        row = []
        for iu in range(u_segs + 1):
            u = (iu / u_segs) * 2.0 - 1.0
            ang = u * 1.18
            rad = (0.008 + v * 0.056) * scale
            flute = 0.004 * scale * math.sin(iu * math.pi) * v
            arch = (0.020 * scale * math.sin(v * math.pi) * (1.0 - 0.35 * u * u)) + flute
            row.append(bm.verts.new((rad * math.sin(ang), rad * math.cos(ang), arch)))
        verts_grid.append(row)

    for iv in range(v_segs):
        for iu in range(u_segs):
            bm.faces.new((verts_grid[iv][iu], verts_grid[iv + 1][iu], verts_grid[iv + 1][iu + 1], verts_grid[iv][iu + 1]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.x * 8.0 + 0.5, co.y * 8.0 + 0.5)

    shell = cu.create_mesh_object(name, bm, col=col, mat=mat, smooth=True)
    solid = shell.modifiers.new("Solidify", "SOLIDIFY")
    solid.thickness = 0.003 * scale
    cu.add_subsurf(shell, levels=1)
    place_at(shell, pos, (tilt_x, 0.0, rot_z))
    return shell


def build_fish(col, name, pos, rot_z, body_mat, fin_mat, eye_mat, scale=1.0):
    assert_perimeter_radius(name, pos[0], pos[1])
    bm = bmesh.new()
    segs = 18
    # Sleek contoured tropical fish body along Y (+Y nose, -Y tail peduncle)
    slices = [
        (-0.048, 0.0022, 0.0055, 0.000),
        (-0.036, 0.0052, 0.0110, 0.001),
        (-0.022, 0.0105, 0.0195, 0.002),
        (-0.006, 0.0148, 0.0255, 0.002),
        (0.010,  0.0162, 0.0265, 0.001),
        (0.026,  0.0142, 0.0225, 0.000),
        (0.038,  0.0102, 0.0160, -0.001),
        (0.048,  0.0055, 0.0085, -0.002),
        (0.054,  0.0022, 0.0035, -0.0025),
    ]
    rings = []
    for y, rx, rz, z_off in slices:
        ring = []
        for s in range(segs):
            a = (2.0 * math.pi * s) / segs
            ring.append(bm.verts.new((rx * scale * math.cos(a), y * scale, (rz * math.sin(a) + z_off) * scale)))
        rings.append(ring)

    tail_c = bm.verts.new((0.0, -0.050 * scale, 0.0))
    nose_c = bm.verts.new((0.0, 0.057 * scale, -0.0025 * scale))
    for s in range(segs):
        s2 = (s + 1) % segs
        bm.faces.new((tail_c, rings[0][s2], rings[0][s]))
    for ri in range(len(rings) - 1):
        r0, r1 = rings[ri], rings[ri + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            bm.faces.new((r0[s], r1[s], r1[s2], r0[s2]))
    for s in range(segs):
        s2 = (s + 1) % segs
        bm.faces.new((rings[-1][s], nose_c, rings[-1][s2]))

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        for loop in f.loops:
            co = loop.vert.co
            loop[uv_layer].uv = (co.y * 8.0 + 0.5, co.z * 8.0 + 0.5)

    fish_root = cu.create_mesh_object(name, bm, col=col, mat=body_mat, smooth=True)
    cu.add_subsurf(fish_root, levels=1)
    place_at(fish_root, pos, (0.0, 0.0, rot_z))

    # Curved forked crescent tail fin (bmesh surface + Solidify + Subsurf)
    bm_tail = bmesh.new()
    t_rows = []
    for iu in range(7):
        u = iu / 6.0  # 0 at root, 1 at forked tips
        for iv in range(7):
            v = (iv / 6.0) * 2.0 - 1.0  # -1 bottom lobe .. +1 top lobe
            if iv == 0:
                t_rows.append([])
            y = (-0.045 - 0.032 * u * (0.45 + 0.55 * abs(v))) * scale
            z = (0.005 + 0.026 * u) * v * scale
            x = 0.0018 * math.sin(u * math.pi) * scale
            t_rows[-1].append(bm_tail.verts.new((x, y, z)))
    for iu in range(6):
        for iv in range(6):
            bm_tail.faces.new((t_rows[iu][iv], t_rows[iu + 1][iv], t_rows[iu + 1][iv + 1], t_rows[iu][iv + 1]))
    tail_fin = cu.create_mesh_object(f"{name}_TailFin", bm_tail, col=col, mat=fin_mat, smooth=True)
    tail_fin.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.0014 * scale
    cu.add_subsurf(tail_fin, levels=1)
    tail_fin.parent = fish_root

    # Swept dorsal fin
    bm_dor = bmesh.new()
    d_rows = []
    for iu in range(6):
        u = iu / 5.0
        d_rows.append([])
        for iv in range(5):
            v = iv / 4.0
            y = (-0.024 + 0.044 * u - 0.018 * v) * scale
            z = (0.018 + 0.020 * math.sin(u * math.pi * 0.85) * v) * scale
            d_rows[-1].append(bm_dor.verts.new((0.0, y, z)))
    for iu in range(5):
        for iv in range(4):
            bm_dor.faces.new((d_rows[iu][iv], d_rows[iu + 1][iv], d_rows[iu + 1][iv + 1], d_rows[iu][iv + 1]))
    dor_fin = cu.create_mesh_object(f"{name}_DorsalFin", bm_dor, col=col, mat=fin_mat, smooth=True)
    dor_fin.modifiers.new("Solidify", "SOLIDIFY").thickness = 0.0012 * scale
    cu.add_subsurf(dor_fin, levels=1)
    dor_fin.parent = fish_root

    # Angled pectoral fins & subtle glossy eye beads
    for side, sx in [("L", -1.0), ("R", 1.0)]:
        pec = cu.make_rounded_rect_prism(f"{name}_PecFin_{side}", 0.016 * scale, 0.012 * scale, 0.0015 * scale, corner_r=0.004 * scale, bevel_w=0.0004, col=col, mat=fin_mat)
        pec.location = (sx * 0.015 * scale, 0.012 * scale, -0.004 * scale)
        pec.rotation_euler = (0.15, sx * 0.45, sx * -0.55)
        pec.parent = fish_root

        eye = cu.make_lathe_object(f"{name}_Eye_{side}", [(0.0, -0.0032 * scale), (0.0035 * scale, 0.0), (0.0, 0.0032 * scale)], segments=14, col=col, mat=eye_mat)
        eye.location = (sx * 0.0085 * scale, 0.036 * scale, 0.003 * scale)
        eye.parent = fish_root

    return fish_root


def build_nautical_lantern(col, pos, brass_mat, glow_mat, glass_mat, tag="Reef", scale=1.35):
    assert_perimeter_radius(f"Lantern_{tag}", pos[0], pos[1])
    base_prof = [(0.0, 0.0), (0.062 * scale, 0.0), (0.066 * scale, 0.010 * scale), (0.056 * scale, 0.022 * scale), (0.048 * scale, 0.028 * scale), (0.0, 0.028 * scale)]
    base = cu.make_lathe_object(f"LanternBase_{tag}", base_prof, segments=32, col=col, mat=brass_mat)
    place_at(base, pos)

    glass_prof = [(0.040 * scale, 0.028 * scale), (0.044 * scale, 0.060 * scale), (0.042 * scale, 0.105 * scale), (0.038 * scale, 0.125 * scale)]
    glass = cu.make_lathe_object(f"LanternGlass_{tag}", glass_prof, segments=28, col=col, mat=glass_mat)
    place_at(glass, pos)

    core_prof = [(0.0, 0.038 * scale), (0.014 * scale, 0.044 * scale), (0.018 * scale, 0.068 * scale), (0.010 * scale, 0.090 * scale), (0.0, 0.100 * scale)]
    core = cu.make_lathe_object(f"LanternCore_{tag}", core_prof, segments=20, col=col, mat=glow_mat)
    place_at(core, pos)

    for i in range(4):
        ang = (2.0 * math.pi * i) / 4.0 + math.pi * 0.25
        r = 0.046 * scale
        pts = [
            (pos[0] + r * math.cos(ang), pos[1] + r * math.sin(ang), pos[2] + 0.026 * scale),
            (pos[0] + (r + 0.004 * scale) * math.cos(ang), pos[1] + (r + 0.004 * scale) * math.sin(ang), pos[2] + 0.075 * scale),
            (pos[0] + (r - 0.003 * scale) * math.cos(ang), pos[1] + (r - 0.003 * scale) * math.sin(ang), pos[2] + 0.126 * scale),
        ]
        cu.make_tube_along_points(f"LanternStrut_{tag}_{i}", pts, [0.0032 * scale] * 3, segments=10, col=col, mat=brass_mat)

    cap_prof = [(0.036 * scale, 0.125 * scale), (0.056 * scale, 0.132 * scale), (0.042 * scale, 0.150 * scale), (0.026 * scale, 0.168 * scale), (0.012 * scale, 0.178 * scale), (0.014 * scale, 0.190 * scale), (0.0, 0.195 * scale)]
    cap = cu.make_lathe_object(f"LanternCap_{tag}", cap_prof, segments=32, col=col, mat=brass_mat)
    place_at(cap, pos)


def build_world_reef():
    cu.clear_scene()
    col = cu.ensure_collection("World_Reef")

    mats = {
        "coral_pink": cu.make_pbr_mat("Mat_CoralPink", (0.88, 0.30, 0.30, 1.0), roughness=0.56, subsurface=0.14),
        "coral_gold": cu.make_pbr_mat("Mat_CoralAmber", (0.90, 0.52, 0.16, 1.0), roughness=0.54, subsurface=0.14),
        "coral_teal": cu.make_pbr_mat("Mat_CoralTeal", (0.12, 0.58, 0.60, 1.0), roughness=0.52, subsurface=0.14),
        "sea_fan": cu.make_pbr_mat("Mat_SeaFanLavender", (0.64, 0.28, 0.58, 1.0), roughness=0.58, subsurface=0.18),
        "rock_sand": cu.make_pbr_mat("Mat_ReefSandStone", (0.58, 0.49, 0.36, 1.0), roughness=0.84),
        "rock_moss": cu.make_pbr_mat("Mat_ReefMossRock", (0.20, 0.38, 0.32, 1.0), roughness=0.78),
        "brass": cu.make_pbr_mat("Mat_ReefBrass", (0.86, 0.64, 0.24, 1.0), metallic=0.90, roughness=0.25),
        "glow": cu.make_pbr_mat("Mat_ReefLanternGlow", (1.0, 0.78, 0.38, 1.0), emission=(1.0, 0.68, 0.22, 1.0), emission_strength=2.6),
        "glass": cu.make_pbr_mat("Mat_ReefGlass", (0.72, 0.92, 0.96, 0.34), roughness=0.06, alpha=0.34, transmission=0.65, ior=1.5),
        "shell": cu.make_pbr_mat("Mat_PearlShell", (0.94, 0.80, 0.72, 1.0), roughness=0.22, coat=0.60),
        "seaglass": cu.make_pbr_mat("Mat_SeaGlass", (0.14, 0.72, 0.68, 0.82), roughness=0.14, alpha=0.82, transmission=0.45),
        "fish_orange": cu.make_pbr_mat("Mat_FishClown", (0.94, 0.38, 0.12, 1.0), roughness=0.24, coat=0.50),
        "fish_blue": cu.make_pbr_mat("Mat_FishTang", (0.12, 0.48, 0.90, 1.0), roughness=0.24, coat=0.50),
        "fish_gold": cu.make_pbr_mat("Mat_FishGold", (0.94, 0.72, 0.16, 1.0), roughness=0.22, coat=0.55),
        "fin": cu.make_pbr_mat("Mat_FishFin", (0.98, 0.84, 0.54, 0.84), roughness=0.28, alpha=0.84),
        "eye": cu.make_pbr_mat("Mat_FishEye", (0.04, 0.05, 0.07, 1.0), roughness=0.06, coat=0.90),
    }

    # Calibrated for WorldDioramaAnimator's cluster pivots (±1.22, 0.014, 0) rotated ±0.96 rad (x ±0.70, z -1.00) at 1.22x scale:
    # Negative y_bl swings props OUTWARD along side rim (±52°..±60°), staying 100% clear of 3P brass rack finials!
    build_sculpted_coral_cluster(col, (-1.24, 0.08, RIM_Z), 1.12, mats["coral_pink"], mats["sea_fan"], mats["rock_sand"], mats["rock_moss"], "LeftA")
    build_nautical_lantern(col, (-1.22, -0.14, RIM_Z), mats["brass"], mats["glow"], mats["glass"], tag="ReefL", scale=1.14)
    build_fluted_shell(col, "ReefShell_01", (-1.16, -0.28, RIM_Z + 0.004), -1.15, 0.88, mats["shell"], tilt_x=0.16)

    build_sculpted_coral_cluster(col, (1.24, 0.08, RIM_Z), 1.10, mats["coral_gold"], mats["sea_fan"], mats["rock_sand"], mats["rock_moss"], "RightA")
    build_sculpted_coral_cluster(col, (1.21, -0.16, RIM_Z), 0.94, mats["coral_teal"], mats["coral_pink"], mats["rock_sand"], mats["rock_moss"], "RightB")
    build_fluted_shell(col, "ReefShell_02", (1.16, -0.30, RIM_Z + 0.004), 1.15, 0.86, mats["shell"], tilt_x=0.16)

    for idx, (px, py, sc) in enumerate([(-1.17, 0.02, 1.10), (1.17, 0.00, 1.05), (1.19, -0.24, 0.98)]):
        assert_perimeter_radius(f"SeaGlass_{idx}", px, py)
        peb_prof = [(0.0, 0.0), (0.022 * sc, 0.002), (0.024 * sc, 0.008), (0.015 * sc, 0.014), (0.0, 0.015)]
        peb = cu.make_lathe_object(f"SeaGlass_{idx:02d}", peb_prof, segments=20, col=col, mat=mats["seaglass"])
        place_at(peb, (px, py, RIM_Z))

    blend_path = os.path.join(REPO_ROOT, "blender", "src", "world_reef.blend")
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    out_glb = os.path.join(REPO_ROOT, "public", "models", "world_reef.glb")
    cu.export_collection_glb(col, out_glb)
    return blend_path, out_glb


def build_cat_mascot(col, base_pos, mats):
    bx, by, bz = base_pos
    assert_perimeter_radius("CatMascot", bx, by)

    # 1. Tufted velvet bolster cushion (radial 8-pleat tufting + brass piping!)
    bm_cush = bmesh.new()
    segs = 48
    ring_specs = [
        (0.012, 0.002, 0.0),
        (0.052, 0.026, 0.0),
        (0.092, 0.032, 0.004),
        (0.118, 0.024, 0.003),
        (0.124, 0.012, 0.002),
        (0.114, 0.000, 0.0),
        (0.000, 0.000, 0.0),
    ]
    c_rings = []
    for r_b, z_b, pleat_amp in ring_specs:
        if r_b <= 1e-5:
            c_rings.append([bm_cush.verts.new((0.0, 0.0, z_b))])
        else:
            rv = []
            for s in range(segs):
                a = (2.0 * math.pi * s) / segs
                pleat = pleat_amp * math.cos(8.0 * a)
                rv.append(bm_cush.verts.new(((r_b + pleat * 0.6) * math.cos(a), (r_b + pleat * 0.6) * math.sin(a), z_b + pleat)))
            c_rings.append(rv)
    # Top dimple center
    top_c = bm_cush.verts.new((0.0, 0.0, 0.016))
    for s in range(segs):
        s2 = (s + 1) % segs
        bm_cush.faces.new((top_c, c_rings[0][s], c_rings[0][s2]))
    for ri in range(len(c_rings) - 2):
        r0, r1 = c_rings[ri], c_rings[ri + 1]
        for s in range(segs):
            s2 = (s + 1) % segs
            bm_cush.faces.new((r0[s], r1[s], r1[s2], r0[s2]))
    bot_c = c_rings[-1][0]
    for s in range(segs):
        s2 = (s + 1) % segs
        bm_cush.faces.new((c_rings[-2][s], bot_c, c_rings[-2][s2]))
    uv_c = bm_cush.loops.layers.uv.new("UVMap")
    for f in bm_cush.faces:
        for loop in f.loops:
            loop[uv_c].uv = (loop.vert.co.x * 4.0 + 0.5, loop.vert.co.y * 4.0 + 0.5)
    cushion = cu.create_mesh_object("CatCushion", bm_cush, col=col, mat=mats["cushion"], smooth=True)
    cu.add_subsurf(cushion, levels=1)
    cat_scale = 1.14
    cushion.scale = (cat_scale, cat_scale, cat_scale)
    place_at(cushion, (bx, by, bz))

    # 2. Cat_Body: Handcrafted curled/perched ceramic figurine torso (arched spine, rounded haunches, chest ruff)
    bm_body = bmesh.new()
    b_segs = 32
    # Lofted cross-sections: (z, rx, ry, y_off) in cat local space (+Y forward)
    body_slices = [
        (0.000, 0.056, 0.068, -0.008),
        (0.014, 0.068, 0.080, -0.008),
        (0.036, 0.066, 0.078, -0.006),
        (0.062, 0.058, 0.068, -0.002),
        (0.086, 0.048, 0.056,  0.004),
        (0.106, 0.038, 0.042,  0.010),
        (0.122, 0.032, 0.034,  0.014),
    ]
    b_rings = []
    for z, rx, ry, yo in body_slices:
        rv = []
        for s in range(b_segs):
            a = (2.0 * math.pi * s) / b_segs
            # Slight back arch & chest fullness
            rv.append(bm_body.verts.new((rx * math.cos(a), ry * math.sin(a) + yo, z)))
        b_rings.append(rv)
    bot_v = bm_body.verts.new((0.0, -0.008, 0.0))
    top_v = bm_body.verts.new((0.0, 0.014, 0.128))
    for s in range(b_segs):
        s2 = (s + 1) % b_segs
        bm_body.faces.new((bot_v, b_rings[0][s2], b_rings[0][s]))
    for ri in range(len(b_rings) - 1):
        r0, r1 = b_rings[ri], b_rings[ri + 1]
        for s in range(b_segs):
            s2 = (s + 1) % b_segs
            bm_body.faces.new((r0[s], r1[s], r1[s2], r0[s2]))
    for s in range(b_segs):
        s2 = (s + 1) % b_segs
        bm_body.faces.new((b_rings[-1][s], top_v, b_rings[-1][s2]))
    uv_b = bm_body.loops.layers.uv.new("UVMap")
    for f in bm_body.faces:
        for loop in f.loops:
            loop[uv_b].uv = (loop.vert.co.x * 5.0 + 0.5, loop.vert.co.z * 5.0)

    cat_body = cu.create_mesh_object("Cat_Body", bm_body, col=col, mat=mats["fur_cream"], smooth=True)
    cu.add_subsurf(cat_body, levels=2)
    face_ang = math.atan2(-by, -bx) - math.pi * 0.5
    cat_body.scale = (cat_scale, cat_scale, cat_scale)
    place_at(cat_body, (bx, by, bz + 0.020 * cat_scale), (0.0, 0.0, face_ang))

    # Warm caramel calico saddle patch gracefully sculpted along back of figurine
    saddle = cu.make_lathe_object("Cat_SaddlePatch", [(0.0, -0.036), (0.042, -0.020), (0.044, 0.015), (0.0, 0.036)], segments=20, col=col, mat=mats["fur_caramel"])
    saddle.location = (0.014, -0.036, 0.056)
    saddle.scale = (0.85, 0.72, 1.05)
    cu.add_subsurf(saddle, levels=1)
    saddle.parent = cat_body

    # Soft rounded tucked forelegs & paws resting gently on cushion
    for sx, side in [(-1.0, "L"), (1.0, "R")]:
        leg_pts = [
            (sx * 0.022, 0.036, 0.072),
            (sx * 0.024, 0.054, 0.042),
            (sx * 0.022, 0.066, 0.016),
            (sx * 0.020, 0.078, 0.010),
        ]
        paw = cu.make_tube_along_points(f"Cat_Paw_{side}", leg_pts, [0.016, 0.015, 0.016, 0.014], segments=14, col=col, mat=mats["fur_cream"])
        cu.add_subsurf(paw, levels=1)
        paw.parent = cat_body

    # Teal glazed collar + brass parlor bell
    collar_prof = [(0.033, 0.106), (0.043, 0.110), (0.041, 0.120), (0.032, 0.118)]
    collar = cu.make_lathe_object("Cat_Collar", collar_prof, segments=28, col=col, mat=mats["teal_bow"])
    collar.location = (0.0, 0.012, 0.0)
    collar.parent = cat_body

    bell = cu.make_lathe_object("Cat_Bell", [(0.0, -0.009), (0.009, -0.004), (0.0095, 0.004), (0.0, 0.009)], segments=16, col=col, mat=mats["brass"])
    bell.location = (0.0, 0.054, 0.108)
    bell.parent = cat_body

    # 3. Cat_Tail: Long graceful curved tail wrapping cozily around cushion rim!
    tail_pts = [
        (0.000, -0.064, 0.016),
        (0.036, -0.088, 0.014),
        (0.076, -0.074, 0.014),
        (0.096, -0.028, 0.016),
        (0.092,  0.028, 0.020),
        (0.068,  0.068, 0.022),
        (0.046,  0.080, 0.024),
    ]
    tail_rads = [0.015, 0.0145, 0.014, 0.0135, 0.0125, 0.011, 0.007]
    cat_tail = cu.make_tube_along_points("Cat_Tail", tail_pts, tail_rads, segments=16, col=col, mat=mats["fur_caramel"])
    cu.add_subsurf(cat_tail, levels=2)
    cat_tail.parent = cat_body

    # 4. Cat_Head: Refined sculpted feline figurine head (softly heart-shaped cheeks + gentle muzzle!)
    bm_head = bmesh.new()
    h_segs = 32
    head_slices = [
        (-0.036, 0.030, 0.028, 0.004),
        (-0.024, 0.048, 0.044, 0.006),
        (-0.006, 0.056, 0.050, 0.004),
        ( 0.014, 0.052, 0.046, 0.000),
        ( 0.030, 0.040, 0.036, -0.002),
        ( 0.040, 0.022, 0.020, -0.002),
    ]
    h_rings = []
    for z, rx, ry, yo in head_slices:
        rv = []
        for s in range(h_segs):
            a = (2.0 * math.pi * s) / h_segs
            # Gentle snout taper at front (+Y -> sin(a) > 0)
            snout = 1.0 + (0.14 * max(0.0, math.sin(a)) if -0.026 <= z <= 0.004 else 0.0)
            rv.append(bm_head.verts.new((rx * math.cos(a), ry * snout * math.sin(a) + yo, z)))
        h_rings.append(rv)
    h_bot = bm_head.verts.new((0.0, 0.004, -0.040))
    h_top = bm_head.verts.new((0.0, -0.002, 0.044))
    for s in range(h_segs):
        s2 = (s + 1) % h_segs
        bm_head.faces.new((h_bot, h_rings[0][s2], h_rings[0][s]))
    for ri in range(len(h_rings) - 1):
        r0, r1 = h_rings[ri], h_rings[ri + 1]
        for s in range(h_segs):
            s2 = (s + 1) % h_segs
            bm_head.faces.new((r0[s], r1[s], r1[s2], r0[s2]))
    for s in range(h_segs):
        s2 = (s + 1) % h_segs
        bm_head.faces.new((h_rings[-1][s], h_top, h_rings[-1][s2]))
    uv_h = bm_head.loops.layers.uv.new("UVMap")
    for f in bm_head.faces:
        for loop in f.loops:
            loop[uv_h].uv = (loop.vert.co.x * 6.0 + 0.5, loop.vert.co.z * 6.0 + 0.5)

    cat_head = cu.create_mesh_object("Cat_Head", bm_head, col=col, mat=mats["fur_cream"], smooth=True)
    cu.add_subsurf(cat_head, levels=2)
    cat_head.location = (0.0, 0.016, 0.148)
    cat_head.rotation_euler = (0.10, 0.0, 0.0)  # Gentle cozy head tilt toward table
    cat_head.parent = cat_body

    # Calico ear-brow patches
    p_l = cu.make_lathe_object("Cat_Patch_L", [(0.0, -0.020), (0.024, -0.010), (0.024, 0.008), (0.0, 0.020)], segments=18, col=col, mat=mats["fur_caramel"])
    p_l.location = (-0.026, 0.006, 0.022)
    cu.add_subsurf(p_l, levels=1)
    p_l.parent = cat_head

    # Soft whisker-pad muzzle cushions + delicate rose nose
    for sx, side in [(-1.0, "L"), (1.0, "R")]:
        muz = cu.make_lathe_object(f"Cat_Muzzle_{side}", [(0.0, -0.010), (0.013, -0.003), (0.013, 0.005), (0.0, 0.010)], segments=16, col=col, mat=mats["fur_cream"])
        muz.location = (sx * 0.012, 0.048, -0.011)
        cu.add_subsurf(muz, levels=1)
        muz.parent = cat_head

    nose = cu.make_lathe_object("Cat_Nose", [(0.0, -0.005), (0.006, 0.0), (0.004, 0.005), (0.0, 0.006)], segments=14, col=col, mat=mats["pink"])
    nose.location = (0.0, 0.056, -0.004)
    nose.parent = cat_head

    # 5. Cat_Ear_L, Cat_Ear_R (Refined curved feline ears with rounded tips + inner shell, SUBSURF level 2!)
    for sx, side, ear_mat in [(-1.0, "L", mats["fur_caramel"]), (1.0, "R", mats["fur_espresso"])]:
        ear_prof = [
            (0.0, 0.040),
            (0.005, 0.036),
            (0.011, 0.024),
            (0.016, 0.010),
            (0.018, 0.000),
            (0.0, 0.000),
        ]
        ear = cu.make_lathe_object(f"Cat_Ear_{side}", ear_prof, segments=20, col=col, mat=ear_mat)
        ear.scale = (1.0, 0.62, 1.0)
        cu.add_subsurf(ear, levels=2)
        ear.location = (sx * 0.033, -0.002, 0.028)
        ear.rotation_euler = (0.14, sx * 0.34, sx * -0.18)
        ear.parent = cat_head

        # Inner blush ear hollow (nested cleanly inside ear pinna)
        in_ear = cu.make_lathe_object(f"Cat_InnerEar_{side}", [(0.0, 0.024), (0.007, 0.011), (0.009, 0.0), (0.0, 0.0)], segments=16, col=col, mat=mats["pink"])
        in_ear.scale = (0.62, 0.34, 0.88)
        cu.add_subsurf(in_ear, levels=1)
        in_ear.location = (sx * 0.032, 0.005, 0.029)
        in_ear.rotation_euler = (0.14, sx * 0.34, sx * -0.18)
        in_ear.parent = cat_head

        # Expressive glazed emerald eyes + subtle dark pupil
        eye = cu.make_lathe_object(f"Cat_Eye_{side}", [(0.0, -0.0095), (0.010, -0.003), (0.010, 0.004), (0.0, 0.0095)], segments=18, col=col, mat=mats["eye_emerald"])
        eye.location = (sx * 0.020, 0.045, 0.007)
        eye.parent = cat_head

        pupil = cu.make_lathe_object(f"Cat_Pupil_{side}", [(0.0, -0.005), (0.0048, 0.0), (0.0, 0.005)], segments=14, col=col, mat=mats["fur_espresso"])
        pupil.location = (sx * 0.020, 0.0525, 0.007)
        pupil.parent = cat_head

        # Smooth curved resting upper eyelid tucked neatly along brow
        bm_lid = bmesh.new()
        segs_l = 12
        r_lid = 0.0108
        for i in range(segs_l):
            a0 = (math.pi * i) / segs_l
            a1 = (math.pi * (i + 1)) / segs_l
            p0 = bm_lid.verts.new((r_lid * math.cos(a0), 0.0, r_lid * math.sin(a0)))
            p1 = bm_lid.verts.new((r_lid * math.cos(a1), 0.0, r_lid * math.sin(a1)))
            q0 = bm_lid.verts.new((r_lid * math.cos(a0), 0.007, r_lid * math.sin(a0) * 0.72))
            q1 = bm_lid.verts.new((r_lid * math.cos(a1), 0.007, r_lid * math.sin(a1) * 0.72))
            bm_lid.faces.new((p0, p1, q1, q0))
        lid = cu.create_mesh_object(f"Cat_Eyelid_{side}", bm_lid, col=col, mat=mats["fur_cream"], smooth=True)
        lid.location = (sx * 0.020, 0.045, 0.013)
        lid.scale = (1.0, 0.90, 0.24)
        lid.parent = cat_head


def build_espresso_and_pastries(col, mats):
    sc = 1.14
    cup_pos = (-1.20, -0.22, RIM_Z)
    assert_perimeter_radius("EspressoSaucer", cup_pos[0], cup_pos[1])

    saucer_prof = [(0.0, 0.0), (0.042 * sc, 0.0), (0.068 * sc, 0.008 * sc), (0.078 * sc, 0.016 * sc), (0.075 * sc, 0.018 * sc), (0.052 * sc, 0.010 * sc), (0.036 * sc, 0.006 * sc), (0.0, 0.006 * sc)]
    saucer = cu.make_lathe_object("EspressoSaucer", saucer_prof, segments=32, col=col, mat=mats["porcelain"])
    place_at(saucer, cup_pos)

    cup_prof = [(0.0, 0.006 * sc), (0.024 * sc, 0.006 * sc), (0.032 * sc, 0.022 * sc), (0.040 * sc, 0.052 * sc), (0.042 * sc, 0.062 * sc), (0.038 * sc, 0.062 * sc), (0.035 * sc, 0.048 * sc), (0.025 * sc, 0.018 * sc), (0.0, 0.016 * sc)]
    cup = cu.make_lathe_object("EspressoCup", cup_prof, segments=32, col=col, mat=mats["porcelain"])
    place_at(cup, cup_pos)

    h_pts = [
        (cup_pos[0] + 0.036 * sc, cup_pos[1], cup_pos[2] + 0.052 * sc),
        (cup_pos[0] + 0.050 * sc, cup_pos[1], cup_pos[2] + 0.053 * sc),
        (cup_pos[0] + 0.058 * sc, cup_pos[1], cup_pos[2] + 0.045 * sc),
        (cup_pos[0] + 0.057 * sc, cup_pos[1], cup_pos[2] + 0.034 * sc),
        (cup_pos[0] + 0.046 * sc, cup_pos[1], cup_pos[2] + 0.025 * sc),
        (cup_pos[0] + 0.031 * sc, cup_pos[1], cup_pos[2] + 0.022 * sc),
    ]
    eh = cu.make_tube_along_points("EspressoHandle", h_pts, [0.0042 * sc] * len(h_pts), segments=12, col=col, mat=mats["porcelain"])
    cu.add_subsurf(eh, levels=1)

    coffee_prof = [(0.0, 0.054 * sc), (0.036 * sc, 0.054 * sc), (0.035 * sc, 0.052 * sc), (0.0, 0.052 * sc)]
    coffee = cu.make_lathe_object("EspressoCoffee", coffee_prof, segments=28, col=col, mat=mats["crema"])
    place_at(coffee, cup_pos)

    ps = 1.12
    stand_pos = (1.23, 0.04, RIM_Z)
    assert_perimeter_radius("PastryStand", stand_pos[0], stand_pos[1])

    stand_rod_prof = [(0.0, 0.0), (0.048 * ps, 0.0), (0.042 * ps, 0.008 * ps), (0.012 * ps, 0.022 * ps), (0.007 * ps, 0.080 * ps), (0.007 * ps, 0.160 * ps), (0.006 * ps, 0.225 * ps), (0.012 * ps, 0.236 * ps), (0.0, 0.244 * ps)]
    rod = cu.make_lathe_object("PastryStandRod", stand_rod_prof, segments=24, col=col, mat=mats["brass"])
    place_at(rod, stand_pos)

    for ti, (z_off, rad) in enumerate([(0.055 * ps, 0.115 * ps), (0.132 * ps, 0.088 * ps), (0.198 * ps, 0.062 * ps)]):
        plate_prof = [(0.0, z_off), (rad * 0.72, z_off), (rad, z_off + 0.008 * ps), (rad * 0.98, z_off + 0.011 * ps), (rad * 0.68, z_off + 0.004 * ps), (0.0, z_off + 0.004 * ps)]
        plate = cu.make_lathe_object(f"PastryPlate_{ti}", plate_prof, segments=32, col=col, mat=mats["porcelain"])
        place_at(plate, stand_pos)

    mac_configs = [
        ((0.055 * ps, 0.025 * ps, 0.060 * ps), mats["mac_pink"]),
        ((-0.050 * ps, 0.032 * ps, 0.060 * ps), mats["mac_pistachio"]),
        ((0.010 * ps, -0.058 * ps, 0.060 * ps), mats["mac_vanilla"]),
        ((0.038 * ps, -0.022 * ps, 0.137 * ps), mats["mac_pink"]),
        ((-0.036 * ps, 0.024 * ps, 0.137 * ps), mats["mac_pistachio"]),
    ]
    for mi, (off, mmat) in enumerate(mac_configs):
        mp = (stand_pos[0] + off[0], stand_pos[1] + off[1], stand_pos[2] + off[2])
        mac_prof = [(0.0, 0.0), (0.018 * ps, 0.0), (0.020 * ps, 0.005 * ps), (0.017 * ps, 0.008 * ps), (0.018 * ps, 0.012 * ps), (0.020 * ps, 0.015 * ps), (0.016 * ps, 0.020 * ps), (0.0, 0.021 * ps)]
        mac = cu.make_lathe_object(f"Macaron_{mi:02d}", mac_prof, segments=20, col=col, mat=mmat)
        place_at(mac, mp)

    crois_pts = [
        (stand_pos[0] - 0.032 * ps, stand_pos[1] - 0.015 * ps, stand_pos[2] + 0.212 * ps),
        (stand_pos[0] - 0.018 * ps, stand_pos[1] + 0.015 * ps, stand_pos[2] + 0.218 * ps),
        (stand_pos[0] + 0.005 * ps, stand_pos[1] + 0.024 * ps, stand_pos[2] + 0.222 * ps),
        (stand_pos[0] + 0.026 * ps, stand_pos[1] + 0.012 * ps, stand_pos[2] + 0.217 * ps),
        (stand_pos[0] + 0.036 * ps, stand_pos[1] - 0.014 * ps, stand_pos[2] + 0.210 * ps),
    ]
    crois = cu.make_tube_along_points("PastryCroissant", crois_pts, [r * ps for r in [0.007, 0.013, 0.017, 0.013, 0.007]], segments=14, col=col, mat=mats["croissant"])
    cu.add_subsurf(crois, levels=1)

    side_plate_pos = (1.19, -0.22, RIM_Z)
    assert_perimeter_radius("CafeSidePlate", side_plate_pos[0], side_plate_pos[1])
    sp = cu.make_lathe_object("CafeSidePlate", [(0.0, 0.0), (0.064 * sc, 0.0), (0.086 * sc, 0.012 * sc), (0.082 * sc, 0.014 * sc), (0.056 * sc, 0.005 * sc), (0.0, 0.005 * sc)], segments=28, col=col, mat=mats["porcelain"])
    place_at(sp, side_plate_pos)
    for mi, (ox, oy, mmat) in enumerate([(-0.022 * sc, 0.014 * sc, mats["mac_pink"]), (0.024 * sc, -0.012 * sc, mats["mac_pistachio"])]):
        mac = cu.make_lathe_object(f"SideMacaron_{mi}", [(0.0, 0.0), (0.019 * sc, 0.0), (0.021 * sc, 0.006 * sc), (0.018 * sc, 0.009 * sc), (0.021 * sc, 0.014 * sc), (0.017 * sc, 0.020 * sc), (0.0, 0.021 * sc)], segments=20, col=col, mat=mmat)
        place_at(mac, (side_plate_pos[0] + ox, side_plate_pos[1] + oy, side_plate_pos[2] + 0.005 * sc))


def build_world_catcafe():
    cu.clear_scene()
    col = cu.ensure_collection("World_CatCafe")

    mats = {
        "cushion": cu.make_pbr_mat("Mat_CafeCushion", (0.52, 0.12, 0.22, 1.0), roughness=0.72),
        "fur_cream": cu.make_pbr_mat("Mat_CatCream", (0.94, 0.87, 0.76, 1.0), roughness=0.28, coat=0.45),  # Satin ceramic glaze
        "fur_caramel": cu.make_pbr_mat("Mat_CatCaramel", (0.80, 0.40, 0.16, 1.0), roughness=0.28, coat=0.45),
        "fur_espresso": cu.make_pbr_mat("Mat_CatEspresso", (0.22, 0.13, 0.09, 1.0), roughness=0.28, coat=0.45),
        "teal_bow": cu.make_pbr_mat("Mat_CatTealBow", (0.08, 0.50, 0.56, 1.0), roughness=0.30, coat=0.35),
        "brass": cu.make_pbr_mat("Mat_CafeBrass", (0.86, 0.64, 0.24, 1.0), metallic=0.90, roughness=0.22),
        "pink": cu.make_pbr_mat("Mat_CatNose", (0.88, 0.44, 0.50, 1.0), roughness=0.32),
        "eye_emerald": cu.make_pbr_mat("Mat_CatEye", (0.14, 0.60, 0.30, 1.0), roughness=0.08, coat=0.90),
        "porcelain": cu.make_pbr_mat("Mat_Porcelain", (0.96, 0.93, 0.88, 1.0), roughness=0.18, coat=0.65),
        "crema": cu.make_pbr_mat("Mat_EspressoCrema", (0.36, 0.18, 0.09, 1.0), roughness=0.35),
        "mac_pink": cu.make_pbr_mat("Mat_MacaronPink", (0.90, 0.48, 0.56, 1.0), roughness=0.45),
        "mac_pistachio": cu.make_pbr_mat("Mat_MacaronPistachio", (0.52, 0.76, 0.46, 1.0), roughness=0.45),
        "mac_vanilla": cu.make_pbr_mat("Mat_MacaronVanilla", (0.94, 0.86, 0.66, 1.0), roughness=0.45),
        "croissant": cu.make_pbr_mat("Mat_Croissant", (0.78, 0.46, 0.16, 1.0), roughness=0.42, coat=0.25),
    }

    build_cat_mascot(col, (-1.22, 0.06, RIM_Z), mats)
    build_espresso_and_pastries(col, mats)

    blend_path = os.path.join(REPO_ROOT, "blender", "src", "world_catcafe.blend")
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    out_glb = os.path.join(REPO_ROOT, "public", "models", "world_catcafe.glb")
    cu.export_collection_glb(col, out_glb)
    return blend_path, out_glb


def build_terracotta_planter(col, pos, mats, tag, scale=1.38):
    assert_perimeter_radius(f"Planter_{tag}", pos[0], pos[1])
    pot_prof = [(0.0, 0.0), (0.056 * scale, 0.0), (0.068 * scale, 0.065 * scale), (0.078 * scale, 0.072 * scale), (0.078 * scale, 0.088 * scale), (0.064 * scale, 0.088 * scale), (0.060 * scale, 0.074 * scale), (0.0, 0.074 * scale)]
    pot = cu.make_lathe_object(f"PlanterPot_{tag}", pot_prof, segments=28, col=col, mat=mats["terracotta"])
    place_at(pot, pos)

    for li in range(7):
        ang = (2.0 * math.pi * li) / 7.0 + (0.2 if tag == "R" else 0.0)
        reach = (0.075 + (li % 3) * 0.018) * scale
        top_z = (0.15 + (li % 2) * 0.045) * scale
        stem_pts = [
            (pos[0], pos[1], pos[2] + 0.068 * scale),
            (pos[0] + 0.35 * reach * math.cos(ang), pos[1] + 0.35 * reach * math.sin(ang), pos[2] + top_z * 0.85),
            (pos[0] + reach * math.cos(ang), pos[1] + reach * math.sin(ang), pos[2] + top_z),
        ]
        cu.make_tube_along_points(f"PlantStem_{tag}_{li}", stem_pts, [0.004 * scale, 0.003 * scale, 0.002 * scale], segments=8, col=col, mat=mats["stem"])

        bm_l = bmesh.new()
        l_len = 0.068 * scale
        l_wid = 0.036 * scale
        rows = 6
        grid = []
        for r in range(rows + 1):
            t = r / rows
            w = l_wid * math.sin(t * math.pi) * (1.0 - 0.2 * t)
            droop = -0.022 * scale * (t * t)
            v_l = bm_l.verts.new((-w, t * l_len, droop))
            v_c = bm_l.verts.new((0.0, t * l_len, droop + 0.004 * scale * math.sin(t * math.pi)))
            v_r = bm_l.verts.new((w, t * l_len, droop))
            grid.append((v_l, v_c, v_r))
        for r in range(rows):
            bm_l.faces.new((grid[r][0], grid[r + 1][0], grid[r + 1][1], grid[r][1]))
            bm_l.faces.new((grid[r][1], grid[r + 1][1], grid[r + 1][2], grid[r][2]))
        uv_l = bm_l.loops.layers.uv.new("UVMap")
        for f in bm_l.faces:
            for loop in f.loops:
                loop[uv_l].uv = (loop.vert.co.x * 8.0 + 0.5, loop.vert.co.y * 8.0)

        leaf = cu.create_mesh_object(f"PlantLeaf_{tag}_{li}", bm_l, col=col, mat=mats["leaf"], smooth=True)
        sol = leaf.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = 0.0018 * scale
        place_at(leaf, stem_pts[-1], (-0.28, 0.0, ang - math.pi * 0.5))


def build_firefly_jar(col, name, pos, mats, scale=1.0):
    assert_perimeter_radius(name, pos[0], pos[1])
    jar_prof = [(0.0, 0.0), (0.036 * scale, 0.0), (0.042 * scale, 0.012 * scale), (0.042 * scale, 0.075 * scale), (0.032 * scale, 0.092 * scale), (0.035 * scale, 0.104 * scale), (0.028 * scale, 0.104 * scale)]
    jar = cu.make_lathe_object(name, jar_prof, segments=28, col=col, mat=mats["glass"])
    place_at(jar, pos)

    cork_prof = [(0.0, 0.094 * scale), (0.025 * scale, 0.094 * scale), (0.029 * scale, 0.118 * scale), (0.0, 0.118 * scale)]
    cork = cu.make_lathe_object(f"{name}_Cork", cork_prof, segments=20, col=col, mat=mats["cork"])
    cork.parent = jar

    for fi, off in enumerate([(-0.012, 0.008, 0.038), (0.014, -0.006, 0.058), (0.002, 0.012, 0.072)]):
        orb = cu.make_lathe_object(f"{name}_Firefly_{fi}", [(0.0, -0.006 * scale), (0.006 * scale, 0.0), (0.0, 0.006 * scale)], segments=12, col=col, mat=mats["firefly"])
        orb.location = (off[0] * scale, off[1] * scale, off[2] * scale)
        orb.parent = jar


def build_world_conservatory():
    cu.clear_scene()
    col = cu.ensure_collection("World_Conservatory")

    mats = {
        "iron": cu.make_pbr_mat("Mat_WroughtIron", (0.14, 0.16, 0.18, 1.0), metallic=0.82, roughness=0.40),
        "glow": cu.make_pbr_mat("Mat_AmberGlow", (1.0, 0.76, 0.34, 1.0), emission=(1.0, 0.68, 0.22, 1.0), emission_strength=2.8),
        "glass": cu.make_pbr_mat("Mat_ConservatoryGlass", (0.82, 0.94, 0.92, 0.34), roughness=0.06, alpha=0.34, transmission=0.65),
        "terracotta": cu.make_pbr_mat("Mat_Terracotta", (0.64, 0.26, 0.16, 1.0), roughness=0.74),
        "stem": cu.make_pbr_mat("Mat_PlantStem", (0.14, 0.38, 0.16, 1.0), roughness=0.55),
        "leaf": cu.make_pbr_mat("Mat_MonsteraLeaf", (0.10, 0.44, 0.20, 1.0), roughness=0.36, coat=0.25, subsurface=0.14),
        "cork": cu.make_pbr_mat("Mat_JarCork", (0.56, 0.38, 0.22, 1.0), roughness=0.84),
        "firefly": cu.make_pbr_mat("Mat_FireflyOrb", (0.94, 0.98, 0.45, 1.0), emission=(0.92, 0.96, 0.36, 1.0), emission_strength=4.0),
    }

    build_nautical_lantern(col, (1.22, 0.04, RIM_Z), mats["iron"], mats["glow"], mats["glass"], tag="Conservatory", scale=1.14)
    build_terracotta_planter(col, (1.20, -0.20, RIM_Z), mats, "R", scale=1.14)
    build_firefly_jar(col, "Firefly_Jar_01", (-1.22, 0.06, RIM_Z), mats, scale=1.16)

    build_terracotta_planter(col, (-1.20, -0.18, RIM_Z), mats, "L", scale=1.14)
    build_firefly_jar(col, "Firefly_Jar_02", (1.18, 0.20, RIM_Z), mats, scale=1.08)

    blend_path = os.path.join(REPO_ROOT, "blender", "src", "world_conservatory.blend")
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    out_glb = os.path.join(REPO_ROOT, "public", "models", "world_conservatory.glb")
    cu.export_collection_glb(col, out_glb)
    return blend_path, out_glb


def build_world_diner():
    cu.clear_scene()
    col = cu.ensure_collection("World_Diner")

    mats = {
        "chrome": cu.make_pbr_mat("Mat_DinerChrome", (0.90, 0.92, 0.95, 1.0), metallic=0.96, roughness=0.14),
        "red_enamel": cu.make_pbr_mat("Mat_DinerRed", (0.78, 0.12, 0.16, 1.0), roughness=0.22, coat=0.65),
        "cream": cu.make_pbr_mat("Mat_DinerCream", (0.94, 0.88, 0.76, 1.0), roughness=0.28, coat=0.35),
        "neon": cu.make_pbr_mat("Mat_JukeboxNeon", (0.14, 0.90, 0.96, 1.0), emission=(0.12, 0.86, 0.98, 1.0), emission_strength=3.0),
        "neon_pink": cu.make_pbr_mat("Mat_JukeboxNeonPink", (0.98, 0.24, 0.58, 1.0), emission=(0.98, 0.20, 0.56, 1.0), emission_strength=2.6),
        "brass": cu.make_pbr_mat("Mat_DinerBrass", (0.88, 0.68, 0.24, 1.0), metallic=0.92, roughness=0.20),
        "walnut": cu.make_pbr_mat("Mat_BellBase", (0.20, 0.10, 0.05, 1.0), roughness=0.36, coat=0.3),
        "glass": cu.make_pbr_mat("Mat_MilkshakeGlass", (0.88, 0.95, 0.98, 0.36), roughness=0.06, alpha=0.36, transmission=0.65),
        "shake": cu.make_pbr_mat("Mat_StrawberryShake", (0.94, 0.56, 0.66, 1.0), roughness=0.32, subsurface=0.22),
        "whip": cu.make_pbr_mat("Mat_WhipCream", (0.98, 0.95, 0.90, 1.0), roughness=0.45, subsurface=0.16),
        "cherry": cu.make_pbr_mat("Mat_Cherry", (0.76, 0.06, 0.12, 1.0), roughness=0.12, coat=0.85),
    }

    jb_pos = (-1.23, 0.04, RIM_Z)
    assert_perimeter_radius("MiniJukebox", jb_pos[0], jb_pos[1])
    jb_rot_z = math.atan2(-jb_pos[1], -jb_pos[0]) - math.pi * 0.5

    bm_jb = bmesh.new()
    arch_pts = [(-0.074, 0.0), (-0.074, 0.115)]
    for i in range(15):
        a = math.pi - (math.pi * i) / 14.0
        arch_pts.append((0.074 * math.cos(a), 0.115 + 0.076 * math.sin(a)))
    arch_pts.append((0.074, 0.0))

    front = [bm_jb.verts.new((x, 0.046, z)) for (x, z) in arch_pts]
    back = [bm_jb.verts.new((x, -0.044, z)) for (x, z) in arch_pts]
    bm_jb.faces.new(front)
    bm_jb.faces.new(list(reversed(back)))
    n_ap = len(arch_pts)
    for i in range(n_ap):
        j = (i + 1) % n_ap
        bm_jb.faces.new((front[i], back[i], back[j], front[j]))
    uv_jb = bm_jb.loops.layers.uv.new("UVMap")
    for f in bm_jb.faces:
        for loop in f.loops:
            loop[uv_jb].uv = (loop.vert.co.x * 5.0 + 0.5, loop.vert.co.z * 5.0)

    jb_body = cu.create_mesh_object("JukeboxBody", bm_jb, col=col, mat=mats["red_enamel"], smooth=True)
    cu.add_bevel(jb_body, width=0.004, segments=3)
    jb_body.scale = (1.14, 1.14, 1.14)
    place_at(jb_body, jb_pos, (0.0, 0.0, jb_rot_z))

    plinth = cu.make_rounded_rect_prism("JukeboxPlinth", 0.162, 0.104, 0.016, corner_r=0.008, bevel_w=0.002, col=col, mat=mats["chrome"])
    plinth.parent = jb_body

    neon_pts = [(x * 0.96, 0.048, z * 0.96 + 0.006) for (x, z) in arch_pts]
    jb_neon = cu.make_tube_along_points("Jukebox_Neon", neon_pts, [0.0065] * len(neon_pts), segments=12, cap_ends=False, col=col, mat=mats["neon"])
    jb_neon.parent = jb_body

    inner_pts = [(x * 0.72, 0.049, z * 0.72 + 0.025) for (x, z) in arch_pts[1:-1]]
    jb_neon_pink = cu.make_tube_along_points("JukeboxNeonInner", inner_pts, [0.0045] * len(inner_pts), segments=10, cap_ends=False, col=col, mat=mats["neon_pink"])
    jb_neon_pink.parent = jb_body

    for gi in range(4):
        slat = cu.make_rounded_rect_prism(f"JukeboxGrille_{gi}", 0.086, 0.008, 0.007, corner_r=0.003, bevel_w=0.0005, col=col, mat=mats["chrome"])
        slat.location = (0.0, 0.047, 0.026 + gi * 0.015)
        slat.parent = jb_body

    dial = cu.make_lathe_object("JukeboxDial", [(0.0, -0.006), (0.026, -0.006), (0.028, 0.0), (0.026, 0.006), (0.0, 0.006)], segments=24, col=col, mat=mats["cream"])
    dial.location = (0.0, 0.047, 0.128)
    dial.rotation_euler = (math.pi * 0.5, 0.0, 0.0)
    dial.parent = jb_body

    ms = 1.14
    shake_pos = (1.22, 0.04, RIM_Z)
    assert_perimeter_radius("MilkshakeGlass", shake_pos[0], shake_pos[1])
    glass_prof = [(0.0, 0.0), (0.034 * ms, 0.0), (0.036 * ms, 0.008 * ms), (0.016 * ms, 0.018 * ms), (0.014 * ms, 0.036 * ms), (0.026 * ms, 0.068 * ms), (0.036 * ms, 0.125 * ms), (0.042 * ms, 0.168 * ms), (0.039 * ms, 0.168 * ms), (0.032 * ms, 0.120 * ms), (0.022 * ms, 0.065 * ms), (0.0, 0.042 * ms)]
    glass = cu.make_lathe_object("MilkshakeGlass", glass_prof, segments=28, col=col, mat=mats["glass"])
    place_at(glass, shake_pos)

    liq_prof = [(0.0, 0.044 * ms), (0.022 * ms, 0.065 * ms), (0.032 * ms, 0.120 * ms), (0.036 * ms, 0.152 * ms), (0.0, 0.152 * ms)]
    liq = cu.make_lathe_object("MilkshakeLiquid", liq_prof, segments=28, col=col, mat=mats["shake"])
    place_at(liq, shake_pos)

    whip_pts, whip_rads = [], []
    for wi in range(22):
        t = wi / 21.0
        a = t * 4.5 * math.pi
        rr = 0.026 * ms * (1.0 - t * 0.85)
        whip_pts.append((shake_pos[0] + rr * math.cos(a), shake_pos[1] + rr * math.sin(a), shake_pos[2] + (0.154 + t * 0.044) * ms))
        whip_rads.append(0.010 * ms * (1.0 - t * 0.55))
    cu.make_tube_along_points("MilkshakeWhipSwirl", whip_pts, whip_rads, segments=12, col=col, mat=mats["whip"])

    cherry = cu.make_lathe_object("MilkshakeCherry", [(0.0, -0.008 * ms), (0.009 * ms, -0.004 * ms), (0.010 * ms, 0.003 * ms), (0.0, 0.009 * ms)], segments=16, col=col, mat=mats["cherry"])
    place_at(cherry, (shake_pos[0], shake_pos[1], shake_pos[2] + 0.202 * ms))

    straw_pts = [
        (shake_pos[0] - 0.010 * ms, shake_pos[1], shake_pos[2] + 0.080 * ms),
        (shake_pos[0] + 0.015 * ms, shake_pos[1] + 0.010 * ms, shake_pos[2] + 0.190 * ms),
        (shake_pos[0] + 0.038 * ms, shake_pos[1] + 0.022 * ms, shake_pos[2] + 0.228 * ms),
    ]
    cu.make_tube_along_points("MilkshakeStraw", straw_pts, [0.0034 * ms] * 3, segments=12, col=col, mat=mats["red_enamel"])

    bs = 1.14
    for btag, bell_pos in [("R", (1.19, -0.20, RIM_Z)), ("L", (-1.19, -0.20, RIM_Z))]:
        assert_perimeter_radius(f"DinerCallBell_{btag}", bell_pos[0], bell_pos[1])
        bell_base = cu.make_lathe_object(f"DinerBellBase_{btag}", [(0.0, 0.0), (0.046 * bs, 0.0), (0.048 * bs, 0.009 * bs), (0.040 * bs, 0.014 * bs), (0.0, 0.014 * bs)], segments=28, col=col, mat=mats["walnut"])
        place_at(bell_base, bell_pos)
        bell_dome = cu.make_lathe_object(f"DinerBellDome_{btag}", [(0.038 * bs, 0.014 * bs), (0.036 * bs, 0.030 * bs), (0.025 * bs, 0.044 * bs), (0.010 * bs, 0.049 * bs), (0.004 * bs, 0.050 * bs), (0.004 * bs, 0.058 * bs), (0.009 * bs, 0.059 * bs), (0.0, 0.062 * bs)], segments=28, col=col, mat=mats["brass"])
        place_at(bell_dome, bell_pos)

    blend_path = os.path.join(REPO_ROOT, "blender", "src", "world_diner.blend")
    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    out_glb = os.path.join(REPO_ROOT, "public", "models", "world_diner.glb")
    cu.export_collection_glb(col, out_glb)
    return blend_path, out_glb


def main():
    run_id = cu.get_run_id(sys.argv)

    def run_job(lines):
        results = {}
        for world_id, builder in [
            ("reef", build_world_reef),
            ("catcafe", build_world_catcafe),
            ("conservatory", build_world_conservatory),
            ("diner", build_world_diner),
        ]:
            blend_p, glb_p = builder()
            sz = os.path.getsize(glb_p)
            lines.append(f"Built {world_id}: blend={blend_p}, glb={glb_p} ({sz} bytes)")
            results[world_id] = {"blend": blend_p, "glb": glb_p, "bytes": sz}
        return results

    cu.run_with_guard("worlds", REPO_ROOT, run_id, run_job)


if __name__ == "__main__":
    main()
