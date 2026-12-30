from tests.support import Project


class Impact(Project):
    def test_depth_and_test_discovery(self) -> None:
        self.put("calc.py", "def inc(x): return x + 1\ndef double(n): return inc(n) + n - 1\n")
        direct = ["calc.double"]
        self.assertEqual(self.ok("impact", "inc", 1), [direct])
        self.assertEqual(
            self.ok("impact", "inc"), [direct, ["tests.test_calc.Values.test_even"]]
        )
        self.assertEqual(self.ok("impact", "test_even"), [])

    def test_cycle_and_diamond(self) -> None:
        self.put(
            "loop.py",
            """def seed(): return join()
def right(): return seed()
def left(): return seed()
def join(): return left() + right()
""",
        )
        expected = [["loop.left", "loop.right"], ["loop.join"]]
        self.assertEqual(self.ok("impact", "loop.seed", 32), expected)
        self.assertEqual(
            self.ok("impact", "left"), [["loop.join"], ["loop.seed"], ["loop.right"]]
        )

    def test_invalid_queries(self) -> None:
        self.error("unknown", "impact", "absent")
        for depth in (0, 33, "2"):
            self.error("integer", "impact", "double", depth)
