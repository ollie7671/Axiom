"""CPU timings for two different image pipelines rendering the same orrery."""

import argparse
import json
import os
import platform
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from replay import ensure, git

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from axiom.common import decode  # noqa: E402
from axiom.studio.render import build, render  # noqa: E402
from axiom.studio.scene import Scene, compile_scene  # noqa: E402

FRAMES = [55, 112, 182]
THREADS = 4
WIDTH, HEIGHT = 960, 540


def validate(path: Path) -> None:
    expected = WIDTH.to_bytes(4, "big") + HEIGHT.to_bytes(4, "big")
    ensure(path.read_bytes()[16:24] == expected, "unexpected output size")


def cycles(out: Path) -> dict[str, Any]:
    cmd = [
        "blender",
        "--background",
        "--factory-startup",
        "-t",
        str(THREADS),
        "--python-exit-code",
        "1",
        "-P",
        str(ROOT / "integration/blender_scene.py"),
        "--",
        str(ROOT / "gallery/meridian.glb"),
        str(out),
        "--width",
        str(WIDTH),
        "--height",
        str(HEIGHT),
        "--samples",
        "4",
        "--frames",
        *map(str, FRAMES),
    ]
    answer = subprocess.run(
        cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=600
    )
    ensure(answer.returncode == 0, answer.stdout[-2000:])
    result = next(
        line for line in answer.stdout.splitlines() if line.startswith("MERIDIAN_RESULT ")
    )
    for f in FRAMES:
        validate(out / f"cycles-{f:03d}.png")
    return dict(json.loads(result.split(" ", 1)[1]))


def axiom(scene: Scene, out: Path, engine: Path) -> list[float]:
    samples = []
    for frame in FRAMES:
        dest = out / f"axiom-{frame:03d}.png"
        start = time.perf_counter()
        render(scene, dest, WIDTH, HEIGHT, [frame / 191], aa=2, shadow=2048, engine=engine)
        samples.append(round(time.perf_counter() - start, 4))
        validate(dest)
    return samples


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory", type=Path, help="new directory for timings and the six images")
    out = p.parse_args().directory.resolve()
    out.mkdir(parents=True, exist_ok=False)
    os.environ["OMP_NUM_THREADS"] = str(THREADS)
    scene = compile_scene(decode((ROOT / "examples/meridian.ax").read_text()))
    data: dict[str, Any] = {
        "commit": git("rev-parse", "HEAD").decode().strip(),
        "system": [platform.system(), platform.machine()],
        "threads": THREADS,
        "scene": scene.summary(),
        "size": [WIDTH, HEIGHT],
        "frames": FRAMES,
        "axiom": {"aa": 2, "shadow": 2048, "seconds": []},
        "cycles": {"samples": 4, "denoise": False, "seconds": []},
    }
    with tempfile.TemporaryDirectory() as tmp:
        engine = Path(tmp) / "backend"
        build(engine)
        for name in ("axiom", "cycles", "cycles", "axiom", "axiom", "cycles"):
            if name == "axiom":
                elapsed = axiom(scene, out, engine)
            else:
                reply = cycles(out)
                data[name]["blender"] = reply["blender"]
                elapsed = reply["render_seconds"]
            data[name]["seconds"].append(elapsed)
            print(name, elapsed, file=sys.stderr, flush=True)
    for name in ("axiom", "cycles"):
        data[name]["median_s"] = round(
            statistics.median(t for run in data[name]["seconds"] for t in run), 4
        )
    report = json.dumps(data, indent=2) + "\n"
    (out / "frames.json").write_text(report)
    print(report, end="")


if __name__ == "__main__":
    main()
