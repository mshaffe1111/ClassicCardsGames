"""
High-Subdivision Standards-Compliant glTF 2.0 (.glb) Sculptor for Gate 1 & Shared CAD Primitives.
Runs completely inside Standard Sandbox in <1.5s with exact Three.js Y-up coordinates:
  +X = Right, +Y = Up (Y = 0.0 is tabletop card playfield; Y = -0.74 is room floor!), +Z = Near Player, -Z = Far Rival Seat!
Exports:
  1. public/models/park_bench_table.glb   (High-contrast deep Western Red Cedar planks grounded to Y=-0.74 + refined lathed picnic props + heirloom controls)
  2. public/models/lobby_oak_table.glb    (Desktop/Landscape: 72-seg circular heirloom oak table w/ turned pedestal & chairs grounded to Y=-0.74)
  3. public/models/lobby_hearth_tray.glb  (Mobile Portrait 390x844: smooth rounded walnut & hammered-brass fireside lap tray w/ 2+3 leather wells)
"""
import json
import math
import os
import struct
import numpy as np

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"
os.makedirs(OUT_DIR, exist_ok=True)

FLOOR_Y = -0.74


def rot_xyz(verts, rx=0.0, ry=0.0, rz=0.0):
    v = np.asarray(verts, dtype=np.float32)
    if abs(rx) > 1e-6:
        c, s = math.cos(rx), math.sin(rx)
        m = np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float32)
        v = v @ m.T
    if abs(ry) > 1e-6:
        c, s = math.cos(ry), math.sin(ry)
        m = np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float32)
        v = v @ m.T
    if abs(rz) > 1e-6:
        c, s = math.cos(rz), math.sin(rz)
        m = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float32)
        v = v @ m.T
    return v


def make_rounded_ring_xz(hx, hz, corner_r, corner_segs=6):
    """Generates a clockwise-from-+Y rounded rectangle ring of (px, pz, nx_2d, nz_2d) points."""
    r = max(0.0005, min(corner_r, hx * 0.92, hz * 0.92))
    cx = max(0.0, hx - r)
    cz = max(0.0, hz - r)
    # 4 quadrants progressing in increasing angle atan2(z, x): 0 -> pi/2 -> pi -> 3pi/2 -> 2pi
    quads = [
        (cx, cz, 0.0, math.pi * 0.5),
        (-cx, cz, math.pi * 0.5, math.pi),
        (-cx, -cz, math.pi, math.pi * 1.5),
        (cx, -cz, math.pi * 1.5, math.pi * 2.0),
    ]
    pts = []
    segs = max(3, int(corner_segs))
    for qx, qz, a0, a1 in quads:
        for s in range(segs + 1):
            # Avoid duplicate seam point only at very end of closed loop
            if s == segs and a1 >= math.pi * 1.99 and len(pts) > 0:
                continue
            a = a0 + (a1 - a0) * (s / segs)
            ca, sa = math.cos(a), math.sin(a)
            pts.append((qx + ca * r, qz + sa * r, ca, sa))
    return pts


