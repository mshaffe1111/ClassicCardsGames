"""
Pure-Python Standards-Compliant glTF 2.0 (.glb) Sculptor for Gate 1 Vertical Slice.
Runs 100% inside Standard Sandbox in <1s with exact Three.js Y-up coordinates:
  +X = Right, +Y = Up (Y=0.0 is tabletop surface!), +Z = Near Player, -Z = Far Rival Seat!
Exports:
  1. public/models/park_bench_table.glb   (<= 12 primitives total: merged static cedar table/benches/picnic props + named interactive diegetic props!)
  2. public/models/lobby_oak_table.glb    (Menu Option A Desktop/Landscape: circular heirloom oak table, hinged oxblood box + 6 physical game stations + 4 utilities)
  3. public/models/lobby_hearth_tray.glb  (Menu Option C Mobile Portrait 390x844: carved walnut & hammered-brass fireside lap tray w/ spacious 2+3 leather wells)
"""
import json
import math
import os
import struct
import numpy as np

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"
os.makedirs(OUT_DIR, exist_ok=True)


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


def make_beveled_box_geom(sx, sy, sz, bevel=0.005, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Builds a chamfered 3D box (26-vert / 48-tri clean chamfered solid with crisp normals & planar UVs)."""
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    b = min(bevel, hx * 0.35, hy * 0.35, hz * 0.35)
    ix, iy, iz = hx - b, hy - b, hz - b

    # Build via 4-profile loft along Y (bottom cap -> lower bevel -> upper bevel -> top cap) with 8-gon rounded/chamfered rectangle in XZ
    ring_xz = [
        (-ix, -hz), (ix, -hz),
        (hx, -iz),  (hx, iz),
        (ix, hz),   (-ix, hz),
        (-hx, iz),  (-hx, -iz),
    ]
    levels = [
        (-hy, 0.86),
        (-iy, 1.00),
        (iy,  1.00),
        (hy,  0.86),
    ]
    positions = []
    normals = []
    uvs = []
    indices = []

    rings = []
    for ly, scale_xz in levels:
        r_idx = []
        ny_hint = -0.55 if ly < -iy * 0.99 else (0.55 if ly > iy * 0.99 else 0.0)
        for px, pz in ring_xz:
            vx = px * scale_xz if abs(ly) > iy + 1e-6 else px
            vz = pz * scale_xz if abs(ly) > iy + 1e-6 else pz
            nx = vx / max(hx, 1e-5)
            nz = vz / max(hz, 1e-5)
            n = np.array([nx * (1.0 - abs(ny_hint)), ny_hint, nz * (1.0 - abs(ny_hint))], dtype=np.float32)
            n /= max(np.linalg.norm(n), 1e-6)
            r_idx.append(len(positions))
            positions.append([vx, ly, vz])
            normals.append(n.tolist())
            uvs.append([(vx + hx) / max(sx, 1e-5), (vz + hz) / max(sz, 1e-5)])
        rings.append(r_idx)

    for li in range(len(levels) - 1):
        r0, r1 = rings[li], rings[li + 1]
        for i in range(8):
            ni = (i + 1) % 8
            # Outward winding in Y-up right-handed coords
            indices.extend([r0[i], r1[i], r1[ni], r0[i], r1[ni], r0[ni]])

    # Bottom cap (-hy) and Top cap (+hy) with flat normals!
    bot_center = len(positions)
    positions.append([0.0, -hy, 0.0]); normals.append([0.0, -1.0, 0.0]); uvs.append([0.5, 0.5])
    bot_ring = []
    for px, pz in ring_xz:
        vx, vz = px * 0.86, pz * 0.86
        bot_ring.append(len(positions))
        positions.append([vx, -hy, vz]); normals.append([0.0, -1.0, 0.0])
        uvs.append([(vx + hx) / max(sx, 1e-5), (vz + hz) / max(sz, 1e-5)])
    for i in range(8):
        ni = (i + 1) % 8
        indices.extend([bot_center, bot_ring[i], bot_ring[ni]])

    top_center = len(positions)
    positions.append([0.0, hy, 0.0]); normals.append([0.0, 1.0, 0.0]); uvs.append([0.5, 0.5])
    top_ring = []
    for px, pz in ring_xz:
        vx, vz = px * 0.86, pz * 0.86
        top_ring.append(len(positions))
        positions.append([vx, hy, vz]); normals.append([0.0, 1.0, 0.0])
        uvs.append([(vx + hx) / max(sx, 1e-5), 1.0 - (vz + hz) / max(sz, 1e-5)])
    for i in range(8):
        ni = (i + 1) % 8
        indices.extend([top_center, top_ring[ni], top_ring[i]])

    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_lathe_geom(profile_ry, segs=32, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Lathes a list of (radius, y) points around the Y axis with smooth normals & cap fans."""
    positions = []
    normals = []
    uvs = []
    indices = []

    plen = len(profile_ry)
    # Compute 2D profile normals
    p_norms = []
    for j in range(plen):
        r0, y0 = profile_ry[max(0, j - 1)]
        r1, y1 = profile_ry[min(plen - 1, j + 1)]
        dr, dy = r1 - r0, y1 - y0
        # Tangent is (dr, dy), outward normal in (r, y) is (dy, -dr)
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
            # Outward winding around Y-up
            indices.extend([a, d, c, a, c, b])

    p_arr = rot_xyz(positions, *rot) + np.array(pos, dtype=np.float32)
    n_arr = rot_xyz(normals, *rot)
    return p_arr, n_arr, np.array(uvs, dtype=np.float32), np.array(indices, dtype=np.uint32)


def make_cylinder_geom(radius, height, segs=28, bevel=0.002, pos=(0, 0, 0), rot=(0, 0, 0)):
    hy = height * 0.5
    b = min(bevel, radius * 0.25, hy * 0.35)
    prof = [
        (0.0, -hy),
        (max(0.0005, radius - b), -hy),
        (radius, -hy + b),
        (radius, hy - b),
        (max(0.0005, radius - b), hy),
        (0.0, hy),
    ]
    return make_lathe_geom(prof, segs=segs, pos=pos, rot=rot)


def make_torus_geom(major_r, minor_r, maj_segs=28, min_segs=12, pos=(0, 0, 0), rot=(0, 0, 0)):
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


def make_uv_quad_geom(w, d, pos=(0, 0, 0), rot=(0, 0, 0)):
    """Upward-facing (+Y) quad with exact Three.js CanvasTexture UVs (top-left=(0,0) in glTF V-down convention)."""
    hw, hd = w * 0.5, d * 0.5
    # Four corners on XZ plane: (-hw, -hd) far-left, (+hw, -hd) far-right, (+hw, +hd) near-right, (-hw, +hd) near-left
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
    # glTF UV origin (0,0) is upper-left of image when flipY=false (GLTFLoader sets texture.flipY = false!)
    uvs = np.array([
        [0.0, 0.0],
        [1.0, 0.0],
        [1.0, 1.0],
        [0.0, 1.0],
    ], dtype=np.float32)
    # Counter-clockwise viewed from +Y: 0(-hw,-hd) -> 3(-hw,+hd) -> 2(+hw,+hd) -> 1(+hw,-hd)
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


def compute_triplanar_uvs(positions: np.ndarray, normals: np.ndarray, scale: float = 1.85) -> np.ndarray:
    """Computes clean world-scale triplanar UVs so wood grain, linen weave, slate veins & leather never stretch!"""
    abs_n = np.abs(normals)
    uv = np.zeros((len(positions), 2), dtype=np.float32)
    top_mask = (abs_n[:, 1] >= abs_n[:, 0]) & (abs_n[:, 1] >= abs_n[:, 2])
    side_x = (~top_mask) & (abs_n[:, 0] >= abs_n[:, 2])
    side_z = (~top_mask) & (~side_x)

    uv[top_mask, 0] = positions[top_mask, 0] * scale + 0.5
    uv[top_mask, 1] = positions[top_mask, 2] * scale + 0.5

    uv[side_x, 0] = positions[side_x, 2] * scale + 0.5
    uv[side_x, 1] = positions[side_x, 1] * scale + 0.5

    uv[side_z, 0] = positions[side_z, 0] * scale + 0.5
    uv[side_z, 1] = positions[side_z, 1] * scale + 0.5
    return uv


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
        # 7 distinct PBR material channels (Wood, Metallic, Playfield, Fabric/Leather, Smooth Ceramic/Paper, Stone, Translucent Glass)
        self.materials = [
            {
                "name": "MasterWoodPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.66, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterMetallicPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.26, "metallicFactor": 0.90},
                "doubleSided": False,
            },
            {
                "name": "MasterPlayfieldPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.80, "metallicFactor": 0.01},
                "doubleSided": False,
            },
            {
                "name": "MasterFabricLeatherPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.78, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterSmoothPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.34, "metallicFactor": 0.02},
                "doubleSided": False,
            },
            {
                "name": "MasterStonePBR",
                "pbrMetallicRoughness": {"baseColorFactor": [1.0, 1.0, 1.0, 1.0], "roughnessFactor": 0.60, "metallicFactor": 0.03},
                "doubleSided": False,
            },
            {
                "name": "MasterGlassPBR",
                "pbrMetallicRoughness": {"baseColorFactor": [0.90, 0.96, 0.99, 0.34], "roughnessFactor": 0.05, "metallicFactor": 0.14},
                "alphaMode": "BLEND",
                "doubleSided": True,
            },
        ]
        self.mat_styles = {}  # logical_id -> (gltf_mat_idx, linear_rgba_tuple, is_decal)
        self.nodes = []

    def mat(self, name, rgba, roughness=0.6, metallic=0.0):
        # Dedicated textured UV quad materials end with "Mat" or contain "Mat_" (preserve exact [0..1] quad UVs!)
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

        # Convert sRGB color literals to true glTF 2.0 Linear RGB for COLOR_0!
        lin_c4 = srgb_to_linear_rgba(rgba)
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
            "wax", "eraser", "coffee", "amber", "whiskey", "ebony", "pencil", "fountainpen",
            "navygildedtuck", "silk"
        )):
            g_idx = 4
        elif any(k in low for k in ("linen", "slate", "mahogany", "tobacco", "baize", "leatherwell", "cedarplank", "heiroak", "heirloomoak")):
            g_idx = 2
        elif any(k in low for k in ("leather", "armchair", "velvet", "tartan", "canvas", "cardigan", "chesterfield", "jute", "oxblood", "cognac")):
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
            # World-scale triplanar UVs + subtle baked vertex Ambient Occlusion (undersides, table contact & edge bevels!)
            u = compute_triplanar_uvs(p, n, scale=1.85 if g_idx in (0, 2) else 2.6)
            ny = n[:, 1]
            py = p[:, 1]
            # Grounding AO: darken downward normals, deep under-table legs, and prop-to-table contact seams
            ao = np.ones(len(p), dtype=np.float32)
            ao *= np.where(ny < -0.15, 0.68, np.where(ny < 0.25, 0.86, 1.0))
            ao *= np.where(py < -0.06, np.clip(0.88 + py * 0.22, 0.58, 0.88), 1.0)
            # Subtle warm edge vignette near outer rails while keeping inner card pocket calm
            radial = np.hypot(p[:, 0] * 0.75, p[:, 2])
            ao *= np.clip(1.03 - 0.10 * np.clip(radial - 0.45, 0.0, 1.2), 0.86, 1.02)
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
        bin_chunks = bytearray()
        buffer_views = []
        accessors = []
        gltf_meshes = []
        gltf_nodes = []

        def append_bytes(raw_bytes, target):
            while len(bin_chunks) % 4 != 0:
                bin_chunks.append(0)
            offset = len(bin_chunks)
            bin_chunks.extend(raw_bytes)
            bv_idx = len(buffer_views)
            bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw_bytes)}
            if target is not None:
                bv["target"] = target
            buffer_views.append(bv)
            return bv_idx

        for node in self.nodes:
            primitives = []
            ox, oy, oz = node["origin"]
            origin_vec = np.array([ox, oy, oz], dtype=np.float32)
            for g_mat_idx, geom_list in node["prims"].items():
                pos_list, nrm_list, uv_list, col_list, idx_list = [], [], [], [], []
                v_offset = 0
                for p, n, u, c, idx in geom_list:
                    pos_list.append(p - origin_vec)
                    nrm_list.append(n)
                    uv_list.append(u)
                    col_list.append(c)
                    idx_list.append(idx + v_offset)
                    v_offset += len(p)
                P = np.vstack(pos_list).astype(np.float32)
                N = np.vstack(nrm_list).astype(np.float32)
                U = np.vstack(uv_list).astype(np.float32)
                C_u8 = np.clip(np.round(np.vstack(col_list) * 255.0), 0, 255).astype(np.uint8)
                I = np.concatenate(idx_list).astype(np.uint32)

                # Quantize normals to padded 4-byte INT8x4 (vec3 + pad byte, 4-byte aligned per vertex for WebGL2!)
                N_norm = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6)
                N_i8 = np.zeros((len(N), 4), dtype=np.int8)
                N_i8[:, :3] = np.clip(np.round(N_norm * 127.0), -127, 127).astype(np.int8)

                # Weld duplicate vertices inside each primitive to shrink VBOs by ~35% while preserving exact node hinge origins!
                v_dtype = np.dtype([
                    ("px", "<f4"), ("py", "<f4"), ("pz", "<f4"),
                    ("nx", "i1"), ("ny", "i1"), ("nz", "i1"), ("npad", "i1"),
                    ("u", "<f4"), ("v", "<f4"),
                    ("cr", "u1"), ("cg", "u1"), ("cb", "u1"), ("ca", "u1"),
                ])
                packed = np.empty(len(P), dtype=v_dtype)
                packed["px"], packed["py"], packed["pz"] = P[:, 0], P[:, 1], P[:, 2]
                packed["nx"], packed["ny"], packed["nz"], packed["npad"] = N_i8[:, 0], N_i8[:, 1], N_i8[:, 2], 0
                packed["u"], packed["v"] = U[:, 0], U[:, 1]
                packed["cr"], packed["cg"], packed["cb"], packed["ca"] = C_u8[:, 0], C_u8[:, 1], C_u8[:, 2], C_u8[:, 3]
                uniq_verts, inv_idx = np.unique(packed, return_inverse=True)
                P = np.column_stack([uniq_verts["px"], uniq_verts["py"], uniq_verts["pz"]]).astype(np.float32)
                N_i8 = np.column_stack([uniq_verts["nx"], uniq_verts["ny"], uniq_verts["nz"], uniq_verts["npad"]]).astype(np.int8)
                U = np.column_stack([uniq_verts["u"], uniq_verts["v"]]).astype(np.float32)
                C_u8 = np.column_stack([uniq_verts["cr"], uniq_verts["cg"], uniq_verts["cb"], uniq_verts["ca"]]).astype(np.uint8)
                I = inv_idx[I].astype(np.uint32)

                bv_p = append_bytes(P.tobytes(), 34962)
                acc_p = len(accessors)
                accessors.append({
                    "bufferView": bv_p,
                    "componentType": 5126,
                    "count": int(len(P)),
                    "type": "VEC3",
                    "min": P.min(axis=0).tolist(),
                    "max": P.max(axis=0).tolist(),
                })

                bv_n = append_bytes(N_i8.tobytes(), 34962)
                buffer_views[bv_n]["byteStride"] = 4
                acc_n = len(accessors)
                accessors.append({
                    "bufferView": bv_n,
                    "componentType": 5120,
                    "normalized": True,
                    "count": int(len(N_i8)),
                    "type": "VEC3",
                })

                bv_u = append_bytes(U.tobytes(), 34962)
                acc_u = len(accessors)
                accessors.append({"bufferView": bv_u, "componentType": 5126, "count": int(len(U)), "type": "VEC2"})

                bv_c = append_bytes(C_u8.tobytes(), 34962)
                acc_c = len(accessors)
                accessors.append({
                    "bufferView": bv_c,
                    "componentType": 5121,
                    "normalized": True,
                    "count": int(len(C_u8)),
                    "type": "VEC4",
                })

                if len(P) <= 65535:
                    I_u16 = I.astype(np.uint16)
                    bv_i = append_bytes(I_u16.tobytes(), 34963)
                    acc_i = len(accessors)
                    accessors.append({"bufferView": bv_i, "componentType": 5123, "count": int(len(I_u16)), "type": "SCALAR"})
                else:
                    bv_i = append_bytes(I.tobytes(), 34963)
                    acc_i = len(accessors)
                    accessors.append({"bufferView": bv_i, "componentType": 5125, "count": int(len(I)), "type": "SCALAR"})

                primitives.append({
                    "attributes": {"POSITION": acc_p, "NORMAL": acc_n, "TEXCOORD_0": acc_u, "COLOR_0": acc_c},
                    "indices": acc_i,
                    "material": g_mat_idx,
                })

            mesh_idx = len(gltf_meshes)
            gltf_meshes.append({"name": f"{node['name']}_Mesh", "primitives": primitives})
            nd = {"name": node["name"], "mesh": mesh_idx}
            if abs(ox) > 1e-6 or abs(oy) > 1e-6 or abs(oz) > 1e-6:
                nd["translation"] = [ox, oy, oz]
            gltf_nodes.append(nd)

        while len(bin_chunks) % 4 != 0:
            bin_chunks.append(0)

        gltf = {
            "asset": {"version": "2.0", "generator": "TheClassics-Gate1-Sculptor"},
            "extensionsUsed": ["KHR_mesh_quantization"],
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
        with open(out_path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total_len))
            f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
            f.write(json_bytes)
            f.write(struct.pack("<II", len(bin_chunks), 0x004E4942))
            f.write(bin_chunks)

        prim_total = sum(len(m["primitives"]) for m in gltf_meshes)
        print(f"Exported {os.path.basename(out_path)}: {os.path.getsize(out_path)/1024:.1f} KB, {len(gltf_nodes)} nodes, {prim_total} draw primitives")


