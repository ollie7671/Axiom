"""Reproduce the first verified self-edit without relying on a live model."""

import argparse
import io
import json
import os
import platform
import re
import statistics
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
BASE = "c02fe8d8820f5ea4f1475e8a74b84e8d2f76bed2"
NEXT = "f905ef9cd8bf1144ba2a3c9e9064e9e1710fcc53"
READ, APPLY = [
    (HERE / "impact" / f"{key}.json").read_text().strip() for key in ("read", "apply")
]
PATHS = ["axiom/index.py", "axiom/queries.py", "tests/support.py", "axiom/__init__.py"]
Trace = list[tuple[str, str]]


def ensure(condition: object, reason: str) -> None:
    if not condition:
        raise RuntimeError(reason)


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args], cwd=HERE.parent)


def tree(commit: str) -> dict[str, bytes]:
    archive = git("archive", "--format=tar", commit, "--", "axiom", "tests")
    files = {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
        for item in tar:
            if item.isfile() and item.name.endswith(".py"):
                stream = tar.extractfile(item)
                if stream is None:
                    raise RuntimeError(item.name)
                files[item.name] = stream.read()
    return files


def populate(root: Path, files: dict[str, bytes]) -> None:
    for path, data in files.items():
        target = root / path
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(data)


def python(root: Path, *args: str, raw: str = "", ok: bool = True) -> str:
    proc = subprocess.run(
        [sys.executable, "-B", "-S", *args],
        cwd=root,
        input=raw,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        timeout=90,
    )
    ensure((proc.returncode == 0) == ok, proc.stdout)
    return proc.stdout.rstrip("\n")


def check_regression(base: dict[str, bytes], expected: dict[str, bytes]) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        populate(root, base)
        path = "tests/test_impact.py"
        populate(root, {path: expected[path]})
        output = python(root, "-m", "unittest", "tests.test_impact", ok=False)
        ensure("FAILED (failures=3)" in output and "operation" in output, output)


def oracle(root: Path, snippets: list[str]) -> tuple[str, str]:
    commands, output = [], []
    for snippet in snippets:
        hits = []
        for path in PATHS:
            text = (root / path).read_text()
            pos = text.find(snippet)
            if pos < 0:
                continue
            ensure(text.count(snippet) == 1, "ambiguous source span")
            start = 1 + text.count("\n", 0, pos)
            end = start + len(snippet.splitlines()) - 1
            hits.append((path, start, end))
        ensure(len(hits) == 1, "source span not unique")
        path, start, end = hits[0]
        cmd = ["sed", "-n", f"{start},{end}p", path]
        actual = subprocess.check_output(cmd, cwd=root).decode()
        ensure(actual == snippet, "source span mismatch")
        commands.append(" ".join(cmd))
        output.append(actual)
    return "; ".join(commands), "".join(output).rstrip("\n")


def run(
    variant: str,
    base: dict[str, bytes],
    expected: dict[str, bytes],
    snippets: list[str],
    patch: str,
) -> tuple[Trace, float]:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        populate(root, base)
        trace = []
        if variant == "spans":
            # Supply exact coordinates without charging for locating them.
            command, evidence = oracle(root, snippets)
        started = time.perf_counter()
        if variant == "axiom":
            for request in (READ, APPLY):
                out = python(root, "-m", "axiom", "--write", raw=request + "\n")
                reply = json.loads(out)
                if request == READ:
                    ensure(reply["r"] == json.loads(APPLY)[1], "wrong revision")
                    ensure(len(reply["v"]) == 7, "incomplete evidence")
                    if snippets:
                        ensure(snippets == reply["v"], "unstable evidence")
                    else:
                        snippets.extend(reply["v"])
                else:
                    ensure(reply["v"]["check"] == {"ran": 31, "skipped": 0}, "incomplete tests")
                trace.append((request, out))
        else:
            if variant == "files":
                command = "cat " + " ".join(PATHS)
                evidence = (
                    subprocess.check_output(["cat", *PATHS], cwd=root).decode().rstrip("\n")
                )
            else:
                # Time the supplied span reads, without the oracle's search cost.
                evidence = "".join(
                    subprocess.check_output(c.split(), cwd=root).decode()
                    for c in command.split("; ")
                ).rstrip("\n")
            ensure(all(s in evidence + "\n" for s in snippets), "missing required source")
            trace.append((command, evidence))
            out = subprocess.check_output(
                ["git", "apply", "--unidiff-zero", "-"],
                input=patch,
                text=True,
                cwd=root,
                stderr=subprocess.STDOUT,
            )
            ensure(not out, out)
            test = python(root, "-m", "unittest", "discover", "-q")
            ensure("Ran 31 tests" in test and test.endswith("OK"), test)
            # The printed duration varies. Replace only that number.
            test = re.sub(r"in \d+\.\d+s", "in 0.000s", test)
            trace.append(("git apply --unidiff-zero -\n" + patch, out))
            trace.append(("python3 -B -S -m unittest discover -q", test))
        elapsed = time.perf_counter() - started
        actual = {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*.py")}
        ensure(actual == expected, f"{variant} did not reproduce {NEXT}")
        return trace, elapsed


def measure(trace: Trace) -> dict[str, Any]:
    strings = [s for pair in trace for s in pair]
    counts = json.loads(
        subprocess.check_output(
            ["node", HERE / "count.cjs"], input=json.dumps(strings), text=True
        )
    )
    return {
        "requests": len(trace),
        "request_tokens": sum(counts[::2]),
        "response_tokens": sum(counts[1::2]),
        "tokens": sum(counts),
        "per_message": counts,
        "request_bytes": sum(len(s.encode()) for s in strings[::2]),
        "response_bytes": sum(len(s.encode()) for s in strings[1::2]),
    }


def timing(samples: list[float]) -> dict[str, Any]:
    return {
        "median_ms": round(statistics.median(samples) * 1000, 3),
        "samples_ms": [round(x * 1000, 3) for x in samples],
    }


def index_cost(base: dict[str, bytes], expected: dict[str, bytes], n: int) -> dict[str, Any]:
    # Load the pinned, original Axiom in a fresh process. Exclude interpreter
    # startup and source copying, include database creation, scan and graph.
    script = """
import json, time
from pathlib import Path
from axiom.engine import execute
for line in __import__('sys').stdin:
    start = time.perf_counter()
    result = execute(Path.cwd(), ['status'])
    elapsed = time.perf_counter() - start
    print(json.dumps([result['v'], elapsed]), flush=True)
"""
    samples: dict[str, list[float]] = {"cold": [], "same": [], "one": [], "rest": []}
    parsed = {}
    for _ in range(n):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            populate(root, base)
            with subprocess.Popen(
                [sys.executable, "-B", "-S", "-c", script],
                text=True,
                cwd=root,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
            ) as proc:
                assert proc.stdin and proc.stdout
                for phase, count in zip(samples, (len(base), 0, 1, 3), strict=True):
                    if phase == "one":
                        populate(root, {"axiom/index.py": expected["axiom/index.py"]})
                    elif phase == "rest":
                        populate(root, expected)
                    proc.stdin.write("status\n")
                    proc.stdin.flush()
                    status, elapsed = json.loads(proc.stdout.readline())
                    ensure(status["parsed"] == count and not status["errors"], str(status))
                    parsed[phase] = count
                    samples[phase].append(elapsed)
    return {key: {"parsed": parsed[key], **timing(values)} for key, values in samples.items()}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--trace-dir", type=Path)
    parser.add_argument("--out", type=Path)
    opts = parser.parse_args()
    ensure(opts.rounds > 0, "rounds must be positive")
    base, expected = tree(BASE), tree(NEXT)
    check_regression(base, expected)
    patch = git(
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-renames",
        "--abbrev=7",
        "-U0",
        BASE,
        NEXT,
        "--",
        "axiom",
        "tests",
    ).decode()
    snippets: list[str] = []
    variants = ["axiom", "files", "spans"]
    data: dict[str, Any] = {}
    times: dict[str, list[float]] = {k: [] for k in variants}
    for i in range(opts.rounds):
        for key in variants:
            print(f"Round {i + 1}: {key}", file=sys.stderr)
            trace, elapsed = run(key, base, expected, snippets, patch)
            times[key].append(elapsed)
            if key not in data:
                data[key] = measure(trace)
                if opts.trace_dir:
                    opts.trace_dir.mkdir(parents=True, exist_ok=True)
                    (opts.trace_dir / f"{key}.json").write_text(
                        json.dumps(trace, indent=2) + "\n"
                    )
        variants = variants[1:] + variants[:1]
    for key in data:
        data[key].update(timing(times[key]))
    report = {
        "base": BASE,
        "result": NEXT,
        "python": platform.python_version(),
        "host": [platform.system(), platform.machine(), os.cpu_count()],
        "tokenizer": "gpt-tokenizer@4.1.2/o200k_base",
        "regression_tests_failing_on_base": 3,
        "passing_on_result": 31,
        "verified_files": len(expected),
        "evidence_spans": len(snippets),
        "workflows": data,
        "index": index_cost(base, expected, max(7, opts.rounds)),
    }
    text = json.dumps(report, indent=2) + "\n"
    if opts.out:
        opts.out.write_text(text)
    print(text, end="")


if __name__ == "__main__":
    main()
