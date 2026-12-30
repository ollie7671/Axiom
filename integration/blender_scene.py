"""Import the Meridian GLB and render a reference frame with Blender Cycles."""

import argparse
import json
import math
import sys
import time
from pathlib import Path
from typing import Any

import bpy  # type: ignore[import-not-found]
from mathutils import Vector  # type: ignore[import-not-found]


def light(
    name: str,
    kind: str,
    where: tuple[float, float, float],
    color: tuple[float, float, float],
    power: float,
    size: float,
) -> None:
    data = bpy.data.lights.new(name, kind)
    data.color = color
    data.energy = power
    if kind == "AREA":
        data.shape = "DISK"
        data.size = size
    elif kind == "SUN":
        data.angle = size
    obj = bpy.data.objects.new(name, data)
    obj.location = where
    obj.rotation_euler = (
        (Vector((0, 0, 0.5)) - obj.location).to_track_quat("-Z", "Y").to_euler()
    )
    bpy.context.collection.objects.link(obj)


def check_transforms(scene: Any) -> None:
    parts = [o for o in scene.objects if o.type == "MESH"]
    if len(parts) != 659 or sum(len(o.data.polygons) for o in parts) != 192632:
        raise ValueError("Unexpected Meridian geometry")
    for f in (0, 48, 96, 144, 191):
        scene.frame_set(f)
        t = f / 191
        s = 0.2 * t + 0.8 * t * t * (3 - 2 * t)
        az, el = math.radians(-101 + 59 * s), math.radians(18 + 23 * s)
        d = 13.8 + 1.6 * s
        eye = Vector(
            (
                d * math.cos(el) * math.cos(az),
                d * math.cos(el) * math.sin(az),
                0.32 - 0.22 * s + d * math.sin(el),
            )
        )
        planet = math.radians(262 + 36 * t)
        pt = Vector((3.59 * math.cos(planet), 3.59 * math.sin(planet), 1.075))
        if (scene.camera.matrix_world.translation - eye).length > 1e-4 or (
            bpy.data.objects["ice"].matrix_world.translation - pt
        ).length > 1e-4:
            raise ValueError(f"Animation mismatch at {f}")


def main() -> None:
    if not bpy.app.background:
        raise RuntimeError("Use a new headless Blender process")
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("glb", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--width", type=int, default=960)
    p.add_argument("--height", type=int, default=540)
    p.add_argument("--samples", type=int, default=8)
    p.add_argument("--frames", type=int, nargs="+", default=[55])
    p.add_argument("--denoise", action="store_true")
    args = p.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    args.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 24
    bpy.ops.import_scene.gltf(filepath=str(args.glb.resolve()))
    scene.camera = next(o for o in scene.objects if o.type == "CAMERA")
    check_transforms(scene)
    scene.world = bpy.data.worlds.new("Midnight")
    scene.world.use_nodes = True
    world = scene.world.node_tree.nodes.get("Background")
    world.inputs["Color"].default_value = (0.018, 0.043, 0.095, 1)
    scene.render.engine = "CYCLES"
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.cycles.device = "CPU"
    scene.cycles.samples = args.samples
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = args.denoise
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.sample_clamp_indirect = 4.0
    scene.render.use_persistent_data = True
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    light("Sun", "SUN", (-4, -3, 7.5), (1, 0.84, 0.66), 1.4, 0.06)
    light("Key", "AREA", (-4, -3, 7.5), (1, 0.78, 0.54), 1050, 4.5)
    light("Edge", "AREA", (7, 2, 4), (0.35, 0.69, 1), 1700, 5)
    light("Fill", "AREA", (0, -6, 4), (0.68, 0.84, 1), 460, 5)
    light("Back", "AREA", (-5, 6, 2), (1, 0.65, 0.37), 1450, 4)
    scene.render.image_settings.file_format = "PNG"
    timings = []
    for frame in args.frames:
        scene.frame_set(frame)
        scene.render.filepath = str((args.out / f"cycles-{frame:03d}.png").resolve())
        start = time.perf_counter()
        bpy.ops.render.render(write_still=True)
        timings.append(time.perf_counter() - start)
    print(
        "MERIDIAN_RESULT",
        json.dumps(
            {
                "blender": bpy.app.version_string,
                "frames": args.frames,
                "size": [args.width, args.height],
                "samples": args.samples,
                "denoise": args.denoise,
                "render_seconds": [round(s, 3) for s in timings],
            }
        ),
        flush=True,
    )


if __name__ == "__main__":
    main()
