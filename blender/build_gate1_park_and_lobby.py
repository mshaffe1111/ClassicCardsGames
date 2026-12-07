"""
Blender 5.3.0 — Gate 1 Vertical Slice Bespoke 3D Table & Diegetic Start Menus
Exports (with strict low-draw-call merged static bases + named interactive raycast nodes):
  1. public/models/park_bench_table.glb   — World 1: Sunlit Park Bench (5 slatted Western Red Cedar planks,
     attached picnic benches, tartan blanket, thermos, enamel camp mug, canvas satchel, plus named interactive
     DiegeticScorepad, DiegeticEraser, DiegeticLoupe, DiegeticPondPebble, DiegeticHookCoin)
  2. public/models/lobby_oak_table.glb    — Menu Option A (Desktop/Landscape): Heirloom circular oak parlor table,
     hinged oxblood leather "THE CLASSICS" keepsake box (LobbyBoxBase + LobbyBoxLid), 6 named physical game-card
     stations with 3D charms, and 4 named perimeter utility props.
  3. public/models/lobby_hearth_tray.glb  — Menu Option C (Mobile Portrait 390x844): Carved walnut & hammered-brass
     fireside lap tray with spacious 2-over-3 staggered stitched-leather wells, hero tilted Go Fish tuck box,
     riveted brass crest, and bottom thumb-arc utility props.
"""
import math
import os
import bpy
import bmesh

OUT_DIR = r"c:\Users\mshaf\Downloads\AntiGravity\ClassicCardGames\public\models"
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.55, metallic=0.0, coat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def add_beveled_box(name, size, loc, mat, rot=(0, 0, 0), bevel_width=0.006, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0] * 0.5, size[1] * 0.5, size[2] * 0.5)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = bevel_width
    mod.segments = segs
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def add_uv_top_plane(name, w, d, loc, mat, rot=(0, 0, 0)):
    """Creates a clean 0..1 UV-mapped top quad for crisp CanvasTexture painting in Three.js."""
    bm = bmesh.new()
    hw, hd = w * 0.5, d * 0.5
    # Blender local XY plane: (-hw,-hd) bottom-left, (+hw,-hd) bottom-right, (+hw,+hd) top-right, (-hw,+hd) top-left
    v0 = bm.verts.new((-hw, -hd, 0.0))
    v1 = bm.verts.new((hw, -hd, 0.0))
    v2 = bm.verts.new((hw, hd, 0.0))
    v3 = bm.verts.new((-hw, hd, 0.0))
    face = bm.faces.new((v0, v1, v2, v3))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop, uv in zip(face.loops, uvs):
        loop[uv_layer].uv = uv
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    obj.data.materials.append(mat)
    return obj