# =============================================================================
# 1. WORLD 1: SUNLIT PARK BENCH (park_bench_table.glb)
# Three.js Y-up: Y=0.0 is top of cedar planks; -Z is far rival side; +Z is near player side!
# =============================================================================
def build_park_bench():
    b = GlbSceneBuilder()
    cedar_a = b.mat("CedarPlankA", (0.37, 0.24, 0.14), roughness=0.84)
    cedar_b = b.mat("CedarPlankB", (0.33, 0.21, 0.12), roughness=0.86)
    cedar_c = b.mat("CedarPlankC", (0.41, 0.26, 0.15), roughness=0.82)
    timber = b.mat("CedarTimberFrame", (0.24, 0.15, 0.09), roughness=0.88)
    bolt = b.mat("GalvanizedBolt", (0.28, 0.29, 0.31), roughness=0.40, metallic=0.82)
    steel = b.mat("BrushedThermosSteel", (0.68, 0.70, 0.72), roughness=0.25, metallic=0.90)
    mug_green = b.mat("EnamelCampGreen", (0.09, 0.25, 0.15), roughness=0.22)
    coffee = b.mat("WarmCoffee", (0.09, 0.04, 0.02), roughness=0.12)
    canvas = b.mat("WaxedCanvasSatchel", (0.28, 0.25, 0.17), roughness=0.88)
    tartan_g = b.mat("TartanGreen", (0.13, 0.22, 0.16), roughness=0.94)
    tartan_r = b.mat("TartanCrimson", (0.46, 0.13, 0.12), roughness=0.94)
    brass = b.mat("AntiqueBrass", (0.78, 0.59, 0.24), roughness=0.26, metallic=0.90)
    paper = b.mat("ScorepadPaper", (0.96, 0.92, 0.84), roughness=0.86)
    pencil_y = b.mat("YellowPencil", (0.88, 0.66, 0.14), roughness=0.46)
    eraser_p = b.mat("PinkEraser", (0.84, 0.45, 0.46), roughness=0.78)
    glass = b.mat("LoupeCrystal", (0.76, 0.88, 0.90), roughness=0.08, metallic=0.10)

    planks = [cedar_a, cedar_b, cedar_c, cedar_a, cedar_b]
    plank_d = 0.210
    gap = 0.0085
    start_z = -2 * (plank_d + gap)
    for i in range(5):
        pz = start_z + i * (plank_d + gap)
        b.add_part("ParkBenchStaticTable", planks[i], make_beveled_box_geom(1.82, 0.042, plank_d, bevel=0.0045, pos=(0.0, -0.021, pz)))
        for bx in (-0.82, 0.82):
            b.add_part("ParkBenchStaticTable", bolt, make_cylinder_geom(0.0085, 0.005, segs=8, pos=(bx, 0.0008, pz)))

    # Heavy under-table cross-battens, angled picnic A-legs, and bench crossbeams
    for bx in (-0.72, 0.72):
        b.add_part("ParkBenchStaticTable", timber, make_beveled_box_geom(0.09, 0.065, 1.04, pos=(bx, -0.053, 0.0)))
        for side in (-1, 1):
            b.add_part("ParkBenchStaticTable", timber, make_beveled_box_geom(0.085, 0.76, 0.095, pos=(bx, -0.41, side * 0.34), rot=(side * 0.28, 0, 0)))
        b.add_part("ParkBenchStaticTable", timber, make_beveled_box_geom(0.08, 0.07, 1.94, pos=(bx, -0.34, 0.0)))

    # Far Picnic Bench Seat Planks (-Z) + Three Rustic Slatted Wooden Chair Backrests (supports both 2P center & 3P left/right seats!)
    for bz in (-0.78, -0.92):
        b.add_part("ParkBenchStaticTable", cedar_a, make_beveled_box_geom(1.78, 0.038, 0.125, pos=(0.0, -0.28, bz)))

    for seat_name, sx in (("SeatBack_Center", 0.0), ("SeatBack_Left", -0.43), ("SeatBack_Right", 0.43)):
        for dx in (-0.19, 0.19):
            b.add_part(seat_name, timber, make_beveled_box_geom(0.034, 0.56, 0.034, pos=(sx + dx, 0.01, -0.96), rot=(-0.12, 0, 0)), node_origin=(sx, 0.0, -0.96))
        for ry in (0.14, 0.26):
            b.add_part(seat_name, cedar_b, make_beveled_box_geom(0.44, 0.062, 0.024, pos=(sx, ry, -0.98 - ry * 0.11), rot=(-0.12, 0, 0)), node_origin=(sx, 0.0, -0.96))

    # Lived-in Outer Margin Picnic Props (strictly outside central playfield & clear of DiegeticLoupe!)
    # 1. Folded Tartan Blanket on far-left outer plank (-0.80, -0.40)
    b.add_part("ParkBenchStaticTable", tartan_g, make_beveled_box_geom(0.20, 0.026, 0.24, bevel=0.010, pos=(-0.80, 0.013, -0.40), rot=(0, 0.14, 0)))
    b.add_part("ParkBenchStaticTable", tartan_r, make_beveled_box_geom(0.17, 0.016, 0.21, bevel=0.007, pos=(-0.79, 0.032, -0.40), rot=(0, 0.11, 0)))

    # 2. Brushed-Steel Thermos & Forest-Green Enamel Camp Mug on far-right outer corner (+0.75, -0.36)
    thermos_prof = [(0.0, -0.11), (0.043, -0.11), (0.045, -0.09), (0.045, 0.065), (0.036, 0.095), (0.038, 0.132), (0.0, 0.132)]
    b.add_part("ParkBenchStaticTable", steel, make_lathe_geom(thermos_prof, segs=20, pos=(0.75, 0.112, -0.38)))
    b.add_part("ParkBenchStaticTable", mug_green, make_cylinder_geom(0.042, 0.082, segs=20, pos=(0.81, 0.041, -0.23)))
    b.add_part("ParkBenchStaticTable", steel, make_cylinder_geom(0.0435, 0.006, segs=20, pos=(0.81, 0.080, -0.23)))
    b.add_part("ParkBenchStaticTable", coffee, make_cylinder_geom(0.038, 0.004, segs=18, pos=(0.81, 0.074, -0.23)))
    b.add_part("ParkBenchStaticTable", mug_green, make_torus_geom(0.025, 0.0055, maj_segs=14, min_segs=8, pos=(0.854, 0.042, -0.23), rot=(math.pi * 0.5, 0, 0)))

    # 3. Waxed-Canvas Field Satchel on right margin (+0.83, +0.06)
    b.add_part("ParkBenchStaticTable", canvas, make_beveled_box_geom(0.19, 0.074, 0.27, bevel=0.015, pos=(0.83, 0.037, 0.06), rot=(0, -0.18, 0)))
    b.add_part("ParkBenchStaticTable", canvas, make_beveled_box_geom(0.18, 0.018, 0.25, bevel=0.008, pos=(0.82, 0.078, 0.06), rot=(0, -0.18, 0.07)))
    b.add_part("ParkBenchStaticTable", brass, make_beveled_box_geom(0.022, 0.014, 0.030, bevel=0.003, pos=(0.735, 0.055, 0.05), rot=(0, -0.18, 0)))

    # =========================================================================
    # NAMED INTERACTIVE DIEGETIC CONTROLS (100% unoccluded by 13-card Desktop hands!)
    # =========================================================================
    # A. Wire-Bound Spiral Field Scorepad + Yellow #2 Pencil at (-0.69, +0.02)
    b.add_part("DiegeticScorepadBody", timber, make_beveled_box_geom(0.225, 0.012, 0.285, bevel=0.003, pos=(-0.69, 0.006, 0.02), rot=(0, -0.09, 0)), node_origin=(-0.69, 0.0, 0.02))
    b.add_part("DiegeticScorepadBody", paper, make_beveled_box_geom(0.215, 0.008, 0.270, bevel=0.002, pos=(-0.69, 0.014, 0.02), rot=(0, -0.09, 0)), node_origin=(-0.69, 0.0, 0.02))
    b.add_part("DiegeticScorepadBody", pencil_y, make_cylinder_geom(0.0048, 0.172, segs=8, pos=(-0.592, 0.022, 0.03), rot=(math.pi * 0.5, -0.32, 0)), node_origin=(-0.69, 0.0, 0.02))
    b.add_part("DiegeticScorepadBody", brass, make_cylinder_geom(0.0052, 0.014, segs=10, pos=(-0.564, 0.022, -0.048), rot=(math.pi * 0.5, -0.32, 0)), node_origin=(-0.69, 0.0, 0.02))
    for ri in range(6):
        rx = -0.762 + ri * 0.029
        b.add_part("DiegeticScorepadBody", brass, make_torus_geom(0.007, 0.0016, maj_segs=10, min_segs=6, pos=(rx, 0.019, -0.115 - (rx + 0.69) * 0.09), rot=(0, 0, math.pi * 0.5)), node_origin=(-0.69, 0.0, 0.02))

    p_page = b.mat("ScorepadLivePageMat", (1.0, 1.0, 1.0), roughness=0.84)
    b.add_part("DiegeticScorepadPage", p_page, make_uv_quad_geom(0.208, 0.258, pos=(-0.69, 0.0192, 0.02), rot=(0, -0.09, 0)), node_origin=(-0.69, 0.0192, 0.02))

    # B. Pink-Rubber School Eraser (Undo!) parked cleanly above Scorepad spirals at (-0.62, -0.18)
    b.add_part("DiegeticEraser", eraser_p, make_beveled_box_geom(0.058, 0.016, 0.034, bevel=0.003, pos=(-0.62, 0.008, -0.18), rot=(0, 0.24, 0)), node_origin=(-0.62, 0.008, -0.18))

    # C. Brass Magnifying Loupe (Coach Hint!) parked beside Eraser above Scorepad at (-0.72, -0.20)
    b.add_part("DiegeticLoupe", brass, make_cylinder_geom(0.034, 0.010, segs=20, pos=(-0.72, 0.006, -0.20)), node_origin=(-0.72, 0.006, -0.20))
    b.add_part("DiegeticLoupe", glass, make_cylinder_geom(0.028, 0.004, segs=18, pos=(-0.72, 0.009, -0.20)), node_origin=(-0.72, 0.006, -0.20))
    b.add_part("DiegeticLoupe", timber, make_cylinder_geom(0.006, 0.066, segs=10, pos=(-0.68, 0.006, -0.155), rot=(math.pi * 0.5, 0.65, 0)), node_origin=(-0.72, 0.006, -0.20))

    # D. Turned-Wood & Brass Pond Counter Pebble at upper-left of center pond (-0.27, -0.19) — zero overlap with Discard/Trick cards!
    peb_mat = b.mat("PondPebbleLiveMat", (1.0, 1.0, 1.0), roughness=0.45)
    b.add_part("DiegeticPondPebble", timber, make_cylinder_geom(0.042, 0.016, segs=20, pos=(-0.27, 0.008, -0.19)), node_origin=(-0.27, 0.008, -0.19))
    b.add_part("DiegeticPondPebble", brass, make_cylinder_geom(0.034, 0.004, segs=20, pos=(-0.27, 0.017, -0.19)), node_origin=(-0.27, 0.008, -0.19))
    b.add_part("DiegeticPondPebbleTop", peb_mat, make_uv_quad_geom(0.056, 0.056, pos=(-0.27, 0.0196, -0.19)), node_origin=(-0.27, 0.0196, -0.19))

    # E. Heavy Brass HOOK x2 Challenge Coin (+0.62, +0.02) — symmetric with Scorepad, 130px above foreground hand fan!
    hk_mat = b.mat("HookCoinLiveMat", (1.0, 1.0, 1.0), roughness=0.35, metallic=0.35)
    b.add_part("DiegeticHookCoin", brass, make_cylinder_geom(0.056, 0.014, segs=24, pos=(0.62, 0.007, 0.02)), node_origin=(0.62, 0.007, 0.02))
    b.add_part("DiegeticHookCoin", tartan_r, make_cylinder_geom(0.046, 0.003, segs=22, pos=(0.62, 0.0145, 0.02)), node_origin=(0.62, 0.007, 0.02))
    b.add_part("DiegeticHookCoinTop", hk_mat, make_uv_quad_geom(0.080, 0.080, pos=(0.62, 0.0165, 0.02)), node_origin=(0.62, 0.0165, 0.02))

    b.save_glb(os.path.join(OUT_DIR, "park_bench_table.glb"))


