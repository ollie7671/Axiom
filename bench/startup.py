"""Measure the SQLite initialization change on identical Python worktrees."""

import json
import platform
import statistics
import tempfile
from pathlib import Path

from replay import ensure, populate, python, timing, tree

BEFORE = "d0569e4b579b86d24bc6d46acb712ffb865d7c75"
AFTER = "05a6d6dda69965f5d19779669f17df1e67b14656"
ROUNDS = 20

PROBE = """
import json, sys, time
from pathlib import Path
from axiom.engine import execute
root = Path(sys.argv[1])
for _ in range(2):
    start = time.perf_counter()
    result = execute(root, ["status"])
    elapsed = time.perf_counter() - start
    print(json.dumps([result, elapsed]))
"""


def main() -> None:
    project = tree(BEFORE)
    samples: dict[str, dict[str, list[float]]] = {
        version: {"cold": [], "same": []} for version in ("before", "after")
    }
    reference = None
    with tempfile.TemporaryDirectory() as tmp:
        engines = {key: Path(tmp) / key for key in samples}
        for name, rev in (("before", BEFORE), ("after", AFTER)):
            populate(engines[name], tree(rev))
        for i in range(ROUNDS):
            for name in list(engines) if i % 2 == 0 else list(reversed(engines)):
                target = Path(tmp) / f"target-{i}-{name}"
                populate(target, project)
                lines = python(engines[name], "-c", PROBE, str(target)).splitlines()
                results = list(map(json.loads, lines))
                statuses = [item[0] for item in results]
                if reference is None:
                    reference = statuses
                    ensure(statuses[0]["v"]["parsed"] == len(project), "cold parse mismatch")
                    ensure(statuses[1]["v"]["parsed"] == 0, "warm parse mismatch")
                ensure(statuses == reference, "engine returned different data")
                for phase, (_, elapsed) in zip(("cold", "same"), results, strict=True):
                    samples[name][phase].append(elapsed)
    report = {
        "before": BEFORE,
        "after": AFTER,
        "files": len(project),
        "pairs": ROUNDS,
        "host": [platform.system(), platform.machine(), platform.python_version()],
        "timings": {
            name: {phase: timing(values) for phase, values in data.items()}
            for name, data in samples.items()
        },
        "median_paired_cold_saving_percent": round(
            statistics.median(
                100 * (1 - b / a)
                for a, b in zip(
                    samples["before"]["cold"], samples["after"]["cold"], strict=True
                )
            ),
            1,
        ),
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