def add_cylinder(name, radius, depth, loc, mat, rot=(0, 0, 0), verts=28):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def join_objects(objs, target_name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    merged = bpy.context.active_object
    merged.name = target_name
    return merged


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
    print(f"Exported {filename}: {os.path.getsize(path) / 1024:.1f} KB")


# =============================================================================
# 1. SUNLIT PARK BENCH (park_bench_table.glb)
# Coordinate note: Blender (X, Y, Z) -> glTF Y-up (X, Z, -Y)
# So Blender Z=0 is table top surface (Three.js Y=0),
# Blender +Y is FAR edge away from player (Three.js -Z),
# Blender -Y is NEAR edge toward player (Three.js +Z)!
# =============================================================================
def build_park_bench_table():
    reset_scene()
    cedar_planks = [
        make_mat("CedarPlankA", (0.36, 0.23, 0.13), roughness=0.84),
        make_mat("CedarPlankB", (0.33, 0.21, 0.12), roughness=0.86),
        make_mat("CedarPlankC", (0.39, 0.25, 0.14), roughness=0.82),
    ]
    m_frame = make_mat("CedarTimberFrame", (0.24, 0.15, 0.09), roughness=0.88)
    m_bolt = make_mat("GalvanizedBolt", (0.28, 0.29, 0.30), roughness=0.42, metallic=0.82)
    m_steel = make_mat("BrushedThermosSteel", (0.64, 0.66, 0.68), roughness=0.26, metallic=0.90)
    m_mug = make_mat("EnamelCampGreen", (0.09, 0.24, 0.14), roughness=0.22, coat=0.65)
    m_coffee = make_mat("WarmCoffee", (0.10, 0.05, 0.02), roughness=0.12, coat=0.85)
    m_canvas = make_mat("WaxedCanvasSatchel", (0.27, 0.24, 0.17), roughness=0.88)
    m_tartan = make_mat("TartanBlanket", (0.14, 0.22, 0.16), roughness=0.94)
    m_tartan_stripe = make_mat("TartanCrimson", (0.44, 0.13, 0.11), roughness=0.94)
    m_brass = make_mat("AntiqueBrass", (0.76, 0.57, 0.23), roughness=0.26, metallic=0.90)
    m_paper = make_mat("ScorepadPaper", (0.95, 0.91, 0.82), roughness=0.86)
    m_pencil = make_mat("YellowPencil", (0.86, 0.65, 0.14), roughness=0.45)
    m_eraser = make_mat("PinkEraser", (0.82, 0.44, 0.44), roughness=0.78)
    m_glass = make_mat("LoupeCrystal", (0.76, 0.86, 0.88), roughness=0.08, metallic=0.1, coat=0.95)

    static_table = []

    # 5 Slatted Western Red Cedar Tabletop Planks (top surface right at Z = 0.0)
    # Total depth = 1.08m (-0.54 to +0.54), width = 1.78m (-0.89 to +0.89), 4.5mm real plank shadow gaps!
    plank_depth = 0.208
    gap = 0.008
    start_y = -2 * (plank_depth + gap)
    for i in range(5):
        py = start_y + i * (plank_depth + gap)
        mat = cedar_planks[i % len(cedar_planks)]
        p = add_beveled_box(f"Plank_{i}", (1.78, plank_depth, 0.042), (0.0, py, -0.021), mat, bevel_width=0.0045)
        static_table.append(p)
        # Sunken carriage bolt heads near left & right plank ends (outside central card playfield!)
        for bx in (-0.79, 0.79):
            b = add_cylinder(f"Bolt_{i}_{bx}", 0.008, 0.005, (bx, py, 0.0005), m_bolt, verts=12)
            static_table.append(b)

    # Under-table heavy cedar cross-battens & angled A-frame picnic legs
    for bx in (-0.72, 0.72):
        static_table.append(add_beveled_box(f"Batten_{bx}", (0.09, 1.02, 0.065), (bx, 0.0, -0.072), m_frame))
        for side in (-1, 1):
            static_table.append(
                add_beveled_box(
                    f"Leg_{bx}_{side}",
                    (0.085, 0.095, 0.76),
                    (bx, side * 0.34, -0.42),
                    m_frame,
                    rot=(side * 0.28, 0, 0),
                )
            )
            # Bench support crossbeam extending out to far & near picnic seats
            static_table.append(add_beveled_box(f"SeatBeam_{bx}_{side}", (0.08, 1.92, 0.07), (bx, 0.0, -0.34), m_frame))

    # Far & Left/Right Picnic Bench Seats + Rustic Wooden Backrests behind Vesper & Barnaby!
    for by in (0.80, 0.94):
        static_table.append(add_beveled_box(f"FarBenchPlank_{by}", (1.74, 0.125, 0.038), (0.0, by, -0.28), cedar_planks[0]))
    # Two rustic slatted chair-back rests across far bench for Vesper (left) & Barnaby (right) / 1v1 center
    for sx in (-0.42, 0.42):
        for post_dx in (-0.20, 0.20):
            static_table.append(
                add_beveled_box(
                    f"BackPost_{sx}_{post_dx}",
                    (0.036, 0.036, 0.56),
                    (sx + post_dx, 0.98, 0.02),
                    m_frame,
                    rot=(-0.12, 0, 0),
                )
            )
        for rail_z in (0.14, 0.27):
            static_table.append(
                add_beveled_box(
                    f"BackRail_{sx}_{rail_z}",
                    (0.46, 0.024, 0.065),
                    (sx, 1.00 + rail_z * 0.12, rail_z),
                    cedar_planks[1],
                    rot=(-0.12, 0, 0),
                )
            )

    # Outer-Margin Lived-In Picnic Storytelling Props (100% outside central card playfield!)
    # 1. Folded Tartan Wool Blanket draped on far-left corner (-0.80, +0.34)
    static_table.append(add_beveled_box("TartanFold1", (0.22, 0.30, 0.026), (-0.80, 0.30, 0.013), m_tartan, rot=(0, 0, 0.14), bevel_width=0.010))
    static_table.append(add_beveled_box("TartanFold2", (0.19, 0.27, 0.018), (-0.79, 0.30, 0.031), m_tartan_stripe, rot=(0, 0, 0.11), bevel_width=0.008))

    # 2. Brushed-Steel Thermos & Forest-Green Enamel Camp Mug on far-right corner (+0.74, +0.35)
    static_table.append(add_cylinder("ThermosBody", 0.044, 0.23, (0.74, 0.38, 0.115), m_steel, verts=28))
    static_table.append(add_cylinder("ThermosCap", 0.046, 0.055, (0.74, 0.38, 0.245), m_steel, verts=28))
    static_table.append(add_cylinder("CampMug", 0.042, 0.082, (0.81, 0.24, 0.041), m_mug, verts=28))
    static_table.append(add_cylinder("CampMugRim", 0.0435, 0.006, (0.81, 0.24, 0.080), m_steel, verts=28))
    static_table.append(add_cylinder("CampCoffee", 0.038, 0.004, (0.81, 0.24, 0.073), m_coffee, verts=24))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.0055, location=(0.855, 0.24, 0.042), rotation=(math.pi * 0.5, 0, 0))
    mh = bpy.context.active_object; mh.data.materials.append(m_mug); static_table.append(mh)

    # 3. Worn Waxed-Canvas Field Satchel on outer right plank (+0.82, -0.06)
    static_table.append(add_beveled_box("CanvasSatchel", (0.19, 0.27, 0.075), (0.83, -0.05, 0.037), m_canvas, rot=(0, 0, -0.18), bevel_width=0.016))
    static_table.append(add_beveled_box("SatchelFlap", (0.18, 0.25, 0.018), (0.82, -0.05, 0.078), m_canvas, rot=(0.08, 0, -0.18), bevel_width=0.010))
    static_table.append(add_beveled_box("SatchelBuckle", (0.022, 0.030, 0.012), (0.74, -0.04, 0.055), m_brass, rot=(0, 0, -0.18), bevel_width=0.003))

    # Merge entire static table + picnic props into ONE multi-material object (<= 10 primitives, tiny draw count!)
    join_objects(static_table, "ParkBenchStaticTable")

    # =========================================================================
    # NAMED INTERACTIVE DIEGETIC TABLETOP PROPS (Kept separate for raycasting!)
    # =========================================================================
    # A. Diegetic Spiral Field Scorepad + Yellow #2 Pencil at lower-left (-0.68, -0.28 -> Three.js x=-0.68, z=+0.28)
    pad_parts = [
        add_beveled_box("PadBacking", (0.23, 0.29, 0.012), (-0.68, -0.26, 0.006), m_frame, rot=(0, 0, 0.10), bevel_width=0.003),
        add_beveled_box("PadStack", (0.22, 0.275, 0.008), (-0.68, -0.26, 0.014), m_paper, rot=(0, 0, 0.10), bevel_width=0.002),
        # Pencil resting diagonally across right edge of pad
        add_cylinder("PadPencil", 0.0048, 0.175, (-0.58, -0.27, 0.022), m_pencil, rot=(math.pi * 0.5, 0, 0.34), verts=8),
        add_cylinder("PadPencilFerrule", 0.0052, 0.014, (-0.53, -0.195, 0.022), m_brass, rot=(math.pi * 0.5, 0, 0.34), verts=12),
    ]
    for ring_i in range(9):
        rx = -0.76 + ring_i * 0.021
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.007,
            minor_radius=0.0016,
            location=(rx, -0.125 + (rx + 0.68) * 0.10, 0.019),
            rotation=(0, math.pi * 0.5, 0.10),
        )
        rg = bpy.context.active_object; rg.data.materials.append(m_brass); pad_parts.append(rg)
    join_objects(pad_parts, "DiegeticScorepadBody")
    # Dedicated UV-mapped Scorepad Top Page for dynamic handwritten score updates in Three.js!
    add_uv_top_plane("DiegeticScorepadPage", 0.212, 0.262, (-0.68, -0.26, 0.0192), m_paper, rot=(0, 0, 0.10))

    # B. Diegetic Pink-Rubber Eraser (Undo!) at (-0.50, -0.37)
    add_beveled_box("DiegeticEraser", (0.056, 0.032, 0.015), (-0.50, -0.37, 0.0075), m_eraser, rot=(0, 0, -0.24), bevel_width=0.003)

    # C. Diegetic Brass Magnifying Loupe (Coach Hint!) at (-0.50, -0.16)
    loupe_parts = [
        add_cylinder("LoupeRing", 0.034, 0.010, (-0.50, -0.16, 0.006), m_brass, verts=28),
        add_cylinder("LoupeGlass", 0.029, 0.004, (-0.50, -0.16, 0.008), m_glass, verts=24),
        add_cylinder("LoupeHandle", 0.006, 0.068, (-0.46, -0.21, 0.006), m_frame, rot=(math.pi * 0.5, 0, -0.65), verts=12),
    ]
    join_objects(loupe_parts, "DiegeticLoupe")

    # D. Diegetic Turned-Wood & Brass Pond Counter Pebble beside central pond (+0.18, +0.02)
    pebble_parts = [
        add_cylinder("PondPebbleWood", 0.042, 0.016, (0.185, 0.02, 0.008), m_frame, verts=28),
        add_cylinder("PondPebbleBrass", 0.033, 0.004, (0.185, 0.02, 0.017), m_brass, verts=28),
    ]
    join_objects(pebble_parts, "DiegeticPondPebble")
    add_uv_top_plane("DiegeticPondPebbleTop", 0.058, 0.058, (0.185, 0.02, 0.0195), m_paper)

    # E. Diegetic Heavy Brass HOOK x2 Challenge Coin (+0.60, -0.28)
    coin_parts = [
        add_cylinder("HookCoinBase", 0.054, 0.013, (0.60, -0.28, 0.0065), m_brass, verts=36),
        add_cylinder("HookCoinInlay", 0.044, 0.003, (0.60, -0.28, 0.0135), m_tartan_stripe, verts=32),
    ]
    join_objects(coin_parts, "DiegeticHookCoin")
    add_uv_top_plane("DiegeticHookCoinTop", 0.082, 0.082, (0.60, -0.28, 0.0155), m_paper)

    export_glb("park_bench_table.glb")


