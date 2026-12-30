"""Compare two wire formats on identical code and on every 0.3 definition."""

import json
import sys
import tempfile
from pathlib import Path
from typing import Any

from replay import BASE, NEXT, Trace, ensure, measure, populate, python, run, tree

CODEC = "c0f7f3c97021081aa919264fa81484d3d8f52958"


def main() -> None:
    base, expected = tree(BASE), tree(NEXT)
    original, _ = run("axiom", base, expected, [], "")
    with tempfile.TemporaryDirectory() as tmp:
        engine = Path(tmp) / "engine"
        root = Path(tmp) / "project"
        populate(engine, tree(CODEC))
        populate(root, base)
        sys.path.insert(0, str(engine))
        from axiom.blocks import pack, unpack
        from axiom.common import encode
        from axiom.engine import respond
        from axiom.index import Graph
        from axiom.workspace import scan, state

        compact: Trace = []
        for raw, reply in original:
            wire = pack(json.loads(raw))
            actual = python(
                engine, "-m", "axiom", "--root", str(root), "--write", "--blocks", raw=wire
            )
            ensure(unpack(wire) == json.loads(raw), "request mismatch")
            ensure(unpack(actual) == json.loads(reply), "response mismatch")
            compact.append((wire, actual))
        after = {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*.py")}
        ensure(after == expected, "source mismatch")

        # Use every definition, including small ones where delimiters can cost more.
        with state(engine) as db:
            graph = Graph(db, scan(engine))
        simple: Trace = []
        framed: Trace = []
        for name in sorted(graph.symbols):
            raw = encode(["get", name])
            plain = respond(engine, raw)
            result = respond(engine, raw, blocks=True)
            ensure("v" in json.loads(plain) and unpack(result) == json.loads(plain), name)
            simple.append((raw, plain))
            framed.append((raw, result))
        counts: dict[str, Any] = {"json": measure(simple), "blocks": measure(framed)}
        pairs = list(
            zip(
                counts["json"].pop("per_message")[1::2],
                counts["blocks"].pop("per_message")[1::2],
                strict=True,
            )
        )
        counts["smaller"] = sum(a > b for a, b in pairs)
        counts["same"] = sum(a == b for a, b in pairs)
        counts["larger"] = sum(a < b for a, b in pairs)
        print(
            json.dumps(
                {
                    "format_commit": CODEC,
                    "base": BASE,
                    "result": NEXT,
                    "self_edit": {"json": measure(original), "blocks": measure(compact)},
                    "get": counts,
                },
                indent=2,
            )
        )


if __name__ == "__main__":
    main()
