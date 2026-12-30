import json
import subprocess
import sys
from pathlib import Path

from axiom.blocks import SEP, pack, unpack
from axiom.common import Fault
from axiom.engine import respond
from tests.support import Project


class Blocks(Project):
    def test_roundtrip(self) -> None:
        for sample in ["", "@", "@@", "@@\n", "\n@@", "\n@@\n", "\r\n", "🦊\n", "λ\t", "0"]:
            msg = ["do", {"@": sample, "data": ["a\n" * 100, 3, "@", None, sample]}]
            framed = pack(msg)
            self.assertEqual(unpack(framed), msg)
            self.assertEqual(unpack(framed + "\n"), msg)
        self.assertIn(SEP, pack(["\n" * 100]))
        self.assertNotIn(SEP, pack(["\n" * 100, "@@\n"]))

    def test_malformed_inputs(self) -> None:
        for text in ('["@"]\n@@\nx', '["@","@"]\n@@\nx\n@@', "[]\n@@\nx\n@@"):
            with self.assertRaises(Fault):
                unpack(text)
        raw = '["remember","test","@"]\n@@\nabc\n@@'
        result = respond(self.root, raw, blocks=True)
        self.assertEqual(json.loads(result)["error"], "requires_write")

    def test_cli(self) -> None:
        text = '# quote: "value"\r\n' * 40
        self.put("doc.py", text)
        proc = subprocess.run(
            [sys.executable, "-m", "axiom", "--root", str(self.root), "--blocks"],
            input=b'["file","doc.py"]\n',
            capture_output=True,
            cwd=Path(__file__).resolve().parents[1],
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        self.assertIn(SEP.encode(), proc.stdout)
        self.assertEqual(unpack(proc.stdout.decode())["v"], text)