# =============================================================================
# 2. MENU OPTION A — HEIRLOOM CIRCULAR OAK CLUB TABLE (lobby_oak_table.glb)
# =============================================================================
def build_lobby_oak_table():
    reset_scene()
    m_oak = make_mat("HeirloomOak", (0.31, 0.20, 0.11), roughness=0.68, coat=0.18)
    m_oak_rim = make_mat("HeirloomWalnutRim", (0.20, 0.12, 0.07), roughness=0.52, coat=0.28)
    m_oxblood = make_mat("OxbloodLeather", (0.28, 0.07, 0.07), roughness=0.58, coat=0.22)
    m_baize = make_mat("BoxBaizeInterior", (0.08, 0.22, 0.14), roughness=0.92)
    m_brass = make_mat("LobbyBrass", (0.78, 0.59, 0.24), roughness=0.24, metallic=0.92)
    m_bronze = make_mat("LobbyBronze", (0.42, 0.29, 0.15), roughness=0.34, metallic=0.86)
    m_silver = make_mat("LobbySilver", (0.76, 0.78, 0.80), roughness=0.20, metallic=0.94)
    m_ebony = make_mat("LobbyEbony", (0.07, 0.07, 0.08), roughness=0.28, coat=0.6)
    m_card = make_mat("HeirloomCardStock", (0.95, 0.91, 0.82), roughness=0.72)
    m_wax = make_mat("CrimsonWax", (0.58, 0.10, 0.11), roughness=0.30, coat=0.65)
    m_porcelain = make_mat("CobaltPorcelain", (0.88, 0.89, 0.92), roughness=0.14, coat=0.88)

    base_parts = []
    # Circular 1.54m oak tabletop + stepped walnut outer apron
    base_parts.append(add_cylinder("OakTableTop", 0.75, 0.044, (0.0, 0.0, -0.022), m_oak, verts=64))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.75, minor_radius=0.032, location=(0.0, 0.0, -0.012), major_segments=64, minor_segments=16)
    rim = bpy.context.active_object; rim.data.materials.append(m_oak_rim)
    for p in rim.data.polygons:
        p.use_smooth = True
    base_parts.append(rim)

    # 3 subtle parlor chair backs around upper perimeter
    for ang in (0.75, math.pi * 0.5, 2.39):
        cx, cy = math.cos(ang) * 0.92, math.sin(ang) * 0.92
        base_parts.append(add_beveled_box(f"ChairArc_{ang:.2f}", (0.42, 0.05, 0.32), (cx, cy, 0.04), m_oak_rim, rot=(0, 0, ang - math.pi * 0.5), bevel_width=0.012))

    join_objects(base_parts, "LobbyOakTableStatic")

    # Centered Oxblood Leather Keepsake Box ("THE CLASSICS"): Base + Hinged Lid!
    box_base = [
        add_beveled_box("BoxBottom", (0.30, 0.21, 0.056), (0.0, 0.02, 0.028), m_oxblood, bevel_width=0.008),
        add_beveled_box("BoxWell", (0.27, 0.18, 0.014), (0.0, 0.02, 0.054), m_baize, bevel_width=0.003),
        add_beveled_box("BoxClaspLower", (0.034, 0.012, 0.022), (0.0, -0.088, 0.038), m_brass, bevel_width=0.003),
    ]
    join_objects(box_base, "LobbyBoxBase")

    # Hinged Lid (pivot placed cleanly at back hinge y=+0.12, z=0.056!)
    lid_parts = [
        add_beveled_box("LidTop", (0.308, 0.218, 0.024), (0.0, 0.02, 0.068), m_oxblood, bevel_width=0.008),
        add_beveled_box("LidClaspUpper", (0.032, 0.012, 0.020), (0.0, -0.090, 0.060), m_brass, bevel_width=0.003),
    ]
    lid_obj = join_objects(lid_parts, "LobbyBoxLid")
    # UV top decal on lid for crisp gold-leaf embossed "THE CLASSICS"
    add_uv_top_plane("LobbyBoxLidPlate", 0.26, 0.17, (0.0, 0.02, 0.0808), m_card)

    # 6 Physical Game-Card Stations around the box (kept upright/angled <= 15 deg per Red-Team guardrail!)
    stations = [
        # (id, x, y, rot_z, charm_kind)
        ("go_fish",      -0.42, -0.04,  0.14, "bobber"),
        ("classic_war",  -0.36,  0.34,  0.20, "knights"),
        ("old_maid",      0.00,  0.44,  0.00, "locket"),
        ("crazy_eights",  0.37,  0.33, -0.20, "top8"),
        ("hearts",        0.41, -0.06, -0.15, "waxseal"),
        ("gin_rummy",    -0.16, -0.37,  0.08, "coaster"),
    ]
    for gid, sx, sy, rz, charm in stations:
        parts = [
            # Bottom stacked card shadow twin
            add_beveled_box(f"CardUnder_{gid}", (0.155, 0.216, 0.004), (sx - 0.008, sy + 0.006, 0.002), m_card, rot=(0, 0, rz + 0.09), bevel_width=0.0015),
            # Primary physical beveled game card body
            add_beveled_box(f"CardBody_{gid}", (0.155, 0.216, 0.005), (sx, sy, 0.0065), m_card, rot=(0, 0, rz), bevel_width=0.0015),
        ]
        # Signature 3D miniature collector trinket beside each card!
        if charm == "bobber":
            parts.append(add_cylinder("BobberBody", 0.022, 0.064, (sx + 0.095, sy - 0.065, 0.022), m_oak, rot=(math.pi * 0.5, 0, rz + 0.5), verts=20))
            parts.append(add_cylinder("BobberBrass", 0.007, 0.088, (sx + 0.095, sy - 0.065, 0.022), m_brass, rot=(math.pi * 0.5, 0, rz + 0.5), verts=12))
            parts.append(add_beveled_box("BobberRibbon", (0.024, 0.012, 0.006), (sx + 0.072, sy - 0.080, 0.012), m_wax, bevel_width=0.002))
        elif charm == "knights":
            for dx, dy in ((0.095, 0.03), (0.125, -0.01)):
                parts.append(add_cylinder(f"KnightBase_{dx}", 0.016, 0.014, (sx + dx, sy + dy, 0.007), m_bronze, verts=18))
                parts.append(add_beveled_box(f"KnightHead_{dx}", (0.018, 0.026, 0.038), (sx + dx, sy + dy, 0.030), m_bronze, rot=(0.2, 0, -0.3), bevel_width=0.004))
        elif charm == "locket":
            parts.append(add_cylinder("SilverLocket", 0.028, 0.008, (sx + 0.105, sy - 0.02, 0.005), m_silver, verts=28))
            bpy.ops.mesh.primitive_torus_add(major_radius=0.028, minor_radius=0.003, location=(sx + 0.105, sy - 0.02, 0.008))
            lk = bpy.context.active_object; lk.data.materials.append(m_silver); parts.append(lk)
        elif charm == "top8":
            parts.append(add_cylinder("SpinTopBody", 0.026, 0.032, (sx + 0.105, sy - 0.04, 0.024), m_ebony, verts=24))
            parts.append(add_cylinder("SpinTopStem", 0.005, 0.056, (sx + 0.105, sy - 0.04, 0.028), m_brass, verts=14))
        elif charm == "waxseal":
            parts.append(add_cylinder("WaxMedallion", 0.028, 0.007, (sx + 0.092, sy - 0.055, 0.004), m_wax, verts=28))
            parts.append(add_cylinder("WaxStampBrass", 0.020, 0.024, (sx + 0.115, sy + 0.045, 0.012), m_brass, verts=22))
            parts.append(add_cylinder("WaxStampHandle", 0.015, 0.048, (sx + 0.115, sy + 0.045, 0.046), m_oak_rim, verts=18))
        elif charm == "coaster":
            parts.append(add_cylinder("PorcelainCoaster", 0.082, 0.007, (sx, sy, 0.002), m_porcelain, verts=36))
            parts.append(add_beveled_box("CribbagePegBoard", (0.042, 0.105, 0.012), (sx + 0.118, sy - 0.02, 0.006), m_brass, rot=(0, 0, -0.22), bevel_width=0.003))

        join_objects(parts, f"Station_{gid}")
        add_uv_top_plane(f"StationFace_{gid}", 0.150, 0.210, (sx, sy, 0.0096), m_card, rot=(0, 0, rz))
        # Upright readable brass title plaque right below each station!
        add_uv_top_plane(f"StationLabel_{gid}", 0.185, 0.040, (sx, sy - 0.132, 0.0018), m_card, rot=(0, 0, rz * 0.35))

    # 4 Named Perimeter Physical Utility Stations
    # 1. Stacked Venue Coasters (top-left) -> Worlds / Table Setup
    u_worlds = [
        add_cylinder("CoasterStack1", 0.068, 0.008, (-0.56, 0.44, 0.004), m_oak_rim, verts=32),
        add_cylinder("CoasterStack2", 0.068, 0.008, (-0.556, 0.442, 0.012), m_oxblood, verts=32),
        add_cylinder("CoasterStack3", 0.068, 0.008, (-0.562, 0.438, 0.020), m_brass, verts=32),
    ]
    join_objects(u_worlds, "Utility_worlds")
    add_uv_top_plane("UtilityFace_worlds", 0.125, 0.125, (-0.562, 0.438, 0.0246), m_card)

    # 2. Brass-Clipped Leather Partner Photo Sleeve (bottom-left) -> Partner Select
    u_partners = [
        add_beveled_box("PartnerSleeveLeather", (0.18, 0.145, 0.010), (-0.50, -0.38, 0.005), m_oxblood, rot=(0, 0, 0.24), bevel_width=0.004),
        add_beveled_box("PartnerSleeveClip", (0.052, 0.024, 0.016), (-0.515, -0.312, 0.012), m_brass, rot=(0, 0, 0.24), bevel_width=0.003),
    ]
    join_objects(u_partners, "Utility_partners")
    add_uv_top_plane("UtilityFace_partners", 0.156, 0.118, (-0.50, -0.38, 0.0108), m_card, rot=(0, 0, 0.24))

    # 3. Ivory Scorepad & Cedar Pencil (bottom-center-right) -> Rules / Daily Club
    u_rules = [
        add_beveled_box("LobbyRulesPad", (0.165, 0.21, 0.010), (0.20, -0.41, 0.005), m_card, rot=(0, 0, -0.14), bevel_width=0.002),
        add_cylinder("LobbyRulesPencil", 0.0045, 0.155, (0.15, -0.41, 0.013), m_oak, rot=(math.pi * 0.5, 0, -0.06), verts=10),
    ]
    join_objects(u_rules, "Utility_rules_daily")
    add_uv_top_plane("UtilityFace_rules_daily", 0.155, 0.198, (0.20, -0.41, 0.0108), m_card, rot=(0, 0, -0.14))

    # 4. Antique Brass Hunter-Case Pocket Watch (bottom-right) -> Audio / Comfort
    u_audio = [
        add_cylinder("PocketWatchCase", 0.056, 0.016, (0.50, -0.39, 0.008), m_brass, verts=36),
        add_cylinder("PocketWatchDial", 0.046, 0.003, (0.50, -0.39, 0.017), m_card, verts=32),
    ]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.016, minor_radius=0.003, location=(0.50, -0.322, 0.010))
    wb = bpy.context.active_object; wb.data.materials.append(m_brass); u_audio.append(wb)
    join_objects(u_audio, "Utility_audio")
    add_uv_top_plane("UtilityFace_audio", 0.086, 0.086, (0.50, -0.39, 0.0192), m_card)

    export_glb("lobby_oak_table.glb")


