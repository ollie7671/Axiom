from tests.support import Project


class Track(Project):
    def test_replay_and_retry(self) -> None:
        expr = ["do", ["get", "double"], ["get", "test_even"]]
        first = self.ok("track", expr, write=False)
        cursor = first["id"]
        self.assertEqual(first["items"], self.ok(*expr))
        same = self.ok("track", cursor)
        self.assertEqual(same, {"id": cursor, "len": 2, "set": []})
        self.put("calc.py", "def double(n): return 2 * n\n")
        changed = self.ok("track", cursor)
        self.assertEqual(changed["set"], [[0, self.ok("get", "double")]])
        self.assertEqual(changed, self.ok("track", cursor))
        self.assertEqual(self.ok("track", changed["id"])["set"], [])

    def test_grow_and_shrink(self) -> None:
        first = self.ok("track", ["edges", "double", "in"])
        self.put("z.py", "from calc import double\ndef extra(): return double(0)")
        more = self.ok("track", first["id"])
        self.assertEqual(more["set"], [[1, "z.extra"]])
        (self.root / "z.py").unlink()
        less = self.ok("track", more["id"])
        self.assertEqual(less, {"id": first["id"], "len": 1, "set": []})

    def test_bad_cursors_and_commands(self) -> None:
        self.error("cursor_expired", "track", "missing")
        self.error("operation", "track", ["check"])
        self.error("operation", "track", ["track", ["status"]])
        self.error("operation", "do", ["track", ["status"]])
        self.error("operation", "track", ["remember", "x", "y"])
        self.assertEqual(self.ok("notes"), [])

    def test_each_with_recipes_and_results(self) -> None:
        self.ok("def", "review", 1, ["do", ["get", {"$": 0}], ["edges", {"$": 0}]])
        self.ok("def", "users", 1, ["each", ["edges", {"$": 0}, "in"], "review"])
        self.assertEqual(self.ok("users", "double"), [self.ok("review", "test_even")])
        self.assertEqual(
            self.ok("each", ["find", "double"], "get", 0), [self.ok("get", "double")]
        )
        self.assertEqual(self.ok("each", ["find", "absent"], "get", 0), [])
        self.error("operation", "each", ["find", "absent"], "check")
        self.error("operand", "each", ["find", "double"], "get")
        self.error("column", "each", ["find", "double"], "get", 7)
        self.error("rows", "each", ["get", "double"], "get")
        self.error("complexity", "def", "loop", 1, ["each", ["notes"], "loop"])
        self.put("bulk.py", "".join(f"def bulk{i}(): pass\n" for i in range(40)))
        self.error("rows", "each", ["find", "bulk", 40], "get", 0)