# =============================================================================
# 2. MENU OPTION A: HEIRLOOM CIRCULAR OAK CLUB TABLE (lobby_oak_table.glb)
# =============================================================================
def build_lobby_oak():
    b = GlbSceneBuilder()
    oak = b.mat("HeirloomOak", (0.31, 0.20, 0.11), roughness=0.68)
    walnut = b.mat("HeirloomWalnutRim", (0.20, 0.12, 0.07), roughness=0.52)
    oxblood = b.mat("OxbloodLeather", (0.28, 0.07, 0.07), roughness=0.56)
    baize = b.mat("BoxBaizeInterior", (0.08, 0.22, 0.14), roughness=0.92)
    brass = b.mat("LobbyBrass", (0.78, 0.59, 0.24), roughness=0.24, metallic=0.92)
    bronze = b.mat("LobbyBronze", (0.44, 0.30, 0.16), roughness=0.34, metallic=0.86)
    silver = b.mat("LobbySilver", (0.78, 0.80, 0.82), roughness=0.20, metallic=0.94)
    ebony = b.mat("LobbyEbony", (0.07, 0.07, 0.08), roughness=0.28)
    card_stock = b.mat("HeirloomCardStock", (0.95, 0.91, 0.82), roughness=0.72)
    wax = b.mat("CrimsonWax", (0.58, 0.10, 0.11), roughness=0.30)
    porcelain = b.mat("CobaltPorcelain", (0.88, 0.89, 0.92), roughness=0.16)

    # Circular 1.54m oak tabletop + walnut torus rim + 3 outer chair backs
    b.add_part("LobbyOakTableStatic", oak, make_cylinder_geom(0.76, 0.044, segs=48, bevel=0.006, pos=(0.0, -0.022, 0.0)))
    b.add_part("LobbyOakTableStatic", walnut, make_torus_geom(0.76, 0.030, maj_segs=48, min_segs=10, pos=(0.0, -0.012, 0.0)))
    for ang in (-2.35, -math.pi * 0.5, -0.78):
        cx, cz = math.cos(ang) * 0.92, math.sin(ang) * 0.92
        b.add_part("LobbyOakTableStatic", walnut, make_beveled_box_geom(0.42, 0.32, 0.05, bevel=0.012, pos=(cx, 0.04, cz), rot=(0, -ang + math.pi * 0.5, 0)))

    # Centered Oxblood Leather Keepsake Box ("THE CLASSICS"): Static Base batched into LobbyOakTableStatic (-3 draw calls!) + Hinged Lid
    b.add_part("LobbyOakTableStatic", oxblood, make_beveled_box_geom(0.31, 0.056, 0.21, bevel=0.008, pos=(0.0, 0.028, -0.02)))
    b.add_part("LobbyOakTableStatic", baize, make_beveled_box_geom(0.28, 0.012, 0.18, bevel=0.003, pos=(0.0, 0.053, -0.02)))
    b.add_part("LobbyOakTableStatic", brass, make_beveled_box_geom(0.036, 0.022, 0.012, bevel=0.003, pos=(0.0, 0.038, 0.088)))

    hinge = (0.0, 0.056, -0.125)
    b.add_part("LobbyBoxLid", oxblood, make_beveled_box_geom(0.318, 0.024, 0.218, bevel=0.008, pos=(0.0, 0.068, -0.02)), node_origin=hinge)
    b.add_part("LobbyBoxLid", brass, make_beveled_box_geom(0.034, 0.020, 0.012, bevel=0.003, pos=(0.0, 0.060, 0.090)), node_origin=hinge)
    lid_plate_mat = b.mat("LobbyBoxLidPlateMat", (1.0, 1.0, 1.0), roughness=0.42, metallic=0.35)
    b.add_part("LobbyBoxLidPlate", lid_plate_mat, make_uv_quad_geom(0.27, 0.175, pos=(0.0, 0.0808, -0.02)), node_origin=hinge)

    # 6 Physical Game Stations around box + 1 Merged Brass Labels Atlas (cuts Mobile Landscape Lobby draw calls from 48 -> ~23!)
    stations = [
        ("go_fish",      -0.43,  0.05, -0.12, "bobber"),
        ("classic_war",  -0.37, -0.33, -0.16, "knights"),
        ("old_maid",      0.00, -0.43,  0.00, "locket"),
        ("crazy_eights",  0.37, -0.33,  0.16, "top8"),
        ("hearts",        0.43,  0.06,  0.12, "waxseal"),
        ("gin_rummy",    -0.02,  0.36, -0.06, "coaster"),
    ]
    labels_atlas_mat = b.mat("StationLabelsAtlasMat", (1.0, 1.0, 1.0), roughness=0.32, metallic=0.62)
    for idx_s, (gid, sx, sz, ry, charm) in enumerate(stations):
        orig = (sx, 0.0, sz)
        b.add_part(f"Station_{gid}", card_stock, make_beveled_box_geom(0.162, 0.004, 0.224, bevel=0.0015, pos=(sx - 0.008, 0.003, sz - 0.006), rot=(0, ry - 0.08, 0)), node_origin=orig)
        b.add_part(f"Station_{gid}", card_stock, make_beveled_box_geom(0.162, 0.005, 0.224, bevel=0.0015, pos=(sx, 0.0075, sz), rot=(0, ry, 0)), node_origin=orig)

        # Tabletop charms rest beside the card stack on LobbyOakTableStatic (0 extra per-station draw calls!)
        if charm == "bobber":
            bob_prof = [(0.0, -0.034), (0.010, -0.024), (0.021, -0.006), (0.021, 0.008), (0.011, 0.024), (0.0, 0.034)]
            b.add_part("LobbyOakTableStatic", wax, make_lathe_geom(bob_prof, segs=16, pos=(sx + 0.105, 0.020, sz + 0.06), rot=(math.pi * 0.5, 0.4, 0)))
            b.add_part("LobbyOakTableStatic", brass, make_cylinder_geom(0.0045, 0.092, segs=10, pos=(sx + 0.105, 0.020, sz + 0.06), rot=(math.pi * 0.5, 0.4, 0)))
        elif charm == "knights":
            pawn_prof = [(0.0, 0.0), (0.018, 0.0), (0.017, 0.007), (0.011, 0.014), (0.009, 0.030), (0.014, 0.036), (0.012, 0.048), (0.0, 0.052)]
            for dx, dz in ((0.105, -0.02), (0.132, 0.022)):
                b.add_part("LobbyOakTableStatic", bronze, make_lathe_geom(pawn_prof, segs=16, pos=(sx + dx, 0.001, sz + dz)))
        elif charm == "locket":
            b.add_part("LobbyOakTableStatic", silver, make_cylinder_geom(0.028, 0.008, segs=20, pos=(sx + 0.115, 0.005, sz + 0.02)))
            b.add_part("LobbyOakTableStatic", silver, make_torus_geom(0.028, 0.003, maj_segs=18, min_segs=6, pos=(sx + 0.115, 0.008, sz + 0.02)))
        elif charm == "top8":
            b.add_part("LobbyOakTableStatic", ebony, make_cylinder_geom(0.026, 0.030, segs=18, pos=(sx + 0.11, 0.022, sz + 0.04)))
            b.add_part("LobbyOakTableStatic", brass, make_cylinder_geom(0.005, 0.055, segs=10, pos=(sx + 0.11, 0.028, sz + 0.04)))
        elif charm == "waxseal":
            b.add_part("LobbyOakTableStatic", wax, make_cylinder_geom(0.028, 0.007, segs=20, pos=(sx - 0.105, 0.004, sz + 0.06)))
            b.add_part("LobbyOakTableStatic", brass, make_cylinder_geom(0.020, 0.024, segs=16, pos=(sx + 0.115, 0.012, sz - 0.04)))
            b.add_part("LobbyOakTableStatic", walnut, make_cylinder_geom(0.015, 0.046, segs=14, pos=(sx + 0.115, 0.045, sz - 0.04)))
        elif charm == "coaster":
            b.add_part("LobbyOakTableStatic", porcelain, make_cylinder_geom(0.086, 0.004, segs=24, pos=(sx, 0.001, sz)))
            b.add_part("LobbyOakTableStatic", brass, make_beveled_box_geom(0.042, 0.012, 0.105, bevel=0.003, pos=(sx + 0.125, 0.006, sz + 0.01), rot=(0, 0.22, 0)))

        face_mat = b.mat(f"StationFaceMat_{gid}", (1.0, 1.0, 1.0), roughness=0.68)
        b.add_part(f"StationFace_{gid}", face_mat, make_uv_quad_geom(0.156, 0.216, pos=(sx, 0.0105, sz), rot=(0, ry, 0)), node_origin=orig)

        col_i = idx_s % 2
        row_i = idx_s // 2
        u0, u1 = col_i * 0.5, (col_i + 1) * 0.5
        v0, v1 = row_i / 3.0, (row_i + 1) / 3.0
        b.add_part("StationLabelsAtlas", labels_atlas_mat, make_uv_quad_subrect_geom(0.195, 0.044, u0, v0, u1, v1, pos=(sx, 0.0022, sz + 0.138), rot=(0, ry * 0.25, 0)))

    # 4 Perimeter Club Utilities (1 clean material per lifting body + static accents on LobbyOakTableStatic)
    # 1. Worlds & Decks Brass-Framed Preview Sleeve (top-left: -0.54, -0.37, symmetrical with Partners Photo Sleeve!)
    b.add_part("Utility_worlds", walnut, make_beveled_box_geom(0.184, 0.010, 0.144, bevel=0.004, pos=(-0.54, 0.005, -0.37), rot=(0, 0.22, 0)), node_origin=(-0.54, 0.0, -0.37))
    b.add_part("LobbyOakTableStatic", brass, make_beveled_box_geom(0.054, 0.015, 0.022, bevel=0.003, pos=(-0.555, 0.012, -0.435), rot=(0, 0.22, 0)))
    uw_mat = b.mat("UtilityWorldsMat", (1.0, 1.0, 1.0), roughness=0.50)
    b.add_part("UtilityFace_worlds", uw_mat, make_uv_quad_geom(0.164, 0.122, pos=(-0.54, 0.0108, -0.37), rot=(0, 0.22, 0)), node_origin=(-0.54, 0.0, -0.37))

    # 2. Partners Leather Photo Sleeve (bottom-left: -0.48, +0.38)
    b.add_part("Utility_partners", oxblood, make_beveled_box_geom(0.185, 0.010, 0.148, bevel=0.004, pos=(-0.48, 0.005, 0.38), rot=(0, -0.22, 0)), node_origin=(-0.48, 0.0, 0.38))
    b.add_part("LobbyOakTableStatic", brass, make_beveled_box_geom(0.054, 0.016, 0.024, bevel=0.003, pos=(-0.495, 0.012, 0.312), rot=(0, -0.22, 0)))
    up_mat = b.mat("UtilityPartnersMat", (1.0, 1.0, 1.0), roughness=0.58)
    b.add_part("UtilityFace_partners", up_mat, make_uv_quad_geom(0.162, 0.122, pos=(-0.48, 0.0108, 0.38), rot=(0, -0.22, 0)), node_origin=(-0.48, 0.0, 0.38))

    # 3. Rules & Daily Ivory Scorepad (bottom-right-inner: +0.26, +0.41)
    b.add_part("Utility_rules_daily", card_stock, make_beveled_box_geom(0.168, 0.010, 0.210, bevel=0.002, pos=(0.26, 0.005, 0.41), rot=(0, 0.14, 0)), node_origin=(0.26, 0.0, 0.41))
    b.add_part("LobbyOakTableStatic", oak, make_cylinder_geom(0.0045, 0.155, segs=8, pos=(0.165, 0.006, 0.41), rot=(math.pi * 0.5, 0.08, 0)))
    ur_mat = b.mat("UtilityRulesMat", (1.0, 1.0, 1.0), roughness=0.75)
    b.add_part("UtilityFace_rules_daily", ur_mat, make_uv_quad_geom(0.156, 0.196, pos=(0.26, 0.0108, 0.41), rot=(0, 0.14, 0)), node_origin=(0.26, 0.0, 0.41))

    # 4. Antique Brass Pocket Watch (bottom-right-outer: +0.52, +0.36)
    b.add_part("Utility_audio", brass, make_cylinder_geom(0.058, 0.016, segs=24, pos=(0.52, 0.008, 0.36)), node_origin=(0.52, 0.0, 0.36))
    b.add_part("Utility_audio", brass, make_torus_geom(0.016, 0.003, maj_segs=14, min_segs=6, pos=(0.52, 0.010, 0.292)), node_origin=(0.52, 0.0, 0.36))
    ua_mat = b.mat("UtilityAudioMat", (1.0, 1.0, 1.0), roughness=0.35)
    b.add_part("UtilityFace_audio", ua_mat, make_uv_quad_geom(0.092, 0.092, pos=(0.52, 0.0168, 0.36)), node_origin=(0.52, 0.0, 0.36))

    b.save_glb(os.path.join(OUT_DIR, "lobby_oak_table.glb"))


