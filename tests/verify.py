"""Independent integration checks. Python is only a test driver, never a compiler."""
import json
import os
from pathlib import Path
import random
import struct
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "build"
RUNNER = [] if os.name == "nt" else [os.environ.get("WINE", "wine")]
MASK = (1 << 32) - 1


def node(op, *edges, imm=0):
    return struct.pack("<6HI", op, *edges, *([0] * (5 - len(edges))), imm & MASK)


def graph(*nodes, game=False, data=b""):
    return struct.pack("<4sIII", b"AXG1", int(game), len(nodes), len(data)) + b"".join(nodes) + data


def invoke(exe, *files):
    paths = [os.path.relpath(file, ROOT) for file in (exe, *files)]
    return subprocess.run([*RUNNER, *paths], cwd=ROOT, capture_output=True, timeout=25)


def u32(data, offset):
    return struct.unpack_from("<I", data, offset)[0]


def signed(x):
    return x - (1 << 32) if x >= 1 << 31 else x


def evaluate(op, a, b, c):
    # The independent arithmetic oracle handles shifts and signed comparison
    # explicitly to avoid accidental host-language integer semantics.
    return {
        5: a + b, 6: a - b, 7: a * b, 8: a // b if b else 0, 9: a % b if b else 0,
        10: a & b, 11: a | b, 12: a ^ b, 13: a << (b & 31), 14: a >> (b & 31),
        15: signed(a) >> (b & 31), 16: a == b, 17: a != b,
        18: signed(a) < signed(b), 19: a < b, 20: min(signed(a), signed(b)),
        21: max(signed(a), signed(b)), 22: b if a else c,
    }[op] & MASK


