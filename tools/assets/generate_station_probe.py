"""Render a compact, physically lit station corridor cubemap with Blender.

Run from the repository root:
  blender -b -t 8 --python tools/assets/generate_station_probe.py
  python3 tools/assets/encode_station_probe.py

The six 512 px sRGB faces are a reflection/ambient probe, not a visible skybox.
They deliberately depict the same materials and fixture family as the game.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "src" / "assets"
SIZE = 512


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for datablocks in (bpy.data.materials, bpy.data.curves, bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
        for block in list(datablocks):
            if block.users == 0:
                datablocks.remove(block)


def principled(name: str, color: tuple[float, float, float], roughness: float, metallic: float = 0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1.0)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat, bsdf


def add_noise(mat, scale: float, bump_strength: float, bump_distance: float, roughness_range: tuple[float, float] | None = None):
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    texcoord = nodes.new("ShaderNodeTexCoord")
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.72
    links.new(texcoord.outputs["Generated"], noise.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = bump_distance
    links.new(noise.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if roughness_range:
        ramp = nodes.new("ShaderNodeMapRange")
        ramp.inputs["From Min"].default_value = 0.0
        ramp.inputs["From Max"].default_value = 1.0
        ramp.inputs["To Min"].default_value = roughness_range[0]
        ramp.inputs["To Max"].default_value = roughness_range[1]
        links.new(noise.outputs["Fac"], ramp.inputs["Value"])
        links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])


def cube(name: str, location: tuple[float, float, float], scale: tuple[float, float, float], material, bevel: float = 0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new("small manufactured edge radius", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new("weighted corner normals", "WEIGHTED_NORMAL")
    return obj


def cylinder(name: str, a: tuple[float, float, float], b: tuple[float, float, float], radius: float, material, vertices: int = 24):
    start, end = Vector(a), Vector(b)
    delta = end - start
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=delta.length, location=(start + end) * 0.5)
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = delta.to_track_quat("Z", "Y")
    obj.data.materials.append(material)
    bevel = obj.modifiers.new("rolled pipe edge", "BEVEL")
    bevel.width = min(radius * 0.14, 0.008)
    bevel.segments = 2
    obj.modifiers.new("weighted normals", "WEIGHTED_NORMAL")
    return obj


def area_light(name: str, position: tuple[float, float, float], energy: float, size: tuple[float, float]):
    data = bpy.data.lights.new(name, "AREA")
    data.energy = energy
    data.shape = "RECTANGLE"
    data.size, data.size_y = size
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = position
    data.color = (1.0, 0.91, 0.77)
    return obj


def build_corridor():
    plaster, _ = principled("warm gray mineral paint", (0.39, 0.38, 0.35), 0.88)
    add_noise(plaster, 125.0, 0.16, 0.008, (0.76, 0.94))
    tile, tile_bsdf = principled("glazed gray wall tile", (0.33, 0.34, 0.33), 0.32)
    tile_bsdf.inputs["Coat Weight"].default_value = 0.14
    tile_bsdf.inputs["Coat Roughness"].default_value = 0.28
    add_noise(tile, 85.0, 0.05, 0.002, (0.25, 0.42))
    floor, floor_bsdf = principled("honed speckled terrazzo", (0.31, 0.30, 0.28), 0.31)
    floor_bsdf.inputs["Coat Weight"].default_value = 0.16
    floor_bsdf.inputs["Coat Roughness"].default_value = 0.32
    add_noise(floor, 170.0, 0.11, 0.004, (0.24, 0.42))
    ceiling, _ = principled("mineral fiber acoustic board", (0.43, 0.42, 0.39), 0.9)
    add_noise(ceiling, 92.0, 0.1, 0.006, (0.82, 0.97))
    steel, steel_bsdf = principled("satin galvanized steel", (0.39, 0.41, 0.41), 0.38, 0.68)
    add_noise(steel, 95.0, 0.08, 0.002, (0.3, 0.54))
    cabinet, cabinet_bsdf = principled("powder coat electrical cabinet", (0.21, 0.23, 0.23), 0.58, 0.26)
    add_noise(cabinet, 115.0, 0.12, 0.003, (0.48, 0.7))
    rubber, _ = principled("black EPDM gasket", (0.045, 0.05, 0.05), 0.82)
    red_pipe, red_bsdf = principled("aged red fire main enamel", (0.36, 0.055, 0.036), 0.34, 0.25)
    red_bsdf.inputs["Coat Weight"].default_value = 0.2
    brass, brass_bsdf = principled("muted brass floor divider", (0.30, 0.22, 0.085), 0.32, 0.66)
    brass_bsdf.inputs["Coat Weight"].default_value = 0.12
    diffuser = bpy.data.materials.new("warm phosphor diffuser")
    diffuser.use_nodes = True
    dn = diffuser.node_tree.nodes
    dn.clear()
    emission = dn.new("ShaderNodeEmission")
    emission.inputs["Color"].default_value = (1.0, 0.91, 0.77, 1.0)
    emission.inputs["Strength"].default_value = 2.2
    out = dn.new("ShaderNodeOutputMaterial")
    diffuser.node_tree.links.new(emission.outputs["Emission"], out.inputs["Surface"])

    # Long, closed surfaces keep the center probe looking down a real corridor.
    cube("terrazzo substrate", (0, -0.045, 0), (4.95, 0.09, 32.0), floor)
    for side in (-1, 1):
        x = side * 2.43
        cube("continuous plaster wall", (x, 1.77, 0), (0.14, 2.46, 32.0), plaster)
        cube("glazed tile wainscot", (x - side * 0.078, 0.25, 0), (0.018, 0.48, 32.0), tile)
        cube("stainless wall termination", (x - side * 0.092, 0.51, 0), (0.025, 0.045, 32.0), steel, 0.008)
        cube("wall base seal", (x - side * 0.09, 0.035, 0), (0.04, 0.07, 32.0), rubber, 0.005)
        for z in range(-15, 16):
            cube("concealed wall panel joint", (x - side * 0.083, 1.75, z), (0.009, 2.35, 0.008), steel)

        # Recessed switchgear doors sit flush in the wall, with understated latches.
        for z in (-12, -7, -2, 3, 8, 13):
            cube("recessed switchgear enclosure", (x - side * 0.11, 1.22, z), (0.055, 1.08, 1.62), cabinet, 0.018)
            cube("cabinet door inset", (x - side * 0.143, 1.22, z), (0.014, 0.94, 1.43), steel, 0.01)
            cube("cabinet center seam", (x - side * 0.153, 1.22, z), (0.006, 0.9, 0.012), rubber)
            for offset in (-0.46, 0.46):
                cube("cabinet pull", (x - side * 0.16, 1.22, z + offset), (0.018, 0.17, 0.025), steel, 0.006)

    # Four-column terrazzo layout and fine brass divider bands.
    for col in range(-2, 3):
        seam_x = col * 0.98
        cube("longitudinal terrazzo divider", (seam_x, 0.006, 0), (0.007, 0.002, 32.0), brass)
    for z in range(-15, 16, 2):
        cube("transverse terrazzo divider", (0, 0.006, z), (4.9, 0.002, 0.007), brass)

    # Suspended ceiling, mineral panels, exposed service spine, fire main.
    cube("acoustic ceiling plane", (0, 3.04, 0), (4.9, 0.08, 32.0), ceiling)
    for x in (-2.3, -1.15, 0, 1.15, 2.3):
        cube("ceiling tee longitudinal", (x, 2.99, 0), (0.018, 0.035, 32.0), steel)
    for z in range(-15, 16):
        cube("ceiling tee crossbar", (0, 2.99, z), (4.6, 0.035, 0.018), steel)
    cube("galvanized supply duct", (-0.15, 2.74, 0), (0.62, 0.42, 31.5), steel, 0.025)
    for side in (-1, 1):
        cylinder("red sprinkler main", (side * 1.65, 2.78, -16), (side * 1.65, 2.78, 16), 0.045, red_pipe)
        for z in range(-14, 15, 3):
            cylinder("sprinkler hanger", (side * 1.65, 2.79, z), (side * 1.65, 2.94, z), 0.008, steel, 12)
    for z in (-14, -10, -6, -2, 2, 6, 10, 14):
        for x in (-0.75, 0.75):
            cube("recessed fluorescent troffer frame", (x, 2.977, z), (0.72, 0.025, 1.16), steel, 0.02)
            cube("warm louver diffuser", (x, 2.958, z), (0.64, 0.012, 1.08), diffuser, 0.012)
            area_light("soft fluorescent spill", (x, 2.88, z), 155.0, (0.65, 1.1))

    # Glass observation bays add a broad, recognizable reflective source.
    glass, glass_bsdf = principled("smoked architectural glass", (0.13, 0.16, 0.17), 0.14, 0.08)
    glass_bsdf.inputs["Transmission Weight"].default_value = 0.22
    for side in (-1, 1):
        x = side * 2.30
        cube("smoked glass observation wall", (x, 1.52, 0), (0.018, 1.96, 13.0), glass)
        for z in range(-6, 7, 2):
            cube("glazing mullion", (x - side * 0.018, 1.52, z), (0.07, 2.05, 0.045), steel, 0.006)
        for y in (0.55, 2.49):
            cube("glazing perimeter channel", (x - side * 0.018, y, 0), (0.075, 0.06, 13.0), steel, 0.008)

    # Small service notices and exit panels read as distant reflection cues.
    for side in (-1, 1):
        for z in (-11, -4, 5, 12):
            cube("dark enamel wayfinding plaque", (side * 2.32, 2.1, z), (0.025, 0.24, 0.86), cabinet, 0.015)
            cube("warm text field", (side * 2.301, 2.1, z), (0.008, 0.17, 0.7), brass)


def render_faces():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    # This build has no supported denoiser, so resolve the broad glossy-light
    # noise in the render itself. Adaptive sampling preserves the extra
    # samples for reflective, low-contrast regions where probe noise is most
    # visible in steel, glass, and sealed terrazzo.
    scene.cycles.samples = 128
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.01
    scene.cycles.seed = 17
    scene.cycles.use_animated_seed = False
    scene.cycles.use_denoising = False
    scene.render.resolution_x = SIZE
    scene.render.resolution_y = SIZE
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 20
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = -0.25
    scene.view_settings.gamma = 1.0
    scene.world.color = (0.045, 0.042, 0.037)

    data = bpy.data.cameras.new("90 degree cubemap camera")
    camera = bpy.data.objects.new("90 degree cubemap camera", data)
    scene.collection.objects.link(camera)
    camera.location = (0, 1.62, 0)
    data.lens = 18.0
    data.sensor_width = 36.0
    data.sensor_fit = "HORIZONTAL"
    data.type = "PERSP"
    scene.camera = camera

    faces = [
        ("px", Vector((1, 0, 0)), Vector((0, 1, 0))),
        ("nx", Vector((-1, 0, 0)), Vector((0, 1, 0))),
        ("py", Vector((0, 1, 0)), Vector((0, 0, -1))),
        ("ny", Vector((0, -1, 0)), Vector((0, 0, 1))),
        ("pz", Vector((0, 0, 1)), Vector((0, 1, 0))),
        ("nz", Vector((0, 0, -1)), Vector((0, 1, 0))),
    ]
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for label, direction, up in faces:
        right = up.cross(direction).normalized()
        backward = -direction
        basis = Matrix((right, up, backward)).transposed()
        camera.rotation_euler = basis.to_euler()
        scene.render.filepath = str(OUTPUT / f"station-probe-{label}.png")
        bpy.ops.render.render(write_still=True)
        print(f"Wrote {scene.render.filepath}", flush=True)


def main():
    clear_scene()
    build_corridor()
    render_faces()


if __name__ == "__main__":
    main()
