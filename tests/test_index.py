import sqlite3

from axiom.index import lines, parse
from axiom.workspace import state
from tests.support import Project


class Index(Project):
    def test_first_index_transaction(self) -> None:
        with self.assertRaises(ValueError), state(self.root) as db:
            db.execute("INSERT INTO notes VALUES ('k','value','rev')")
            raise ValueError("interrupted initialization")
        # A failed first request should leave no half-initialized schema.
        with sqlite3.connect(self.root / ".axiom/state.db") as database:
            tables = list(database.execute("SELECT name FROM sqlite_master WHERE type='table'"))
        database.close()
        self.assertEqual(tables, [])
        self.assertEqual(self.ok("notes"), [])

    def test_cold_and_incremental(self) -> None:
        status = self.ok("status")
        self.assertEqual((status["files"], status["parsed"], status["symbols"]), (3, 3, 3))
        self.assertEqual(self.ok("status")["parsed"], 0)
        self.put("calc.py", "def twice(n):\n    return n * 2\n")
        self.assertEqual(self.ok("status")["parsed"], 1)
        self.error("unknown", "get", "double")
        self.assertEqual(self.ok("edges", "test_even"), [])
        (self.root / "calc.py").unlink()
        self.assertEqual(self.ok("find", "twice"), [])
        self.assertEqual(self.ok("status")["files"], 2)

    def test_diagnostics_replace_old_references(self) -> None:
        self.ok("status")
        self.put("calc.py", "def double(:")
        self.assertEqual(self.ok("status")["errors"][0][:2], ["calc.py", 1])
        self.error("unknown", "get", "double")
        self.assertEqual(self.ok("status")["parsed"], 0)

    def test_decorators_and_aliases(self) -> None:
        self.put(
            "lib/calls.py",
            """from .core import run as call
import calc as c

class Box:
    @staticmethod
    async def value(x):
        return call(c.double(x))

    def wrapper(self):
        return self.value(1)
""",
        )
        self.put("lib/core.py", "def run(x): return x\n")
        self.assertEqual(self.ok("edges", "value"), ["calc.double", "lib.core.run"])
        self.assertEqual(self.ok("edges", "Box.value", "in"), ["lib.calls.Box.wrapper"])
        self.assertEqual(self.ok("get", "value"), self.ok("file", "lib/calls.py", 5, 7))
        self.assertEqual(
            self.ok("find", "VALUE", 1),
            [["lib.calls.Box.value", "method", "lib/calls.py", 5, 7]],
        )

    def test_resolve_and_disambiguate(self) -> None:
        self.put("other.py", "def double(x): return x\n")
        self.error("ambiguous", "get", "double")
        self.assertEqual(self.ok("get", "other.double"), "def double(x): return x\n")
        self.put("other.py", "def a(): pass\ndef a(): pass")
        self.error("ambiguous", "get", "other.a")
        self.assertEqual(self.ok("status")["ambiguous"], ["other.a"])

    def test_physical_lines(self) -> None:
        text = "# x\r\nasync def no_op():\n    return 'a\u2028b'\r"
        definitions, _ = parse("test.py", text)
        self.assertEqual(definitions[0].end, 3)
        self.assertEqual(lines(text, 2, 3), text[5:])

    def test_skip_generated_and_symlink_sources(self) -> None:
        for path in ("venv/a.py", "node_modules/a.py", ".hidden/secret.py", ".env"):
            self.put(path, "broken!")
        (self.root / "copy.py").symlink_to(self.root / "calc.py")
        (self.root / "loop").symlink_to(self.root)
        self.assertEqual(self.ok("status")["files"], 3)
        self.error("missing", "file", ".env")
        self.error("missing", "file", "../calc.py")
        self.error("missing", "file", "copy.py")

    def test_bad_encoding_is_visible(self) -> None:
        (self.root / "calc.py").write_bytes(b"\xff")
        self.error("utf8", "status")

    def test_possible_receivers_under_control_flow(self) -> None:
        self.put(
            "choose.py",
            """class A:
    def evaluate(self): return 1
class B:
    def evaluate(self): return 2
class Other:
    def evaluate(self): return 3
def run(flag):
    def inner():
        choice = Other()
    if flag:
        choice = A()
    else:
        choice = B()
    return choice.evaluate()
def inline(): return B().evaluate()
""",
        )
        self.assertEqual(self.ok("impact", "A.evaluate"), [["choose.run"]])
        self.assertEqual(self.ok("impact", "B.evaluate"), [["choose.inline", "choose.run"]])
        self.assertEqual(self.ok("impact", "Other.evaluate"), [])

    def test_simple_typed_and_constructed_receivers(self) -> None:
        self.put("point.py", "class Point:\n    def size(self): return 1")
        self.put(
            "canvas.py",
            """from point import Point as P
def typed(p: P): return p.size()
def constructed():
    pt = P()
    return pt.size()
""",
        )
        self.assertEqual(
            self.ok("edges", "Point.size", "in"), ["canvas.constructed", "canvas.typed"]
        )