class Native(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir=BUILD, prefix="test path ")
        self.addCleanup(folder.cleanup)
        self.work = Path(folder.name)

    def run_file(self, program, source, output="out.bin", error=None):
        exe = BUILD / (program + ".exe") if isinstance(program, str) else program
        src = self.work / "input file"
        src.write_bytes(source)
        dest = self.work / output
        dest.write_bytes(b"previous")
        result = invoke(exe, src, dest)
        if error is not None:
            self.assertEqual(result.returncode, 1, result)
            self.assertEqual(json.loads(result.stderr), {"error": error[0], "at": error[1]})
            self.assertEqual(dest.read_bytes(), b"previous")
            return
        self.assertEqual(result.returncode, 0, result)
        return dest.read_bytes()

    def compile(self, records, replay=False):
        self.run_file("replay" if replay else "axiom", records, "test.exe")
        return self.work / "test.exe"

    def replay(self, name, keys, frame=False):
        exe = self.compile((BUILD / (name + ".axg")).read_bytes(), replay=True)
        data = self.run_file(exe, bytes([0 if frame else 1]) + bytes(keys))
        if frame:
            return data
        self.assertEqual(len(data), 256 * len(keys))
        return list(struct.iter_unpack("<64I", data))

    def test_bootstrap(self):
        binary = (BUILD / "axiom.exe").read_bytes()
        src = (BUILD / "axiom.axg").read_bytes()
        for compiler in ("seed", "axiom", "stage2"):
            with self.subTest(compiler=compiler):
                self.assertEqual(self.run_file(compiler, src), binary)

    def test_round_trip(self):
        for name in ("axiom", "replay", "pack", "unpack", "skytrail", "sunfall", "rally", "box", "start"):
            with self.subTest(name=name):
                axg = (BUILD / (name + ".axg")).read_bytes()
                text = self.run_file("unpack", axg)
                self.assertEqual(self.run_file("pack", text), axg)
                self.assertEqual(self.run_file("axiom", axg), (BUILD / (name + ".exe")).read_bytes())

    def test_schema(self):
        schema = json.loads((ROOT / "docs/axg1.json").read_text())
        pack = (BUILD / "pack.axg").read_bytes()
        directory = 16 + 16 * u32(pack, 8)
        for name, op in schema["operations"].items():
            record = directory + op["id"] * 16
            key, arity, value, mask = struct.unpack_from("<8sBBB", pack, record)
            self.assertEqual(key.rstrip(b"\x00").decode(), name)
            self.assertEqual(arity, len(op["edges"]))
            self.assertEqual(value, op["value"])
            self.assertEqual(("", "tool", "game", "both")[mask], op["profile"])

    def test_capacity(self):
        const = node(1, imm=1)
        big = graph(*([const] * 65534), node(37, 65534))
        exe = self.compile(big)
        self.assertEqual(self.run_file(exe, b""), b"\0")
        payload = b"\0" * (4194304-1) + b"Z"
        records = graph(node(1, imm=4194303), node(23, 1), node(35, 0, 2),
                        const, node(37, 4), data=payload)
        self.assertEqual(self.run_file(self.compile(records), b""), b"Z")
        self.run_file("axiom", graph(const, data=payload+b"x"), error=(12, 0))

    def test_pe(self):
        for name in ("axiom", "skytrail", "sunfall", "rally", "box"):
            binary = (BUILD / (name + ".exe")).read_bytes()
            self.assertEqual(binary[:2], b"MZ")
            pe = u32(binary, 60)
            self.assertEqual(binary[pe:pe + 6], b"PE\0\0\x64\x86")
            self.assertEqual(binary[pe + 24:pe + 26], b"\x0b\x02")
            self.assertEqual(binary[pe + 92], 2 if name in ("rally", "sunfall", "skytrail") else 3)
            self.assertEqual(u32(binary, 0x1ac) + u32(binary, 0x1a8), len(binary))
            # Executable and writable regions must never overlap.
            for offset in range(0x148, 0x1e8, 40):
                self.assertNotEqual(u32(binary, offset + 36) & 0xa0000000, 0xa0000000)
            self.assertIn(b"KERNEL32.dll", binary[4096:8192])
            self.assertNotIn(b"msvcrt", binary.lower())

    def test_graph_errors_and_no_clobber(self):
        const = node(1, imm=1)
        samples = [
            (b"", 10, 0), (b"BAD!" + bytes(12), 10, 0),
            (b"AXG1" + struct.pack("<III", 2, 1, 0) + const, 11, 0),
            (graph(), 12, 0), (graph(const)[:-1], 13, 0), (graph(const) + b"a", 13, 0),
            (graph(node(0)), 14, 1), (graph(node(65535)), 14, 1),
            (graph(node(45)), 15, 1), (graph(node(48)), 15, 1),
            (graph(node(39)), 15, 1), (graph(node(33), game=True), 15, 1),
            (graph(node(2, imm=4096)), 16, 1), (graph(node(4, imm=5), game=True), 16, 1),
            (graph(node(5, imm=1)), 16, 1), (graph(node(1, 1)), 17, 1),
            (graph(node(5, 1, 0)), 18, 1), (graph(node(5, 65535)), 18, 1),
            (graph(node(3), node(5, 1)), 19, 2),
            (graph(node(29), const, node(30), node(5, 2)), 19, 4),
            (graph(*[node(31)] * 65), 20, 65),
            (graph(node(31), node(30)), 21, 2), (graph(node(29)), 21, 1),
            (graph(node(30)), 21, 1),
        ]
        for data, code, position in samples:
            with self.subTest(code=code, position=position):
                self.run_file("axiom", data, error=(code, position))
        source = self.work / "original.axg"
        original = graph(const)
        source.write_bytes(original)
        exe = BUILD / "axiom.exe"
        self.assertEqual(invoke(exe, source).returncode, 0)
        self.assertEqual(invoke(exe, source, source).returncode, 1)
        self.assertEqual(source.read_bytes(), original)
        self.assertEqual(invoke(exe).returncode, 1)

    def test_text(self):
        text = b"; crlf\r\ntool\r\nconst a 0xffffffff\r\n\tadd b a 0 ; note\nfinish 0"
        self.assertEqual(self.run_file("pack", text), graph(node(1, imm=-1), node(5, 1), node(37)))
        # These names collide in the packer's 33x hash.
        text = b"tool\nconst aa 2\nconst b@ 3\nadd x aa b@\nfinish x"
        self.assertEqual(self.run_file("pack", text), graph(node(1, imm=2), node(1, imm=3),
                                                           node(5, 1, 2), node(37, 3)))
        for bad, code, line in [
            ("", 30, 2), ("tool\nfoo a", 31, 2), ("rect 0 0 0 0 0", 30, 1),
            ("tool\nfinish", 32, 2), ("game\nget a 1\nget a 2", 33, 3),
            ("game\nclear unknown", 34, 2), ("tool\nfinish 0x", 35, 2),
            ("tool\nfinish 4294967296", 35, 2), ("tool\nbytes 256", 35, 2),
        ]:
            self.run_file("pack", bad.encode(), error=(code, line))

    def test_arithmetic_dynamic_and_folded(self):
        rng = random.Random(17)
        cases = [(0, 0), (MASK, 0), (0, 1), (1, 32), (1 << 31, MASK), (MASK, MASK)]
        cases += [(rng.getrandbits(32), rng.getrandbits(32)) for _ in range(30)]
        records, expected, data = [], bytearray(), bytearray()

        def emit(*args, **kwargs):
            records.append(node(*args, **kwargs))
            return len(records)

        for a, b in cases:
            raw = (a, b, 73)
            dynamic = []
            for n in raw:
                dynamic.append(emit(34, emit(1, imm=len(data))))
                data.extend(struct.pack("<I", n))
            literals = [emit(1, imm=n) for n in raw]
            for op in range(5, 23):
                for args in (dynamic, literals):
                    dest = emit(1, imm=len(expected))
                    result = emit(op, *args[:3 if op == 22 else 2])
                    emit(36, dest, result)
                    expected.extend(struct.pack("<I", evaluate(op, *raw)))
        emit(37, emit(1, imm=len(expected)))
        self.assertEqual(self.run_file(self.compile(graph(*records)), data), expected)

    def test_memory_and_state(self):
        listing = b"""tool
get before 4095
set 4095 17
get after 4095
add sum before after
store32 0xfffff 0xaabbccdd
load32 tail 0xfffff
out32 0 tail
out32 4 sum
store8 0x100000 99
load8 wrapped 0
out8 8 wrapped
asset data
bytes 56 5 8
data32 unaligned data
out32 9 unaligned
finish 13
"""
        exe = self.compile(self.run_file("pack", listing))
        self.assertEqual(self.run_file(exe, b""), bytes.fromhex("ddccbbaa110000006338050800"))
        exe = self.compile(graph(node(1, imm=928), node(1, imm=30541), node(38, 1, 2)))
        self.run_file(exe, b"", error=(928, 30541))

    def test_dead_code_and_folding(self):
        lit = node(1, imm=12)
        clean = self.run_file("axiom", graph(node(1, imm=24), node(37, 1)))
        folded = self.run_file("axiom", graph(lit, node(5, 1, 1), node(37, 2)))
        self.assertEqual(folded, clean)
        dead = self.run_file("axiom", graph(node(4), node(5, 1, 1), node(7, 2, 2),
                                            node(1, imm=24), node(37, 4)))
        self.assertEqual(dead, clean)

    def test_clipping_and_replay(self):
        listing = b"""game
clear 0x112233
rect -2 -3 4 5 0x445566
rect 479 269 0x7fffffff 0x7fffffff 0xaabbcc
rect 0x80000000 0 0x7fffffff 10 0xeeeeee
rect 0 0 -1 -1 0xeeeeee
sprite 0 0 1 0x3fffff
text 3 3 1 0xffffff 0x3fffff
sys held 1
sys press 2
sys release 3
set 0 held
set 1 press
set 2 release
"""
        exe = self.compile(self.run_file("pack", listing), replay=True)
        bmp = self.run_file(exe, b"\x00\x00")
        self.assertEqual(bmp[:2], b"BM")
        self.assertEqual(u32(bmp, 2), len(bmp))
        self.assertEqual(struct.unpack_from("<ii", bmp, 18), (480, -270))
        self.assertEqual([u32(bmp, 54 + i * 4) for i in (0, 1, 2, 481, 960)],
                         [0x445566, 0x445566, 0x112233, 0x445566, 0x112233])
        self.assertEqual(u32(bmp, len(bmp)-4), 0xaabbcc)
        trace = self.run_file(exe, bytes([1, 1, 3, 3, 2, 0]))
        self.assertEqual([r[:3] for r in struct.iter_unpack("<64I", trace)],
                         [(1, 1, 0), (3, 2, 0), (3, 0, 0), (2, 0, 1), (0, 0, 2)])
        self.run_file(exe, b"\x00", error=(5, 0))

    def test_mesh_projection_and_depth(self):
        # Identical projected centres at z=100 and 200. Draw each pair in
        # opposite order, with the more distant triangle wider on screen.
        listing = b"""game
asset nearPlane
words 3 1
words -40 -40 0   40 -40 0   0 40 0
words 0 1 2 0xe05a27
asset farPlane
words 3 1
words -40 -40 0   40 -40 0   0 40 0
words 2 1 0 0x204080
clear 0x112233
camera 10 12 18 100 135
mesh nearPlane -70 12 118 100
mesh farPlane -150 12 218 360
mesh farPlane 170 12 218 360
mesh nearPlane 90 12 118 100
fog 0 100 200
mesh farPlane 10 12 168 90
sys fps 4
set 0 fps
"""
        exe = self.compile(self.run_file("pack", listing), replay=True)
        bmp = self.run_file(exe, bytes([0, 0]))
        for x in (160, 320):
            self.assertEqual(u32(bmp, 54 + (480*135 + x)*4), 0xe05a27)
            self.assertEqual(u32(bmp, 54 + (480*135 + x + 27)*4), 0x204080)
        self.assertEqual(u32(bmp, 54 + (480*135 + 240)*4), 0x102040)
        self.assertEqual(u32(bmp, 54), 0x112233)
        # The offline runner has no foreground frame submissions.
        trace = self.run_file(exe, bytes([1] + [0]*72))
        self.assertEqual({r[0] for r in struct.iter_unpack("<64I", trace)}, {0})

    def test_mesh_rotation_clip_and_reset(self):
        listing = b"""game
asset blade
words 3 1
words 5 -6 0   27 -6 0   15 6 0
words 0 1 2 0xe62d11
asset crossing
words 3 1
words -14 -9 20   14 -9 20   0 9 -4
words 0 1 2 0x7bf0e0
asset invalid
words 3 1
words -90 -90 0 90 -90 0 0 90 0
words 0 1 3 0x994050
clear 0x112233
camera 0 0 0 100 135
rotate 0 0 90
mesh blade 0 0 100 100
mesh invalid 0 0 10 100
mesh 0x3fffff 0 0 12 100
mesh blade 0 0 100 0
mesh crossing 0 0 -40 100
fog 0 0 1
camera 0 0 0 100 135
mesh crossing 0 0 0 100
mesh blade 0 0 100 100
rect 240 152 1 1 0xffffff
"""
        exe = self.compile(self.run_file("pack", listing), replay=True)
        bmp = self.run_file(exe, bytes([0, 0]))
        # Rotation places this red triangle above the centre. Camera resets
        # orientation and fog but leaves existing colour pixels untouched.
        for x, y, rgb in [(240, 120, 0xe62d11), (255, 133, 0xe62d11),
                          (240, 127, 0x112233), (240, 152, 0xffffff),
                          (254, 152, 0x7bf0e0), (225, 152, 0x7bf0e0),
                          (240, 181, 0x112233)]:
            self.assertEqual(u32(bmp, 54 + (480*y+x)*4), rgb, (x, y))

    def test_skytrail_controls(self):
        keys = [0, 16, 16, 0] + [16 | 2 | 4]*17 + [32, 1, 128, 0, 32, 0, 32, 64]
        trace = self.replay("skytrail", keys)
        self.assertEqual([r[0] for r in trace[:4]], [0, 1, 1, 1])
        self.assertEqual(trace[2][11], 0)  # holding launch cannot auto-boost
        self.assertEqual(trace[20][9:12], (104, 72, 32))
        self.assertEqual([r[0] for r in trace[21:]], [2, 2, 2, 2, 1, 1, 2, 1])
        self.assertEqual(trace[21][1:14], trace[24][1:14])
        self.assertEqual(trace[-1][1:12], (0, 0, 0, 0, 2186, 14, 0, 0, 0, 0, 0))
        self.assertEqual(trace[-1][15], 1)  # mute survives restart
        idle = self.replay("skytrail", [16] + [0]*315)
        self.assertEqual(idle[157][1:5], (1, 1, 100, 1))
        self.assertEqual(idle[314][1:5], (2, 1, 100, 0))

    def test_skytrail_course(self):
        flight = (ROOT / "examples/skytrail.keys").read_bytes()
        self.assertEqual(flight[0], 2)
        trace = self.replay("skytrail", [*flight[1:], 0, 16])
        self.assertEqual(trace[-3][:5], (3, 20, 20, 3850, 20))
        self.assertEqual(trace[-3][14:18], (3850, 0, 20, 1838))
        self.assertEqual([r[13] for a, r in zip(trace, trace[1:]) if a[1] < r[1]],
                         [150, 160, 170, 180, 190] + [200]*15)
        self.assertEqual(trace[-1][:5], (1, 0, 0, 0, 0))
        self.assertEqual(trace[-1][14], 3850)

    def test_start(self):
        trace = self.replay("start", [0] + [1]*100 + [2]*200)
        self.assertEqual([trace[i][0] for i in (0, 1, 100, -1)], [232, 229, 0, 464])

    def test_sunfall(self):
        trace = self.replay("sunfall", [0, 16, 2, 32, 1, 32] + [0]*650 + [16])
        self.assertEqual([r[0] for r in trace[:6]], [0, 1, 1, 2, 2, 1])
        self.assertEqual(trace[3][:8], trace[4][:8])
        self.assertEqual(trace[2][1], 244)
        self.assertEqual((trace[-2][0], trace[-2][3]), (3, 0))
        self.assertEqual(trace[-1][:5], (1, 240, 0, 3, 1))
        self.assertGreaterEqual(trace[-1][8], 100)
        # Intercept eight successive raiders, discharge, reach wave two.
        flight = (ROOT / "examples/flight.keys").read_bytes()
        trace = self.replay("sunfall", flight[1:])
        self.assertEqual(trace[719][6], 8)
        self.assertEqual((trace[720][6], trace[720][9]), (0, 14))
        self.assertEqual(trace[-1][2:4], (1600, 3))

    def test_profile(self):
        data = (ROOT / "examples/flight.keys").read_bytes()
        exe = self.compile((BUILD / "sunfall.axg").read_bytes(), replay=True)
        samples = self.run_file(exe, data).decode().splitlines()
        self.assertEqual(samples[0], "tick,ns")
        self.assertEqual(len(samples), len(data))
        for i, sample in enumerate(samples[1:]):
            tick, ns = map(int, sample.split(","))
            self.assertEqual(tick, i)
            self.assertGreaterEqual(ns, 0)

    def test_rally(self):
        lost = self.replay("rally", ([16]+[0]*119)*5 + [16])
        self.assertEqual((lost[-2][0], *lost[-2][7:9]), (2, 0, 5))
        self.assertEqual((lost[-1][0], *lost[-1][7:9]), (0, 0, 0))
        keys, y = [], 143
        for target in [191, 83, 191, 83, 191]:
            ticks = abs(y-target)//4
            keys += [16] + [8 if y < target else 4]*ticks + [0]*(199-ticks)
            y = target
        won = self.replay("rally", keys)
        self.assertEqual((won[-1][0], *won[-1][7:10]), (2, 5, 0, 1))

    def test_box(self):
        mesh = self.run_file("box", b"426\r\n").decode().splitlines()
        self.assertEqual(len(mesh), 14)
        self.assertEqual(mesh[0], "v 0 0 0")
        self.assertEqual(mesh[7], "v 4 2 6")
        edges = set()
        for line in mesh[8:]:
            face = [int(i) for i in line.split()[1:]]
            self.assertEqual(len(set(face)), 4)
            edges.update(zip(face, face[1:] + face[:1]))
        self.assertEqual(len(edges), 24)
        self.assertEqual(edges, {(q, p) for p, q in edges})
        self.run_file("box", b"406", error=(50, 1))


if __name__ == "__main__":
    unittest.main(verbosity=2)
