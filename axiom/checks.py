"""Check candidates in a separate copy. Only use on trusted Python and tests."""

import contextlib
import json
import os
import signal
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .common import Fault, require
from .workspace import Snapshot, scan

# Keep the test result off stdout so test prints cannot obscure the summary.
RUNNER = """
import json, os, sys, unittest
from pathlib import Path
sys.path.insert(0, os.getcwd())
suite = unittest.defaultTestLoader.discover('tests')
part, jobs = map(int, sys.argv[1:])
manifest = None
if jobs > 1:
    def flatten(node):
        if type(node) is unittest.TestSuite:
            for child in node:
                yield from flatten(child)
        elif isinstance(node, unittest.TestCase):
            yield node
        else:
            raise TypeError('use serial mode for custom test suites')
    tests = list(flatten(suite))
    manifest = [test.id() for test in tests]
    suite = unittest.TestSuite(tests[part::jobs])
result = unittest.TextTestRunner(verbosity=0).run(suite)
Path('.result').write_text(json.dumps([result.testsRun, len(result.skipped), manifest]))
sys.exit(0 if result.wasSuccessful() else 1)
"""


def syntax(snap: Snapshot) -> None:
    for path, text in snap.files.items():
        try:
            compile(text, path, "exec", dont_inherit=True)
        except SyntaxError as exc:
            raise Fault("syntax", [path, exc.lineno, exc.msg]) from exc
        except (RecursionError, ValueError, OverflowError) as exc:
            raise Fault("syntax", [path, None, type(exc).__name__]) from exc


def verify(snap: Snapshot, timeout: float = 60.0, jobs: int = 1) -> dict[str, int]:
    syntax(snap)
    require(any(p.startswith("tests/") for p in snap.files), "no_tests")
    require(1 <= jobs <= 8, "jobs")
    if jobs == 1:
        ran, skipped, _ = _worker(snap, timeout, 0, 1)
    else:
        with ThreadPoolExecutor(max_workers=jobs) as pool:
            workers = [pool.submit(_worker, snap, timeout, i, jobs) for i in range(jobs)]
            results = [worker.result() for worker in workers]
        ids = results[0][2]
        require(ids is not None and all(row[2] == ids for row in results), "discovery_changed")
        assert ids is not None
        for i, (count, _, _) in enumerate(results):
            require(count == len(ids[i::jobs]), "test_count", i)
        ran = sum(row[0] for row in results)
        skipped = sum(row[1] for row in results)
    require(ran > skipped, "no_tests")
    return {"ran": ran, "skipped": skipped}


def _worker(
    snap: Snapshot, timeout: float, part: int, jobs: int
) -> tuple[int, int, list[str] | None]:
    with tempfile.TemporaryDirectory(prefix="axiom-") as tmp, tempfile.TemporaryFile() as log:
        work = Path(tmp)
        for path, text in snap.files.items():
            file = work / path
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(text.encode())
        env = {"PATH": os.defpath, "HOME": tmp, "TMPDIR": tmp, "LC_ALL": "C"}
        proc = subprocess.Popen(
            [sys.executable, "-I", "-B", "-S", "-c", RUNNER, str(part), str(jobs)],
            cwd=work,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=log,
            start_new_session=True,
        )
        try:
            status = proc.wait(timeout)
        except subprocess.TimeoutExpired as exc:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(proc.pid, signal.SIGKILL)
            proc.wait()
            raise Fault("timeout", timeout) from exc
        finally:
            with contextlib.suppress(ProcessLookupError):
                os.killpg(proc.pid, signal.SIGKILL)
        result = work / ".result"
        if status or not result.exists():
            log.seek(max(0, log.tell() - 2400))
            raise Fault("tests_failed", log.read().decode(errors="replace").replace(tmp, "."))
        count, skipped, manifest = json.loads(result.read_text())
        require(scan(work).rev == snap.rev, "test_mutated_source")
        return count, skipped, manifest
