"""Portable glTF 2.0. Shared geometry, PBR materials and baked rigid-body tracks."""

import math
import os
import struct
import subprocess
import tempfile
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from ..common import encode, require
from .render import build, png
from .scene import Material, Scene, sample
from .shapes import Mesh

Json = dict[str, Any]


def quat(rx: float, ry: float, rz: float) -> list[float]:
    x, y, z = (math.radians(a) * 0.5 for a in (rx, ry, rz))
    a, b, c = math.sin(x), math.sin(y), math.sin(z)
    d, e, f = math.cos(x), math.cos(y), math.cos(z)
    return [
        a * e * f - d * b * c,
        d * b * f + a * e * c,
        d * e * c - a * b * f,
        d * e * f + a * b * c,
    ]


def texture(engine: Path, mat: Material, radius: float) -> bytes:
    w = 1024
    h = w if radius > 0 else w // 2
    data = struct.pack(
        "<6fi3f2if",
        *mat.base,
        mat.metal,
        mat.rough,
        mat.glow,
        mat.pattern,
        *mat.tint,
        w,
        h,
        radius,
    )
    raw = subprocess.check_output(
        [engine.resolve(), "--bake"],
        input=data,
        env={**os.environ, "OMP_NUM_THREADS": os.environ.get("OMP_NUM_THREADS", "4")},
    )
    return png(w, h, raw)


class Asset:
    def __init__(self) -> None:
        self.binary = bytearray()
        self.data: Json = {
            "asset": {"version": "2.0", "generator": "Axiom Studio"},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": [{"name": "Axiom", "rotation": quat(-90, 0, 0)}],
            "accessors": [],
            "bufferViews": [],
            "meshes": [],
            "materials": [],
        }

    def add(self, key: str, item: Json) -> int:
        bucket = self.data.setdefault(key, [])
        bucket.append(item)
        return len(bucket) - 1

    def blob(self, payload: bytes) -> int:
        view = self.add(
            "bufferViews",
            {"byteOffset": len(self.binary), "byteLength": len(payload), "buffer": 0},
        )
        self.binary.extend(payload)
        self.binary.extend(bytes(-len(payload) % 4))
        return view

    def floats(self, rows: Sequence[Sequence[float]], bounds: bool = False) -> int:
        n = len(rows[0])
        buf = struct.Struct("<" + "f" * n)
        raw = b"".join(buf.pack(*row) for row in rows)
        item: Json = {
            "bufferView": self.blob(raw),
            "componentType": 5126,
            "type": "SCALAR" if n == 1 else f"VEC{n}",
            "count": len(rows),
        }
        if bounds:
            columns = list(zip(*buf.iter_unpack(raw), strict=True))
            item.update(min=list(map(min, columns)), max=list(map(max, columns)))
        return self.add("accessors", item)

    def material(self, m: Material, engine: Path | None, radius: float) -> int:
        pbr: Json = {"metallicFactor": m.metal, "roughnessFactor": m.rough}
        result: Json = {"name": m.name, "pbrMetallicRoughness": pbr}
        rgb = m.base
        if engine:
            tex = texture(engine, m, radius)
            image = self.add("images", {"bufferView": self.blob(tex), "mimeType": "image/png"})
            idx = self.add("textures", {"source": image})
            pbr["baseColorTexture"] = {"index": idx}
            rgb = (1.0, 1.0, 1.0)
            if m.glow:
                result["emissiveTexture"] = {"index": idx}
        pbr["baseColorFactor"] = [*rgb, 1.0]
        if m.glow:
            result["emissiveFactor"] = [c * min(1.0, m.glow) for c in rgb]
            if m.glow > 1:
                key = "KHR_materials_emissive_strength"
                self.data["extensionsUsed"] = [key]
                result["extensions"] = {key: {"emissiveStrength": m.glow}}
        return self.add("materials", result)

    def mesh(self, m: Mesh, mat: int, textured: bool, radius: float) -> int:
        positions = m.points.copy()
        normals = m.normals.copy()
        faces = m.faces
        attrs = {}
        if textured:
            if radius:
                uv = [(0.5 + 0.5 * x / radius, 0.5 - 0.5 * y / radius) for x, y, _ in positions]
            else:
                uv = [
                    (math.atan2(y, x) / math.tau % 1, math.atan2(math.hypot(x, y), z) / math.pi)
                    for x, y, z in positions
                ]
                # Avoid filtering all the way across the sphere at the longitude seam.
                faces = []
                wraps: dict[tuple[int, float], int] = {}
                for face in m.faces:
                    u = [uv[i][0] for i in face]
                    if max(u) - min(u) > 0.5:
                        u = [f + 1 if f < 0.5 else f for f in u]
                    new = list(face)
                    for j, i in enumerate(face):
                        x, y, _ = positions[i]
                        if x == 0 and y == 0:
                            a, b = (uv[face[(j + k) % 3]][0] for k in (1, 2))
                            if abs(a - b) > 0.5:
                                a, b = (a + 1, b) if a < b else (a, b + 1)
                            u[(j + 1) % 3], u[(j + 2) % 3] = a, b
                            u[j] = (a + b) * 0.5
                    for j, i in enumerate(face):
                        if u[j] == uv[i][0]:
                            continue
                        key = (i, u[j])
                        if key not in wraps:
                            wraps[key] = len(uv)
                            uv.append((u[j], uv[i][1]))
                            normals.append(normals[i])
                            positions.append(positions[i])
                        new[j] = wraps[key]
                    faces.append((new[0], new[1], new[2]))
            attrs["TEXCOORD_0"] = self.floats(uv)
        attrs["POSITION"] = self.floats(positions, True)
        attrs["NORMAL"] = self.floats(normals)
        raw = b"".join(struct.pack("<3I", *f) for f in faces)
        indices = self.add(
            "accessors",
            {
                "bufferView": self.blob(raw),
                "componentType": 5125,
                "count": len(faces) * 3,
                "type": "SCALAR",
            },
        )
        for accessor in [*attrs.values(), indices]:
            view = self.data["accessors"][accessor]["bufferView"]
            self.data["bufferViews"][view]["target"] = 34963 if accessor == indices else 34962
        return self.add(
            "meshes",
            {"primitives": [{"attributes": attrs, "indices": indices, "material": mat}]},
        )

    def node(self, parent: int, data: Json) -> int:
        idx = self.add("nodes", data)
        self.data["nodes"][parent].setdefault("children", []).append(idx)
        return idx

    def finish(self) -> bytes:
        self.data["buffers"] = [{"byteLength": len(self.binary)}]
        raw = encode(self.data).encode()
        raw += b" " * (-len(raw) % 4)
        return (
            struct.pack(
                "<4s4I", b"glTF", 2, 28 + len(raw) + len(self.binary), len(raw), 0x4E4F534A
            )
            + raw
            + struct.pack("<2I", len(self.binary), 0x004E4942)
            + self.binary
        )


