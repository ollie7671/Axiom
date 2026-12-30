from axiom.common import encode
from tests.support import Project


class Focus(Project):
    def test_byte_budget(self) -> None:
        self.put("calc.py", "def double(n):\n    # 🤖\n    return n + n\n")
        self.put(
            "uses.py",
            "from calc import double\n"
            + "".join(f"def caller_{i}(n): return double(n)\n" for i in range(40)),
        )
        for budget in (128, 200, 256, 512, 1024, 2048, 8192):
            value = self.ok("focus", "double", budget)
            self.assertLessEqual(len(encode(value).encode()), budget)
            self.assertEqual(value["source"], self.ok("get", "double"))
            self.assertEqual(value["at"], ["calc.double", "calc.py", 1, 3])
            self.assertEqual(len(value["refs"]) + value["omitted"], 41)
            for ref in value["refs"]:
                self.assertEqual(ref[0], "in")
                if len(ref) == 3:
                    self.assertEqual(ref[2], self.ok("get", ref[1]))

    def test_too_small_returns_exact_minimum(self) -> None:
        self.put("long.py", "def large(): return " + "1" * 400)
        failure = self.send("focus", "large", 128)
        self.assertEqual(failure["error"], "budget")
        minimum = failure["detail"]
        value = self.ok("focus", "large", minimum)
        self.assertEqual(len(encode(value).encode()), minimum)
        self.assertEqual(value["source"], self.ok("get", "large"))

    def test_both_directions_and_complete_bodies(self) -> None:
        self.put(
            "chain.py",
            "from calc import double\ndef run(): return double(1)\ndef start(): return run()",
        )
        result = self.ok("focus", "run")
        self.assertEqual(
            result["refs"],
            [
                ["in", "chain.start", self.ok("get", "start")],
                ["out", "calc.double", self.ok("get", "double")],
            ],
        )
        self.assertEqual(result["omitted"], 0)
