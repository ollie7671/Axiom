import json
import math
import struct
import unittest
from collections import Counter
from pathlib import Path

from axiom.common import Fault
from axiom.engine import execute
from axiom.studio.glb import export
from axiom.studio.render import png
from axiom.studio.scene import compile_scene, geometry

CAM = {
    "camera": [[-60, 30], 30, 12, 0, 0, 0, 40],
    "sky": "0a1530",
    "light": [0, 0, 1],
    "power": 1,
}
BRASS = ["mat", "brass", "e59330", 0.9, 0.2, 0, "plain", "ffffff"]


class Geometry(unittest.TestCase):
    def test_closed_solids(self) -> None:
        for op, args in [
            ("sphere", [2, 24]),
            ("torus", [2, 0.4, 24, 8]),
            ("cyl", [0.5, 2, 0.02, 16]),
            ("gear", [0.6, 0.8, 1, 0.2, 16]),
            ("box", [1, 2, 3, 0.05]),
            ("box", [1, 1, 1, 0]),
        ]:
            with self.subTest(shape=op):
                assert isinstance(args, list)
                shape = geometry(op, args)
                edges: Counter[object] = Counter()
                for normal in shape.normals:
                    self.assertAlmostEqual(math.hypot(*normal), 1)
                for face in shape.faces:
                    a, b, c = [shape.points[i] for i in face]
                    for p, q in [(a, b), (b, c), (c, a)]:
                        edges[tuple(sorted((p, q)))] += 1
                    x, y, z = (b[k] - a[k] for k in range(3))
                    u, v, w = (c[k] - a[k] for k in range(3))
                    area = (y * w - z * v, z * u - x * w, x * v - y * u)
                    self.assertGreater(
                        sum(q * r for q, r in zip(area, shape.normals[face[0]], strict=True)),
                        0.0,
                    )
                self.assertEqual(set(edges.values()), {2})

    def test_shared_geometry_and_motion(self) -> None:
        scene = compile_scene(
            [
                "scene",
                CAM,
                BRASS,
                [
                    "def",
                    "orb",
                    1,
                    ["x", [{"$": 0}, 0, 0], [0, 0, 0], ["sphere", "brass", 0.1, 12]],
                ],
                ["x", [0, 0, 1], [0, 0, [0, 180]], ["radial", 4, 0, ["use", "orb", 3]]],
            ]
        )
        self.assertEqual(len(scene.meshes), 1)
        self.assertEqual(scene.triangles, 4 * len(scene.meshes[0].faces))
        for t in (0, 0.25, 0.5, 1):
            _, matrices = scene.frame(t)
            for i, m in enumerate(matrices):
                a = t * math.pi + i * math.pi / 2
                self.assertAlmostEqual(m[3], 3 * math.cos(a))
                self.assertAlmostEqual(m[7], 3 * math.sin(a))
                self.assertEqual(m[11], 1)

    def test_inspection_and_glb(self) -> None:
        program = [
            "scene",
            CAM,
            BRASS,
            ["x", [0, 0, 0], [0, 0, [0, 120]], ["radial", 5, 15, ["box", "brass", 1, 2, 3, 0]]],
        ]
        result = execute(Path.cwd(), program)
        self.assertEqual(
            result["v"], {"meshes": 1, "objects": 5, "triangles": 60, "unique_triangles": 12}
        )
        scene = compile_scene(program)
        raw = export(scene, 24, 24)
        self.assertEqual(raw, export(scene, 24, 24))
        magic, version, size, length, kind = struct.unpack_from("<4s4I", raw)
        self.assertEqual((magic, version, size, kind), (b"glTF", 2, len(raw), 0x4E4F534A))
        header = json.loads(raw[20 : 20 + length])
        self.assertEqual(len(header["meshes"]), 1)
        self.assertEqual(len(header["animations"][0]["channels"]), 3)
        for view in header["bufferViews"]:
            self.assertEqual(view["byteOffset"] % 4, 0)
            self.assertLessEqual(
                view["byteOffset"] + view["byteLength"], len(raw) - 28 - length
            )

    def test_looks_share_geometry_and_motion(self) -> None:
        sphere = ["sphere", "brass", 0.5, 16]
        base = compile_scene(["scene", CAM, BRASS, sphere])
        for look in ("studio", "ink", "blueprint"):
            scene = compile_scene(["scene", {**CAM, "look": look}, BRASS, sphere])
            self.assertEqual(scene.look, look)
            self.assertEqual(scene.frame(0.5), base.frame(0.5))
            self.assertEqual(export(scene, 4, 12), export(base, 4, 12))
        with self.assertRaises(Fault):
            compile_scene(["scene", {**CAM, "look": "invalid"}, BRASS, sphere])

    def test_png_size(self) -> None:
        with self.assertRaises(Fault):
            png(4, 4, b"")
        self.assertEqual(png(2, 2, bytes(12))[1:4], b"PNG")

    def test_invalid_scenes(self) -> None:
        for entry in [
            ["use", "loop"],
            ["sphere", "no", 1, 12],
            ["box", "brass", 1, 1, 1, 2],
            ["cyl", "brass", float("nan"), 1, 0, 12],
            ["radial", 513, 0, ["sphere", "brass", 1, 12]],
        ]:
            with self.assertRaises(Fault):
                compile_scene(["scene", CAM, BRASS, ["def", "loop", 0, ["use", "loop"]], entry])
