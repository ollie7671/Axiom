"""Stream compiled geometry and frame transforms to the local CPU backend."""

import os
import shutil
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path
from typing import BinaryIO

from ..common import require
from .scene import Scene


def stream(
    out: BinaryIO,
    scene: Scene,
    width: int,
    height: int,
    aa: int,
    shadow: int,
    times: list[float],
) -> None:
    def put(fmt: str, *args: object) -> None:
        out.write(struct.pack("<" + fmt, *args))

    put("6i", 0x314D5841, width, height, aa, shadow, len(times))
    put("7fi", *scene.sky, *scene.light, scene.power, len(scene.materials))
    for mat in scene.materials:
        put("6fi3f", *mat.base, mat.metal, mat.rough, mat.glow, mat.pattern, *mat.tint)
    put("i", len(scene.meshes))
    for mesh in scene.meshes:
        put("i", len(mesh.points))
        for p, n in zip(mesh.points, mesh.normals, strict=True):
            put("6f", *p, *n)
        put("i", len(mesh.faces))
        for f in mesh.faces:
            put("3i", *f)
    put("i", len(scene.objects))
    for _, idx, material in scene.objects:
        put("2i", idx, material)
    for t in times:
        camera, matrices = scene.frame(t)
        put("7f", *camera)
        for tr in matrices:
            put("12f", *tr)


def png(w: int, h: int, pixels: bytes) -> bytes:
    require(len(pixels) == w * h * 3, "frame_size")

    def chunk(name: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + name
            + data
            + struct.pack(">I", zlib.crc32(name + data))
        )

    scanlines = b"".join(b"\0" + pixels[i : i + w * 3] for i in range(0, len(pixels), w * 3))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(scanlines, 5))
        + chunk(b"IEND", b"")
    )


def build(path: Path) -> None:
    compiler = os.environ.get("CXX", "g++")
    flags = ["-std=c++17", "-O3", "-march=native"]
    if "clang" not in Path(compiler).name and os.uname().sysname == "Linux":
        flags.append("-fopenmp")
    subprocess.run(
        [compiler, *flags, str(Path(__file__).with_name("native.cpp")), "-o", str(path)],
        check=True,
    )


def render(
    scene: Scene,
    dest: Path,
    w: int,
    h: int,
    times: list[float],
    fps: int = 24,
    aa: int = 1,
    shadow: int = 2048,
    engine: Path | None = None,
) -> None:
    require(
        16 <= w <= 4096 and 16 <= h <= 4096 and 1 <= aa <= 3 and w * h * aa**2 <= 36_000_000,
        "size",
    )
    require(64 <= shadow <= 8192 and 1 <= len(times) <= 14400 and 1 <= fps <= 120, "quality")
    video = dest.suffix == ".mp4"
    if video:
        require(w % 2 == 0 and h % 2 == 0 and shutil.which("ffmpeg"), "video_settings")
    else:
        require(dest.suffix == ".png" and len(times) == 1, "output_format")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp, tempfile.TemporaryFile() as data:
        path = Path(tmp) / dest.name
        if engine is None:
            engine = Path(tmp) / "backend"
            build(engine)
        stream(data, scene, w, h, aa, shadow, times)
        data.seek(0)
        env = os.environ.copy()
        env.setdefault("OMP_NUM_THREADS", str(min(os.cpu_count() or 1, 8)))
        command = [str(engine.resolve())]
        if scene.look != "studio":
            command.append("--" + scene.look)
        with subprocess.Popen(command, stdin=data, stdout=subprocess.PIPE, env=env) as process:
            assert process.stdout is not None
            with process.stdout as pixels:
                if video:
                    subprocess.run(
                        [
                            "ffmpeg",
                            "-hide_banner",
                            "-loglevel",
                            "error",
                            "-nostdin",
                            "-f",
                            "rawvideo",
                            "-pixel_format",
                            "rgb24",
                            "-video_size",
                            f"{w}x{h}",
                            "-framerate",
                            str(fps),
                            "-i",
                            "pipe:0",
                            "-an",
                            "-c:v",
                            "libx264",
                            "-crf",
                            "15",
                            "-preset",
                            "medium",
                            "-pix_fmt",
                            "yuv420p",
                            "-movflags",
                            "+faststart",
                            str(path),
                        ],
                        stdin=pixels,
                        check=True,
                    )
                else:
                    path.write_bytes(png(w, h, pixels.read()))
            require(process.wait() == 0, "render_failed")
        os.replace(path, dest)