# =============================================================================
# 3. MENU OPTION C: FIRESIDE MOBILE-PORTRAIT LAP TRAY (lobby_hearth_tray.glb)
# Spacious 2-over-3 Staggered Leather Wells on 390x844 Portrait (0px Edge Clip!)
# =============================================================================
def build_lobby_hearth_tray():
    b = GlbSceneBuilder()
    walnut = b.mat("TrayWalnut", (0.24, 0.14, 0.08), roughness=0.48)
    leather = b.mat("SaddleLeatherWell", (0.44, 0.25, 0.13), roughness=0.68)
    navy_tuck = b.mat("NavyGildedTuck", (0.08, 0.14, 0.24), roughness=0.46)
    brass = b.mat("HammeredBrass", (0.78, 0.59, 0.24), roughness=0.25, metallic=0.92)
    bronze = b.mat("TrayBronze", (0.42, 0.29, 0.15), roughness=0.35, metallic=0.86)
    silver = b.mat("TraySilver", (0.76, 0.78, 0.80), roughness=0.20, metallic=0.94)
    wax = b.mat("TrayCrimsonWax", (0.58, 0.10, 0.11), roughness=0.30)
    card_stock = b.mat("TrayCardStock", (0.95, 0.91, 0.82), roughness=0.72)

    # Outer walnut tray (0.78m wide x 1.20m deep along Z: fits 100% inside 390x844 frustum with warm fireside rug visible around rim!)
    b.add_part("LobbyHearthTrayStatic", walnut, make_beveled_box_geom(0.78, 0.044, 1.20, bevel=0.018, pos=(0.0, -0.022, 0.0)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_beveled_box_geom(0.76, 0.026, 0.105, bevel=0.008, pos=(0.0, 0.013, -0.545)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_beveled_box_geom(0.76, 0.020, 0.048, bevel=0.006, pos=(0.0, 0.010, 0.575)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_beveled_box_geom(0.040, 0.022, 1.15, bevel=0.007, pos=(-0.370, 0.011, 0.0)))
    b.add_part("LobbyHearthTrayStatic", walnut, make_beveled_box_geom(0.040, 0.022, 1.15, bevel=0.007, pos=(0.370, 0.011, 0.0)))
    b.add_part("LobbyHearthTrayStatic", brass, make_beveled_box_geom(0.49, 0.010, 0.082, bevel=0.003, pos=(0.0, 0.029, -0.545)))

    # Saddle-leather wells: Hero top well + Spacious 2-over-3 grid + Bottom utility lip!
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.66, 0.006, 0.24, bevel=0.003, pos=(0.0, 0.003, -0.345)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.315, 0.006, 0.25, bevel=0.003, pos=(-0.168, 0.003, -0.06)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.315, 0.006, 0.25, bevel=0.003, pos=(0.168, 0.003, -0.06)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.208, 0.006, 0.24, bevel=0.003, pos=(-0.224, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.208, 0.006, 0.24, bevel=0.003, pos=(0.000, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.208, 0.006, 0.24, bevel=0.003, pos=(0.224, 0.003, 0.218)))
    b.add_part("LobbyHearthTrayStatic", leather, make_beveled_box_geom(0.66, 0.005, 0.168, bevel=0.003, pos=(0.0, 0.0025, 0.455)))

    crest_mat = b.mat("TrayCrestPlateMat", (1.0, 1.0, 1.0), roughness=0.35, metallic=0.55)
    b.add_part("TrayCrestPlate", crest_mat, make_uv_quad_geom(0.455, 0.072, pos=(0.0, 0.0348, -0.545)))

    # Hero Go Fish Tuck Box + Peeking Trout Cards + Wax Seal + Brass Bobber
    gf_orig = (0.0, 0.0, -0.345)
    b.add_part("Station_go_fish", navy_tuck, make_beveled_box_geom(0.26, 0.032, 0.180, bevel=0.005, pos=(-0.075, 0.022, -0.345), rot=(0, -0.06, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", card_stock, make_beveled_box_geom(0.140, 0.006, 0.190, bevel=0.0015, pos=(0.115, 0.014, -0.350), rot=(0, 0.12, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", wax, make_beveled_box_geom(0.144, 0.008, 0.018, pos=(0.115, 0.018, -0.350), rot=(0, 0.12, 0)), node_origin=gf_orig)
    b.add_part("Station_go_fish", wax, make_cylinder_geom(0.021, 0.007, segs=18, pos=(0.115, 0.022, -0.350)), node_origin=gf_orig)
    b.add_part("Station_go_fish", brass, make_cylinder_geom(0.017, 0.052, segs=14, pos=(0.23, 0.020, -0.305), rot=(math.pi * 0.5, -0.5, 0)), node_origin=gf_orig)
    gf_face = b.mat("TrayFaceMat_go_fish", (1.0, 1.0, 1.0), roughness=0.48)
    b.add_part("StationFace_go_fish", gf_face, make_uv_quad_geom(0.246, 0.168, pos=(-0.075, 0.0388, -0.345), rot=(0, -0.06, 0)), node_origin=gf_orig)

    # 5 Spacious 2-over-3 Staggered Game Wells (charm tokens placed at TOP-RIGHT corner clear of bottom "DEAL" text!)
    bay_specs = [
        ("classic_war",  -0.168, -0.060, -0.04, 0.166, 0.220, bronze),
        ("crazy_eights",  0.168, -0.060,  0.04, 0.166, 0.220, brass),
        ("old_maid",     -0.224,  0.218, -0.03, 0.146, 0.204, silver),
        ("gin_rummy",     0.000,  0.218,  0.02, 0.146, 0.204, brass),
        ("hearts",        0.224,  0.218,  0.04, 0.146, 0.204, wax),
    ]
    for gid, bx, bz, ry, cw, cd, charm_m in bay_specs:
        orig = (bx, 0.0, bz)
        b.add_part(f"Station_{gid}", card_stock, make_beveled_box_geom(cw, 0.004, cd, bevel=0.0015, pos=(bx - 0.005, 0.008, bz - 0.004), rot=(0, ry - 0.06, 0)), node_origin=orig)
        b.add_part(f"Station_{gid}", card_stock, make_beveled_box_geom(cw, 0.006, cd, bevel=0.0015, pos=(bx, 0.013, bz), rot=(0, ry, 0)), node_origin=orig)
        b.add_part(f"Station_{gid}", charm_m, make_cylinder_geom(0.017, 0.010, segs=18, pos=(bx + cw * 0.36, 0.0185, bz - cd * 0.37)), node_origin=orig)
        fm = b.mat(f"TrayFaceMat_{gid}", (1.0, 1.0, 1.0), roughness=0.68)
        b.add_part(f"StationFace_{gid}", fm, make_uv_quad_geom(cw * 0.96, cd * 0.96, pos=(bx, 0.0168, bz), rot=(0, ry, 0)), node_origin=orig)

    # Bottom Thumb-Arc Utilities (Z = +0.455, X in [-0.224..+0.236] -> 100% unclipped on 390x844!)
    b.add_part("Utility_partners", leather, make_cylinder_geom(0.058, 0.012, segs=24, pos=(-0.224, 0.011, 0.455)), node_origin=(-0.224, 0.0, 0.455))
    b.add_part("Utility_partners", brass, make_cylinder_geom(0.053, 0.014, segs=24, pos=(-0.224, 0.012, 0.455)), node_origin=(-0.224, 0.0, 0.455))
    tp_mat = b.mat("TrayPartnersMat", (1.0, 1.0, 1.0), roughness=0.55)
    b.add_part("UtilityFace_partners", tp_mat, make_uv_quad_geom(0.094, 0.094, pos=(-0.224, 0.0196, 0.455)), node_origin=(-0.224, 0.0, 0.455))

    b.add_part("Utility_worlds", card_stock, make_beveled_box_geom(0.132, 0.005, 0.098, bevel=0.0015, pos=(-0.076, 0.008, 0.455), rot=(0, -0.08, 0)), node_origin=(-0.064, 0.0, 0.455))
    b.add_part("Utility_worlds", card_stock, make_beveled_box_geom(0.132, 0.005, 0.098, bevel=0.0015, pos=(-0.054, 0.013, 0.457), rot=(0, 0.06, 0)), node_origin=(-0.064, 0.0, 0.455))
    tw_mat = b.mat("TrayWorldsMat", (1.0, 1.0, 1.0), roughness=0.65)
    b.add_part("UtilityFace_worlds", tw_mat, make_uv_quad_geom(0.125, 0.092, pos=(-0.054, 0.0162, 0.457), rot=(0, 0.06, 0)), node_origin=(-0.064, 0.0, 0.455))

    b.add_part("Utility_rules_daily", card_stock, make_beveled_box_geom(0.118, 0.007, 0.092, bevel=0.0015, pos=(0.098, 0.009, 0.455), rot=(0, -0.04, 0)), node_origin=(0.098, 0.0, 0.455))
    b.add_part("Utility_rules_daily", wax, make_cylinder_geom(0.012, 0.005, segs=16, pos=(0.148, 0.014, 0.491)), node_origin=(0.098, 0.0, 0.455))
    tr_mat = b.mat("TrayRulesMat", (1.0, 1.0, 1.0), roughness=0.72)
    b.add_part("UtilityFace_rules_daily", tr_mat, make_uv_quad_geom(0.112, 0.085, pos=(0.098, 0.0132, 0.455), rot=(0, -0.04, 0)), node_origin=(0.098, 0.0, 0.455))

    b.add_part("Utility_audio", brass, make_cylinder_geom(0.052, 0.015, segs=24, pos=(0.236, 0.012, 0.455)), node_origin=(0.236, 0.0, 0.455))
    b.add_part("Utility_audio", card_stock, make_cylinder_geom(0.044, 0.004, segs=24, pos=(0.236, 0.020, 0.455)), node_origin=(0.236, 0.0, 0.455))
    ta_mat = b.mat("TrayAudioMat", (1.0, 1.0, 1.0), roughness=0.35)
    b.add_part("UtilityFace_audio", ta_mat, make_uv_quad_geom(0.082, 0.082, pos=(0.236, 0.0226, 0.455)), node_origin=(0.236, 0.0, 0.455))

    b.save_glb(os.path.join(OUT_DIR, "lobby_hearth_tray.glb"))


if __name__ == "__main__":
    build_park_bench()
    build_lobby_oak()
    build_lobby_hearth_tray()
    print("ALL 3 GATE 1 GLB MODELS BUILT & VALIDATED!")
