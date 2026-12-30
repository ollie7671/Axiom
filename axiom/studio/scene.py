"""Axiom scene expressions compile to a shared mesh table and a rigid transform tree."""

import math
import re
from dataclasses import dataclass, field
from typing import Any

from ..common import Fault, encode, number, require, string
from ..language import unpack
from . import shapes
from .shapes import Mesh, Vec

Pattern = ["plain", "marble", "bands", "lava", "brushed", "stone", "stars", "ripple"]
Matrix = tuple[float, ...]
IDENTITY = (1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0)
Track = tuple[float, float]
Motion = tuple[Track, ...]


def scalar(x: object, low: float = -1e4, high: float = 1e4) -> float:
    if isinstance(x, bool) or not isinstance(x, (int, float)) or not low <= x <= high:
        raise Fault("scalar", [low, high])
    return float(x)


def seq(x: object, n: int) -> list[Any]:
    if not isinstance(x, list) or len(x) != n:
        raise Fault("vector", n)
    return x


def motion(values: list[Any]) -> Motion:
    def track(v: Any) -> Track:
        if isinstance(v, list):
            a, b = seq(v, 2)
            return scalar(a), scalar(b)
        return scalar(v), scalar(v)

    return tuple(track(v) for v in values)


def sample(tracks: Motion, t: float) -> list[float]:
    return [a + (b - a) * t for a, b in tracks]


def transform(m: Motion, t: float) -> Matrix:
    x, y, z, a, b, c = sample(m, t)
    sa, sb, sc = map(math.sin, map(math.radians, (a, b, c)))
    ca, cb, cc = map(math.cos, map(math.radians, (a, b, c)))
    return (
        cc * cb,
        cc * sb * sa - sc * ca,
        cc * sb * ca + sc * sa,
        x,
        sc * cb,
        sc * sb * sa + cc * ca,
        sc * sb * ca - cc * sa,
        y,
        -sb,
        cb * sa,
        cb * ca,
        z,
    )


def compose(a: Matrix, b: Matrix) -> Matrix:
    return tuple(
        a[i] * b[j] + a[i + 1] * b[4 + j] + a[i + 2] * b[8 + j] + (a[i + 3] if j == 3 else 0)
        for i in (0, 4, 8)
        for j in range(4)
    )


def color(hexcode: object) -> Vec:
    code = string(hexcode, 6)
    require(re.fullmatch("[0-9A-Fa-f]{6}", code), "color", code)
    r, g, b = (int(code[i : i + 2], 16) / 255 for i in (0, 2, 4))
    return r**2.2, g**2.2, b**2.2


@dataclass(frozen=True)
class Material:
    name: str
    base: Vec
    metal: float
    rough: float
    glow: float
    pattern: int
    tint: Vec


@dataclass
class Scene:
    camera: Motion
    sky: Vec
    light: Vec
    power: float
    materials: list[Material] = field(default_factory=list)
    meshes: list[Mesh] = field(default_factory=list)
    nodes: list[tuple[int, Motion]] = field(default_factory=list)
    objects: list[tuple[int, int, int]] = field(default_factory=list)
    triangles: int = 0
    look: str = "studio"

    def summary(self) -> dict[str, int]:
        return {
            "meshes": len(self.meshes),
            "objects": len(self.objects),
            "unique_triangles": sum(len(m.faces) for m in self.meshes),
            "triangles": self.triangles,
        }

    def frame(self, t: float) -> tuple[list[float], list[Matrix]]:
        scalar(t, 0, 1)
        transforms: list[Matrix] = []
        for parent, m in self.nodes:
            local = transform(m, t)
            transforms.append(compose(transforms[parent], local) if parent >= 0 else local)
        view, _ = self.view(t)
        return view, [transforms[n] if n >= 0 else IDENTITY for n, _, _ in self.objects]

    def view(self, t: float) -> tuple[list[float], tuple[float, float]]:
        """The same eased camera pose drives the native renderer and glTF."""
        scalar(t, 0, 1)
        az, el, d, tx, ty, tz, fov = sample(self.camera, 0.2 * t + 0.8 * t * t * (3 - 2 * t))
        phi, theta = math.radians(az), math.radians(el)
        eye = [
            tx + d * math.cos(theta) * math.cos(phi),
            ty + d * math.cos(theta) * math.sin(phi),
            tz + d * math.sin(theta),
        ]
        return [*eye, tx, ty, tz, fov], (az, el)


def geometry(op: str, args: list[Any]) -> Mesh:
    def dim(i: int) -> float:
        return scalar(args[i], 1e-5, 1000)

    def n(i: int) -> int:
        return number(args[i], 8, 256)

    if op == "sphere":
        seq(args, 2)
        return shapes.sphere(dim(0), n(1))
    if op == "torus":
        seq(args, 4)
        return shapes.torus(dim(0), dim(1), n(2), number(args[3], 4, 64))
    if op == "cyl":
        seq(args, 4)
        return shapes.cylinder(dim(0), dim(1), scalar(args[2], 0), n(3))
    if op == "box":
        seq(args, 4)
        return shapes.box(dim(0), dim(1), dim(2), scalar(args[3], 0))
    if op == "gear":
        seq(args, 5)
        return shapes.gear(dim(0), dim(1), dim(2), dim(3), n(4))
    if op == "lathe":
        seq(args, 2)
        require(isinstance(args[0], list) and 2 <= len(args[0]) <= 128, "profile")
        return shapes.lathe(
            [(scalar(r, 0), scalar(z)) for r, z in (seq(p, 2) for p in args[0])], n(1)
        )
    raise Fault("shape", op)


