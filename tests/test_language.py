import json
import subprocess
import sys
from pathlib import Path

from axiom.engine import respond
from tests.support import Project


class Language(Project):
    def test_compose_and_persist(self) -> None:
        arg = {"$": 0}
        expr = ["do", ["get", arg], ["edges", arg, "in"]]
        self.ok("def", "review", 1, expr)
        self.ok("def", "review", 1, expr)
        self.ok("def", "both", 2, ["do", ["review", arg], ["get", {"$": 1}]])
        self.assertEqual(self.ok("ops"), {"review": 1, "both": 2})
        first, second = self.ok("both", "double", "test_even", write=False)
        self.assertEqual(
            first, [self.ok("get", "double"), ["tests.test_calc.Values.test_even"]]
        )
        self.assertEqual(second, self.ok("get", "test_even"))
        self.error("defined", "def", "review", 0, ["status"])
        self.error("arity", "both", "double")
        self.error("operand", "review", ["check"])

    def test_forbidden_definitions_roll_back(self) -> None:
        for error, expr in [
            ("operation", ["remember", "a", "b"]),
            ("operation", ["do", ["check"]]),
            ("parameter", ["get", {"a": 1}]),
            ("integer", ["get", {"$": 2}]),
            ("arity", ["get"]),
            ("complexity", ["a", {"$": 0}]),
            ("instruction", []),
        ]:
            self.error(error, "def", "a", 1, expr)
        self.error("reserved", "def", "status", 0, ["status"])
        self.assertEqual(self.ok("ops"), {})

    def test_limits(self) -> None:
        self.error("arity", "do", *[["status"]] * 33)
        self.error("complexity", "do", *[["do", *[["status"]] * 32]] * 4)
        self.put("large.py", "# x" * 90000)
        self.error("output_limit", "file", "large.py")
        self.error("operand", "find", "test", True)
        self.error("integer", "file", "calc.py", 3, 2)
        self.error("direction", "edges", "double", "x")

    def test_notes_preserve_revision(self) -> None:
        rev = self.rev()
        self.ok("remember", "plan", "Add a new function")
        self.put("new.py", "")
        self.assertNotEqual(self.rev(), rev)
        self.assertEqual(self.ok("note", "plan"), {"at": rev, "text": "Add a new function"})
        self.assertEqual(self.ok("notes"), ["plan"])
        self.error("missing", "note", "none")

    def test_capability_gate(self) -> None:
        for args in (
            ["check"],
            ["recover"],
            ["remember", "a", "b"],
            ["def", "f", 0, ["status"]],
            ["apply", "r", []],
            ["undo", "r"],
        ):
            self.error("requires_write", *args, write=False)
        self.error("operation", "do", ["check"])
        self.assertIn("apply", self.ok("help"))

    def test_bad_inputs(self) -> None:
        for raw in (
            "",
            '["def", NaN]',
            "[1e999]",
            "[[",
            '"\\ud800"',
            '{"a":1,"a":2}',
            '["get",null]',
            "{}",
        ):
            self.assertIn("error", json.loads(respond(self.root, raw)))
        self.error("string", "get", 1)
        self.error("instruction", "do", "status")
        self.error("arity", "get", "a", "b")

    def test_stdio(self) -> None:
        proc = subprocess.run(
            [sys.executable, "-m", "axiom", "--root", str(self.root)],
            input='["status"]\ninvalid\n["get","double"]\n',
            text=True,
            capture_output=True,
            cwd=Path(__file__).resolve().parents[1],
        )
        self.assertEqual(proc.returncode, 1, proc.stderr)
        status, error, result = map(json.loads, proc.stdout.splitlines())
        self.assertEqual(error["error"], "invalid_json")
        self.assertEqual(status["r"], result["r"])
        self.assertIn("def double", result["v"])
