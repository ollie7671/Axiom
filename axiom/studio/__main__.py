"""Compile, inspect or render an Axiom scene program."""

import argparse
import subprocess
import time
from pathlib import Path

from ..common import Fault, decode, encode, require
from .glb import write_glb
from .render import render
from .scene import compile_scene


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("scene", type=Path)
    p.add_argument("output", type=Path, nargs="?")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--time", type=float, default=0.0)
    p.add_argument("--seconds", type=float, default=6.0)
    p.add_argument("--fps", type=int, default=24)
    p.add_argument("--aa", type=int, default=1)
    p.add_argument("--shadow", type=int, default=2048)
    p.add_argument("--look", choices=["studio", "ink", "blueprint"])
    p.add_argument("--engine", type=Path)
    p.add_argument("--replace", action="store_true")
    args = p.parse_args()
    start = time.perf_counter()
    try:
        require(args.scene.stat().st_size <= 4 * 1024 * 1024, "scene_size")
        scene = compile_scene(decode(args.scene.read_text(encoding="utf-8")))
        if args.look:
            scene.look = args.look
        result: dict[str, object] = dict(scene.summary())
        if args.output:
            if args.output.suffix in (".mp4", ".png"):
                result["look"] = scene.look
            elif args.output.suffix == ".glb":
                require(args.look is None, "glb_has_no_look")
            require(args.replace or not args.output.exists(), "exists")
            require(args.scene.resolve() != args.output.resolve(), "source_overwrite")
            require(0 < args.seconds <= 600 and 1 <= args.fps <= 120, "duration")
            frames = round(args.fps * args.seconds)
            if args.output.suffix == ".glb":
                require(args.width > 0 and args.height > 0, "size")
                write_glb(
                    scene, args.output, frames, args.fps, args.width / args.height, args.engine
                )
                result["frames"] = frames
            else:
                if args.output.suffix == ".mp4":
                    require(1 <= frames <= 14400, "frames")
                    times = [i / max(1, frames - 1) for i in range(frames)]
                else:
                    times = [args.time]
                render(
                    scene,
                    args.output,
                    args.width,
                    args.height,
                    times,
                    args.fps,
                    args.aa,
                    args.shadow,
                    args.engine,
                )
                result["frames"] = len(times)
        result["seconds"] = round(time.perf_counter() - start, 3)
        print(encode(result))
    except Fault as exc:
        print(encode({"error": exc.code, "detail": exc.details}))
        return 1
    except (OSError, ValueError, RecursionError, subprocess.SubprocessError) as exc:
        print(encode({"error": type(exc).__name__, "detail": str(exc)}))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