def compile_scene(expr: object) -> Scene:
    op, args = unpack(expr)
    require(op == "scene" and len(args) >= 2, "scene")
    config = args[0]
    if not isinstance(config, dict) or (set(config) - {"look"}) != {
        "camera",
        "sky",
        "light",
        "power",
    }:
        raise Fault("settings")
    cam = motion(seq(config["camera"], 7))
    for t in (0.0, 1.0):
        _, el, d, _, _, _, fov = sample(cam, t)
        require(abs(el) < 89.99 and d > 0 and 1 <= fov <= 120, "camera")
    light = tuple(scalar(p) for p in seq(config["light"], 3))
    require(math.hypot(*light) > 1e-5, "light")
    scene = Scene(
        cam,
        color(config["sky"]),
        (light[0], light[1], light[2]),
        scalar(config["power"], 0, 1000),
    )
    scene.look = string(config.get("look", "studio"))
    require(scene.look in ("studio", "ink", "blueprint"), "look")
    macros: dict[str, tuple[int, Any]] = {}
    materials: dict[str, int] = {}
    meshes: dict[str, int] = {}
    budget = 30000
    unique = 0

    def node(parent: int, values: list[Any]) -> int:
        scene.nodes.append((parent, motion(values)))
        return len(scene.nodes) - 1

    def emit(
        value: object, parent: int = -1, depth: int = 0, params: list[Any] | None = None
    ) -> None:
        nonlocal budget, unique
        budget -= 1
        require(budget >= 0 and depth < 32, "scene_complexity")
        kind, values = unpack(value)

        def bind(v: Any) -> Any:
            if isinstance(v, dict):
                require(params is not None and set(v) == {"$"}, "parameter")
                assert params is not None
                return params[number(v["$"], 0, len(params) - 1)]
            if isinstance(v, list):
                return [bind(x) for x in v]
            return v

        if kind == "mat" and depth == 0:
            name, base, metal, rough, glow, pattern, tint = seq(values, 7)
            name = string(name, 64)
            require(name not in materials and pattern in Pattern, "material", name)
            materials[name] = len(scene.materials)
            scene.materials.append(
                Material(
                    name,
                    color(base),
                    scalar(metal, 0, 1),
                    scalar(rough, 0.025, 1),
                    scalar(glow, 0, 100),
                    Pattern.index(pattern),
                    color(tint),
                )
            )
        elif kind == "def" and depth == 0:
            name, argc, body = seq(values, 3)
            name = string(name, 64)
            require(name not in macros, "defined", name)
            macros[name] = number(argc, 0, 24), body
        elif kind == "use":
            require(values, "use")
            name = string(values[0])
            require(name in macros, "undefined", name)
            count, body = macros[name]
            require(len(values) == count + 1, "arity", name)
            actual = bind(values[1:])
            require(all(type(x) in (int, float, str) for x in actual), "operand")
            emit(body, parent, depth + 1, actual)
        elif kind in ("x", "group", "radial"):
            parents = [parent]
            if kind == "x":
                require(len(values) >= 3, "transform")
                parents = [node(parent, seq(bind(values[0]), 3) + seq(bind(values[1]), 3))]
                values = values[2:]
            elif kind == "radial":
                require(len(values) >= 3, "radial")
                count = number(bind(values[0]), 1, 512)
                phase = scalar(bind(values[1]))
                require(len(scene.nodes) + count <= 30000, "scene_complexity")
                parents = [
                    node(parent, [0, 0, 0, 0, 0, phase + i * 360 / count]) for i in range(count)
                ]
                values = values[2:]
            require(values, "empty_group")
            for p in parents:
                for child in values:
                    emit(child, p, depth + 1, params)
        else:
            require(values, "shape", kind)
            material = string(bind(values[0]))
            require(material in materials, "unknown_material", material)
            spec = bind(values[1:])
            try:
                key = encode([kind, spec])
            except ValueError as exc:
                raise Fault("geometry_value") from exc
            if key not in meshes:
                mesh = geometry(kind, spec)
                unique += len(mesh.faces)
                require(unique <= 800000, "geometry_limit")
                meshes[key] = len(scene.meshes)
                scene.meshes.append(mesh)
            index = meshes[key]
            scene.triangles += len(scene.meshes[index].faces)
            require(scene.triangles <= 3000000, "instance_limit")
            scene.objects.append((parent, index, materials[material]))

    for entry in args[1:]:
        emit(entry)
    require(scene.objects, "empty_scene")
    return scene