# =============================================================================
# 3. MENU OPTION C — FIRESIDE MOBILE-PORTRAIT LAP TRAY (lobby_hearth_tray.glb)
# Enforces Red-Team Mandatory Spacious 2-over-3 Staggered Leather Wells!
# =============================================================================
def build_lobby_hearth_tray():
    reset_scene()
    m_walnut = make_mat("TrayWalnut", (0.24, 0.14, 0.08), roughness=0.48, coat=0.26)
    m_leather = make_mat("SaddleLeatherWell", (0.44, 0.25, 0.13), roughness=0.68, coat=0.14)
    m_navy_tuck = make_mat("NavyGildedTuck", (0.08, 0.14, 0.24), roughness=0.46, coat=0.25)
    m_brass = make_mat("HammeredBrass", (0.78, 0.59, 0.24), roughness=0.25, metallic=0.92)
    m_bronze = make_mat("TrayBronze", (0.42, 0.29, 0.15), roughness=0.35, metallic=0.86)
    m_silver = make_mat("TraySilver", (0.76, 0.78, 0.80), roughness=0.20, metallic=0.94)
    m_wax = make_mat("TrayCrimsonWax", (0.58, 0.10, 0.11), roughness=0.30, coat=0.65)
    m_card = make_mat("TrayCardStock", (0.95, 0.91, 0.82), roughness=0.72)

    tray_base = [
        # Outer sculpted walnut lap tray board (0.86m wide x 1.24m tall)
        add_beveled_box("TrayBoard", (0.86, 1.24, 0.044), (0.0, 0.0, -0.022), m_walnut, bevel_width=0.022, segs=3),
        # Raised curved walnut outer lip rails
        add_beveled_box("TrayTopArch", (0.84, 0.11, 0.026), (0.0, 0.56, 0.013), m_walnut, bevel_width=0.010),
        add_beveled_box("TrayBottomLip", (0.84, 0.05, 0.020), (0.0, -0.59, 0.010), m_walnut, bevel_width=0.008),
        add_beveled_box("TrayLeftLip", (0.045, 1.18, 0.022), (-0.408, 0.0, 0.011), m_walnut, bevel_width=0.008),
        add_beveled_box("TrayRightLip", (0.045, 1.18, 0.022), (0.408, 0.0, 0.011), m_walnut, bevel_width=0.008),
        # Riveted Hammered-Brass Top Crest ("THE CLASSICS")
        add_beveled_box("TrayBrassCrest", (0.48, 0.082, 0.010), (0.0, 0.56, 0.029), m_brass, bevel_width=0.004),
        # Hero Go Fish saddle-leather upper well
        add_beveled_box("HeroWellLeather", (0.72, 0.25, 0.006), (0.0, 0.35, 0.003), m_leather, bevel_width=0.004),
        # Spacious 2-over-3 staggered saddle-leather wells!
        # Row 1 (2 wide wells: Classic War, Crazy Eights)
        add_beveled_box("Well_classic_war", (0.34, 0.26, 0.006), (-0.185, 0.06, 0.003), m_leather, bevel_width=0.004),
        add_beveled_box("Well_crazy_eights", (0.34, 0.26, 0.006), (0.185, 0.06, 0.003), m_leather, bevel_width=0.004),
        # Row 2 (3 comfortable wells: Old Maid, Gin Rummy, Hearts)
        add_beveled_box("Well_old_maid", (0.228, 0.25, 0.006), (-0.252, -0.225, 0.003), m_leather, bevel_width=0.004),
        add_beveled_box("Well_gin_rummy", (0.228, 0.25, 0.006), (0.0, -0.225, 0.003), m_leather, bevel_width=0.004),
        add_beveled_box("Well_hearts", (0.228, 0.25, 0.006), (0.252, -0.225, 0.003), m_leather, bevel_width=0.004),
        # Bottom utility recessed shelf
        add_beveled_box("BottomShelfLeather", (0.74, 0.175, 0.005), (0.0, -0.47, 0.0025), m_leather, bevel_width=0.003),
    ]
    join_objects(tray_base, "LobbyHearthTrayStatic")
    add_uv_top_plane("TrayCrestPlate", 0.45, 0.072, (0.0, 0.56, 0.0348), m_card)

    # Hero Station: Tilted Navy & Gold-Foil "GO FISH" Tuck Box + Peeking Trout Cards + Crimson Wax Seal + Brass Bobber!
    gf_parts = [
        add_beveled_box("GoFishTuckBox", (0.26, 0.18, 0.032), (-0.09, 0.35, 0.022), m_navy_tuck, rot=(0, 0, 0.07), bevel_width=0.005),
        add_beveled_box("GoFishPeekCard1", (0.145, 0.195, 0.005), (0.11, 0.355, 0.014), m_card, rot=(0, 0, -0.14), bevel_width=0.0015),
        add_beveled_box("GoFishRibbon", (0.15, 0.018, 0.008), (0.11, 0.355, 0.017), m_wax, rot=(0, 0, -0.14), bevel_width=0.002),
        add_cylinder("GoFishWaxSeal", 0.022, 0.007, (0.11, 0.355, 0.021), m_wax, verts=24),
        add_cylinder("GoFishBobber", 0.018, 0.054, (0.245, 0.31, 0.020), m_brass, rot=(math.pi * 0.5, 0, 0.55), verts=18),
    ]
    join_objects(gf_parts, "Station_go_fish")
    add_uv_top_plane("StationFace_go_fish", 0.245, 0.168, (-0.09, 0.35, 0.0388), m_card, rot=(0, 0, 0.07))

    # 5 Spacious 2-over-3 Staggered Game Stations
    bay_specs = [
        ("classic_war",  -0.185,  0.055,  0.04, 0.155, 0.205, m_bronze),
        ("crazy_eights",  0.185,  0.055, -0.04, 0.155, 0.205, m_brass),
        ("old_maid",     -0.252, -0.225,  0.03, 0.142, 0.192, m_silver),
        ("gin_rummy",     0.000, -0.225, -0.02, 0.142, 0.192, m_brass),
        ("hearts",        0.252, -0.225, -0.04, 0.142, 0.192, m_wax),
    ]
    for gid, bx, by, rz, cw, ch, charm_mat in bay_specs:
        st_parts = [
            add_beveled_box(f"TrayCardUnder_{gid}", (cw, ch, 0.004), (bx - 0.006, by + 0.004, 0.008), m_card, rot=(0, 0, rz + 0.07), bevel_width=0.0015),
            add_beveled_box(f"TrayCard_{gid}", (cw, ch, 0.006), (bx, by, 0.013), m_card, rot=(0, 0, rz), bevel_width=0.0015),
            add_cylinder(f"TrayCharm_{gid}", 0.020, 0.012, (bx + cw * 0.38, by - ch * 0.38, 0.018), charm_mat, verts=22),
        ]
        join_objects(st_parts, f"Station_{gid}")
        add_uv_top_plane(f"StationFace_{gid}", cw * 0.96, ch * 0.96, (bx, by, 0.0168), m_card, rot=(0, 0, rz))

    # Bottom Lip Thumb-Arc Utilities: Partner Oval Medallion (left), Venue Postcards (center-left), Rules/Daily Seal (center-right), Brass Compass (right)
    p_parts = [
        add_cylinder("TrayPartnerFrame", 0.068, 0.012, (-0.27, -0.47, 0.011), m_leather, verts=36),
        add_cylinder("TrayPartnerRing", 0.062, 0.014, (-0.27, -0.47, 0.012), m_brass, verts=36),
    ]
    join_objects(p_parts, "Utility_partners")
    add_uv_top_plane("UtilityFace_partners", 0.106, 0.106, (-0.27, -0.47, 0.0196), m_card)

    w_parts = [
        add_beveled_box("Postcard1", (0.145, 0.105, 0.005), (-0.07, -0.47, 0.008), m_card, rot=(0, 0, 0.11), bevel_width=0.0015),
        add_beveled_box("Postcard2", (0.145, 0.105, 0.005), (-0.04, -0.472, 0.013), m_card, rot=(0, 0, -0.09), bevel_width=0.0015),
    ]
    join_objects(w_parts, "Utility_worlds")
    add_uv_top_plane("UtilityFace_worlds", 0.138, 0.098, (-0.04, -0.472, 0.0162), m_card, rot=(0, 0, -0.09))

    r_parts = [
        add_beveled_box("DailyEnvelope", (0.125, 0.096, 0.007), (0.13, -0.47, 0.009), m_card, rot=(0, 0, 0.06), bevel_width=0.0015),
        add_cylinder("DailyWax", 0.016, 0.006, (0.13, -0.47, 0.014), m_wax, verts=20),
    ]
    join_objects(r_parts, "Utility_rules_daily")
    add_uv_top_plane("UtilityFace_rules_daily", 0.118, 0.088, (0.13, -0.47, 0.0132), m_card, rot=(0, 0, 0.06))

    a_parts = [
        add_cylinder("TrayCompassCase", 0.056, 0.015, (0.285, -0.47, 0.012), m_brass, verts=36),
        add_cylinder("TrayCompassDial", 0.046, 0.004, (0.285, -0.47, 0.020), m_card, verts=32),
    ]
    join_objects(a_parts, "Utility_audio")
    add_uv_top_plane("UtilityFace_audio", 0.084, 0.084, (0.285, -0.47, 0.0226), m_card)

    export_glb("lobby_hearth_tray.glb")


if __name__ == "__main__":
    build_park_bench_table()
    build_lobby_oak_table()
    build_lobby_hearth_tray()
    print("ALL 3 GATE 1 BLENDER 5.3.0 MODELS EXPORTED SUCCESSFULLY!")
