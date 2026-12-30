from tests.support import Project


class Parallel(Project):
    def test_disjoint_workers_and_apply(self) -> None:
        self.put(
            "tests/test_batch.py",
            "import unittest\nclass Suite(unittest.TestCase):\n"
            + "".join(f"    def test_{i}(self): pass\n" for i in range(6)),
        )
        self.assertEqual(self.ok("check", 3), {"ran": 7, "skipped": 0})
        change = [["calc.py", "n + n", "2*n"]]
        self.assertEqual(self.ok("apply", self.rev(), change, 2)["check"]["ran"], 7)
        self.error("integer", "check", 0)
        self.error("integer", "check", 9)

    def test_failure_on_a_single_worker(self) -> None:
        self.put(
            "tests/test_fail.py",
            "import unittest\nclass Fail(unittest.TestCase):\n    def test_f(self): self.fail('broken')\n",
        )
        rev = self.rev()
        self.error("tests_failed", "apply", rev, [["calc.py", "n + n", "2*n"]], 2)
        self.assertEqual(self.rev(), rev)

    def test_different_discovery_fails_closed(self) -> None:
        self.put(
            "tests/test_dynamic.py",
            """import os,unittest
class Dynamic(unittest.TestCase): pass
setattr(Dynamic, "test_"+str(os.getpid()), lambda self: None)
""",
        )
        self.error("discovery_changed", "check", 2)
