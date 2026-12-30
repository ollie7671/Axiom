"""Content-addressed source snapshots and local, serialized project state."""

import fcntl
import hashlib
import os
import sqlite3
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from .common import Fault, require

SKIP = {"venv", "env", "build", "dist", "node_modules", "__pycache__", "site-packages"}
MAX_FILE = 2 * 1024 * 1024
MAX_PROJECT = 64 * 1024 * 1024
SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, digest TEXT, records TEXT);
CREATE TABLE IF NOT EXISTS notes (key TEXT PRIMARY KEY, value TEXT, rev TEXT);
CREATE TABLE IF NOT EXISTS recipes (name TEXT PRIMARY KEY, argc INTEGER, body TEXT);
CREATE TABLE IF NOT EXISTS changes (
    id INTEGER PRIMARY KEY, parent INTEGER, before TEXT, after TEXT, originals TEXT
);
CREATE TABLE IF NOT EXISTS cursors (id TEXT PRIMARY KEY, expr TEXT, hashes TEXT);
CREATE TABLE IF NOT EXISTS pending (record TEXT NOT NULL);
"""


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def allowed(path: str) -> bool:
    parts = path.split("/")
    return (
        path.endswith(".py")
        and "\\" not in path
        and "\0" not in path
        and all(part and not part.startswith(".") and part not in SKIP for part in parts)
    )


def location(root: Path, path: str) -> Path:
    require(allowed(path), "path", path)
    target = root / path
    require(target.resolve() == target and target.parent.is_dir(), "path", path)
    require(
        not any((d / "pyvenv.cfg").exists() for d in target.parents if root in d.parents),
        "path",
        path,
    )
    require(not target.exists() or target.is_file(), "path", path)
    return target


@dataclass(frozen=True)
class Snapshot:
    files: dict[str, str]
    hashes: dict[str, str]
    rev: str


def snapshot(files: dict[str, str]) -> Snapshot:
    hashes = {}
    total = 0
    identity = hashlib.sha256()
    for path in sorted(files):
        data = files[path].encode()
        require(len(data) <= MAX_FILE, "file_size", path)
        total += len(data)
        require(total <= MAX_PROJECT, "project_size", MAX_PROJECT)
        hashes[path] = digest(data)
        identity.update(path.encode() + b"\0" + bytes.fromhex(hashes[path]))
    return Snapshot(files, hashes, identity.hexdigest()[:24])


def scan(root: Path) -> Snapshot:
    files = {}
    size = 0

    def fail(error: OSError) -> None:
        raise error

    for base, dirs, names in os.walk(root, onerror=fail):
        folder = Path(base)
        dirs[:] = [
            d
            for d in dirs
            if d not in SKIP
            and not d.startswith(".")
            and not (folder / d).is_symlink()
            and not (folder / d / "pyvenv.cfg").exists()
        ]
        for name in names:
            file = folder / name
            path = file.relative_to(root).as_posix()
            if not allowed(path) or file.is_symlink() or not file.is_file():
                continue
            with file.open("rb") as fp:
                raw = fp.read(MAX_FILE + 1)
            require(len(raw) <= MAX_FILE, "file_size", path)
            size += len(raw)
            require(size <= MAX_PROJECT, "project_size", MAX_PROJECT)
            try:
                files[path] = raw.decode()
            except UnicodeDecodeError as exc:
                raise Fault("utf8", path) from exc
    return snapshot(files)


@contextmanager
def state(root: Path) -> Iterator[sqlite3.Connection]:
    require(root.is_dir(), "root")
    home = root / ".axiom"
    home.mkdir(mode=0o700, exist_ok=True)
    require(not home.is_symlink(), "unsafe_state")
    # The directory lock covers both the database and transitions on disk.
    fd = os.open(home, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        db_path = home / "state.db"
        for suffix in ("", "-shm", "-wal", "-journal"):
            require(not Path(str(db_path) + suffix).is_symlink(), "unsafe_state")
        db = sqlite3.connect(db_path)
        try:
            db.execute("PRAGMA trusted_schema=OFF")
            # Initialize the schema and first snapshot in one durable transaction.
            db.executescript("BEGIN;\n" + SCHEMA)
            with db:
                # Invalidate cached AST records across parser or record-format changes.
                parser = f"3:{sys.version_info.major}.{sys.version_info.minor}"
                if db.execute("SELECT value FROM meta WHERE key='parser'").fetchone() != (
                    parser,
                ):
                    db.execute("DELETE FROM files")
                    db.execute("INSERT OR REPLACE INTO meta VALUES ('parser',?)", (parser,))
                yield db
        finally:
            db.close()
    finally:
        os.close(fd)
