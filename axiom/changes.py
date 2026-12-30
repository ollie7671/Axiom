"""Compare-and-swap edits, verification and journaled recovery."""

import difflib
import json
import os
import sqlite3
import stat
import tempfile
from pathlib import Path
from typing import Any

from .checks import syntax, verify
from .common import Fault, encode, require, string
from .workspace import MAX_FILE, Snapshot, digest, location, scan, snapshot

Originals = dict[str, tuple[str | None, int]]


def edit(root: Path, base: Snapshot, changes: object) -> Snapshot:
    if not isinstance(changes, list):
        raise Fault("edits")
    require(0 < len(changes) <= 128, "edits")
    files = base.files.copy()
    for i, row in enumerate(changes):
        require(isinstance(row, list) and len(row) == 3, "edit", i)
        path, old, new = row
        path = string(path)
        target = location(root, path)
        if old is None:
            require(path not in files and not target.exists(), "exists", path)
            files[path] = string(new, MAX_FILE)
        else:
            old = string(old, MAX_FILE)
            require(path in files, "missing", path)
            if new is None:
                require(files[path] == old, "delete_mismatch", path)
                del files[path]
            else:
                new = string(new, MAX_FILE)
                at = files[path].find(old)
                require(old and at >= 0 and files[path].find(old, at + 1) < 0, "anchor", i)
                files[path] = files[path].replace(old, new, 1)
    proposed = snapshot(files)
    require(base.rev != proposed.rev, "unchanged")
    return proposed


def paths(base: Snapshot, new: Snapshot) -> list[str]:
    return sorted(
        p
        for p in base.files.keys() | new.files.keys()
        if base.hashes.get(p) != new.hashes.get(p)
    )


def preview(base: Snapshot, new: Snapshot) -> str:
    syntax(new)
    return "".join(
        line if line.endswith("\n") else line + "\n\\ No newline at end of file\n"
        for path in paths(base, new)
        for line in difflib.unified_diff(
            base.files.get(path, "").splitlines(True),
            new.files.get(path, "").splitlines(True),
            "a/" + path if path in base.files else "/dev/null",
            "b/" + path if path in new.files else "/dev/null",
        )
    )


def write(path: Path, text: str | None, mode: int) -> None:
    if text is None:
        path.unlink()
    else:
        with tempfile.NamedTemporaryFile(
            dir=path.parent, delete=False, prefix=".axiom-"
        ) as tmp:
            try:
                tmp.write(text.encode())
                tmp.flush()
                os.fchmod(tmp.fileno(), mode)
                os.fsync(tmp.fileno())
            except BaseException:
                os.unlink(tmp.name)
                raise
        try:
            os.replace(tmp.name, path)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def fingerprint(target: Path) -> str | None:
    return digest(target.read_bytes()) if target.exists() else None


def recover(root: Path, db: sqlite3.Connection) -> None:
    row = db.execute("SELECT record FROM pending").fetchone()
    require(row is not None, "no_pending")
    originals, expected = json.loads(row[0])
    for path, (value, mode) in originals.items():
        target = location(root, path)
        current = fingerprint(target)
        if current == (digest(value.encode()) if value is not None else None):
            continue
        require(current == expected[path], "recovery_conflict", path)
        write(target, value, mode)
    db.execute("DELETE FROM pending")
    db.commit()


def head(db: sqlite3.Connection) -> int | None:
    row = db.execute("SELECT value FROM meta WHERE key='head'").fetchone()
    return int(row[0]) if row and row[0] else None


def install(
    root: Path,
    db: sqlite3.Connection,
    base: Snapshot,
    new: Snapshot,
    undo: tuple[int | None, Originals] | None = None,
    *,
    jobs: int = 1,
) -> dict[str, Any]:
    checks = verify(new) if jobs == 1 else verify(new, jobs=jobs)
    require(scan(root).rev == base.rev, "stale")
    delta = paths(base, new)
    require(len(encode(delta).encode()) < 200_000, "path_size")
    originals: Originals = {}
    for path in delta:
        target = location(root, path)
        mode = stat.S_IMODE(target.stat().st_mode) & 0o777 if target.exists() else 0o644
        originals[path] = base.files.get(path), mode
    pending = encode([originals, {p: new.hashes.get(p) for p in delta}])
    db.execute("INSERT INTO pending VALUES (?)", (pending,))
    db.commit()
    try:
        for path in delta:
            target = location(root, path)
            require(fingerprint(target) == base.hashes.get(path), "stale", path)
            mode = undo[1][path][1] if undo else originals[path][1]
            write(target, new.files.get(path), mode)
        require(scan(root).rev == new.rev, "stale")
        if undo:
            pointer = undo[0]
        else:
            pointer = db.execute(
                "INSERT INTO changes(parent,before,after,originals) VALUES(?,?,?,?)",
                (head(db), base.rev, new.rev, encode(originals)),
            ).lastrowid
        db.execute("INSERT OR REPLACE INTO meta VALUES ('head',?)", (str(pointer or ""),))
        db.execute("DELETE FROM pending")
        db.commit()
    except BaseException:
        db.rollback()
        recover(root, db)
        raise
    return {"changed": delta, "check": checks}


def reverse(root: Path, db: sqlite3.Connection, base: Snapshot) -> dict[str, Any]:
    row = db.execute(
        "SELECT parent,before,after,originals FROM changes WHERE id=?", (head(db),)
    ).fetchone()
    require(row is not None, "no_undo")
    parent, before, after, saved = row
    require(base.rev == after, "undo_conflict")
    files = base.files.copy()
    originals = json.loads(saved)
    for path, (value, _) in originals.items():
        if value is None:
            del files[path]
        else:
            files[path] = value
    new = snapshot(files)
    require(new.rev == before, "undo_conflict")
    return install(root, db, base, new, (parent, originals))
