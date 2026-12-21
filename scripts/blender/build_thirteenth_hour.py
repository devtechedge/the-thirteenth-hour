"""THE THIRTEENTH HOUR - deterministic Blender authoring pipeline.

Run inside the installed Blender 5.3.1:
  blender.exe --background --factory-startup --python scripts/blender/build_thirteenth_hour.py -- --render

Without --render it builds the editable .blend and exports the two runtime GLBs.
With --render it also writes four offline Cycles reference plates.
"""

from __future__ import annotations

import math
import os
import sys
import time
from pathlib import Path

import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
TEX = ROOT / "blender" / "textures"
ASSETS = ROOT / "public" / "assets"
RENDERS = ROOT / "blender" / "renders"
BLEND_PATH = ROOT / "blender" / "the_thirteenth_hour.blend"

for folder in (ASSETS, RENDERS, ROOT / "blender"):
    folder.mkdir(parents=True, exist_ok=True)

ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
DO_RENDER = "--render" in ARGS
DO_DRAFT = "--draft" in ARGS

PI = math.pi
M: dict[str, bpy.types.Material] = {}


def srgb_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(value: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    value = value.lstrip("#")
    r, g, b = (int(value[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for coll in list(bpy.data.collections):
        if coll.name != "Collection" and coll.users == 0:
            bpy.data.collections.remove(coll)


def load_image(filename: str, non_color: bool = False) -> bpy.types.Image:
    img = bpy.data.images.load(str(TEX / filename), check_existing=True)
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    return img


def make_material(
    name: str,
    base: str | None = None,
    color: str | None = None,
    metallic: float = 0.0,
    roughness: float = 0.5,
    normal: str | None = None,
    orm: str | None = None,
    emission_color: str | None = None,
    emission_base: bool = False,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
    transmission: float = 0.0,
    sheen: float = 0.0,
    coat: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    out = nt.nodes.get("Material Output")
    bsdf.location = (40, 80)
    out.location = (420, 80)

    def put(key: str, value) -> None:
        sock = bsdf.inputs.get(key)
        if sock is not None:
            sock.default_value = value

    put("Metallic", metallic)
    put("Roughness", roughness)
    put("Alpha", alpha)
    put("Transmission Weight", transmission)
    put("Sheen Weight", sheen)
    put("Coat Weight", coat)
    if color:
        put("Base Color", hex_rgba(color))
    if base:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.name = "BaseColorImage"
        node.label = "Original surface color"
        node.image = load_image(base)
        node.extension = "REPEAT"
        node.location = (-420, 190)
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    if normal:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.name = "NormalImage"
        node.image = load_image(normal, True)
        node.extension = "REPEAT"
        node.location = (-420, -280)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 1.0
        nmap.location = (-140, -230)
        nt.links.new(node.outputs["Color"], nmap.inputs["Color"])
        if bsdf.inputs.get("Normal") is not None:
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if orm:
        node = nt.nodes.new("ShaderNodeTexImage")
        node.name = "ORMImage"
        node.image = load_image(orm, True)
        node.extension = "REPEAT"
        node.location = (-420, -30)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.mode = "RGB"
        sep.location = (-140, -30)
        nt.links.new(node.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    if emission_strength > 0:
        put("Emission Strength", emission_strength)
        if emission_base and base:
            src = nt.nodes.get("BaseColorImage")
            if src:
                nt.links.new(src.outputs["Color"], bsdf.inputs["Emission Color"])
        elif emission_color:
            put("Emission Color", hex_rgba(emission_color))
    if alpha < 1.0:
        for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
            try:
                setattr(mat, attr, val)
            except Exception:
                pass
    mat.diffuse_color = hex_rgba(color or "#C8964A", alpha)
    return mat


def make_materials() -> None:
    M["mahogany"] = make_material(
        "MAT_Mahogany", base="mahogany_basecolor.png", normal="mahogany_normal.png", orm="mahogany_orm.png", coat=0.15
    )
    M["floor"] = make_material(
        "MAT_StageFloor", base="stage_floor_basecolor.png", normal="stage_floor_normal.png", orm="stage_floor_orm.png", coat=0.25
    )
    M["brass"] = make_material(
        "MAT_BrassAged", base="brass_basecolor.png", normal="brass_normal.png", orm="brass_orm.png"
    )
    M["brass_bright"] = make_material("MAT_BrassBright", color="#E2B45F", metallic=1.0, roughness=0.2)
    M["brass_dark"] = make_material("MAT_BrassDark", color="#725029", metallic=0.92, roughness=0.36)
    M["iron"] = make_material("MAT_BlackIron", color="#17191B", metallic=0.72, roughness=0.42)
    M["velvet"] = make_material(
        "MAT_VelvetOxblood", base="velvet_basecolor.png", normal="velvet_normal.png", orm="velvet_orm.png", sheen=0.32
    )
    M["velvet_blue"] = make_material("MAT_VelvetMidnight", color="#0B1226", roughness=0.76, sheen=0.22)
    M["porcelain"] = make_material(
        "MAT_Porcelain", base="porcelain_basecolor.png", normal="porcelain_normal.png", orm="porcelain_orm.png", coat=0.35
    )
    M["brocade"] = make_material("MAT_Brocade", base="brocade_basecolor.png", roughness=0.68, sheen=0.55)
    M["wing"] = make_material("MAT_MothWing", base="moth_wing_basecolor.png", roughness=0.48, sheen=0.45)
    M["moon"] = make_material(
        "MAT_AlabasterMoon",
        base="moon_alabaster_basecolor.png",
        roughness=0.32,
        emission_base=True,
        emission_strength=1.15,
    )
    M["backdrop"] = make_material("MAT_Backdrop", base="backdrop_observatory.png", roughness=0.88)
    M["lacquer"] = make_material("MAT_Lacquer", base="lacquer_basecolor.png", roughness=0.24, coat=0.55)
    M["parchment"] = make_material("MAT_Parchment", base="parchment_basecolor.png", roughness=0.6)
    M["glass_warm"] = make_material(
        "MAT_GlassWarm", color="#FFC17A", roughness=0.2, alpha=0.72, transmission=0.2,
        emission_color="#FF8C32", emission_strength=1.7,
    )
    M["glass_clear"] = make_material(
        "MAT_GlassClear", color="#B6D9E8", roughness=0.06, alpha=0.24, transmission=0.92
    )
    M["lens"] = make_material("MAT_Lens", color="#8EC5EC", roughness=0.05, alpha=0.7, transmission=0.8, emission_color="#8EC5EC", emission_strength=0.25)
    M["cord"] = make_material("MAT_GoldCord", color="#B88B46", roughness=0.55, metallic=0.3)
    M["eyeglass"] = make_material("MAT_Obsidian", color="#090C11", roughness=0.14, coat=0.8)
    M["blush"] = make_material("MAT_RoseEnamel", color="#B95662", roughness=0.3, coat=0.4)
    M["wing_glow"] = make_material("MAT_MothSpark", color="#FFE4A8", roughness=0.3, emission_color="#FFD07C", emission_strength=3.2)


def set_active(obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_scale(obj: bpy.types.Object) -> None:
    set_active(obj)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)


def scale_uv(obj: bpy.types.Object, su: float, sv: float) -> None:
    if obj.type != "MESH" or not obj.data.uv_layers:
        return
    for layer in obj.data.uv_layers:
        for datum in layer.data:
            datum.uv = (datum.uv.x * su, datum.uv.y * sv)


def shade_smooth(obj: bpy.types.Object) -> None:
    if obj.type == "MESH":
        for poly in obj.data.polygons:
            poly.use_smooth = True


def add_bevel(obj: bpy.types.Object, width: float, segments: int = 2) -> None:
    if width <= 0:
        return
    set_active(obj)
    mod = obj.modifiers.new("Softened edges", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.ops.object.modifier_apply(modifier=mod.name)


def assign(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
    if obj.type in {"MESH", "CURVE", "FONT"}:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
    return obj


def box(name: str, loc, dims, mat, bevel: float = 0.0, rot=(0, 0, 0)) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dims
    apply_scale(obj)
    if bevel:
        add_bevel(obj, bevel, 2)
    assign(obj, mat)
    if mat.name == "MAT_Mahogany":
        scale_uv(obj, 1.5, 2.6)
    return obj


def sphere(name: str, loc, radius: float, mat, scale=(1, 1, 1), segments: int = 28, rings: int = 16) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    apply_scale(obj)
    shade_smooth(obj)
    assign(obj, mat)
    return obj


def cyl(name: str, loc, radius: float, depth: float, mat, rot=(0, 0, 0), vertices: int = 32, smooth: bool = True) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, end_fill_type="NGON", location=loc, rotation=rot)
    obj = bpy.context.object
    obj.name = name
    if smooth:
        shade_smooth(obj)
    assign(obj, mat)
    return obj


def torus(name: str, loc, major: float, minor: float, mat, rot=(PI / 2, 0, 0), major_segments: int = 40, minor_segments: int = 10) -> bpy.types.Object:
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, major_segments=major_segments, minor_segments=minor_segments, location=loc, rotation=rot
    )
    obj = bpy.context.object
    obj.name = name
    shade_smooth(obj)
    assign(obj, mat)
    return obj


def rod(name: str, p1, p2, radius: float, mat, vertices: int = 14) -> bpy.types.Object:
    a, b = Vector(p1), Vector(p2)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=d.length, location=(a + b) * 0.5)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = d.to_track_quat("Z", "Y")
    shade_smooth(obj)
    assign(obj, mat)
    return obj


def mesh_from_data(name: str, verts, faces, mat, uvs=None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for loop_idx in poly.loop_indices:
                vi = mesh.loops[loop_idx].vertex_index
                layer.data[loop_idx].uv = uvs[vi]
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, mat)
    return obj


def plane_xz(name: str, x0: float, x1: float, z0: float, z1: float, y: float, mat, uv=(0, 0, 1, 1)) -> bpy.types.Object:
    verts = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    u0, v0, u1, v1 = uv
    return mesh_from_data(name, verts, [(0, 1, 2, 3)], mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


def plane_xy(name: str, x0: float, x1: float, y0: float, y1: float, z: float, mat, uv=(0, 0, 1, 1)) -> bpy.types.Object:
    verts = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    u0, v0, u1, v1 = uv
    return mesh_from_data(name, verts, [(0, 1, 2, 3)], mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])


def curve_tube(name: str, points, radius: float, mat, cyclic: bool = False) -> bpy.types.Object:
    cu = bpy.data.curves.new(name + "Curve", "CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = 1
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.resolution_u = 1
    cu.use_fill_caps = True
    spl = cu.splines.new("POLY")
    spl.points.add(len(points) - 1)
    for pt, co in zip(spl.points, points):
        pt.co = (co[0], co[1], co[2], 1.0)
    spl.use_cyclic_u = cyclic
    obj = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(obj)
    assign(obj, mat)
    return obj


def text_mesh(name: str, body: str, loc, size: float, mat, extrude: float = 0.004, rot=(PI / 2, 0, 0)) -> bpy.types.Object:
    cu = bpy.data.curves.new(name + "Font", "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    obj = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    assign(obj, mat)
    return obj


def convert_to_mesh(obj: bpy.types.Object) -> bpy.types.Object:
    if obj.type == "MESH":
        return obj
    set_active(obj)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.object


def join_objects(name: str, objects: list[bpy.types.Object]) -> bpy.types.Object:
    objects = [o for o in objects if o is not None]
    for obj in objects:
        convert_to_mesh(obj)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    active = objects[0]
    bpy.context.view_layer.objects.active = active
    bpy.ops.object.join()
    active = bpy.context.object
    active.name = name
    active.data.name = name + "_mesh"
    return active


def empty_object(name: str, loc) -> bpy.types.Object:
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_type = "PLAIN_AXES"
    obj.empty_display_size = 0.12
    obj.location = Vector(loc)
    bpy.context.collection.objects.link(obj)
    return obj


def parent_keep_local(child: bpy.types.Object, parent: bpy.types.Object) -> None:
    child.parent = parent
    child.matrix_parent_inverse = Matrix.Identity(4)


def make_gear(name: str, center, teeth: int, r_tip: float, r_root: float, thickness: float, mat) -> bpy.types.Object:
    steps = teeth * 4
    front, back = thickness * 0.5, -thickness * 0.5
    verts = []
    for y in (back, front):
        for i in range(steps):
            ang = 2 * PI * i / steps
            radius = (r_root, r_tip, r_tip, r_root)[i % 4]
            verts.append((radius * math.cos(ang), y, radius * math.sin(ang)))
    faces = []
    faces.append(tuple(range(steps)))
    faces.append(tuple(range(2 * steps - 1, steps - 1, -1)))
    for i in range(steps):
        j = (i + 1) % steps
        faces.append((i, j, steps + j, steps + i))
    gear = mesh_from_data(name, verts, faces, mat)
    bm = bmesh.new()
    bm.from_mesh(gear.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(gear.data)
    bm.free()
    add_bevel(gear, 0.0025, 1)
    pieces = [gear]
    hub = cyl(name + "_Hub", (0, 0, 0), r_root * 0.34, thickness * 1.5, M["brass_bright"], rot=(PI / 2, 0, 0), vertices=24)
    pieces.append(hub)
    for k in range(5):
        ang = 2 * PI * k / 5
        pieces.append(
            sphere(name + f"_Rivet{k}", (r_root * 0.56 * math.cos(ang), front + 0.002, r_root * 0.56 * math.sin(ang)), 0.007, M["brass_bright"], segments=12, rings=8)
        )
    result = join_objects(name, pieces)
    result.location = Vector(center)
    return result


def spiral_points(cx: float, cy: float, cz: float, r0: float, r1: float, turns: float, steps: int, ccw: bool = True) -> list[tuple[float, float, float]]:
    pts = []
    for i in range(steps):
        t = i / (steps - 1)
        ang = (1 if ccw else -1) * turns * 2 * PI * t
        r = r0 + (r1 - r0) * t
        pts.append((cx + r * math.cos(ang), cy, cz + r * math.sin(ang)))
    return pts


# --------------------------------------------------------------------------------------
# Theatre
# --------------------------------------------------------------------------------------


def build_bench() -> list[bpy.types.Object]:
    parts = []
    parts.append(box("ENV_BenchTop", (0, 0, -0.13), (12.0, 10.0, 0.24), M["lacquer"], bevel=0.025))
    # Inlaid edge line in the foreground.
    parts.append(rod("ENV_BenchInlay", (-5.4, -3.15, 0.002), (5.4, -3.15, 0.002), 0.012, M["brass_dark"]))
    return parts


def build_plinth_and_apron() -> list[bpy.types.Object]:
    parts = []
    parts.append(box("PlinthBase", (0, 0.12, 0.16), (3.08, 1.28, 0.32), M["mahogany"], bevel=0.035))
    parts.append(box("PlinthLip", (0, 0.10, 0.345), (3.16, 1.22, 0.055), M["brass_dark"], bevel=0.012))
    parts.append(box("PlinthApron", (0, -0.17, 0.74), (2.02, 0.18, 0.66), M["mahogany"], bevel=0.02))
    # Corner brass sabots.
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(box("Sabot", (sx * 1.47, 0.12 + sy * 0.52, 0.09), (0.12, 0.12, 0.16), M["brass_dark"], bevel=0.025))
    # Fine brass frame around the apron.
    for z in (0.425, 1.055):
        parts.append(rod("ApronMoulding", (-0.99, -0.275, z), (0.99, -0.275, z), 0.013, M["brass"]))
    for x in (-0.995, 0.995):
        parts.append(rod("ApronMouldingV", (x, -0.275, 0.43), (x, -0.275, 1.05), 0.012, M["brass"]))
    # Small left plaque.
    parts.append(sphere("ApronPlaque", (-0.72, -0.275, 0.74), 0.075, M["brass_dark"], scale=(1.3, 0.18, 0.8)))
    parts.append(torus("ApronPlaqueRim", (-0.72, -0.286, 0.74), 0.062, 0.008, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=28))
    return parts


def build_stage_floor() -> list[bpy.types.Object]:
    parts = []
    parts.append(box("StageDeckBody", (0, 0.195, 1.055), (1.96, 0.96, 0.11), M["mahogany"], bevel=0.014))
    parts.append(plane_xy("StageInlay", -0.455, 0.455, -0.26, 0.65, 1.112, M["floor"]))
    for x in (-0.465, 0.465):
        parts.append(rod("InlayFrame", (x, -0.265, 1.116), (x, 0.655, 1.116), 0.006, M["brass_bright"]))
    for y in (-0.265, 0.655):
        parts.append(rod("InlayFrameH", (-0.465, y, 1.116), (0.465, y, 1.116), 0.006, M["brass_bright"]))
    # Footlight shelf / lip.
    parts.append(box("FootlightShelf", (0, -0.315, 1.13), (1.94, 0.14, 0.05), M["brass_dark"], bevel=0.018))
    return parts


def build_backdrop() -> tuple[list[bpy.types.Object], bpy.types.Object]:
    parts = [plane_xz("BACK_Observatory", -0.945, 0.945, 1.135, 2.70, 0.665, M["backdrop"])]
    for x in (-0.955, 0.955):
        parts.append(rod("BackdropFrameV", (x, 0.642, 1.12), (x, 0.642, 2.715), 0.014, M["brass_dark"]))
    for z in (1.122, 2.71):
        parts.append(rod("BackdropFrameH", (-0.955, 0.642, z), (0.955, 0.642, z), 0.014, M["brass_dark"]))

    # The circular celestial hatch is a separate pivotable object.
    hx, hy, hz, hr = 0.0, 0.645, 2.32, 0.155
    hatch_parts = []
    hatch_parts.append(cyl("HatchGlass", (0, 0, 0), hr, 0.022, M["eyeglass"], rot=(PI / 2, 0, 0), vertices=40))
    hatch_parts.append(torus("HatchRing", (0, 0, 0), hr + 0.012, 0.015, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=40))
    hatch_parts.append(torus("HatchRingInner", (0, 0, 0), hr * 0.72, 0.006, M["brass"], rot=(PI / 2, 0, 0), major_segments=32))
    for k in range(8):
        a = 2 * PI * k / 8
        hatch_parts.append(sphere("HatchStud", ((hr + 0.012) * math.cos(a), -0.017, (hr + 0.012) * math.sin(a)), 0.010, M["brass_bright"], segments=10, rings=6))
    hatch = join_objects("BACK_Hatch", hatch_parts)
    hatch.location = Vector((hx, hy, hz))
    return parts, hatch


def build_proscenium() -> list[bpy.types.Object]:
    parts = []
    # Main pillars.
    for sx in (-1, 1):
        parts.append(box("Pillar", (sx * 1.225, -0.13, 1.72), (0.43, 0.36, 2.62), M["mahogany"], bevel=0.035))
        parts.append(box("PillarCapital", (sx * 1.225, -0.185, 2.92), (0.51, 0.38, 0.14), M["brass_dark"], bevel=0.022))
        parts.append(box("PillarBase", (sx * 1.225, -0.20, 0.52), (0.51, 0.36, 0.13), M["brass_dark"], bevel=0.022))
        for xoff in (-0.185, 0.185):
            parts.append(rod("PillarFluting", (sx * 1.225 + xoff, -0.322, 0.61), (sx * 1.225 + xoff, -0.322, 2.84), 0.013, M["brass"]))
        # Acanthus C-scrolls.
        for zc, direction in ((2.42, 1), (1.76, -1)):
            pts = []
            for i in range(40):
                t = i / 39
                ang = direction * (0.2 + t * 1.75 * PI)
                r = 0.045 + 0.105 * (1 - t)
                pts.append((sx * 1.225 + r * math.cos(ang) * sx, -0.345, zc + r * math.sin(ang)))
            parts.append(curve_tube("AcanthusScroll", pts, 0.015, M["brass"]))
            parts.append(sphere("AcanthusBud", (sx * 1.225, -0.35, zc), 0.036, M["brass_bright"], scale=(1, 0.35, 1)))
        parts.append(sphere("PillarRosette", (sx * 1.225, -0.345, 2.10), 0.055, M["brass_bright"], scale=(1, 0.35, 1)))
    # Entablature and cornices.
    parts.append(box("Entablature", (0, -0.12, 3.02), (3.12, 0.42, 0.40), M["mahogany"], bevel=0.035))
    parts.append(box("TopCornice", (0, -0.12, 3.265), (3.24, 0.46, 0.085), M["brass_dark"], bevel=0.02))
    parts.append(box("InnerLintel", (0, -0.285, 2.765), (2.0, 0.18, 0.11), M["brass_dark"], bevel=0.018))
    # Elliptical brass arch and its pearls.
    arch_pts = []
    for i in range(49):
        u = i / 48
        x = -0.93 + 1.86 * u
        z = 2.77 + 0.235 * math.sqrt(max(0.0, 1 - (x / 0.96) ** 2))
        arch_pts.append((x, -0.35, z))
    parts.append(curve_tube("ArchTube", arch_pts, 0.022, M["brass"]))
    parts.append(curve_tube("ArchTubeInner", [(p[0], -0.355, p[2] - 0.045) for p in arch_pts[3:-3]], 0.009, M["brass_bright"]))
    for i in range(13):
        u = i / 12
        x = -0.82 + 1.64 * u
        z = 2.79 + 0.20 * math.sqrt(max(0.0, 1 - (x / 0.96) ** 2))
        parts.append(sphere("ArchPearl", (x, -0.385, z), 0.024, M["porcelain"], segments=16, rings=10))
    # Thirteen-hour medallion.
    mc = (0.0, -0.345, 3.015)
    parts.append(cyl("MedallionBody", mc, 0.245, 0.075, M["brass_dark"], rot=(PI / 2, 0, 0), vertices=48))
    parts.append(torus("MedallionRim", (mc[0], -0.39, mc[2]), 0.235, 0.028, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=48))
    parts.append(cyl("MedallionFace", (mc[0], -0.392, mc[2]), 0.198, 0.018, M["parchment"], rot=(PI / 2, 0, 0), vertices=48))
    for k in range(13):
        a = 2 * PI * k / 13
        parts.append(sphere("HourStud", (0.166 * math.sin(a), -0.406, mc[2] + 0.166 * math.cos(a)), 0.0095, M["brass_bright"], segments=10, rings=6))
    parts.append(rod("HourHand", (0, -0.411, mc[2]), (0.066, -0.411, mc[2] + 0.074), 0.009, M["iron"]))
    parts.append(rod("MinuteHand", (0, -0.414, mc[2]), (-0.038, -0.414, mc[2] + 0.126), 0.006, M["iron"]))
    parts.append(sphere("HourPin", (0, -0.418, mc[2]), 0.018, M["brass_bright"], scale=(1, 0.45, 1), segments=16, rings=8))
    parts.append(convert_to_mesh(text_mesh("MedallionXIII", "XIII", (0, -0.422, mc[2] - 0.078), 0.105, M["brass_dark"], extrude=0.002)))
    # Crest rays above the medallion.
    for k in range(9):
        a = PI * (0.2 + 0.6 * k / 8)
        r0, r1 = 0.25, 0.36 if k % 2 == 0 else 0.32
        parts.append(rod("CrestRay", (math.cos(a) * r0, -0.30, mc[2] + 0.05 + math.sin(a) * r0), (math.cos(a) * r1, -0.30, mc[2] + 0.05 + math.sin(a) * r1), 0.012, M["brass_bright"]))
    parts.append(sphere("CrestJewel", (0, -0.34, 3.41), 0.045, M["brass_bright"], scale=(1, 0.5, 1.15), segments=20, rings=12))
    # Decorative side brackets under the entablature.
    for sx in (-1, 1):
        pts = [(sx * 0.96, -0.36, 2.70), (sx * 1.03, -0.36, 2.63), (sx * 1.02, -0.36, 2.50), (sx * 0.94, -0.36, 2.42), (sx * 0.98, -0.36, 2.32)]
        parts.append(curve_tube("CornerBracket", pts, 0.018, M["brass"]))
    return parts


def make_static_curtain(name: str, side: int) -> bpy.types.Object:
    """A pleated, tied-back velvet side drape for the Cycles plates and GLB archive."""
    cols, rows = 18, 24
    x_outer, x_inner = side * 0.94, side * 0.74
    verts, faces, uvs = [], [], []
    for r in range(rows + 1):
        v = r / rows
        for c in range(cols + 1):
            u = c / cols
            x = x_outer + (x_inner - x_outer) * u
            z = 1.14 + v * 1.57
            gather = 0.72 + 0.28 * (1 - v)
            x += 0.032 * math.sin(v * 8 * PI + u * 1.5) * (1 - 0.55 * v)
            y = -0.345 + 0.052 * math.sin(u * 4.5 * PI + v * 1.6) * gather + 0.024 * math.sin(v * 10 * PI + u * 2)
            verts.append((x, y, z))
            uvs.append((u, v))
    for r in range(rows):
        for c in range(cols):
            a = r * (cols + 1) + c
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    obj = mesh_from_data(name, verts, faces, M["velvet"], uvs)
    shade_smooth(obj)
    mod = obj.modifiers.new("Velvet thickness", "SOLIDIFY")
    mod.thickness = 0.008
    set_active(obj)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def build_valance() -> bpy.types.Object:
    cols, rows = 36, 4
    verts, faces, uvs = [], [], []
    for r in range(rows + 1):
        v = r / rows
        for c in range(cols + 1):
            u = c / cols
            x = -0.945 + 1.89 * u
            bottom = 2.665 + 0.055 * abs(math.sin(u * 3 * PI))
            z = bottom + v * (2.72 - bottom)
            y = -0.365 + 0.018 * math.sin(u * 9 * PI) * (1 - v * 0.6)
            verts.append((x, y, z))
            uvs.append((u, v))
    for r in range(rows):
        for c in range(cols):
            a = r * (cols + 1) + c
            faces.append((a, a + 1, a + cols + 2, a + cols + 1))
    obj = mesh_from_data("CUR_Valance", verts, faces, M["velvet"], uvs)
    shade_smooth(obj)
    # Gold bullion fringe along the lower swag.
    fringe = []
    for c in range(0, cols + 1):
        x, y, z = verts[c]
        fringe.append((x, y - 0.012, z))
    fobj = curve_tube("ValanceFringe", fringe, 0.012, M["cord"])
    return join_objects("CUR_Valance", [obj, fobj])


def build_footlights() -> list[bpy.types.Object]:
    parts = []
    # Brass safety rail in front of the globes.
    parts.append(rod("FootRail", (-0.91, -0.405, 1.18), (0.91, -0.405, 1.18), 0.014, M["brass"]))
    for sx in (-1, 1):
        parts.append(sphere("RailFinial", (sx * 0.925, -0.405, 1.18), 0.032, M["brass_bright"], segments=18, rings=10))
    for i in range(6):
        x = -0.75 + i * 0.30
        parts.append(cyl("LampBurner", (x, -0.325, 1.172), 0.040, 0.07, M["brass_dark"], vertices=24))
        parts.append(sphere("LampGlobe", (x, -0.325, 1.245), 0.052, M["glass_warm"], scale=(1.0, 1.0, 1.13), segments=28, rings=16))
        parts.append(torus("LampCollar", (x, -0.325, 1.197), 0.040, 0.009, M["brass_bright"], rot=(0, 0, 0), major_segments=28))
        parts.append(sphere("LampFlame", (x, -0.325, 1.232), 0.016, M["wing_glow"], scale=(1, 1, 1.55), segments=14, rings=8))
        # Little brass reflector wing behind each lamp.
        parts.append(sphere("LampReflector", (x, -0.292, 1.252), 0.075, M["brass"], scale=(1.0, 0.18, 0.72), segments=20, rings=10))
    return parts


def build_fly_gallery() -> list[bpy.types.Object]:
    parts = []
    parts.append(rod("FlyBar", (-0.80, 0.30, 2.83), (0.80, 0.30, 2.83), 0.022, M["brass_dark"]))
    for x in (-0.62, -0.23, 0.16, 0.55):
        parts.append(cyl("FlySheave", (x, 0.30, 2.83), 0.062, 0.035, M["brass"], rot=(PI / 2, 0, 0), vertices=28))
        parts.append(cyl("FlySheaveHub", (x, 0.268, 2.83), 0.022, 0.050, M["brass_bright"], rot=(PI / 2, 0, 0), vertices=20))
        parts.append(rod("FlyLine", (x, 0.30, 2.77), (x, 0.30, 2.55), 0.006, M["cord"], vertices=8))
    for sx in (-1, 1):
        parts.append(rod("FlyBracket", (sx * 0.82, 0.30, 2.83), (sx * 0.90, 0.30, 2.95), 0.022, M["brass_dark"]))
    return parts


def build_mechanism() -> tuple[list[bpy.types.Object], list[bpy.types.Object], bpy.types.Object, list[bpy.types.Object]]:
    mainspring_parts = []
    spring_coils = []
    gears = []
    # Dark recessed backplate behind the exposed motion.
    mainspring_parts.append(box("MechRecess", (0.135, -0.292, 0.785), (1.29, 0.055, 0.48), M["iron"], bevel=0.02))
    mainspring_parts.append(box("MechFrameTop", (0.135, -0.318, 1.013), (1.32, 0.04, 0.035), M["brass_dark"], bevel=0.008))
    mainspring_parts.append(box("MechFrameBottom", (0.135, -0.318, 0.557), (1.32, 0.04, 0.035), M["brass_dark"], bevel=0.008))
    # Mainspring barrel.
    mx, my, mz = -0.25, -0.345, 0.785
    mainspring_parts.append(cyl("SpringBarrel", (mx, my, mz), 0.176, 0.055, M["brass_dark"], rot=(PI / 2, 0, 0), vertices=48))
    mainspring_parts.append(torus("SpringBarrelRim", (mx, my - 0.034, mz), 0.172, 0.022, M["brass"], rot=(PI / 2, 0, 0), major_segments=48))
    mainspring_parts.append(cyl("SpringDial", (mx, my - 0.038, mz), 0.145, 0.016, M["eyeglass"], rot=(PI / 2, 0, 0), vertices=48))
    for i, rr in enumerate((0.125, 0.094, 0.065, 0.040)):
        spring_coils.append(torus("SpringCoil", (mx, my - 0.050, mz), rr, 0.008, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=36, minor_segments=6))
    for k in range(6):
        a = 2 * PI * k / 6
        mainspring_parts.append(sphere("SpringScrew", (mx + 0.162 * math.cos(a), my - 0.062, mz + 0.162 * math.sin(a)), 0.010, M["brass_bright"], segments=10, rings=6))
    # Static arbor and the bow of the winding key.
    mainspring_parts.append(rod("KeyStem", (mx, -0.35, mz), (mx, -0.475, mz), 0.019, M["brass_bright"]))
    key_children = []
    key_children.append(torus("KeyBow", (mx, -0.488, mz), 0.062, 0.014, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=36, minor_segments=10))
    key_children.append(rod("KeyCross", (mx - 0.050, -0.488, mz), (mx + 0.050, -0.488, mz), 0.011, M["brass_bright"]))
    for sx in (-1, 1):
        key_children.append(sphere("KeyFinial", (mx + sx * 0.067, -0.488, mz), 0.022, M["brass_bright"], segments=16, rings=10))
    key = join_objects("KEY_Winding", key_children)

    gear_specs = [
        ("GEAR_Great", (0.205, -0.376, 0.795), 28, 0.155, 0.133, 0.036),
        ("GEAR_Second", (0.468, -0.376, 0.770), 20, 0.112, 0.092, 0.036),
        ("GEAR_Pinion", (0.423, -0.376, 0.952), 14, 0.074, 0.057, 0.032),
    ]
    for name, center, teeth, r_tip, r_root, thick in gear_specs:
        gears.append(make_gear(name, center, teeth, r_tip, r_root, thick, M["brass"]))
    # Small ruby jewel at the centre of the great wheel.
    jewel = sphere("GearJewel", (0.205, -0.405, 0.795), 0.025, M["blush"], scale=(1, 0.4, 1), segments=18, rings=10)
    gears.append(jewel)
    return mainspring_parts, gears, key, spring_coils


def build_env_objects() -> list[bpy.types.Object]:
    parts = []
    # Bell jar to the left of the theatre.
    parts.append(cyl("BellJarBase", (-1.88, 0.12, 0.035), 0.21, 0.07, M["brass_dark"], vertices=40))
    parts.append(cyl("BellJarBody", (-1.88, 0.12, 0.27), 0.17, 0.40, M["glass_clear"], vertices=40))
    parts.append(sphere("BellJarDome", (-1.88, 0.12, 0.47), 0.17, M["glass_clear"], scale=(1, 1, 0.62), segments=32, rings=16))
    parts.append(torus("BellJarRim", (-1.88, 0.12, 0.07), 0.175, 0.014, M["brass"], rot=(0, 0, 0), major_segments=40))
    # A tiny specimen inside: a brass star.
    for k in range(8):
        a = 2 * PI * k / 8
        parts.append(rod("SpecimenStar", (-1.88, 0.12, 0.16), (-1.88 + 0.105 * math.cos(a), 0.12 + 0.105 * math.sin(a), 0.16 + 0.03 * (k % 2)), 0.007, M["brass_bright"], vertices=8))
    # Brass offcuts on the bench.
    for i, (x, y, r) in enumerate([(-1.28, -0.62, 0.11), (-0.94, -0.71, 0.07), (1.42, -0.58, 0.09), (1.86, -0.42, 0.055)]):
        g = make_gear("BenchGear" + str(i), (x, y, 0.025), 16 + i * 2, r, r * 0.80, 0.025, M["brass"])
        g.rotation_euler[0] = PI / 2
        parts.append(g)
    parts.append(rod("BenchPencil", (0.86, -0.65, 0.026), (1.18, -0.71, 0.026), 0.012, M["mahogany"], vertices=10))
    parts.append(sphere("BenchThimble", (1.22, -0.49, 0.045), 0.045, M["brass_bright"], scale=(1, 1, 1.15), segments=20, rings=12))
    return parts


# --------------------------------------------------------------------------------------
# Automata
# --------------------------------------------------------------------------------------


def build_astronomer() -> bpy.types.Object:
    root = empty_object("ACT_Astronomer", (-0.26, 0.04, 1.115))
    static = []
    # Boots, legs and the brocade coat.
    for sx in (-1, 1):
        static.append(sphere("AstronomerBoot", (sx * 0.026, -0.010, 0.023), 0.024, M["iron"], scale=(0.85, 1.35, 0.62), segments=18, rings=10))
        static.append(cyl("AstronomerLeg", (sx * 0.026, 0.0, 0.068), 0.015, 0.085, M["brass_dark"], vertices=16))
        static.append(sphere("AstronomerKnee", (sx * 0.026, -0.002, 0.111), 0.019, M["brass_bright"], segments=16, rings=8))
    static.append(cyl("AstronomerCoat", (0, 0, 0.188), 0.073, 0.168, M["brocade"], vertices=36))
    # The coat cone is tapered by a second smaller upper piece.
    static.append(cyl("AstronomerChest", (0, 0, 0.262), 0.049, 0.125, M["brocade"], vertices=32))
    static.append(sphere("AstronomerShoulders", (0, 0, 0.285), 0.068, M["brocade"], scale=(1.24, 0.78, 0.55), segments=24, rings=12))
    # Gold frogging down the coat.
    for z in (0.205, 0.235, 0.265, 0.295):
        static.append(rod("AstronomerFrog", (-0.036, -0.064, z), (0.036, -0.064, z), 0.0045, M["brass_bright"], vertices=8))
        static.append(sphere("AstronomerButton", (0, -0.076, z), 0.008, M["brass_bright"], segments=10, rings=6))
    # Collar, head, eyes, nose, and a little velvet cap.
    static.append(torus("AstronomerCollar", (0, 0, 0.321), 0.041, 0.014, M["brass_bright"], rot=(0, 0, 0), major_segments=28, minor_segments=8))
    static.append(sphere("AstronomerHead", (0, -0.004, 0.358), 0.050, M["porcelain"], scale=(0.92, 0.92, 1.02), segments=32, rings=20))
    for sx in (-1, 1):
        static.append(sphere("AstronomerEye", (sx * 0.017, -0.047, 0.365), 0.0065, M["eyeglass"], segments=12, rings=8))
        static.append(sphere("AstronomerCheek", (sx * 0.027, -0.041, 0.346), 0.008, M["blush"], scale=(1, 0.35, 0.6), segments=12, rings=8))
    static.append(sphere("AstronomerNose", (0, -0.054, 0.352), 0.009, M["porcelain"], scale=(0.8, 1.1, 0.9), segments=14, rings=8))
    static.append(cyl("AstronomerHatBrim", (0, -0.002, 0.398), 0.064, 0.012, M["velvet_blue"], vertices=36))
    static.append(cyl("AstronomerHatCrown", (0, -0.002, 0.427), 0.041, 0.052, M["velvet_blue"], vertices=32))
    static.append(torus("AstronomerHatBand", (0, -0.002, 0.405), 0.043, 0.0075, M["brass_bright"], rot=(0, 0, 0), major_segments=28, minor_segments=8))
    static.append(sphere("AstronomerHatStar", (0, -0.040, 0.426), 0.010, M["wing_glow"], scale=(1, 0.35, 1), segments=12, rings=8))
    # Left arm hangs; right arm reaches for the telescope.
    static.append(rod("AstronomerArmL", (-0.060, -0.006, 0.282), (-0.085, -0.030, 0.205), 0.014, M["brass"], vertices=14))
    static.append(sphere("AstronomerHandL", (-0.088, -0.033, 0.196), 0.019, M["porcelain"], segments=16, rings=10))
    static.append(rod("AstronomerArmR", (0.060, -0.006, 0.282), (0.092, -0.048, 0.272), 0.014, M["brass"], vertices=14))
    static.append(sphere("AstronomerHandR", (0.097, -0.053, 0.273), 0.019, M["porcelain"], segments=16, rings=10))
    body = join_objects("AST_AstronomerBody", [convert_to_mesh(o) for o in static])
    parent_keep_local(body, root)

    # Telescope: built around its own pivot, then placed at the hand.
    tele = []
    tele.append(rod("ScopeTube", (0, 0, -0.02), (0, 0, 0.20), 0.013, M["brass_bright"], vertices=18))
    tele.append(rod("ScopeObjective", (0, 0, 0.185), (0, 0, 0.235), 0.023, M["brass_dark"], vertices=24))
    tele.append(torus("ScopeRing", (0, 0, 0.232), 0.022, 0.006, M["brass_bright"], rot=(0, 0, 0), major_segments=24, minor_segments=6))
    tele.append(cyl("ScopeLens", (0, 0, 0.237), 0.019, 0.006, M["lens"], vertices=24))
    tele.append(rod("ScopeEyepiece", (0, 0, -0.045), (0, 0, -0.015), 0.019, M["brass_dark"], vertices=20))
    tele.append(sphere("ScopePivot", (0, 0, 0.025), 0.026, M["brass_bright"], segments=20, rings=10))
    telescope = join_objects("AST_Telescope", [convert_to_mesh(o) for o in tele])
    # Tilt the scope upward and to the right as its local rest pose.
    telescope.rotation_euler = (0.0, math.radians(52), 0.0)
    telescope.location = Vector((0.102, -0.035, 0.262))
    parent_keep_local(telescope, root)
    return root


def wing_object(name: str, sign: int, mat) -> bpy.types.Object:
    outline = [
        (0.000, 0.016),
        (0.022, 0.060),
        (0.060, 0.105),
        (0.108, 0.110),
        (0.140, 0.085),
        (0.146, 0.045),
        (0.126, 0.015),
        (0.100, -0.004),
        (0.118, -0.036),
        (0.112, -0.078),
        (0.082, -0.102),
        (0.048, -0.085),
        (0.025, -0.050),
        (0.006, -0.018),
    ]
    minz, maxz = min(p[1] for p in outline), max(p[1] for p in outline)
    maxx = max(p[0] for p in outline)
    verts = [(sign * x, 0.014 * math.sin(PI * x / maxx), z) for x, z in outline]
    uvs = [(x / maxx, (z - minz) / (maxz - minz)) for x, z in outline]
    obj = mesh_from_data(name, verts, [(tuple(range(len(outline))))], mat, uvs)
    mod = obj.modifiers.new("Wing membrane", "SOLIDIFY")
    mod.thickness = 0.004
    set_active(obj)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    shade_smooth(obj)
    return obj


def build_moth() -> bpy.types.Object:
    root = empty_object("ACT_Moth", (0.27, -0.12, 1.79))
    body_parts = []
    body_parts.append(sphere("MothAbdomen", (0, 0.012, -0.022), 0.024, M["brass_dark"], scale=(0.72, 0.72, 1.72), segments=20, rings=12))
    body_parts.append(sphere("MothThorax", (0, 0, 0.027), 0.025, M["brass"], scale=(0.84, 0.80, 1.08), segments=22, rings=12))
    body_parts.append(sphere("MothThoraxGlass", (0, -0.021, 0.029), 0.014, M["wing_glow"], scale=(0.78, 0.42, 0.95), segments=16, rings=10))
    body_parts.append(sphere("MothHead", (0, -0.004, 0.068), 0.021, M["brass_dark"], segments=20, rings=12))
    for sx in (-1, 1):
        body_parts.append(sphere("MothEye", (sx * 0.013, -0.019, 0.073), 0.008, M["eyeglass"], segments=12, rings=8))
        ant_pts = [(sx * 0.010, -0.004, 0.082), (sx * 0.024, -0.010, 0.108), (sx * 0.045, -0.018, 0.126), (sx * 0.068, -0.020, 0.119)]
        ant = curve_tube("MothAntenna", ant_pts, 0.0035, M["brass_bright"])
        body_parts.append(ant)
        body_parts.append(sphere("MothAntennaTip", (sx * 0.070, -0.020, 0.119), 0.008, M["brass_bright"], segments=12, rings=8))
    for k in range(4):
        body_parts.append(torus("MothRing", (0, 0.006, 0.004 + k * 0.015), 0.023 - k * 0.002, 0.0035, M["brass_bright"], rot=(0, 0, 0), major_segments=20, minor_segments=6))
    for sx in (-1, 1):
        for k, (dx, dz) in enumerate(((0.040, 0.025), (0.048, 0.003), (0.039, -0.020))):
            body_parts.append(rod("MothLeg", (sx * 0.015, 0.0, 0.030 + k * 0.008), (sx * dx, -0.012, 0.030 + k * 0.008 + dz * 0.35), 0.0028, M["brass_bright"], vertices=8))
    body = join_objects("MOTH_Body", [convert_to_mesh(o) for o in body_parts])
    parent_keep_local(body, root)

    wing_l = wing_object("MOTH_WingL", -1, M["wing"])
    wing_l.location = Vector((-0.018, 0.012, 0.030))
    parent_keep_local(wing_l, root)
    wing_r = wing_object("MOTH_WingR", 1, M["wing"])
    wing_r.location = Vector((0.018, 0.012, 0.030))
    parent_keep_local(wing_r, root)
    return root


def build_moon() -> bpy.types.Object:
    root = empty_object("PROP_Moon", (0.40, 0.43, 2.04))
    parts = []
    parts.append(cyl("MoonDisc", (0, 0, 0), 0.108, 0.030, M["moon"], rot=(PI / 2, 0, 0), vertices=48))
    parts.append(torus("MoonRim", (0, 0, 0), 0.112, 0.012, M["brass_bright"], rot=(PI / 2, 0, 0), major_segments=44))
    for k in range(8):
        a = 2 * PI * k / 8
        parts.append(sphere("MoonRimStud", (0.123 * math.cos(a), -0.005, 0.123 * math.sin(a)), 0.011, M["brass_bright"], segments=10, rings=6))
    parts.append(torus("MoonYoke", (0, 0.012, 0.148), 0.072, 0.008, M["brass"], rot=(PI / 2, 0, 0), major_segments=32))
    moon = join_objects("MOON_Disc", [convert_to_mesh(o) for o in parts])
    parent_keep_local(moon, root)
    return root


# --------------------------------------------------------------------------------------
# Lighting, cameras, render
# --------------------------------------------------------------------------------------


def aim(obj: bpy.types.Object, target) -> None:
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def add_area(name: str, loc, target, energy: float, color, size: float) -> bpy.types.Object:
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.color = color
    data.shape = "DISK"
    data.size = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    aim(obj, target)
    return obj


def add_point(name: str, loc, energy: float, color, radius: float = 0.06) -> bpy.types.Object:
    data = bpy.data.lights.new(name, "POINT")
    data.energy = energy
    data.color = color
    data.shadow_soft_size = radius
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    return obj


def add_spot(name: str, loc, target, energy: float, color, angle_deg: float, blend: float) -> bpy.types.Object:
    data = bpy.data.lights.new(name, "SPOT")
    data.energy = energy
    data.color = color
    data.spot_size = math.radians(angle_deg)
    data.spot_blend = blend
    data.shadow_soft_size = 0.10
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = Vector(loc)
    aim(obj, target)
    return obj


def setup_rig() -> tuple[bpy.types.Object, list[bpy.types.Object]]:
    lights = []
    lights.append(add_area("LIGHT_WarmKey", (-2.6, -4.2, 4.1), (0, 0.05, 1.55), 205.0, (1.0, 0.67, 0.39), 2.4))
    lights.append(add_area("LIGHT_SoftFill", (3.1, -4.6, 2.2), (0.1, 0.0, 1.55), 24.0, (0.48, 0.65, 1.0), 3.0))
    lights.append(add_area("LIGHT_MoonRim", (2.2, 2.0, 4.3), (0.1, 0.25, 1.9), 105.0, (0.43, 0.62, 1.0), 1.5))
    lights.append(add_area("LIGHT_FootWash", (0.0, -1.35, 1.22), (0.0, 0.15, 1.72), 9.0, (1.0, 0.55, 0.25), 1.4))
    for i in range(6):
        lights.append(add_point("LIGHT_Lamp" + str(i), (-0.75 + i * 0.30, -0.36, 1.29), 0.55, (1.0, 0.47, 0.18), 0.06))
    lights.append(add_spot("LIGHT_BackStageGlint", (2.25, -1.9, 1.35), (0.28, -0.38, 0.80), 30.0, (1.0, 0.70, 0.42), 32, 0.65))

    cam_data = bpy.data.cameras.new("CAM_Hero")
    cam = bpy.data.objects.new("CAM_Hero", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector((2.85, -7.25, 2.62))
    aim(cam, (0.0, 0.02, 1.68))
    cam.data.lens = 48
    cam.data.sensor_width = 36
    bpy.context.scene.camera = cam
    return cam, lights


def setup_render() -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16 if DO_DRAFT else 40
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.05
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 6
    scene.render.resolution_x = 800 if DO_DRAFT else 1600
    scene.render.resolution_y = 500 if DO_DRAFT else 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.render.use_file_extension = True
    scene.render.threads_mode = "AUTO"
    scene.render.image_settings.compression = 25
    if scene.world is None:
        scene.world = bpy.data.worlds.new("THIRTEENTH_HOUR_World")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.004, 0.007, 0.012, 1)
        bg.inputs["Strength"].default_value = 0.35
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.2
    scene.render.filepath = str(RENDERS / "01_hero_audience.png")


def export_glb(filepath: Path, objects: list[bpy.types.Object]) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    if objects:
        bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=str(filepath),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_extras=True,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    print(f"EXPORTED {filepath.name} {filepath.stat().st_size} bytes")


def render_reference(cam: bpy.types.Object, name: str, loc, target, lens: float, focus_dist: float | None = None) -> None:
    scene = bpy.context.scene
    cam.location = Vector(loc)
    cam.data.lens = lens
    aim(cam, target)
    cam.data.dof.use_dof = bool(focus_dist)
    if focus_dist:
        cam.data.dof.focus_distance = focus_dist
        cam.data.dof.aperture_fstop = 4.5
    scene.render.filepath = str(RENDERS / name)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"RENDERED {name} in {time.time() - t0:.1f}s")


def main() -> None:
    t0 = time.time()
    reset_scene()
    make_materials()
    print("MATERIALS_READY", len(M))

    bench = [join_objects("ENV_Bench", build_bench())]
    plinth = [join_objects("STAGE_Plinth", build_plinth_and_apron())]
    floor = [join_objects("STAGE_Floor", build_stage_floor())]
    backdrop_parts, hatch = build_backdrop()
    backdrop = [backdrop_parts[0], join_objects("BACK_Frame", backdrop_parts[1:])]
    proscenium = [join_objects("PRO_Proscenium", build_proscenium())]
    curtain_l = make_static_curtain("CUR_CurtainL", -1)
    curtain_r = make_static_curtain("CUR_CurtainR", 1)
    valance = build_valance()
    lamps = [join_objects("LAMP_Footlights", build_footlights())]
    fly = [join_objects("MECH_FlyGallery", build_fly_gallery())]
    mainspring_parts, gears, key, spring_coils = build_mechanism()
    mainspring = [join_objects("MECH_Mainspring", mainspring_parts)]
    coils = [join_objects("SPRING_Coils", spring_coils)]
    env = [join_objects("ENV_Atelier", build_env_objects())]
    print("ARCHITECTURE_BUILT", round(time.time() - t0, 2))

    astronomer = build_astronomer()
    moth = build_moth()
    moon = build_moon()
    print("AUTOMATA_BUILT", round(time.time() - t0, 2))

    theatre_objects: list[bpy.types.Object] = []
    for obj in bench + plinth + floor + backdrop + proscenium + [hatch, curtain_l, curtain_r, valance, key] + coils + lamps + fly + mainspring + gears + env:
        theatre_objects.append(obj)
    # Deduplicate while preserving order.
    theatre_objects = list(dict.fromkeys(theatre_objects))
    automata_objects: list[bpy.types.Object] = []
    for root in (astronomer, moth, moon):
        automata_objects.append(root)
        automata_objects.extend(list(root.children_recursive))
    automata_objects = list(dict.fromkeys(automata_objects))

    cam, lights = setup_rig()
    setup_render()

    export_glb(ASSETS / "theatre.glb", theatre_objects)
    export_glb(ASSETS / "automata.glb", automata_objects)

    # Pack original textures so the editable source travels with its maps.
    try:
        bpy.ops.file.pack_all()
    except Exception as exc:
        print("PACK_WARNING", exc)
    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    print("SAVED_BLEND", BLEND_PATH, round(time.time() - t0, 2))

    # Write a small manifest for tests and the runtime asset audit.
    import json

    manifest = {
        "generator": "scripts/blender/build_thirteenth_hour.py",
        "blender": bpy.app.version_string,
        "seed": 1313,
        "theatre_objects": sorted(o.name for o in theatre_objects),
        "automata_objects": sorted(o.name for o in automata_objects),
        "materials": sorted(m.name for m in bpy.data.materials),
    }
    (ROOT / "blender" / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    if DO_RENDER:
        shots = [
            ("01_hero_audience.png", (2.85, -7.25, 2.62), (0.0, 0.02, 1.68), 48, None),
            ("02_footlights_velvet.png", (-0.15, -2.1, 1.58), (-0.68, -0.26, 1.46), 62, 2.0),
            ("03_backstage_mechanism.png", (0.95, -1.95, 0.86), (0.12, -0.36, 0.79), 62, 1.60),
            ("04_cast_plate.png", (0.42, -3.25, 1.92), (0.03, 0.02, 1.62), 55, None),
        ]
        for name, loc, target, lens, focus in shots:
            render_reference(cam, name, loc, target, lens, focus)
        # Restore hero camera and save again.
        cam.location = Vector(shots[0][1])
        cam.data.lens = shots[0][3]
        aim(cam, shots[0][2])
        cam.data.dof.use_dof = False
        bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_PATH))
    print("DONE", round(time.time() - t0, 2))


if __name__ == "__main__":
    main()
