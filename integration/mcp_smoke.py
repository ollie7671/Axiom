"""End-to-end test for the optional MCP dependency. No model or network calls."""

import asyncio
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.types import TextContent


async def call(session: ClientSession, name: str, *args: object) -> dict[str, Any]:
    result = await session.call_tool(name, {"request": list(args)})
    assert not result.isError, result
    content = result.content[0]
    assert isinstance(content, TextContent)
    return dict(json.loads(content.text))


async def check(root: Path, write: bool) -> None:
    args = ["-m", "axiom.bridge", "--root", str(root)]
    if write:
        args.append("--write")
    params = StdioServerParameters(command=sys.executable, args=args)
    async with (
        stdio_client(params) as (reader, writer),
        ClientSession(reader, writer) as client,
    ):
        await client.initialize()
        names = sorted(t.name for t in (await client.list_tools()).tools)
        assert names == (["axiom", "axiom_write"] if write else ["axiom"])
        parsed = await call(client, "axiom", "focus", "square", 512)
        assert "n * n" in parsed["v"]["source"]
        rev = parsed["r"]
        delta = [["maths.py", "n * n", "n ** 2"]]
        for req in (["check"], ["apply", rev, delta], ["undo", rev]):
            denied = await call(client, "axiom", *req)
            assert denied["error"] == "requires_write"
        if write:
            failed = await call(
                client, "axiom_write", "apply", rev, [["maths.py", "n * n", "0"]]
            )
            assert failed["error"] == "tests_failed", failed
            changed = await call(client, "axiom_write", "apply", rev, delta)
            assert changed["v"]["check"]["ran"] == 1, changed
            assert "n ** 2" in (root / "maths.py").read_text()
            undone = await call(client, "axiom_write", "undo", changed["r"])
            assert undone["r"] == rev
        assert "n * n" in (root / "maths.py").read_text()


async def main() -> None:
    if not __debug__:
        raise RuntimeError("Run without -O for assertions")
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "maths.py").write_text("def square(n): return n * n\n")
        (root / "tests").mkdir()
        (root / "tests/test_maths.py").write_text(
            "import unittest\nfrom maths import square\n"
            "class Check(unittest.TestCase):\n"
            "    def test_four(self): self.assertEqual(square(2),4)\n"
        )
        await check(root, False)
        await check(root, True)
    print("MCP verified: discovery, retrieval, write denial, failed checks, apply and undo.")


if __name__ == "__main__":
    asyncio.run(main())
