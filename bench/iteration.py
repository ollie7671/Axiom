"""Replay real pre- and post-edit reads. Check the same sources in both worker modes."""

import json
import platform
import resource
import statistics
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from replay import Trace, ensure, measure, populate, timing, tree

OLD = "b922bf60be865c47bf6c1e38f59cbb2648a79762"
NEW = "8531d80374982fe6043ceb97e8ef3457026cf7e8"


def main() -> None:
    before, after = tree(OLD), tree(NEW)
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        populate(root, before)
        sys.dont_write_bytecode = (
            True  # Both language versions may have the same timestamp and size.
        )
        sys.path.insert(0, tmp)
        from axiom.common import encode
        from axiom.engine import respond

        # The first engine supports tracking, so it can read both revisions.
        expr = ["do", ["get", "verify"], ["get", "syntax"], ["get", "Changes.test_time_limit"]]
        full: Trace = []
        tracked: Trace = []
        items: list[Any] = []
        cursor: Any = expr
        for files in [before, before, after]:
            populate(root, files)
            plain = encode(expr)
            request = encode(["track", cursor])
            full.append((plain, respond(root, plain)))
            tracked.append((request, respond(root, request)))
            result = json.loads(tracked[-1][1])
            value = result["v"]
            cursor = value["id"]
            if "items" in value:
                items = value["items"]
            else:
                items = items[: value["len"]]
                for i, body in value["set"]:
                    if i == len(items):
                        items.append(body)
                    else:
                        items[i] = body
            ensure({"r": result["r"], "v": items} == json.loads(full[-1][1]), "lost evidence")
        full_counts, delta_counts = measure(full), measure(tracked)
        # Start a fresh interpreter from the new implementation for each verification.
        from replay import python

        wall: dict[str, list[float]] = {"1": [], "3": []}
        cpu: dict[str, list[float]] = {"1": [], "3": []}
        for jobs in [1, 3, 3, 1] * 3:
            message = encode(["check", jobs])
            start_cpu = resource.getrusage(resource.RUSAGE_CHILDREN)
            start = time.monotonic()
            reply = python(root, "-m", "axiom", "--write", message)
            wall[str(jobs)].append(time.monotonic() - start)
            end = resource.getrusage(resource.RUSAGE_CHILDREN)
            cpu[str(jobs)].append(
                end.ru_utime + end.ru_stime - start_cpu.ru_utime - start_cpu.ru_stime
            )
            ensure(json.loads(reply)["v"] == {"ran": 46, "skipped": 0}, reply)
        print(
            json.dumps(
                {
                    "start": OLD,
                    "end": NEW,
                    "python": platform.python_version(),
                    "reads": {"full": full_counts, "tracked": delta_counts},
                    "tests": 46,
                    "workers": {
                        k: {
                            **timing(v),
                            "median_cpu_ms": round(statistics.median(cpu[k]) * 1000, 2),
                        }
                        for k, v in wall.items()
                    },
                },
                indent=2,
            )
        )


if __name__ == "__main__":
    main()
