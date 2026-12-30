import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

from axiom.engine import respond


class Project(unittest.TestCase):
    def setUp(self) -> None:
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.put("calc.py", "def double(n):\n    return n + n\n")
        self.put("tests/__init__.py", "")
        self.put(
            "tests/test_calc.py",
            """import unittest
from calc import double as twice

class Values(unittest.TestCase):
    def test_even(self):
        self.assertEqual(twice(3), 6)
""",
        )

    def put(self, path: str, text: str) -> None:
        target = self.root / path
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(text.encode())

    def send(self, *request: Any, write: bool = True) -> dict[str, Any]:
        return dict(json.loads(respond(self.root, json.dumps(request), write=write)))

    def ok(self, *request: Any, write: bool = True) -> Any:
        response = self.send(*request, write=write)
        self.assertIn("v", response, response)
        return response["v"]

    def error(self, code: str, *request: Any, write: bool = True) -> None:
        response = self.send(*request, write=write)
        self.assertEqual(code, response.get("error"), response)

    def rev(self) -> str:
        return str(self.send("status")["r"])