def make_lofted_ring_solid(
    ring_pts,
    sy,
    bevel=0.006,
    bevel_segs=3,
    sx_uv=1.0,
    sz_uv=1.0,
    pos=(0, 0, 0),
    rot=(0, 0, 0),
    bottom_cap=None,
):
    """Lofts a closed 2D (px, pz, nx, nz) clockwise-from-+Y ring along Y with smooth C1 cosine edge fillets."""
    hy = sy * 0.5
    b = max(0.0004, min(bevel, hy * 0.46))
    b_segs = max(1, int(bevel_segs))

    # Cull unseen -Y bottom caps on thin tabletop-resting slabs or floor-resting bases (camera is always at y >= +1.16m!)
    if bottom_cap is None:
        min_world_y = pos[1] - hy
        has_tilt = abs(rot[0]) > 0.05 or abs(rot[2]) > 0.05
        bottom_cap = has_tilt or not ((-0.006 <= min_world_y <= 0.030 and sy <= 0.036) or abs(min_world_y - FLOOR_Y) <= 0.004)

    positions = []
    normals = []
    uvs = []
    indices = []

    n_ring = len(ring_pts)
    rings = []
    inv_sx = 1.0 / max(sx_uv, 1e-5)
    inv_sz = 1.0 / max(sz_uv, 1e-5)

    # Build vertical profile levels: (y_val, inset_dist, ny_comp, n_horiz_comp)
    if not bottom_cap and sy <= 0.018:
        levels = [
            (-hy, 0.0, 0.0, 1.0),
            (hy - b, 0.0, 0.25, 0.968),
            (hy, b, 0.92, 0.39),
        ]
    else:
        eff_b_segs = 1 if (sy <= 0.042 or b_segs <= 1) else 2
        levels = []
        if bottom_cap:
            for k in range(eff_b_segs + 1):
                phi = -math.pi * 0.5 + (k / eff_b_segs) * (math.pi * 0.5)
                y_val = -hy + b * (1.0 + math.sin(phi))
                inset = b * (1.0 - math.cos(phi))
                levels.append((y_val, inset, math.sin(phi), math.cos(phi)))
        else:
            levels.append((-hy, 0.0, 0.0, 1.0))
        for k in range(1, eff_b_segs + 1):
            phi = (k / eff_b_segs) * (math.pi * 0.5)
            y_val = hy - b * (1.0 - math.sin(phi))
            inset = b * (1.0 - math.cos(phi))
            levels.append((y_val, inset, math.sin(phi), math.cos(phi)))

    for ly, inset, ny_c, nh_c in levels:
        r_idx = []
        for px, pz, nx2, nz2 in ring_pts:
            vx = px - nx2 * inset
            vz = pz - nz2 * inset
            n3 = np.array([nx2 * nh_c, ny_c, nz2 * nh_c], dtype=np.float32)
            ln = max(float(np.linalg.norm(n3)), 1e-6)
            n3 /= ln
            r_idx.append(len(positions))
            positions.append([vx, ly, vz])
            normals.append(n3.tolist())
            uvs.append([vx * inv_sx + 0.5, vz * inv_sz + 0.5])
        rings.append(r_idx)

    for li in range(len(levels) - 1):
        r0, r1 = rings[li], rings[li + 1]
        for i in range(n_ring):
            ni = (i + 1) % n_ring
            indices.extend([r0[i], r1[i], r1[ni], r0[i], r1[ni], r0[ni]])

    # Flat bottom cap (-hy) only when potentially visible
    if bottom_cap:
        bot_center = len(positions)
        positions.append([0.0, -hy, 0.0])
        normals.append([0.0, -1.0, 0.0])
        uvs.append([0.5, 0.5])
        bot_ring = []
        for px, pz, nx2, nz2 in ring_pts:
            vx, vz = px - nx2 * b, pz - nz2 * b
            bot_ring.append(len(positions))
            positions.append([vx, -hy, vz])
            normals.append([0.0, -1.0, 0.0])
            uvs.append([vx * inv_sx + 0.5, vz * inv_sz + 0.5])
        for i in range(n_ring):
            ni = (i + 1) % n_ring
            indices.extend([bot_center, bot_ring[i], bot_ring[ni]])

    # Flat top cap (+hy)
    top_center = len(positions)
    positions.append([0.0, hy, 0.0])
    normals.append([0.0, 1.0, 0.0])
    uvs.append([0.5, 0.5])
    top_ring = []
    for px, pz, nx2, nz2 in ring_pts:
        vx, vz = px - nx2 * b, pz - nz2 * b
        top_ring.append(len(positions))
        positions.append([vx, hy, vz])
        normals.append([0.0, 1.0, 0.0])
        uvs.append([vx * inv_sx + 0.5, 0.5 - vz * inv_sz])
    for i in range(n_ring):
        ni = (i + 1) % n_ring
        indices.extend([top_center, top_ring[ni], top_ring[i]])

    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_simple_box_geom(sx, sy, sz, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Lightweight crisp 24-vertex / 12-triangle solid box for small recessed struts, aprons & bronze shoes."""
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    faces = [
        (([[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]), [0.0, 1.0, 0.0]),
        (([[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]), [0.0, -1.0, 0.0]),
        (([[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]]), [0.0, 0.0, 1.0]),
        (([[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]]), [0.0, 0.0, -1.0]),
        (([[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]]), [1.0, 0.0, 0.0]),
        (([[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]]), [-1.0, 0.0, 0.0]),
    ]
    positions, normals, uvs, indices = [], [], [], []
    for verts, nrm in faces:
        base = len(positions)
        for idx_v, v in enumerate(verts):
            positions.append(v)
            normals.append(nrm)
            uvs.append([0.0 if idx_v in (0, 3) else 1.0, 0.0 if idx_v in (0, 1) else 1.0])
        indices.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_beveled_box_geom(sx, sy, sz, bevel=0.005, corner_r=None, corner_segs=5, bevel_segs=2, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Smooth rounded-corner C1-filleted 3D solid (zero crude 8-gon blocks!)."""
    hx, hz = sx * 0.5, sz * 0.5
    cr = corner_r if corner_r is not None else max(bevel * 1.45, min(hx, hz) * 0.08)
    ring = make_rounded_ring_xz(hx, hz, cr, corner_segs=corner_segs)
    return make_lofted_ring_solid(ring, sy, bevel=bevel, bevel_segs=bevel_segs, sx_uv=sx, sz_uv=sz, pos=pos, rot=rot)


def make_rounded_box_geom(sx, sy, sz, corner_r=0.032, bevel=0.008, corner_segs=None, bevel_segs=None, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Explicit smooth architectural rounded slab / cushion / tabletop solid."""
    max_span = max(sx, sz)
    if corner_segs is None:
        if sy <= 0.014 or corner_r <= 0.010:
            corner_segs = 1
        elif max_span < 0.55 or corner_r <= 0.020 or sy <= 0.024:
            corner_segs = 2
        else:
            corner_segs = 5
    if bevel_segs is None:
        bevel_segs = 2 if (max_span >= 0.70 and sy >= 0.035) else 1
    ring = make_rounded_ring_xz(sx * 0.5, sz * 0.5, corner_r, corner_segs=corner_segs)
    return make_lofted_ring_solid(ring, sy, bevel=bevel, bevel_segs=bevel_segs, sx_uv=sx, sz_uv=sz, pos=pos, rot=rot)


def make_lathe_geom(profile_ry, segs=36, pos=(0, 0, 0), rot=(0, 0, 0), cull_flat_bottom=True):
    """Lathes a list of (radius, y) points around the Y axis with smooth normals."""
    # Automatically omit unseen -Y bottom disk when a vertical prop rests flat on the tabletop or floor!
    has_tilt = abs(rot[0]) > 0.05 or abs(rot[2]) > 0.05
    if (
        cull_flat_bottom
        and not has_tilt
        and len(profile_ry) >= 4
        and profile_ry[0][0] < 1e-6
        and abs(profile_ry[0][1] - profile_ry[1][1]) < 1e-5
    ):
        base_world_y = pos[1] + profile_ry[0][1]
        if (-0.006 <= base_world_y <= 0.035) or abs(base_world_y - FLOOR_Y) <= 0.006:
            profile_ry = profile_ry[1:]

    positions = []
    normals = []
    uvs = []
    indices = []

    plen = len(profile_ry)
    p_norms = []
    for j in range(plen):
        rc, yc = profile_ry[j]
        if rc < 1e-6:
            p_norms.append((0.0, -1.0 if j == 0 else 1.0))
            continue
        r0, y0 = profile_ry[max(0, j - 1)]
        r1, y1 = profile_ry[min(plen - 1, j + 1)]
        dr, dy = r1 - r0, y1 - y0
        nr, ny = dy, -dr
        ln = max(math.hypot(nr, ny), 1e-6)
        p_norms.append((nr / ln, ny / ln))

    grid = []
    for i in range(segs + 1):
        u = i / segs
        ang = u * 2.0 * math.pi
        ca, sa = math.cos(ang), math.sin(ang)
        col = []
        for j, (r, y) in enumerate(profile_ry):
            nr, ny = p_norms[j]
            col.append(len(positions))
            positions.append([ca * r, y, sa * r])
            normals.append([ca * nr, ny, sa * nr])
            uvs.append([u, j / max(1, plen - 1)])
        grid.append(col)

    for i in range(segs):
        for j in range(plen - 1):
            a, b = grid[i][j], grid[i + 1][j]
            c, d = grid[i + 1][j + 1], grid[i][j + 1]
            indices.extend([a, d, c, a, c, b])

    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_cylinder_geom(radius, height, segs=28, bevel=0.0025, pos=(0, 0, 0), rot=(0, 0, 0)):
    hy = height * 0.5
    b = min(bevel, radius * 0.28, hy * 0.38)
    prof = [
        (0.0, -hy),
        (max(0.0004, radius - b), -hy),
        (radius, -hy + b),
        (radius, hy - b),
        (max(0.0004, radius - b), hy),
        (0.0, hy),
    ]
    return make_lathe_geom(prof, segs=max(8, int(segs)), pos=pos, rot=rot)


def make_turned_leg_geom(y_top, y_bottom, r_top=0.036, r_ankle=0.020, segs=16, pos_xz=(0.0, 0.0), tilt_xz=(0.0, 0.0)):
    """Sculpted C1-lathed furniture leg with turned collar ring & tapered shaft reaching exact y_bottom."""
    h = max(0.05, y_top - y_bottom)
    prof = [
        (0.0, 0.0),
        (r_ankle, 0.0),
        (r_ankle * 1.06, min(0.035, h * 0.08)),
        (r_top * 0.88, h * 0.76),
        (r_top * 1.08, h * 0.84),
        (r_top, h),
        (0.0, h),
    ]
    return make_lathe_geom(prof, segs=segs, pos=(pos_xz[0], y_bottom, pos_xz[1]), rot=(tilt_xz[0], 0.0, tilt_xz[1]))


def make_torus_geom(major_r, minor_r, maj_segs=36, min_segs=16, pos=(0, 0, 0), rot=(0, 0, 0)):
    positions, normals, uvs, indices = [], [], [], []
    grid = []
    for i in range(maj_segs + 1):
        u = i / maj_segs
        a = u * 2.0 * math.pi
        ca, sa = math.cos(a), math.sin(a)
        col = []
        for j in range(min_segs + 1):
            v = j / min_segs
            b = v * 2.0 * math.pi
            cb, sb = math.cos(b), math.sin(b)
            r = major_r + minor_r * cb
            col.append(len(positions))
            positions.append([ca * r, minor_r * sb, sa * r])
            normals.append([ca * cb, sb, sa * cb])
            uvs.append([u, v])
        grid.append(col)
    for i in range(maj_segs):
        for j in range(min_segs):
            p0, p1 = grid[i][j], grid[i + 1][j]
            p2, p3 = grid[i + 1][j + 1], grid[i][j + 1]
            indices.extend([p0, p3, p2, p0, p2, p1])
    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_swept_tube_geom(path_xyz, radius_x, radius_y, tube_segs=16, closed=False):
    """Sweeps a smooth elliptical cross-section (radius_x horizontal, radius_y vertical) along a 3D path."""
    pts = [np.array(p, dtype=np.float32) for p in path_xyz]
    n_pts = len(pts)
    positions, normals, uvs, indices = [], [], [], []
    up = np.array([0.0, 1.0, 0.0], dtype=np.float32)

    rings = []
    for i in range(n_pts):
        p_prev = pts[(i - 1) % n_pts] if closed else pts[max(0, i - 1)]
        p_next = pts[(i + 1) % n_pts] if closed else pts[min(n_pts - 1, i + 1)]
        tang = p_next - p_prev
        t_len = float(np.linalg.norm(tang))
        tang = tang / max(t_len, 1e-6)
        side = np.cross(up, tang)
        s_len = float(np.linalg.norm(side))
        side = side / max(s_len, 1e-6)
        binorm = np.cross(tang, side)

        col = []
        u = i / max(1, n_pts - (0 if closed else 1))
        for j in range(tube_segs + 1):
            v = j / tube_segs
            ang = v * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            offset = side * (ca * radius_x) + binorm * (sa * radius_y)
            nrm = side * (ca / max(radius_x, 1e-5)) + binorm * (sa / max(radius_y, 1e-5))
            nrm /= max(float(np.linalg.norm(nrm)), 1e-6)
            col.append(len(positions))
            positions.append((pts[i] + offset).tolist())
            normals.append(nrm.tolist())
            uvs.append([u, v])
        rings.append(col)

    seg_count = n_pts if closed else (n_pts - 1)
    for i in range(seg_count):
        r0 = rings[i]
        r1 = rings[(i + 1) % n_pts]
        for j in range(tube_segs):
            a, b = r0[j], r1[j]
            c, d = r1[j + 1], r0[j + 1]
            indices.extend([a, b, c, a, c, d])

    if not closed:
        # Smooth end caps
        for end_i, flip in ((0, True), (n_pts - 1, False)):
            c_idx = len(positions)
            p_prev = pts[max(0, end_i - 1)]
            p_next = pts[min(n_pts - 1, end_i + 1)]
            tang = (p_next - p_prev)
            tang /= max(float(np.linalg.norm(tang)), 1e-6)
            cap_n = (-tang if flip else tang).tolist()
            positions.append(pts[end_i].tolist())
            normals.append(cap_n)
            uvs.append([0.5, 0.5])
            ring = rings[end_i]
            for j in range(tube_segs):
                if flip:
                    indices.extend([c_idx, ring[j + 1], ring[j]])
                else:
                    indices.extend([c_idx, ring[j], ring[j + 1]])

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def make_uv_quad_geom(w, d, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Upward-facing (+Y) quad with exact Three.js CanvasTexture UVs (top-left=(0,0) in glTF V-down convention)."""
    hw, hd = w * 0.5, d * 0.5
    positions = np.array([
        [-hw, 0.0, -hd],
        [ hw, 0.0, -hd],
        [ hw, 0.0,  hd],
        [-hw, 0.0,  hd],
    ], dtype=np.float32)
    normals = np.array([
        [0.0, 1.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 1.0, 0.0],
    ], dtype=np.float32)
    uvs = np.array([
        [0.0, 0.0],
        [1.0, 0.0],
        [1.0, 1.0],
        [0.0, 1.0],
    ], dtype=np.float32)
    indices = np.array([0, 3, 2, 0, 2, 1], dtype=np.uint32)
    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, uvs, indices


def srgb_to_linear_channel(c: float) -> float:
    c = max(0.0, min(1.0, float(c)))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def srgb_to_linear_rgba(rgba):
    return (
        srgb_to_linear_channel(rgba[0]),
        srgb_to_linear_channel(rgba[1]),
        srgb_to_linear_channel(rgba[2]),
        float(rgba[3]) if len(rgba) > 3 else 1.0,
    )


def compute_triplanar_uvs(positions: np.ndarray, normals: np.ndarray, scale: float = 0.92) -> np.ndarray:
    """Computes clean world-scale triplanar UVs centered in [-0.95..+0.95] for lossless INT16 quantization."""
    abs_n = np.abs(normals)
    uv = np.zeros((len(positions), 2), dtype=np.float32)
    top_mask = (abs_n[:, 1] >= abs_n[:, 0]) & (abs_n[:, 1] >= abs_n[:, 2])
    side_x = (~top_mask) & (abs_n[:, 0] >= abs_n[:, 2])
    side_z = (~top_mask) & (~side_x)

    uv[top_mask, 0] = positions[top_mask, 0] * scale
    uv[top_mask, 1] = positions[top_mask, 2] * scale

    uv[side_x, 0] = positions[side_x, 2] * scale
    uv[side_x, 1] = positions[side_x, 1] * scale

    uv[side_z, 0] = positions[side_z, 0] * scale
    uv[side_z, 1] = positions[side_z, 1] * scale
    return np.clip(uv, -0.995, 0.995)


def make_uv_quad_subrect_geom(w, d, u0, v0, u1, v1, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Flat upward-facing decal quad mapped to [u0..u1, v0..v1] sub-rect of a shared atlas (glTF top-left v=0)."""
    hx, hz = w * 0.5, d * 0.5
    p = np.array([[-hx, 0.0, -hz], [hx, 0.0, -hz], [hx, 0.0, hz], [-hx, 0.0, hz]], dtype=np.float32)
    n = np.array([[0.0, 1.0, 0.0]] * 4, dtype=np.float32)
    u = np.array([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], dtype=np.float32)
    idx = np.array([0, 2, 1, 0, 3, 2], dtype=np.uint32)
    return rot_xyz(p, *rot) + np.array(pos, dtype=np.float32), rot_xyz(n, *rot), u, idx


class GlbSceneBuilder:
    def __init__(self):
        # 7 distinct PBR material channels decorated at runtime by SurfacePbrLibrary
        self.materials = [
            {
                "name": "MasterWoodPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.72, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterMetallicPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.26, "metallicFactor": 0.90},
                "doubleSided": False,
            },
            {
                "name": "MasterPlayfieldPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.82, "metallicFactor": 0.01},
                "doubleSided": False,
            },
            {
                "name": "MasterFabricLeatherPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.80, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterSmoothPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.34, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterStonePBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.62, "metallicFactor": 0.03},
                "doubleSided": False,
            },
            {
                "name": "MasterGlassPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [0.90, 0.96, 0.99, 0.34], "roughnessFactor": 0.05, "metallicFactor": 0.14},
                "alphaMode": "BLEND",
                "doubleSided": True,
            },
        ]
        self.mat_styles = {}
        self.nodes = []
        self.anchors = []

    def add_anchor(self, node_name, origin=(0.0, 0.0, 0.0)):
        self.anchors.append({
            "name": node_name,
            "origin": [float(origin[0]), float(origin[1]), float(origin[2])],
        })

    def mat(self, name, rgba, roughness=0.6, metallic=0.0, force_channel=None):
        is_decal = name.endswith("Mat") or "Mat_" in name
        if is_decal:
            c4 = (float(rgba[0]), float(rgba[1]), float(rgba[2]), float(rgba[3]) if len(rgba) > 3 else 1.0)
            g_idx = len(self.materials)
            self.materials.append({
                "name": name,
                "pbrMetallicRoughness": {
                    "baseColorFactor": list(c4),
                    "roughnessFactor": float(roughness),
                    "metallicFactor": float(metallic),
                },
                "doubleSided": False,
            })
            lid = len(self.mat_styles) + 1000
            self.mat_styles[lid] = (g_idx, (1.0, 1.0, 1.0, 1.0), True)
            return lid

        lin_c4 = srgb_to_linear_rgba(rgba)
        if force_channel is not None:
            g_idx = int(force_channel)
        else:
            low = name.lower()
            if any(k in low for k in ("glass", "crystal", "loupecrystal")):
                g_idx = 6
                lin_c4 = (lin_c4[0], lin_c4[1], lin_c4[2], 0.36)
            elif metallic >= 0.5:
                g_idx = 1
            elif any(k in low for k in ("limestone", "marble", "travertine", "stoneware_rim")):
                g_idx = 5
            elif any(k in low for k in (
                "stoneware", "china", "porcelain", "paper", "cardstock", "beeswax", "enamel",
                "wax", "chamois", "ivory", "coffee", "amber", "whiskey", "ebony", "pencil", "fountainpen",
                "navygildedtuck", "silk"
            )):
                g_idx = 4
            elif any(k in low for k in ("linen", "slate", "mahogany", "tobacco", "baize", "leatherwell", "cedarplank", "heiroak", "heirloomoak")):
                g_idx = 2
            elif any(k in low for k in ("leather", "armchair", "velvet", "tartan", "canvas", "cardigan", "chesterfield", "jute", "oxblood", "cognac", "cork")):
                g_idx = 3
            else:
                g_idx = 0

        lid = len(self.mat_styles) + 1
        self.mat_styles[lid] = (g_idx, lin_c4, False)
        return lid

    def add_part(self, node_name, mat_idx, geom, node_origin=(0.0, 0.0, 0.0)):
        g_idx, col, is_decal = self.mat_styles[mat_idx]
        p, n, u, idx = geom
        if not is_decal:
            orig_arr = np.array(node_origin, dtype=np.float32)
            p_uv = p - orig_arr if (abs(node_origin[0]) > 1e-5 or abs(node_origin[2]) > 1e-5) else p
            u = compute_triplanar_uvs(p_uv, n, scale=0.88 if g_idx in (0, 2) else 0.96)
            ny = n[:, 1]
            py = p[:, 1]
            # Smooth grounding vertex Ambient Occlusion: under-table apron, leg-to-floor contact & beveled edges
            ao = np.ones(len(p), dtype=np.float32)
            ao *= np.where(ny < -0.15, 0.68, np.where(ny < 0.25, 0.88, 1.0))
            ao *= np.where(py < -0.06, np.clip(0.88 + py * 0.20, 0.56, 0.88), 1.0)
            # Extra contact darkening right where table/chair feet touch Y = -0.74m floor!
            floor_prox = np.clip((py - FLOOR_Y) / 0.09, 0.0, 1.0)
            ao *= (0.72 + 0.28 * floor_prox)
            if abs(node_origin[0]) <= 1e-5 and abs(node_origin[2]) <= 1e-5:
                radial = np.hypot(p[:, 0] * 0.75, p[:, 2])
                ao *= np.clip(1.02 - 0.09 * np.clip(radial - 0.48, 0.0, 1.2), 0.86, 1.02)
            base_rgb = np.array(col[:3], dtype=np.float32)[None, :] * ao[:, None]
            alpha_col = np.full((len(p), 1), col[3], dtype=np.float32)
            c_arr = np.hstack([np.clip(base_rgb, 0.0, 1.0), alpha_col])
        else:
            c_arr = np.tile(np.array(col, dtype=np.float32), (len(p), 1))

        colored_geom = (p, n, u, c_arr, idx)
        for nd in self.nodes:
            if nd["name"] == node_name:
                nd["prims"].setdefault(g_idx, []).append(colored_geom)
                return
        self.nodes.append({
            "name": node_name,
            "origin": [float(node_origin[0]), float(node_origin[1]), float(node_origin[2])],
            "prims": {g_idx: [colored_geom]},
        })

    def save_glb(self, out_path):
        v_stream = bytearray()
        i_stream = bytearray()
        accessors = []
        gltf_meshes = []
        gltf_nodes = []
        mesh_dedup_cache = {}

        interleaved_dtype = np.dtype([
            ("px", "<i2"), ("py", "<i2"), ("pz", "<i2"), ("ppad", "<i2"),
            ("nx", "i1"), ("ny", "i1"), ("nz", "i1"), ("npad", "i1"),
            ("u", "<i2"), ("v", "<i2"),
            ("cr", "u1"), ("cg", "u1"), ("cb", "u1"), ("ca", "u1"),
        ])

        for node in self.nodes:
            primitives = []
            ox, oy, oz = node["origin"]
            origin_vec = np.array([ox, oy, oz], dtype=np.float32)

            node_max_abs = 0.0
            for geom_list in node["prims"].values():
                for p, _, _, _, _ in geom_list:
                    m_abs = float(np.max(np.abs(p - origin_vec)))
                    if m_abs > node_max_abs:
                        node_max_abs = m_abs
            node_scale = 1.0 if node_max_abs <= 0.995 else round(math.ceil(node_max_abs * 1.015 * 50.0) / 50.0, 4)
            inv_node_scale = 1.0 / node_scale

            for g_mat_idx, geom_list in node["prims"].items():
                pos_list, nrm_list, uv_list, col_list, idx_list = [], [], [], [], []
                v_offset = 0
                for p, n, u, c, idx in geom_list:
                    pos_list.append((p - origin_vec) * inv_node_scale)
                    nrm_list.append(n)
                    uv_list.append(np.clip(u, -1.0, 1.0))
                    col_list.append(c)
                    idx_list.append(idx + v_offset)
                    v_offset += len(p)

                P = np.vstack(pos_list).astype(np.float32)
                N = np.vstack(nrm_list).astype(np.float32)
                U = np.vstack(uv_list).astype(np.float32)
                C_u8 = np.clip(np.round(np.vstack(col_list) * 255.0), 0, 255).astype(np.uint8)
                I = np.concatenate(idx_list).astype(np.uint32)

                P_i16 = np.clip(np.round(P * 32767.0), -32767, 32767).astype(np.int16)
                N_norm = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
                N_i8 = np.clip(np.round(N_norm * 127.0), -127, 127).astype(np.int8)
                U_i16 = np.clip(np.round(U * 32767.0), -32767, 32767).astype(np.int16)

                packed = np.empty(len(P), dtype=interleaved_dtype)
                packed["px"], packed["py"], packed["pz"], packed["ppad"] = P_i16[:, 0], P_i16[:, 1], P_i16[:, 2], 0
                packed["nx"], packed["ny"], packed["nz"], packed["npad"] = N_i8[:, 0], N_i8[:, 1], N_i8[:, 2], 0
                packed["u"], packed["v"] = U_i16[:, 0], U_i16[:, 1]
                packed["cr"], packed["cg"], packed["cb"], packed["ca"] = C_u8[:, 0], C_u8[:, 1], C_u8[:, 2], C_u8[:, 3]

                uniq_verts, inv_idx = np.unique(packed, return_inverse=True)
                I_tris = inv_idx[I].astype(np.uint32).reshape(-1, 3)
                non_degen = (I_tris[:, 0] != I_tris[:, 1]) & (I_tris[:, 1] != I_tris[:, 2]) & (I_tris[:, 0] != I_tris[:, 2])
                I = I_tris[non_degen].ravel()

                v_count = int(len(uniq_verts))
                v_base = len(v_stream)
                v_stream.extend(uniq_verts.tobytes())

                p_min = [int(uniq_verts["px"].min()), int(uniq_verts["py"].min()), int(uniq_verts["pz"].min())]
                p_max = [int(uniq_verts["px"].max()), int(uniq_verts["py"].max()), int(uniq_verts["pz"].max())]

                acc_p = len(accessors)
                accessors.append({
                    "bufferView": 0,
                    "byteOffset": v_base,
                    "componentType": 5122,
                    "normalized": True,
                    "count": v_count,
                    "type": "VEC3",
                    "min": p_min,
                    "max": p_max,
                })
                acc_n = len(accessors)
                accessors.append({
                    "bufferView": 0,
                    "byteOffset": v_base + 8,
                    "componentType": 5120,
                    "normalized": True,
                    "count": v_count,
                    "type": "VEC3",
                })
                acc_u = len(accessors)
                accessors.append({
                    "bufferView": 0,
                    "byteOffset": v_base + 12,
                    "componentType": 5122,
                    "normalized": True,
                    "count": v_count,
                    "type": "VEC2",
                })
                acc_c = len(accessors)
                accessors.append({
                    "bufferView": 0,
                    "byteOffset": v_base + 16,
                    "componentType": 5121,
                    "normalized": True,
                    "count": v_count,
                    "type": "VEC4",
                })

                while len(i_stream) % 4 != 0:
                    i_stream.append(0)
                i_base = len(i_stream)
                if v_count <= 65535:
                    I_u16 = I.astype(np.uint16)
                    i_stream.extend(I_u16.tobytes())
                    acc_i = len(accessors)
                    accessors.append({
                        "bufferView": 1,
                        "byteOffset": i_base,
                        "componentType": 5123,
                        "count": int(len(I_u16)),
                        "type": "SCALAR",
                    })
                else:
                    i_stream.extend(I.tobytes())
                    acc_i = len(accessors)
                    accessors.append({
                        "bufferView": 1,
                        "byteOffset": i_base,
                        "componentType": 5125,
                        "count": int(len(I)),
                        "type": "SCALAR",
                    })

                primitives.append({
                    "attributes": {"POSITION": acc_p, "NORMAL": acc_n, "TEXCOORD_0": acc_u, "COLOR_0": acc_c},
                    "indices": acc_i,
                    "material": g_mat_idx,
                })

            # Deduplicate byte-identical glTF meshes across nodes (e.g. identical chairs / card stacks)
            prim_sig = []
            for p_entry in primitives:
                ap = accessors[p_entry["attributes"]["POSITION"]]
                ai = accessors[p_entry["indices"]]
                v_slice = bytes(v_stream[ap["byteOffset"]: ap["byteOffset"] + ap["count"] * 20])
                i_bsize = 2 if ai["componentType"] == 5123 else 4
                i_slice = bytes(i_stream[ai["byteOffset"]: ai["byteOffset"] + ai["count"] * i_bsize])
                prim_sig.append((p_entry["material"], v_slice, i_slice))
            sig_key = tuple(prim_sig)

            if sig_key in mesh_dedup_cache:
                # Rewind newly appended stream slices & accessors and reuse existing mesh!
                mesh_idx, saved_v_len, saved_i_len, saved_acc_len = mesh_dedup_cache[sig_key]
                # Wait: only rewind if this node appended at the tail (always true!)
                first_ap = accessors[primitives[0]["attributes"]["POSITION"]]
                first_ai = accessors[primitives[0]["indices"]]
                del v_stream[first_ap["byteOffset"]:]
                del i_stream[first_ai["byteOffset"]:]
                del accessors[primitives[0]["attributes"]["POSITION"]:]
            else:
                mesh_idx = len(gltf_meshes)
                gltf_meshes.append({"name": f"{node['name']}_Mesh", "primitives": primitives})
                mesh_dedup_cache[sig_key] = (mesh_idx, len(v_stream), len(i_stream), len(accessors))

            nd = {"name": node["name"], "mesh": mesh_idx}
            if abs(ox) > 1e-6 or abs(oy) > 1e-6 or abs(oz) > 1e-6:
                nd["translation"] = [ox, oy, oz]
            if abs(node_scale - 1.0) > 1e-6:
                nd["scale"] = [node_scale, node_scale, node_scale]
            gltf_nodes.append(nd)

        for anc in self.anchors:
            ax, ay, az = anc["origin"]
            nd = {"name": anc["name"]}
            if abs(ax) > 1e-6 or abs(ay) > 1e-6 or abs(az) > 1e-6:
                nd["translation"] = [ax, ay, az]
            gltf_nodes.append(nd)

        while len(v_stream) % 4 != 0:
            v_stream.append(0)
        i_bv_offset = len(v_stream)
        i_bv_len = len(i_stream)
        bin_chunks = bytearray(v_stream)
        bin_chunks.extend(i_stream)
        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)

        buffer_views = [
            {"buffer": 0, "byteOffset": 0, "byteLength": i_bv_offset, "byteStride": 20, "target": 34962},
            {"buffer": 0, "byteOffset": i_bv_offset, "byteLength": i_bv_len, "target": 34963},
        ]

        gltf = {
            "asset": {"version": "2.0", "generator": "TheClassics-Wave1-GroundedSculptor"},
            "extensionsUsed": ["KHR_mesh_quantization"],
            "extensionsRequired": ["KHR_mesh_quantization"],
            "scene": 0,
            "scenes": [{"name": "Scene", "nodes": list(range(len(gltf_nodes)))}],
            "nodes": gltf_nodes,
            "meshes": gltf_meshes,
            "materials": self.materials,
            "accessors": accessors,
            "bufferViews": buffer_views,
            "buffers": [{"byteLength": len(bin_chunks)}],
        }
        json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
        while len(json_bytes) % 4 != 0:
            json_bytes += b" "

        total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_chunks)
        tmp_path = out_path + ".tmp"
        with open(tmp_path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total_len))
            f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
            f.write(json_bytes)
            f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
            f.write(bin_chunks)
        os.replace(tmp_path, out_path)

        prim_total = sum(len(m["primitives"]) for m in gltf_meshes)
        print(f"Exported {os.path.basename(out_path)}: {os.path.getsize(out_path)/1024:.1f} KB, {len(gltf_nodes)} nodes, {prim_total} draw primitives")


def make_ring_strip_geom(r_mid, width=0.0055, y_bot=0.0002, y_top=0.0014, segs=48, angle_offset=0.0):
    """Builds a closed flat inlaid ring strip with exact thickness and elevation."""
    r_in = max(0.01, r_mid - width * 0.5)
    r_out = r_mid + width * 0.5
    positions = []
    normals = []
    uvs = []
    indices = []
    for i in range(segs + 1):
        u = i / segs
        a = u * math.tau + angle_offset
        ca, sa = math.cos(a), math.sin(a)
        # 0: inner bottom, 1: inner top, 2: outer top, 3: outer bottom
        positions.append([ca * r_in, y_bot, sa * r_in])
        normals.append([-ca, 0.2, -sa])
        uvs.append([u, 0.0])

        positions.append([ca * r_in, y_top, sa * r_in])
        normals.append([0.0, 1.0, 0.0])
        uvs.append([u, 0.33])

        positions.append([ca * r_out, y_top, sa * r_out])
        normals.append([0.0, 1.0, 0.0])
        uvs.append([u, 0.66])

        positions.append([ca * r_out, y_bot, sa * r_out])
        normals.append([ca, 0.2, sa])
        uvs.append([u, 1.0])

    for i in range(segs):
        b0 = i * 4
        b1 = (i + 1) * 4
        # Inner wall (0-1)
        indices.extend([b0 + 0, b0 + 1, b1 + 1, b0 + 0, b1 + 1, b1 + 0])
        # Top surface (1-2)
        indices.extend([b0 + 1, b0 + 2, b1 + 2, b0 + 1, b1 + 2, b1 + 1])
        # Outer wall (2-3)
        indices.extend([b0 + 2, b0 + 3, b1 + 3, b0 + 2, b1 + 3, b1 + 2])

    return (
        np.array(positions, dtype=np.float32),
        np.array(normals, dtype=np.float32),
        np.array(uvs, dtype=np.float32),
        np.array(indices, dtype=np.uint32),
    )


def add_rectangular_inlay_dividers(b: GlbSceneBuilder, mat_idx, half_w=0.372, half_d=0.292):
    """Adds merged physical inlaid divider strips separating Center Well (±0.175 x ±0.120) and 4 Bays."""
    t = 0.0055
    sy = 0.0012
    yc = 0.0008  # y in [0.0002, 0.0014]
    bevel = 0.00025

    # Center Play Well enclosure (x = ±0.1875, z = ±0.1325)
    for sz in (-0.1325, 0.1325):
        b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(0.3805, sy, t, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(0.0, yc, sz)))
    for sx in (-0.1875, 0.1875):
        b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(t, sy, 0.2705, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(sx, yc, 0.0)))

    # North & South Bay side walls (x = ±0.1975, z in ±[0.135 .. half_d])
    ns_len = max(0.04, half_d - 0.135)
    ns_cz = 0.135 + ns_len * 0.5
    for sx in (-0.1975, 0.1975):
        for sign_z in (-1.0, 1.0):
            b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(t, sy, ns_len, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(sx, yc, sign_z * ns_cz)))
    for sign_z in (-1.0, 1.0):
        b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(0.4005, sy, t, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(0.0, yc, sign_z * half_d)))

    # West & East Bay side walls (z = ±0.1975, x in ±[0.190 .. half_w])
    we_len = max(0.04, half_w - 0.190)
    we_cx = 0.190 + we_len * 0.5
    for sz in (-0.1975, 0.1975):
        for sign_x in (-1.0, 1.0):
            b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(we_len, sy, t, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(sign_x * we_cx, yc, sz)))
    for sign_x in (-1.0, 1.0):
        b.add_part("inlay_dividers", mat_idx, make_rounded_box_geom(t, sy, 0.4005, corner_r=0.0015, bevel=bevel, corner_segs=1, bevel_segs=1, pos=(sign_x * half_w, yc, 0.0)))


def add_circular_inlay_dividers(b: GlbSceneBuilder, mat_idx, inner_r=0.205, outer_r=0.392, segs=48):
    """Adds merged circular inlaid ring + 4 diagonal ribs separating Center Well and 4 Bays."""
    t = 0.0055
    sy = 0.0012
    yc = 0.0008
    b.add_part("inlay_dividers", mat_idx, make_ring_strip_geom(inner_r, width=t, y_bot=0.0002, y_top=0.0014, segs=segs))
    rib_len = max(0.04, outer_r - inner_r)
    rib_mid = inner_r + rib_len * 0.5
    for k in range(4):
        ang = (k + 0.5) * (math.pi * 0.5)
        rx = math.cos(ang) * rib_mid
        rz = math.sin(ang) * rib_mid
        b.add_part(
            "inlay_dividers",
            mat_idx,
            make_rounded_box_geom(rib_len, sy, t, corner_r=0.0015, bevel=0.00025, corner_segs=1, bevel_segs=1, pos=(rx, yc, rz), rot=(0, -ang, 0)),
        )


def add_octagonal_inlay_dividers(b: GlbSceneBuilder, mat_idx, inner_r=0.210, outer_r=0.365):
    """Adds merged octagonal inlaid ring + 4 diagonal ribs separating Center Well and 4 Bays."""
    t = 0.0055
    sy = 0.0012
    yc = 0.0008
    b.add_part("inlay_dividers", mat_idx, make_ring_strip_geom(inner_r, width=t, y_bot=0.0002, y_top=0.0014, segs=8, angle_offset=math.pi / 8.0))
    inner_apothem = inner_r * math.cos(math.pi / 8.0)
    rib_len = max(0.04, outer_r - inner_apothem)
    rib_mid = inner_apothem + rib_len * 0.5
    for k in range(4):
        ang = (k + 0.5) * (math.pi * 0.5)
        rx = math.cos(ang) * rib_mid
        rz = math.sin(ang) * rib_mid
        b.add_part(
            "inlay_dividers",
            mat_idx,
            make_rounded_box_geom(rib_len, sy, t, corner_r=0.0015, bevel=0.00025, corner_segs=1, bevel_segs=1, pos=(rx, yc, rz), rot=(0, -ang, 0)),
        )


def add_heirloom_diegetic_controls(
    b: GlbSceneBuilder,
    pad_cover_mat,
    paper_mat,
    brass_mat,
    accent_mat,
    pencil_mat,
    chamois_mat,
    glass_mat,
    pad_pos=(-0.35, 0.25),
    eraser_pos=(-0.36, 0.16),
    loupe_pos=(0.36, 0.24),
    coin_pos=(0.36, -0.24),
    pebble_pos=(-0.18, -0.12),
    static_table_node=None,
):
    """
    Mounts the 5 interactive diegetic tabletop tools scaled 0.78x to fit cleanly inside the shrunk rim & clear of bays/dividers:
      1. DiegeticScorepadBody + DiegeticScorepadPage
      2. DiegeticEraser + DiegeticEraserTop
      3. DiegeticLoupe + DiegeticLoupeTop
      4. DiegeticPondPebble + DiegeticPondPebbleTop
      5. DiegeticHookCoin + DiegeticHookCoinTop
    """
    s = 0.78
    px, pz = pad_pos
    ex, ez = eraser_pos
    lx, lz = loupe_pos
    cx, cz = coin_pos
    bx, bz = pebble_pos

    if static_table_node is None:
        static_table_node = next((nd["name"] for nd in b.nodes if "Static" in nd["name"]), "StaticTableRoot")

    # A. Leather-Bound Parlor Scorepad Folio + Brass Header Clip + Turned Parlor Pencil
    b.add_part(
        "DiegeticScorepadBody",
        pad_cover_mat,
        make_rounded_box_geom(0.224 * s, 0.011 * s, 0.284 * s, corner_r=0.014 * s, bevel=0.003 * s, corner_segs=2, pos=(px, 0.0055 * s, pz), rot=(0, -0.09, 0)),
        node_origin=(px, 0.0, pz),
    )
    b.add_part(
        "DiegeticScorepadBody",
        paper_mat,
        make_rounded_box_geom(0.210 * s, 0.008 * s, 0.266 * s, corner_r=0.008 * s, bevel=0.002 * s, corner_segs=1, pos=(px, 0.0135 * s, pz), rot=(0, -0.09, 0)),
        node_origin=(px, 0.0, pz),
    )
    b.add_part(
        "DiegeticScorepadBody",
        brass_mat,
        make_rounded_box_geom(0.092 * s, 0.007 * s, 0.020 * s, corner_r=0.005 * s, bevel=0.002 * s, corner_segs=1, pos=(px - 0.011 * s, 0.0195 * s, pz - 0.124 * s), rot=(0, -0.09, 0)),
        node_origin=(px, 0.0, pz),
    )
    pencil_prof = [
        (0.0, -0.088 * s),
        (0.0014 * s, -0.082 * s),
        (0.0046 * s, -0.068 * s),
        (0.0046 * s, 0.072 * s),
        (0.0051 * s, 0.074 * s),
        (0.0051 * s, 0.086 * s),
        (0.0, 0.086 * s),
    ]
    b.add_part(
        "DiegeticScorepadBody",
        pencil_mat,
        make_lathe_geom(pencil_prof, segs=8, pos=(px + 0.096 * s, 0.0215 * s, pz + 0.008 * s), rot=(math.pi * 0.5, -0.28, 0)),
        node_origin=(px, 0.0, pz),
    )
    b.add_part(
        "DiegeticScorepadBody",
        brass_mat,
        make_cylinder_geom(0.0053 * s, 0.015 * s, segs=8, pos=(px + 0.118 * s, 0.0215 * s, pz - 0.066 * s), rot=(math.pi * 0.5, -0.28, 0)),
        node_origin=(px, 0.0, pz),
    )

    # B. Heirloom Brass-Sleeved Ivory Chamois Undo Blotter
    b.add_part(
        "DiegeticEraser",
        chamois_mat,
        make_rounded_box_geom(0.068 * s, 0.013 * s, 0.038 * s, corner_r=0.010 * s, bevel=0.003 * s, corner_segs=2, pos=(ex, 0.0065 * s, ez), rot=(0, 0.14, 0)),
        node_origin=(ex, 0.0065 * s, ez),
    )
    b.add_part(
        "DiegeticEraser",
        brass_mat,
        make_rounded_box_geom(0.052 * s, 0.0148 * s, 0.040 * s, corner_r=0.008 * s, bevel=0.0025 * s, corner_segs=2, pos=(ex, 0.0074 * s, ez), rot=(0, 0.14, 0)),
        node_origin=(ex, 0.0065 * s, ez),
    )

    # C. Lathed Stepped Antique-Brass Optical Magnifying Loupe
    loupe_bezel_prof = [
        (0.027 * s, 0.001 * s),
        (0.037 * s, 0.001 * s),
        (0.0385 * s, 0.005 * s),
        (0.0385 * s, 0.011 * s),
        (0.0355 * s, 0.0145 * s),
        (0.029 * s, 0.0145 * s),
        (0.027 * s, 0.011 * s),
        (0.027 * s, 0.001 * s),
    ]
    lens_dome_prof = [
        (0.0, 0.004 * s),
        (0.018 * s, 0.004 * s),
        (0.0285 * s, 0.007 * s),
        (0.0285 * s, 0.0115 * s),
        (0.018 * s, 0.0155 * s),
        (0.0, 0.0172 * s),
    ]
    handle_prof = [
        (0.0, 0.0),
        (0.0045 * s, 0.0),
        (0.0062 * s, 0.010 * s),
        (0.0052 * s, 0.022 * s),
        (0.0074 * s, 0.048 * s),
        (0.0068 * s, 0.064 * s),
        (0.0040 * s, 0.070 * s),
        (0.0, 0.072 * s),
    ]
    b.add_part("DiegeticLoupe", brass_mat, make_lathe_geom(loupe_bezel_prof, segs=14, pos=(lx, 0.0, lz)), node_origin=(lx, 0.007 * s, lz))
    b.add_part("DiegeticLoupe", glass_mat, make_lathe_geom(lens_dome_prof, segs=12, pos=(lx, 0.0, lz)), node_origin=(lx, 0.007 * s, lz))
    b.add_part(
        "DiegeticLoupe",
        brass_mat,
        make_cylinder_geom(0.0056 * s, 0.014 * s, segs=8, pos=(lx - 0.028 * s, 0.008 * s, lz + 0.028 * s), rot=(math.pi * 0.5, -0.78, 0)),
        node_origin=(lx, 0.007 * s, lz),
    )
    b.add_part(
        "DiegeticLoupe",
        pad_cover_mat,
        make_lathe_geom(handle_prof, segs=8, pos=(lx - 0.031 * s, 0.008 * s, lz + 0.031 * s), rot=(math.pi * 0.5, -0.78, 0)),
        node_origin=(lx, 0.007 * s, lz),
    )
    b.add_part("DiegeticLoupe", brass_mat, make_rounded_box_geom(0.054 * s, 0.0042 * s, 0.024 * s, corner_r=0.005 * s, bevel=0.001 * s, corner_segs=1, pos=(lx, 0.0021 * s, lz + 0.048 * s)), node_origin=(lx, 0.007 * s, lz))

    # Separate named UV plates sharing the 512x768 ScorepadToolsAtlas subrects
    v_split = 640.0 / 768.0
    p_page = b.mat("ScorepadLivePageMat", (1.0, 1.0, 1.0), roughness=0.72)
    b.add_part(
        "DiegeticScorepadPage",
        p_page,
        make_uv_quad_subrect_geom(0.204 * s, 0.250 * s, 0.0, 0.0, 1.0, v_split, pos=(px, 0.0185 * s, pz + 0.004 * s), rot=(0, -0.09, 0)),
        node_origin=(px, 0.0185 * s, pz + 0.004 * s),
    )
    b.add_part(
        "DiegeticEraserTop",
        p_page,
        make_uv_quad_subrect_geom(0.048 * s, 0.032 * s, 0.0, v_split, 0.5, 1.0, pos=(ex, 0.0156 * s, ez), rot=(0, 0.14, 0)),
        node_origin=(ex, 0.0156 * s, ez),
    )
    b.add_part(
        "DiegeticLoupeTop",
        p_page,
        make_uv_quad_subrect_geom(0.048 * s, 0.020 * s, 0.5, v_split, 1.0, 1.0, pos=(lx, 0.0048 * s, lz + 0.048 * s)),
        node_origin=(lx, 0.0048 * s, lz + 0.048 * s),
    )

    # D. Turned-Wood & Brass Pond / Stock Counter Medallion (1 body draw + 1 live top draw when visible)
    peb_prof = [
        (0.0, 0.0),
        (0.041 * s, 0.0),
        (0.044 * s, 0.005 * s),
        (0.042 * s, 0.014 * s),
        (0.036 * s, 0.0175 * s),
        (0.0, 0.0175 * s),
    ]
    peb_mat = b.mat("PondPebbleLiveMat", (1.0, 1.0, 1.0), roughness=0.42)
    b.add_part("DiegeticPondPebble", pad_cover_mat, make_lathe_geom(peb_prof, segs=14, pos=(bx, 0.0, bz)), node_origin=(bx, 0.008 * s, bz))
    b.add_part("DiegeticPondPebbleTop", peb_mat, make_uv_quad_geom(0.062 * s, 0.062 * s, pos=(bx, 0.0186 * s, bz)), node_origin=(bx, 0.0186 * s, bz))

    # E. Heavy Stepped Antique-Brass Challenge / Action Medallion (1 body draw + 1 live top draw when visible)
    coin_prof = [
        (0.0, 0.0),
        (0.055 * s, 0.0),
        (0.058 * s, 0.004 * s),
        (0.058 * s, 0.011 * s),
        (0.053 * s, 0.015 * s),
        (0.0, 0.015 * s),
    ]
    hk_mat = b.mat("HookCoinLiveMat", (1.0, 1.0, 1.0), roughness=0.32, metallic=0.40)
    b.add_part("DiegeticHookCoin", brass_mat, make_lathe_geom(coin_prof, segs=16, pos=(cx, 0.0, cz)), node_origin=(cx, 0.0075 * s, cz))
    b.add_part("DiegeticHookCoinTop", hk_mat, make_uv_quad_geom(0.084 * s, 0.084 * s, pos=(cx, 0.0162 * s, cz)), node_origin=(cx, 0.0162 * s, cz))


# =============================================================================
# 1. WORLD 1: SUNLIT PARK BENCH (park_bench_table.glb)
# Deep oil-rubbed Western Red Cedar planks (0.92m x 0.74m, modular 6-max leaf to 1.16m x 0.76m)
# Zero casino brass betting boxes; strictly 2 static table material primitives (MasterPlayfieldPBR + MasterWoodPBR)
# =============================================================================
def _add_park_cedar_chair(b: GlbSceneBuilder, node_name, sx, sz, ry, chair_slat, timber, bronze_shoe=None, timber_shade=None, node_origin=None, leg_segs=10):
    """Heavy, dead-plumb European slatted cedar park garden chair grounded solidly to FLOOR_Y = -0.74m (zero tilting toothpicks!)."""
    orig = node_origin if node_origin is not None else (sx, 0.0, sz)
    ca, sa = math.cos(ry), math.sin(ry)
    shoe_mat = bronze_shoe if bronze_shoe is not None else timber
    under_mat = timber_shade if timber_shade is not None else timber

    def to_world(lx, lz):
        return (sx + lx * ca + lz * sa, sz - lx * sa + lz * ca)

    # 1. Slatted beveled cedar seat pan (top flush at Y = -0.325m, compact realistic depth lz in [-0.14, +0.17])
    for s_lz, s_depth in ((-0.095, 0.092), (0.012, 0.096), (0.118, 0.094)):
        wx, wz = to_world(0.0, s_lz)
        b.add_part(
            node_name,
            chair_slat,
            make_rounded_box_geom(
                0.43, 0.034, s_depth, corner_r=0.010, bevel=0.005, corner_segs=1, bevel_segs=1,
                pos=(wx, -0.342, wz), rot=(0.0, ry, 0.0),
            ),
            node_origin=orig,
        )

    # 2. Sturdy under-seat apron rails tying all 4 posts solidly together (Y = -0.375m, deeper joinery shade)
    for side_x in (-0.175, 0.175):
        wx, wz = to_world(side_x, 0.01)
        b.add_part(
            node_name,
            under_mat,
            make_simple_box_geom(0.036, 0.046, 0.30, pos=(wx, -0.375, wz), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
    for side_z in (-0.125, 0.135):
        wx, wz = to_world(0.0, side_z)
        b.add_part(
            node_name,
            under_mat,
            make_simple_box_geom(0.36, 0.044, 0.034, pos=(wx, -0.375, wz), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )

    # 3. Four heavy, dead-vertical square cedar timber legs (4.4cm x 4.4cm) + bronze terrace foot shoes on FLOOR_Y = -0.74m
    leg_h = -0.34 - FLOOR_Y  # 0.40m
    leg_cy = FLOOR_Y + leg_h * 0.5
    for lx_c in (-0.175, 0.175):
        for lz_c in (-0.125, 0.135):
            wx_l, wz_l = to_world(lx_c, lz_c)
            b.add_part(
                node_name,
                timber,
                make_simple_box_geom(0.044, leg_h, 0.044, pos=(wx_l, leg_cy, wz_l), rot=(0.0, ry, 0.0)),
                node_origin=orig,
            )
            b.add_part(
                node_name,
                shoe_mat,
                make_simple_box_geom(0.054, 0.018, 0.054, pos=(wx_l, FLOOR_Y + 0.009, wz_l), rot=(0.0, ry, 0.0)),
                node_origin=orig,
            )

    # 4. Perimeter H-frame lower cross-stretchers (Y = -0.59m, shadowed joinery tone) — visually locks legs rock-solid & level!
    for side_x in (-0.175, 0.175):
        wx, wz = to_world(side_x, 0.005)
        b.add_part(
            node_name,
            under_mat,
            make_simple_box_geom(0.030, 0.036, 0.27, pos=(wx, -0.59, wz), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
    for side_z in (-0.125, 0.005):
        wx, wz = to_world(0.0, side_z)
        b.add_part(
            node_name,
            under_mat,
            make_simple_box_geom(0.35, 0.032, 0.030, pos=(wx, -0.59, wz), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )

    # 5. Stage 3 #10 (01b / 04b Park Target): Curved ergonomic European slatted wooden garden armchair
    #    Slightly splayed shoulder-hugging uprights + curved crest rail + 5 vertical contoured cedar slats + sculpted wooden armrests!
    for sign_x in (-1.0, 1.0):
        wx, wz = to_world(sign_x * 0.192, -0.134)
        b.add_part(
            node_name,
            timber,
            make_rounded_box_geom(0.040, 0.595, 0.040, corner_r=0.009, bevel=0.005, corner_segs=1, bevel_segs=1, pos=(wx, -0.045, wz), rot=(-0.042, ry, -sign_x * 0.045)),
            node_origin=orig,
        )
        # Sculpted wooden side armrest + sturdy front support post hugging seated shoulders cleanly (04b Target!)
        wx_a, wz_a = to_world(sign_x * 0.205, 0.010)
        b.add_part(
            node_name,
            chair_slat,
            make_rounded_box_geom(0.042, 0.028, 0.295, corner_r=0.011, bevel=0.005, corner_segs=1, bevel_segs=1, pos=(wx_a, -0.155, wz_a), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
        wx_p, wz_p = to_world(sign_x * 0.198, 0.128)
        b.add_part(
            node_name,
            timber,
            make_rounded_box_geom(0.032, 0.195, 0.032, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_p, -0.258, wz_p), rot=(0.0, ry, 0.0)),
            node_origin=orig,
        )
    # Gently curved upper crest rail & lower lumbar cross-rail
    for ry_rail, h_rail, curve_z in ((-0.155, 0.046, -0.130), (0.210, 0.068, -0.154)):
        wx, wz = to_world(0.0, curve_z)
        b.add_part(
            node_name,
            chair_slat,
            make_rounded_box_geom(0.430, h_rail, 0.028, corner_r=0.010, bevel=0.005, corner_segs=2, bevel_segs=1, pos=(wx, ry_rail, wz), rot=(-0.042, ry, 0.0)),
            node_origin=orig,
        )
    # 5 contoured vertical cedar back slats arranged along a gentle shoulder-hugging curve (04b Target!)
    for sx_slat in (-0.126, -0.063, 0.0, 0.063, 0.126):
        arc_dz = -0.014 * (1.0 - (sx_slat / 0.16) ** 2)
        wx_sl, wz_sl = to_world(sx_slat, -0.140 + arc_dz)
        b.add_part(
            node_name,
            chair_slat,
            make_rounded_box_geom(0.036, 0.345, 0.018, corner_r=0.006, bevel=0.003, corner_segs=1, bevel_segs=1, pos=(wx_sl, 0.028, wz_sl), rot=(-0.042, ry, 0.0)),
            node_origin=orig,
        )


def build_park_bench():
    b = GlbSceneBuilder()
    # Rich warm toasted honey-walnut oiled Western Red Cedar planks matching 01b_park_hector_TARGET.jpg
    # (warmed R/G and cooled B vs dusty-plum shadows so sunlit cedar pops crisply against cream cards!)
    cedar_a = b.mat("CedarPlankA", (0.365, 0.207, 0.070), roughness=0.52)
    cedar_b = b.mat("CedarPlankB", (0.325, 0.183, 0.060), roughness=0.56)
    cedar_c = b.mat("CedarPlankC", (0.395, 0.225, 0.080), roughness=0.50)
    cedar_d = b.mat("CedarPlankD", (0.345, 0.195, 0.066), roughness=0.54)
    cedar_e = b.mat("CedarPlankE", (0.378, 0.213, 0.074), roughness=0.52)

    # All non-plank chassis, legs, bolts & grounded tabletop props route to MasterWoodPBR (force_channel=0)
    # so ParkBenchStaticTable compiles to strictly 2 material primitives (MasterPlayfieldPBR + MasterWoodPBR)!
    timber = b.mat("CedarTimberFrame", (0.235, 0.132, 0.074), roughness=0.62, force_channel=0)
    timber_shade = b.mat("CedarTimberUnder", (0.155, 0.086, 0.048), roughness=0.72, force_channel=0)
    bronze_bolt = b.mat("WeatheredBronzeHardware", (0.44, 0.34, 0.20), roughness=0.32, metallic=0.84, force_channel=0)
    steel = b.mat("BrushedThermosSteel", (0.76, 0.78, 0.82), roughness=0.24, force_channel=0)
    mug_green = b.mat("EnamelCampGreen", (0.065, 0.255, 0.145), roughness=0.18, force_channel=0)
    mug_rim = b.mat("EnamelRimSteel", (0.72, 0.74, 0.76), roughness=0.22, force_channel=0)
    coffee = b.mat("WarmCoffee", (0.06, 0.028, 0.014), roughness=0.10, force_channel=0)
    cork = b.mat("CorkCoaster", (0.38, 0.24, 0.13), roughness=0.92, force_channel=0)
    tartan_static = b.mat("TartanForestClothStatic", (0.095, 0.215, 0.135), roughness=0.92, force_channel=0)
    leather_static = b.mat("SaddleLeatherWrapStatic", (0.36, 0.185, 0.095), roughness=0.64, force_channel=0)
    brass_static = b.mat("AntiqueBrassStatic", (0.80, 0.62, 0.24), roughness=0.24, force_channel=0)
    compass_face = b.mat("CompassDialFaceStatic", (0.90, 0.85, 0.72), roughness=0.36, force_channel=0)

    # Diegetic control materials (separate nodes preserved for TableStageGrounding.test.ts compatibility)
    leather_strap = b.mat("SaddleLeatherWrap", (0.32, 0.18, 0.10), roughness=0.66)
    tartan_g = b.mat("TartanForestCloth", (0.10, 0.20, 0.14), roughness=0.92)
    brass = b.mat("AntiqueBrass", (0.78, 0.59, 0.24), roughness=0.26, metallic=0.90)
    paper = b.mat("ScorepadPaper", (0.96, 0.92, 0.84), roughness=0.86)
    pencil_y = b.mat("CedarPencil", (0.74, 0.48, 0.16), roughness=0.46)
    chamois = b.mat("IvoryChamois", (0.86, 0.79, 0.66), roughness=0.82)
    glass = b.mat("LoupeCrystal", (0.78, 0.89, 0.92), roughness=0.06, metallic=0.10)

    # 5 hand-milled heavy chamfered Western Red Cedar planks (0.92m x 0.74m outer footprint) + ultra-dark recessed shadow sub-deck
    # Stage 3 Sculptural Relief (01b Target): chunky 44mm boards, 7.4mm physical recessed plank trenches, 7.8mm beveled shoulders catching rim light!
    trough_dark = b.mat("CedarShadowTrough", (0.036, 0.020, 0.012), roughness=0.92, force_channel=0)
    b.add_part("ParkBenchStaticTable", trough_dark, make_simple_box_geom(0.90, 0.018, 0.72, pos=(0.0, -0.022, 0.0)))
    planks = [cedar_a, cedar_b, cedar_c, cedar_d, cedar_e]
    plank_d = 0.1414
    gap = 0.0074
    start_z = -2 * (plank_d + gap)
    plank_micro_y = (0.0, -0.0006, 0.0005, -0.0005, 0.0003)
    for i in range(5):
        pz = start_z + i * (plank_d + gap)
        ring_p = make_rounded_ring_xz(0.46, plank_d * 0.5, 0.012, corner_segs=2)
        b.add_part(
            "ParkBenchStaticTable",
            planks[i],
            make_lofted_ring_solid(
                ring_p, 0.044, bevel=0.0078, bevel_segs=3,
                sx_uv=0.92, sz_uv=plank_d, pos=(0.0, -0.022 + plank_micro_y[i], pz), bottom_cap=False,
            ),
        )
        # Sculpted domed hammered-bronze carriage bolts with flush stepped washer rings near outer plank ends
        bolt_dome = [(0.0115, 0.0), (0.0115, 0.0010), (0.0084, 0.0012), (0.0072, 0.0032), (0.0, 0.0044)]
        for bx in (-0.422, 0.422):
            b.add_part("ParkBenchStaticTable", bronze_bolt, make_lathe_geom(bolt_dome, segs=8, pos=(bx, plank_micro_y[i], pz)))

    # Sculpted heavy hammered-bronze corner fascia angle brackets clasping the chunky cedar table corners (+0 extra draw calls!)
    for sx_c in (-1.0, 1.0):
        for sz_c in (-1.0, 1.0):
            b.add_part(
                "ParkBenchStaticTable",
                bronze_bolt,
                make_beveled_box_geom(0.056, 0.030, 0.009, bevel=0.0018, corner_segs=1, bevel_segs=1, pos=(sx_c * 0.432, -0.024, sz_c * 0.371)),
            )
            b.add_part(
                "ParkBenchStaticTable",
                bronze_bolt,
                make_beveled_box_geom(0.009, 0.030, 0.056, bevel=0.0018, corner_segs=1, bevel_segs=1, pos=(sx_c * 0.461, -0.024, sz_c * 0.342)),
            )

    # ZERO casino brass/gold betting-box inlay dividers on rustic cedar picnic planks!

    # Heavy under-table cross-battens, angled picnic A-frame legs reaching exact FLOOR_Y = -0.74m + bronze terrace shoes!
    for bx in (-0.42, 0.42):
        b.add_part("ParkBenchStaticTable", timber_shade, make_simple_box_geom(0.068, 0.054, 0.68, pos=(bx, -0.052, 0.0)))
        for side in (-1, 1):
            b.add_part(
                "ParkBenchStaticTable",
                timber,
                make_rounded_box_geom(0.066, 0.72, 0.072, corner_r=0.008, bevel=0.004, corner_segs=1, bevel_segs=1, pos=(bx, -0.395, side * 0.24), rot=(-side * 0.22, 0, 0)),
            )
            foot_z = side * 0.315
            b.add_part(
                "ParkBenchStaticTable",
                bronze_bolt,
                make_simple_box_geom(0.092, 0.022, 0.104, pos=(bx, FLOOR_Y + 0.011, foot_z)),
            )
        b.add_part("ParkBenchStaticTable", timber, make_simple_box_geom(0.062, 0.054, 0.64, pos=(bx, -0.38, 0.0)))

    # Central longitudinal stretcher beam mortised solidly into both left & right A-frame crossbars at Y = -0.38m (ZERO floating beam!)
    b.add_part("ParkBenchStaticTable", timber, make_simple_box_geom(0.84, 0.050, 0.066, pos=(0.0, -0.38, 0.0)))

    # Modular 6-Max Cedar End-Leaf Extensions (TableLeaf_6Max: 1 MasterPlayfieldPBR mesh expanding to 1.16m x 0.76m, x in [-0.58, +0.58], z in [-0.38, +0.38])
    for side_x in (-1.0, 1.0):
        leaf_cx = side_x * 0.52125  # spans [0.4625, 0.580] -> 0.1175m wide with plank joint gap
        for i in range(5):
            pz = start_z + i * (plank_d + gap)
            ring_leaf = make_rounded_ring_xz(0.05875, plank_d * 0.5, 0.008, corner_segs=1)
            b.add_part(
                "TableLeaf_6Max",
                planks[i],
                make_lofted_ring_solid(ring_leaf, 0.036, bevel=0.0045, bevel_segs=1, sx_uv=0.1175, sz_uv=plank_d, pos=(leaf_cx, -0.018, pz), bottom_cap=False),
            )
        # Sturdy under-leaf cross-batten + angled cedar support corbels bracing each overhang cleanly back to the A-frame!
        b.add_part(
            "TableLeaf_6Max",
            cedar_b,
            make_simple_box_geom(0.044, 0.028, 0.60, pos=(side_x * 0.515, -0.046, 0.0)),
        )
        for cz in (-0.225, 0.225):
            b.add_part(
                "TableLeaf_6Max",
                cedar_b,
                make_simple_box_geom(
                    0.155,
                    0.032,
                    0.044,
                    pos=(side_x * 0.472, -0.094, cz),
                    rot=(0.0, 0.0, side_x * 0.68),
                ),
            )
    for side_z in (-1.0, 1.0):
        rail_ring = make_rounded_ring_xz(0.58, 0.0045, 0.004, corner_segs=1)
        b.add_part(
            "TableLeaf_6Max",
            cedar_b,
            make_lofted_ring_solid(rail_ring, 0.036, bevel=0.0025, bevel_segs=1, sx_uv=1.16, sz_uv=0.009, pos=(0.0, -0.018, side_z * 0.3755), bottom_cap=False),
        )

    # 3 Complete Classic-4 Heavy Western Red Cedar Park Garden Chairs grounded to FLOOR_Y = -0.74m
    # Gentle ±0.44 rad (25 deg) inward side-seat angle at +-0.725m clears front table legs cleanly for boots & sneakers!
    chair_slat = b.mat("CedarChairSlat", (0.315, 0.178, 0.098), roughness=0.56, force_channel=0)
    chair_specs = (
        ("SeatBack_Center", 0.0, -0.62, 0.0),
        ("SeatBack_Left", -0.725, -0.13, 0.44),
        ("SeatBack_Right", 0.725, -0.13, -0.44),
    )
    for seat_name, sx, sz, ry in chair_specs:
        _add_park_cedar_chair(b, seat_name, sx, sz, ry, chair_slat, timber, bronze_shoe=bronze_bolt, timber_shade=timber_shade, leg_segs=10)

    # 4 Wing Seats merged into 1 single MasterWoodPBR mesh (SeatBack_6MaxWings) grounded to FLOOR_Y = -0.74m
    # Verified zero-collision 2D OBB arc (>= 24cm wing gap, >= 9cm center gap, clear of TableLeaf_6Max overhang!)
    wing_specs = (
        (-0.82, 0.08, 1.32),   # west_near
        (-0.56, -0.59, 0.24),  # west_far
        (0.56, -0.59, -0.24),  # east_far
        (0.82, 0.08, -1.32),   # east_near
    )
    for sx, sz, ry in wing_specs:
        _add_park_cedar_chair(b, "SeatBack_6MaxWings", sx, sz, ry, chair_slat, timber, bronze_shoe=bronze_bolt, timber_shade=timber_shade, node_origin=(0.0, 0.0, 0.0), leg_segs=8)

    # Portrait-Safe Sculpted Park Picnic Diorama Corner Props (100% visible inside 390x844 Portrait, clear of rival paws!)
    # 1. Right corner (+0.258, -0.304) heritage vintage ribbed-cap thermos + (+0.326, -0.286) camp enamel mug on snug cork coaster
    tx_t, tz_t = 0.258, -0.304
    thermos_prof = [
        (0.0, 0.0),
        (0.0235, 0.0),
        (0.0258, 0.005),
        (0.0258, 0.019),
        (0.0246, 0.022),
        (0.0248, 0.086),
        (0.0256, 0.090),
        (0.0245, 0.098),
        (0.0188, 0.111),
        (0.0228, 0.115),
        (0.0236, 0.120),
        (0.0228, 0.138),
        (0.0195, 0.143),
        (0.0, 0.143),
    ]
    b.add_part("ParkBenchStaticTable", steel, make_lathe_geom(thermos_prof, segs=26, pos=(tx_t, 0.0, tz_t)))
    # Sculpted heritage forest-green hammertone/tartan barrel sleeve + twin machined antique-brass collar rings + ribbed cup rim!
    b.add_part("ParkBenchStaticTable", mug_green, make_cylinder_geom(0.0262, 0.062, segs=26, bevel=0.0022, pos=(tx_t, 0.054, tz_t)))
    b.add_part("ParkBenchStaticTable", brass_static, make_torus_geom(0.0256, 0.0024, maj_segs=26, min_segs=8, pos=(tx_t, 0.0215, tz_t)))
    b.add_part("ParkBenchStaticTable", brass_static, make_torus_geom(0.0256, 0.0024, maj_segs=26, min_segs=8, pos=(tx_t, 0.0865, tz_t)))
    b.add_part("ParkBenchStaticTable", brass_static, make_torus_geom(0.0224, 0.0022, maj_segs=26, min_segs=8, pos=(tx_t, 0.1145, tz_t)))
    b.add_part("ParkBenchStaticTable", steel, make_torus_geom(0.0226, 0.0018, maj_segs=26, min_segs=6, pos=(tx_t, 0.1305, tz_t)))

    # Realistic 1.15x scaled camp enamel mug on snug toasted cork coaster (+0.326, -0.286 — zero protruding flat yellow puck!)
    mx_m, mz_m = 0.326, -0.286
    ms = 1.15
    b.add_part("ParkBenchStaticTable", cork, make_cylinder_geom(0.029 * ms, 0.0034, segs=22, bevel=0.0008, pos=(mx_m, 0.0017, mz_m)))
    mug_prof = [
        (0.0, 0.0),
        (0.024 * ms, 0.0),
        (0.0265 * ms, 0.007 * ms),
        (0.0265 * ms, 0.048 * ms),
        (0.0285 * ms, 0.052 * ms),
        (0.0250 * ms, 0.052 * ms),
        (0.0235 * ms, 0.043 * ms),
        (0.0, 0.043 * ms),
    ]
    b.add_part("ParkBenchStaticTable", mug_green, make_lathe_geom(mug_prof, segs=22, pos=(mx_m, 0.0036, mz_m)))
    # Brushed steel enamel rolled lip highlight ring + glossy black coffee meniscus + inward-tucked handle (clears East hand!)
    b.add_part("ParkBenchStaticTable", mug_rim, make_torus_geom(0.0268 * ms, 0.0024, maj_segs=20, min_segs=6, pos=(mx_m, 0.0036 + 0.0518 * ms, mz_m)))
    b.add_part("ParkBenchStaticTable", coffee, make_cylinder_geom(0.0232 * ms, 0.0026, segs=16, pos=(mx_m, 0.0036 + 0.0438 * ms, mz_m)))
    b.add_part("ParkBenchStaticTable", mug_green, make_torus_geom(0.0145 * ms, 0.0038, maj_segs=12, min_segs=6, pos=(mx_m - 0.020 * ms, 0.0036 + 0.026 * ms, mz_m + 0.018 * ms), rot=(math.pi * 0.5, 0.0, 0.72)))

    # 2. Left corner (-0.284, -0.298): Brass-Clipped Park Scorecard + Sculpted Antique-Brass Pocket Compass (w/ crown & bow ring) on Folded Forest Tartan Wool Cloth!
    cx_c, cz_c = -0.284, -0.298
    b.add_part("ParkBenchStaticTable", tartan_static, make_rounded_box_geom(0.092, 0.0068, 0.078, corner_r=0.012, bevel=0.0024, corner_segs=2, pos=(cx_c, 0.0034, cz_c), rot=(0, 0.14, 0)))
    # Cream ivory scorecard sheet held by a sculpted antique-brass spring clip
    b.add_part("ParkBenchStaticTable", compass_face, make_rounded_box_geom(0.056, 0.0028, 0.066, corner_r=0.004, bevel=0.0006, corner_segs=1, pos=(cx_c + 0.012, 0.0082, cz_c + 0.004), rot=(0, 0.18, 0)))
    b.add_part("ParkBenchStaticTable", brass_static, make_rounded_box_geom(0.028, 0.0042, 0.010, corner_r=0.003, bevel=0.001, corner_segs=1, pos=(cx_c + 0.008, 0.0112, cz_c - 0.026), rot=(0, 0.18, 0)))
    comp_x, comp_z = cx_c - 0.026, cz_c - 0.010
    compass_prof = [(0.0, 0.0), (0.021, 0.0), (0.0245, 0.0045), (0.0245, 0.0125), (0.0218, 0.0155), (0.0, 0.0155)]
    b.add_part("ParkBenchStaticTable", brass_static, make_lathe_geom(compass_prof, segs=24, pos=(comp_x, 0.0068, comp_z)))
    b.add_part("ParkBenchStaticTable", brass_static, make_torus_geom(0.0215, 0.0026, maj_segs=24, min_segs=8, pos=(comp_x, 0.0222, comp_z)))
    b.add_part("ParkBenchStaticTable", compass_face, make_cylinder_geom(0.0190, 0.0024, segs=22, pos=(comp_x, 0.0212, comp_z)))
    # Stepped brass compass winding stem & hinged bow ring pointing neatly up-left
    b.add_part("ParkBenchStaticTable", brass_static, make_cylinder_geom(0.0038, 0.0080, segs=12, pos=(comp_x - 0.0255, 0.0145, comp_z - 0.0095), rot=(0.0, -0.35, math.pi * 0.5)))
    b.add_part("ParkBenchStaticTable", brass_static, make_torus_geom(0.0072, 0.0016, maj_segs=16, min_segs=6, pos=(comp_x - 0.0315, 0.0145, comp_z - 0.0118), rot=(math.pi * 0.5, 0.0, 0.0)))

    add_heirloom_diegetic_controls(
        b, leather_strap, paper, brass, tartan_g, pencil_y, chamois, glass,
        pad_pos=(-0.35, 0.25), eraser_pos=(-0.36, 0.16), loupe_pos=(0.36, 0.24),
        coin_pos=(0.36, -0.24), pebble_pos=(-0.18, -0.12),
    )
    b.save_glb(os.path.join(OUT_DIR, "park_bench_table.glb"))


# =============================================================================
# 2. MENU OPTION A: HEIRLOOM CIRCULAR OAK CLUB TABLE (lobby_oak_table.glb)
# Grounded to Y = -0.74m with sculpted central Regency pedestal & 3 grounded parlor chairs!
# =============================================================================
def build_lobby_oak():
    b = GlbSceneBuilder()
    oak = b.mat("HeirloomOak", (0.25, 0.155, 0.085), roughness=0.66)
    walnut = b.mat("HeirloomWalnutRim", (0.18, 0.105, 0.062), roughness=0.50)
    oxblood = b.mat("OxbloodLeather", (0.28, 0.07, 0.07), roughness=0.56)
    baize = b.mat("BoxBaizeInterior", (0.08, 0.22, 0.14), roughness=0.92)
    brass = b.mat("LobbyBrass", (0.78, 0.59, 0.24), roughness=0.24, metallic=0.92)
    bronze = b.mat("LobbyBronze", (0.44, 0.30, 0.16), roughness=0.34, metallic=0.86)
    silver = b.mat("LobbySilver", (0.78, 0.80, 0.82), roughness=0.20, metallic=0.94)
    ebony = b.mat("LobbyEbony", (0.07, 0.07, 0.08), roughness=0.28)
    card_stock = b.mat("HeirloomCardStock", (0.95, 0.91, 0.82), roughness=0.72)
    wax = b.mat("CrimsonWax", (0.58, 0.10, 0.11), roughness=0.30)
    porcelain = b.mat("CobaltPorcelain", (0.88, 0.89, 0.92), roughness=0.16)

    # 32-seg Circular 1.54m heirloom oak tabletop + sculpted walnut bullnose rim + recessed apron
    b.add_part("LobbyOakTableStatic", oak, make_lathe_geom([(0.754, -0.022), (0.76, -0.016), (0.76, 0.016), (0.754, 0.022), (0.0, 0.022)], segs=32, pos=(0.0, -0.022, 0.0)))
    b.add_part("LobbyOakTableStatic", walnut, make_torus_geom(0.762, 0.030, maj_segs=32, min_segs=6, pos=(0.0, -0.014, 0.0)))
    b.add_part("LobbyOakTableStatic", walnut, make_cylinder_geom(0.64, 0.064, segs=16, bevel=0.006, pos=(0.0, -0.068, 0.0)))

    # Turned Regency central oak pedestal + 4 splayed claw-foot legs landing flush at FLOOR_Y = -0.74m!
    ped_prof = [
        (0.0, 0.0),
        (0.24, 0.0),
        (0.15, 0.12),
        (0.17, 0.20),
        (0.12, 0.44),
        (0.18, 0.66),
        (0.0, 0.66),
    ]
    b.add_part("LobbyOakTableStatic", walnut, make_lathe_geom(ped_prof, segs=14, pos=(0.0, FLOOR_Y, 0.0)))
    for leg_i in range(4):
        la = (leg_i + 0.5) * (math.pi * 0.5)
        lx, lz = math.cos(la) * 0.34, math.sin(la) * 0.34
        b.add_part(
            "LobbyOakTableStatic",
            walnut,
            make_rounded_box_geom(0.072, 0.085, 0.38, corner_r=0.016, bevel=0.007, corner_segs=1, bevel_segs=1, pos=(lx, FLOOR_Y + 0.055, lz), rot=(0.18, -la + math.pi * 0.5, 0)),
        )
        tx, tz = math.cos(la) * 0.50, math.sin(la) * 0.50
        b.add_part("LobbyOakTableStatic", brass, make_cylinder_geom(0.034, 0.024, segs=10, pos=(tx, FLOOR_Y + 0.012, tz)))

    # 3 Sculpted Parlor Armchairs around far arc — complete with leather seats & 4 turned legs reaching FLOOR_Y = -0.74m!
    for ang in (-2.35, -math.pi * 0.5, -0.78):
        cx, cz = math.cos(ang) * 0.94, math.sin(ang) * 0.94
        ry = -ang - math.pi * 0.5
        b.add_part(
            "LobbyOakTableStatic",
            walnut,
            make_rounded_box_geom(0.45, 0.36, 0.058, corner_r=0.028, bevel=0.009, corner_segs=2, bevel_segs=1, pos=(cx, 0.04, cz), rot=(-0.10, ry, 0)),
        )
        b.add_part(
            "LobbyOakTableStatic",
            oxblood,
            make_rounded_box_geom(0.39, 0.28, 0.064, corner_r=0.024, bevel=0.010, corner_segs=2, bevel_segs=1, pos=(cx - math.cos(ang) * 0.015, 0.04, cz - math.sin(ang) * 0.015), rot=(-0.10, ry, 0)),
        )
        sx, sz = math.cos(ang) * 0.79, math.sin(ang) * 0.79
        b.add_part(
            "LobbyOakTableStatic",
            oxblood,
            make_rounded_box_geom(0.44, 0.065, 0.40, corner_r=0.028, bevel=0.010, corner_segs=1, bevel_segs=1, pos=(sx, -0.32, sz), rot=(0, ry, 0)),
        )
        for dx_l in (-0.17, 0.17):
            for dz_l in (-0.15, 0.15):
                fx = sx + math.cos(ry) * dx_l + math.sin(ry) * dz_l
                fz = sz - math.sin(ry) * dx_l + math.cos(ry) * dz_l
                b.add_part("LobbyOakTableStatic", walnut, make_lathe_geom([(0.014, 0.0), (0.019, 0.41)], segs=8, pos=(fx, FLOOR_Y, fz)))

    # Centered Oxblood Leather Keepsake Box ("THE CLASSICS") + Hinged Lid
    b.add_part("LobbyOakTableStatic", oxblood, make_rounded_box_geom(0.31, 0.056, 0.21, corner_r=0.014, bevel=0.006, pos=(0.0, 0.028, -0.02)))
    b.add_part("LobbyOakTableStatic", baize, make_rounded_box_geom(0.28, 0.012, 0.18, corner_r=0.008, bevel=0.003, pos=(0.0, 0.053, -0.02)))
    b.add_part("LobbyOakTableStatic", brass, make_rounded_box_geom(0.036, 0.022, 0.012, corner_r=0.003, bevel=0.002, pos=(0.0, 0.038, 0.088)))

    hinge = (0.0, 0.056, -0.125)
    b.add_part("LobbyBoxLid", oxblood, make_rounded_box_geom(0.318, 0.024, 0.218, corner_r=0.014, bevel=0.006, pos=(0.0, 0.068, -0.02)), node_origin=hinge)
    b.add_part("LobbyBoxLid", brass, make_rounded_box_geom(0.034, 0.020, 0.012, corner_r=0.003, bevel=0.002, pos=(0.0, 0.060, 0.090)), node_origin=hinge)
    lid_plate_mat = b.mat("LobbyBoxLidPlateMat", (1.0, 1.0, 1.0), roughness=0.42, metallic=0.35)
    b.add_part("LobbyBoxLidPlate", lid_plate_mat, make_uv_quad_geom(0.27, 0.175, pos=(0.0, 0.0808, -0.02)), node_origin=hinge)

    # 6 Physical Game Stations around box + 1 Merged Brass Labels Atlas (shared station plaque material!)
    stations = [
        ("go_fish",      -0.43,  0.05, -0.12, "bobber"),
        ("classic_war",  -0.37, -0.33, -0.16, "knights"),
        ("old_maid",      0.00, -0.43,  0.00, "locket"),
        ("crazy_eights",  0.37, -0.33,  0.16, "top8"),
        ("hearts",        0.43,  0.06,  0.12, "waxseal"),
        ("gin_rummy",    -0.02,  0.36, -0.06, "coaster"),
    ]
    labels_atlas_mat = b.mat("StationLabelsAtlasMat", (1.0, 1.0, 1.0), roughness=0.32, metallic=0.62)
    shared_face_mat = b.mat("StationFaceSharedMat", (1.0, 1.0, 1.0), roughness=0.68)
    for idx_s, (gid, sx, sz, ry, charm) in enumerate(stations):
        orig = (sx, 0.0, sz)
        b.add_part(f"Station_{gid}", card_stock, make_rounded_box_geom(0.162, 0.005, 0.224, corner_r=0.008, bevel=0.0012, corner_segs=1, pos=(sx, 0.006, sz), rot=(0, ry, 0)), node_origin=orig)

        if charm == "bobber":
            bob_prof = [(0.0, -0.034), (0.010, -0.024), (0.021, -0.006), (0.021, 0.008), (0.011, 0.024), (0.0, 0.034)]
            b.add_part("LobbyOakTableStatic", wax, make_lathe_geom(bob_prof, segs=8, pos=(sx + 0.105, 0.020, sz + 0.06), rot=(math.pi * 0.5, 0.4, 0)))
        elif charm == "knights":
            pawn_prof = [(0.0, 0.0), (0.018, 0.0), (0.011, 0.014), (0.009, 0.030), (0.014, 0.036), (0.012, 0.048), (0.0, 0.052)]
            b.add_part("LobbyOakTableStatic", bronze, make_lathe_geom(pawn_prof, segs=8, pos=(sx + 0.115, 0.001, sz)))
        elif charm == "locket":
            b.add_part("LobbyOakTableStatic", silver, make_cylinder_geom(0.028, 0.008, segs=10, pos=(sx + 0.115, 0.005, sz + 0.02)))
        elif charm == "top8":
            top_prof = [(0.0, 0.0), (0.006, 0.006), (0.026, 0.018), (0.026, 0.028), (0.008, 0.034), (0.0, 0.052)]
            b.add_part("LobbyOakTableStatic", brass, make_lathe_geom(top_prof, segs=8, pos=(sx + 0.11, 0.001, sz + 0.04)))
        elif charm == "waxseal":
            b.add_part("LobbyOakTableStatic", wax, make_cylinder_geom(0.028, 0.007, segs=10, pos=(sx - 0.105, 0.004, sz + 0.06)))
        elif charm == "coaster":
            b.add_part("LobbyOakTableStatic", porcelain, make_cylinder_geom(0.086, 0.004, segs=12, pos=(sx, 0.001, sz)))

        b.add_part(f"StationFace_{gid}", shared_face_mat, make_uv_quad_geom(0.156, 0.216, pos=(sx, 0.0105, sz), rot=(0, ry, 0)), node_origin=orig)

        col_i = idx_s % 2
        row_i = idx_s // 2
        u0, u1 = col_i * 0.5, (col_i + 1) * 0.5
        v0, v1 = row_i / 3.0, (row_i + 1) / 3.0
        b.add_part("StationLabelsAtlas", labels_atlas_mat, make_uv_quad_subrect_geom(0.195, 0.044, u0, v0, u1, v1, pos=(sx, 0.0022, sz + 0.138), rot=(0, ry * 0.25, 0)))

    # 4 Perimeter Club Utilities
    b.add_part("Utility_worlds", walnut, make_rounded_box_geom(0.184, 0.010, 0.144, corner_r=0.010, bevel=0.003, pos=(-0.54, 0.005, -0.37), rot=(0, 0.22, 0)), node_origin=(-0.54, 0.0, -0.37))
    b.add_part("LobbyOakTableStatic", brass, make_rounded_box_geom(0.054, 0.015, 0.022, corner_r=0.004, bevel=0.0025, pos=(-0.555, 0.012, -0.435), rot=(0, 0.22, 0)))
    uw_mat = b.mat("UtilityWorldsMat", (1.0, 1.0, 1.0), roughness=0.50)
    b.add_part("UtilityFace_worlds", uw_mat, make_uv_quad_geom(0.164, 0.122, pos=(-0.54, 0.0108, -0.37), rot=(0, 0.22, 0)), node_origin=(-0.54, 0.0, -0.37))

    b.add_part("Utility_partners", oxblood, make_rounded_box_geom(0.185, 0.010, 0.148, corner_r=0.010, bevel=0.003, pos=(-0.48, 0.005, 0.38), rot=(0, -0.22, 0)), node_origin=(-0.48, 0.0, 0.38))
    b.add_part("LobbyOakTableStatic", brass, make_rounded_box_geom(0.054, 0.016, 0.024, corner_r=0.004, bevel=0.0025, pos=(-0.495, 0.012, 0.312), rot=(0, -0.22, 0)))
    up_mat = b.mat("UtilityPartnersMat", (1.0, 1.0, 1.0), roughness=0.58)
    b.add_part("UtilityFace_partners", up_mat, make_uv_quad_geom(0.162, 0.122, pos=(-0.48, 0.0108, 0.38), rot=(0, -0.22, 0)), node_origin=(-0.48, 0.0, 0.38))

    b.add_part("Utility_rules_daily", card_stock, make_rounded_box_geom(0.168, 0.010, 0.210, corner_r=0.008, bevel=0.002, pos=(0.26, 0.005, 0.41), rot=(0, 0.14, 0)), node_origin=(0.26, 0.0, 0.41))
    b.add_part("LobbyOakTableStatic", oak, make_cylinder_geom(0.0045, 0.155, segs=16, pos=(0.165, 0.006, 0.41), rot=(math.pi * 0.5, 0.08, 0)))
    ur_mat = b.mat("UtilityRulesMat", (1.0, 1.0, 1.0), roughness=0.75)
    b.add_part("UtilityFace_rules_daily", ur_mat, make_uv_quad_geom(0.156, 0.196, pos=(0.26, 0.0108, 0.41), rot=(0, 0.14, 0)), node_origin=(0.26, 0.0, 0.41))

    b.add_part("Utility_audio", brass, make_cylinder_geom(0.058, 0.016, segs=20, pos=(0.52, 0.008, 0.36)), node_origin=(0.52, 0.0, 0.36))
    b.add_part("Utility_audio", brass, make_torus_geom(0.016, 0.003, maj_segs=14, min_segs=6, pos=(0.52, 0.010, 0.292)), node_origin=(0.52, 0.0, 0.36))
    ua_mat = b.mat("UtilityAudioMat", (1.0, 1.0, 1.0), roughness=0.35)
    b.add_part("UtilityFace_audio", ua_mat, make_uv_quad_geom(0.092, 0.092, pos=(0.52, 0.0168, 0.36)), node_origin=(0.52, 0.0, 0.36))

    b.save_glb(os.path.join(OUT_DIR, "lobby_oak_table.glb"))


# =============================================================================
# 3. MENU OPTION C: FIRESIDE MOBILE-PORTRAIT LAP TRAY (lobby_hearth_tray.glb)
# Smooth rounded walnut & brass folding butler stand grounded to Y = -0.74m!
# =============================================================================
def build_lobby_hearth_tray():
    b = GlbSceneBuilder()
    walnut = b.mat("TrayWalnut", (0.21, 0.12, 0.07), roughness=0.48)
    leather = b.mat("SaddleLeatherWell", (0.30, 0.17, 0.095), roughness=0.74)
    navy_tuck = b.mat("NavyGildedTuck", (0.08, 0.14, 0.24), roughness=0.46)
    brass = b.mat("HammeredBrass", (0.78, 0.59, 0.24), roughness=0.25, metallic=0.92)
    bronze = b.mat("TrayBronze", (0.42, 0.29, 0.15), roughness=0.35, metallic=0.86)
    silver = b.mat("TraySilver", (0.76, 0.78, 0.80), roughness=0.20, metallic=0.94)
    wax = b.mat("TrayCrimsonWax", (0.58, 0.10, 0.11), roughness=0.30)
    card_stock = b.mat("TrayCardStock", (0.95, 0.91, 0.82), roughness=0.72)

    # Smooth rounded walnut tray + folding X-frame butler stand legs reaching FLOOR_Y = -0.74m!
    b.add_part("LobbyHearthTrayStatic", walnut, make_rounded_box_geom(0.78, 0.044, 1.20, corner_r=0.028, bevel=0.010, pos=(0.0, -0.022, 0.0)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_rounded_box_geom(0.76, 0.026, 0.105, corner_r=0.014, bevel=0.005, pos=(0.0, 0.013, -0.545)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_rounded_box_geom(0.76, 0.020, 0.048, corner_r=0.012, bevel=0.004, pos=(0.0, 0.010, 0.575)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_rounded_box_geom(0.040, 0.022, 1.15, corner_r=0.010, bevel=0.004, pos=(-0.370, 0.011, 0.0)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_rounded_box_geom(0.040, 0.022, 1.15, corner_r=0.010, bevel=0.004, pos=(0.370, 0.011, 0.0)))
    b.add_part("LobbyHearthTrayStatic", brass, make_rounded_box_geom(0.49, 0.010, 0.082, corner_r=0.008, bevel=0.0025, pos=(0.0, 0.029, -0.545)))
    for sx in (-0.31, 0.31):
        for side in (-1, 1):
            b.add_part(
                "LobbyHearthTrayStatic",
                walnut,
                make_rounded_box_geom(0.038, 0.78, 0.048, corner_r=0.008, bevel=0.004, pos=(sx, -0.39, 0.0), rot=(side * 0.42, 0, 0)),
            )

    # Deep rich saddle-leather wells
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.66, 0.006, 0.24, corner_r=0.012, bevel=0.002, pos=(0.0, 0.003, -0.345)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.315, 0.006, 0.25, corner_r=0.012, bevel=0.002, pos=(-0.168, 0.003, -0.06)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.315, 0.006, 0.25, corner_r=0.012, bevel=0.002, pos=(0.168, 0.003, -0.06)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.208, 0.006, 0.24, corner_r=0.010, bevel=0.002, pos=(-0.224, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.208, 0.006, 0.24, corner_r=0.010, bevel=0.002, pos=(0.000, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.208, 0.006, 0.24, corner_r=0.010, bevel=0.002, pos=(0.224, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_rounded_box_geom(0.66, 0.005, 0.168, corner_r=0.012, bevel=0.002, pos=(0.0, 0.0025, 0.455)))

    crest_mat = b.mat("TrayCrestPlateMat", (1.0, 1.0, 1.0), roughness=0.35, metallic=0.55)
    b.add_part("TrayCrestPlate", crest_mat, make_uv_quad_geom(0.455, 0.072, pos=(0.0, 0.0348, -0.545)))

    gf_orig = (0.0, 0.0, -0.345)
    b.add_part("Station_go_fish", navy_tuck, make_rounded_box_geom(0.26, 0.032, 0.180, corner_r=0.010, bevel=0.004, pos=(-0.075, 0.022, -0.345), rot=(0, -0.06, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", card_stock, make_rounded_box_geom(0.140, 0.006, 0.190, corner_r=0.006, bevel=0.0012, pos=(0.115, 0.014, -0.350), rot=(0, 0.12, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", wax, make_rounded_box_geom(0.144, 0.008, 0.018, corner_r=0.003, bevel=0.0012, pos=(0.115, 0.018, -0.350), rot=(0, 0.12, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", wax, make_cylinder_geom(0.021, 0.007, segs=12, pos=(0.115, 0.022, -0.350)), node_origin=gf_orig)
    b.add_part("Station_go_fish", brass, make_cylinder_geom(0.017, 0.052, segs=12, pos=(0.23, 0.020, -0.305), rot=(math.pi * 0.5, -0.5, 0)), node_origin=gf_orig)
    tray_shared_face = b.mat("TraySharedFaceMat", (1.0, 1.0, 1.0), roughness=0.62)
    b.add_part("StationFace_go_fish", tray_shared_face, make_uv_quad_geom(0.246, 0.168, pos=(-0.075, 0.0388, -0.345), rot=(0, -0.06, 0)), node_origin=gf_orig)

    bay_specs = [
        ("classic_war",  -0.168, -0.060, -0.04, 0.166, 0.220, bronze),
        ("crazy_eights",  0.168, -0.060,  0.04, 0.166, 0.220, brass),
        ("old_maid",     -0.224,  0.218, -0.03, 0.146, 0.204, silver),
        ("gin_rummy",     0.000,  0.218,  0.02, 0.146, 0.204, brass),
        ("hearts",        0.224,  0.218,  0.04, 0.146, 0.204, wax),
    ]
    for gid, bx, bz, ry, cw, cd, charm_m in bay_specs:
        orig = (bx, 0.0, bz)
        b.add_part(f"Station_{gid}", card_stock, make_rounded_box_geom(cw, 0.006, cd, corner_r=0.007, bevel=0.0012, corner_segs=1, pos=(bx, 0.011, bz), rot=(0, ry, 0)), node_origin=orig)
        b.add_part(f"Station_{gid}", charm_m, make_cylinder_geom(0.017, 0.010, segs=10, pos=(bx + cw * 0.36, 0.0185, bz - cd * 0.37)), node_origin=orig)
        b.add_part(f"StationFace_{gid}", tray_shared_face, make_uv_quad_geom(cw * 0.96, cd * 0.96, pos=(bx, 0.0168, bz), rot=(0, ry, 0)), node_origin=orig)

    b.add_part("Utility_partners", leather, make_cylinder_geom(0.058, 0.012, segs=14, pos=(-0.224, 0.011, 0.455)), node_origin=(-0.224, 0.0, 0.455))
    b.add_part("Utility_partners", brass, make_cylinder_geom(0.053, 0.014, segs=14, pos=(-0.224, 0.012, 0.455)), node_origin=(-0.224, 0.0, 0.455))
    tp_mat = b.mat("TrayPartnersMat", (1.0, 1.0, 1.0), roughness=0.55)
    b.add_part("UtilityFace_partners", tp_mat, make_uv_quad_geom(0.094, 0.094, pos=(-0.224, 0.0196, 0.455)), node_origin=(-0.224, 0.0, 0.455))

    b.add_part("Utility_worlds", card_stock, make_rounded_box_geom(0.132, 0.005, 0.098, corner_r=0.006, bevel=0.0012, corner_segs=1, pos=(-0.076, 0.008, 0.455), rot=(0, -0.08, 0)), node_origin=(-0.064, 0.0, 0.455))
    b.add_part("Utility_worlds", card_stock, make_rounded_box_geom(0.132, 0.005, 0.098, corner_r=0.006, bevel=0.0012, corner_segs=1, pos=(-0.054, 0.013, 0.457), rot=(0, 0.06, 0)), node_origin=(-0.064, 0.0, 0.455))
    tw_mat = b.mat("TrayWorldsMat", (1.0, 1.0, 1.0), roughness=0.65)
    b.add_part("UtilityFace_worlds", tw_mat, make_uv_quad_geom(0.125, 0.092, pos=(-0.054, 0.0162, 0.457), rot=(0, 0.06, 0)), node_origin=(-0.064, 0.0, 0.455))

    b.add_part("Utility_rules_daily", card_stock, make_rounded_box_geom(0.118, 0.007, 0.092, corner_r=0.006, bevel=0.0012, corner_segs=1, pos=(0.098, 0.009, 0.455), rot=(0, -0.04, 0)), node_origin=(0.098, 0.0, 0.455))
    b.add_part("Utility_rules_daily", wax, make_cylinder_geom(0.012, 0.005, segs=12, pos=(0.148, 0.014, 0.491)), node_origin=(0.098, 0.0, 0.455))
    tr_mat = b.mat("TrayRulesMat", (1.0, 1.0, 1.0), roughness=0.72)
    b.add_part("UtilityFace_rules_daily", tr_mat, make_uv_quad_geom(0.112, 0.085, pos=(0.098, 0.0132, 0.455), rot=(0, -0.04, 0)), node_origin=(0.098, 0.0, 0.455))

    b.add_part("Utility_audio", brass, make_cylinder_geom(0.052, 0.015, segs=14, pos=(0.236, 0.012, 0.455)), node_origin=(0.236, 0.0, 0.455))
    b.add_part("Utility_audio", card_stock, make_cylinder_geom(0.044, 0.004, segs=14, pos=(0.236, 0.020, 0.455)), node_origin=(0.236, 0.0, 0.455))
    ta_mat = b.mat("TrayAudioMat", (1.0, 1.0, 1.0), roughness=0.35)
    b.add_part("UtilityFace_audio", ta_mat, make_uv_quad_geom(0.082, 0.082, pos=(0.236, 0.0226, 0.455)), node_origin=(0.236, 0.0, 0.455))

    b.save_glb(os.path.join(OUT_DIR, "lobby_hearth_tray.glb"))


if __name__ == "__main__":
    build_park_bench()
    build_lobby_oak()
    build_lobby_hearth_tray()
    print("ALL 3 GATE 1 HIGH-SUBDIVISION GROUNDED GLB MODELS BUILT!")
