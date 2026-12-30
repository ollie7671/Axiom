import json
import subprocess
import sys
from pathlib import Path
from unittest.mock import patch

from axiom import changes
from axiom.checks import verify
from axiom.common import Fault
from axiom.workspace import scan
from tests.support import Project

CHANGE = ["calc.py", "n + n", "n * 2"]


class Changes(Project):
    def test_plan_apply_and_undo(self) -> None:
        rev = self.rev()
        target = self.root / "calc.py"
        target.chmod(0o750)
        original = target.read_bytes()
        delta = [CHANGE, ["extra.py", None, "value = 7\n"]]
        plan = self.ok("plan", rev, delta, write=False)
        self.assertIn("+    return n * 2", plan["diff"])
        self.assertEqual(rev, self.rev())
        applied = self.send("apply", rev, delta)
        self.assertEqual(applied["r"], plan["next"])
        self.assertEqual(applied["v"]["check"], {"ran": 1, "skipped": 0})
        self.assertEqual(target.stat().st_mode & 0o777, 0o750)
        self.assertEqual(self.ok("status")["parsed"], 2)
        self.assertIn("n * 2", self.ok("get", "double"))
        self.error("stale", "undo", rev)
        self.assertEqual(self.send("undo", plan["next"])["r"], rev)
        self.assertEqual(target.read_bytes(), original)
        self.assertFalse((self.root / "extra.py").exists())
        self.error("no_undo", "undo", rev)

    def test_multiple_undos_and_delete(self) -> None:
        rev = self.rev()
        self.ok("apply", rev, [["a.py", None, ""]])
        rev2 = self.rev()
        self.ok("apply", rev2, [["a.py", "", None]])
        self.assertEqual(self.rev(), rev)
        self.ok("undo", self.rev())
        self.assertEqual(self.rev(), rev2)
        self.ok("undo", self.rev())
        self.assertEqual(self.rev(), rev)

    def test_rejected_edits_preserve_work(self) -> None:
        rev = self.rev()
        self.error("syntax", "apply", rev, [["calc.py", "n + n", "("]])
        self.error("tests_failed", "apply", rev, [["calc.py", "n + n", "n - n"]])
        self.error("unchanged", "apply", rev, [["calc.py", "n + n", "n + n"]])
        self.error("anchor", "apply", rev, [["calc.py", "n", "x"]])
        self.error("anchor", "apply", rev, [["calc.py", "", "x"]])
        self.error("anchor", "apply", rev, [CHANGE, CHANGE])
        self.error("delete_mismatch", "apply", rev, [["calc.py", "n + n", None]])
        self.error("exists", "apply", rev, [["calc.py", None, ""]])
        self.assertEqual(rev, self.rev())

    def test_stale_source_blocks_apply_and_undo(self) -> None:
        rev = self.rev()
        self.ok("apply", rev, [CHANGE])
        self.put("calc.py", "# another writer")
        self.error("stale", "apply", rev, [CHANGE])
        self.error("undo_conflict", "undo", self.rev())
        self.assertEqual(self.ok("file", "calc.py"), "# another writer")

    def test_edit_during_verification(self) -> None:
        with patch("axiom.changes.verify", side_effect=lambda *_: self.put("calc.py", "# new")):
            self.error("stale", "apply", self.rev(), [CHANGE])
        self.assertEqual(self.ok("file", "calc.py"), "# new")

    def test_path_confinement(self) -> None:
        (self.root / "alias").symlink_to(self.root / "tests")
        (self.root / "link.py").symlink_to(self.root / "calc.py")
        rev = self.rev()
        for path in (
            "../x.py",
            "/x.py",
            "tests//a.py",
            "./calc.py",
            ".git/hook.py",
            "link.py",
            "alias/new.py",
            "bad\\a.py",
            "bad\0.py",
            "text.txt",
        ):
            self.error("path", "apply", rev, [[path, None, ""]])
        self.assertEqual(rev, self.rev())

    def test_empty_skipped_and_mutating_suites(self) -> None:
        self.put("tests/test_calc.py", "")
        self.error("no_tests", "check")
        self.put(
            "tests/test_calc.py",
            """import unittest
@unittest.skip("missing")
class A(unittest.TestCase):
    def test_a(self): pass
""",
        )
        self.error("no_tests", "check")
        self.put(
            "tests/test_calc.py",
            """import unittest
from pathlib import Path
class A(unittest.TestCase):
    def test_a(self):
        Path("calc.py").write_text("x = 5")
""",
        )
        self.error("test_mutated_source", "check")
        self.assertIn("double", self.ok("file", "calc.py"))

    def test_time_limit(self) -> None:
        self.put("tests/test_calc.py", "import time\ntime.sleep(5)")
        with self.assertRaises(Fault) as caught:
            verify(scan(self.root), timeout=0.1)
        self.assertEqual(caught.exception.code, "timeout")

    def test_partial_failure_rolls_back(self) -> None:
        rev = self.rev()
        perform = changes.write

        def fail(path: Path, text: str | None, mode: int) -> None:
            if path.name == "extra.py":
                raise OSError("disk failed")
            perform(path, text, mode)

        with patch("axiom.changes.write", fail):
            self.error("runtime", "apply", rev, [CHANGE, ["extra.py", None, ""]])
        self.assertEqual(self.rev(), rev)
        self.error("no_pending", "recover")

    def interrupt(self) -> None:
        proc = subprocess.run(
            [
                sys.executable,
                "-c",
                """import os,sys
from pathlib import Path
from axiom import changes
from axiom.engine import respond
perform = changes.write
def crash(*args):
    perform(*args)
    os._exit(23)
changes.write = crash
respond(Path(sys.argv[1]), sys.argv[2], write=True)
""",
                str(self.root),
                json.dumps(["apply", self.rev(), [CHANGE]]),
            ],
            cwd=Path(__file__).resolve().parents[1],
        )
        self.assertEqual(proc.returncode, 23)
        self.error("recovery_required", "status")

    def test_recovery_from_actual_process_exit(self) -> None:
        rev = self.rev()
        self.interrupt()
        self.ok("recover")
        self.assertEqual(rev, self.rev())

    def test_recovery_preserves_external_changes(self) -> None:
        self.interrupt()
        self.put("calc.py", "# manual edit")
        self.error("recovery_conflict", "recover")
        self.assertEqual((self.root / "calc.py").read_text(), "# manual edit")

    def test_serialized_processes(self) -> None:
        request = json.dumps(["apply", self.rev(), [CHANGE]])
        jobs = [
            subprocess.Popen(
                [sys.executable, "-m", "axiom", "--root", str(self.root), "--write", request],
                stdout=subprocess.PIPE,
                cwd=Path(__file__).resolve().parents[1],
            )
            for _ in range(2)
        ]
        replies = [json.loads(p.communicate(timeout=20)[0]) for p in jobs]
        self.assertCountEqual([r.get("error") for r in replies], ["stale", None])

    def test_ignored_virtualenv_rejects_new_files(self) -> None:
        self.put("stuff/pyvenv.cfg", "")
        self.error("path", "apply", self.rev(), [["stuff/x.py", None, ""]])
