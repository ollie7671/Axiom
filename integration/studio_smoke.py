"""Test the native rendering toolchain and emitted files outside the Python snapshot."""

import json
import os
import struct
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from axiom.studio.render import build  # noqa: E402


def check(ok: object, why: str) -> None:
    if not ok:
        raise RuntimeError(why)


def main() -> None:
    os.environ["OMP_NUM_THREADS"] = "2"
    with tempfile.TemporaryDirectory() as folder:
        work = Path(folder)
        engine = work / "engine"
        build(engine)
        cmd = [
            sys.executable,
            "-m",
            "axiom.studio",
            "examples/meridian.ax",
            "--engine",
            str(engine),
            "--width",
            "320",
            "--height",
            "180",
            "--aa",
            "2",
            "--shadow",
            "512",
        ]

        def run(dest: str, *args: str, error: str = "") -> dict[str, Any]:
            r = subprocess.run(
                [*cmd, str(work / dest), *args],
                cwd=ROOT,
                text=True,
                capture_output=True,
                timeout=90,
            )
            check(r.returncode == int(bool(error)), r.stderr + r.stdout)
            value: dict[str, Any] = json.loads(r.stdout)
            check(value.get("error", "") == error, r.stdout)
            return value

        images = set()
        for look in ("studio", "ink", "blueprint"):
            name = look + ".png"
            result = run(name, "--look", look)
            check(result["objects"] == 659 and result["look"] == look, str(result))
            png = (work / name).read_bytes()
            check(struct.unpack(">II", png[16:24]) == (320, 180), "PNG dimensions")
            images.add(png)
        check(len(images) == 3, "looks produced identical images")
        run("studio.png", "--look", "ink", error="exists")
        os.environ["OMP_NUM_THREADS"] = "1"
        run("again.png")
        check(
            (work / "again.png").read_bytes() == (work / "studio.png").read_bytes(),
            "single-threaded output differs from original",
        )
        run("clip.mp4", "--seconds", "0.5", "--fps", "12", "--look", "ink")
        video = str(work / "clip.mp4")
        streams = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_streams",
                    "-of",
                    "json",
                    video,
                ]
            )
        )["streams"]
        check(len(streams) == 1, "expected a silent video")
        stream = streams[0]
        check(
            (
                stream["codec_name"],
                stream["nb_frames"],
                stream["avg_frame_rate"],
                stream["width"],
                stream["height"],
            )
            == ("h264", "6", "12/1", 320, 180),
            "unexpected video settings",
        )
        raw = subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-xerror",
                "-i",
                video,
                "-pix_fmt",
                "rgb24",
                "-f",
                "rawvideo",
                "pipe:1",
            ]
        )
        size = 320 * 180 * 3
        check(
            len(raw) == 6 * size
            and len({raw[i : i + size] for i in range(0, len(raw), size)}) == 6,
            "malformed or repeated frames",
        )
        run("clip.glb", "--look", "ink", error="glb_has_no_look")
        run("clip.glb", "--seconds", "0.5", "--fps", "12")
        glb = (work / "clip.glb").read_bytes()
        magic, version, length, count = struct.unpack_from("<4s3I", glb)
        check((magic, version, length) == (b"glTF", 2, len(glb)), "invalid GLB")
        document = json.loads(glb[20 : 20 + count])
        check(
            len(document["meshes"]) == 75 and document["images"] and document["animations"],
            "missing mesh, texture or animation",
        )
    print("Studio OK: 3 looks, reproducible PNG, 6 unique H.264 frames, textured animated GLB")


if __name__ == "__main__":
    main()