def export(
    scene: Scene, frames: int, fps: int, engine: Path | None = None, aspect: float = 16 / 9
) -> bytes:
    require(1 <= frames <= 14400 and 1 <= fps <= 120 and aspect > 0, "settings")
    require(scene.camera[-1][0] == scene.camera[-1][1], "animated_fov")
    asset = Asset()
    anim: Json = {"name": "Motion", "channels": [], "samplers": []}
    times = [i / max(1, frames - 1) for i in range(frames)]
    time_index = asset.floats([(i / fps,) for i in range(frames)], True) if frames > 1 else -1

    def track(idx: int, path: str, values: list[list[float]]) -> None:
        asset.data["nodes"][idx][path] = values[0]
        if len(values) == 1 or all(x == values[0] for x in values):
            return
        i = len(anim["samplers"])
        anim["samplers"].append({"input": time_index, "output": asset.floats(values)})
        anim["channels"].append({"sampler": i, "target": {"node": idx, "path": path}})

    require(
        sum(any(a != b for a, b in m) for _, m in scene.nodes) * frames <= 1_000_000,
        "animation_limit",
    )
    for parent, local in scene.nodes:
        index = asset.node(parent + 1, {})
        poses = [sample(local, t) for t in (times if any(a != b for a, b in local) else [0.0])]
        track(index, "translation", [p[:3] for p in poses])
        track(index, "rotation", [quat(*p[3:]) for p in poses])

    meshes: dict[tuple[int, int], int] = {}
    mats: dict[tuple[int, float], int] = {}
    for node, mesh, mat in scene.objects:
        obj = scene.meshes[mesh]
        material = scene.materials[mat]
        if (mesh, mat) not in meshes:
            radius = 0.0
            paint = engine if material.pattern not in (0, 4) else None
            if paint and material.pattern in (6, 7):
                radius = max(math.hypot(x, y) for x, y, _ in obj.points)
            key = (mat, radius)
            if key not in mats:
                mats[key] = asset.material(material, paint, radius)
            meshes[mesh, mat] = asset.mesh(obj, mats[key], bool(paint), radius)
        asset.node(node + 1, {"mesh": meshes[mesh, mat], "name": material.name})
    camera = asset.node(0, {"name": "Camera", "camera": 0})
    positions = []
    rotations = []
    for t in times:
        az, el, d, x, y, z, fov = sample(scene.camera, 0.2 * t + 0.8 * t * t * (3 - 2 * t))
        phi, theta = math.radians(az), math.radians(el)
        positions.append(
            [
                x + d * math.cos(theta) * math.cos(phi),
                y + d * math.cos(theta) * math.sin(phi),
                z + d * math.sin(theta),
            ]
        )
        rotations.append(quat(90 - el, 0, az + 90))
    asset.data["cameras"] = [
        {
            "type": "perspective",
            "perspective": {"yfov": math.radians(fov), "znear": 0.001, "aspectRatio": aspect},
        }
    ]
    track(camera, "translation", positions)
    track(camera, "rotation", rotations)
    if anim["channels"]:
        asset.add("animations", anim)
    return asset.finish()


def write_glb(
    scene: Scene, path: Path, frames: int, fps: int, aspect: float, engine: Path | None
) -> None:
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        if engine is None:
            engine = Path(tmp) / "backend"
            build(engine)
        dest = Path(tmp) / "asset.glb"
        dest.write_bytes(export(scene, frames, fps, engine, aspect))
        os.replace(dest, path)
