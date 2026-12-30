"""One request sees one snapshot. Responses include its revision for the next edit."""

import sqlite3
from pathlib import Path
from typing import Any

from . import blocks as framing
from .changes import edit, install, preview, recover, reverse
from .checks import verify
from .common import Fault, decode, encode, number, require, string
from .index import Graph
from .language import COMMANDS, MAX_OUTPUT, READ_OPS, Program, arity, unpack
from .track import track
from .workspace import scan, state

MAX_INPUT = 4 * 1024 * 1024


def execute(root: Path, request: object, *, write: bool = False) -> dict[str, Any]:
    root = root.resolve()
    op, args = unpack(request)
    if op == "scene":
        from .studio.scene import compile_scene

        arity(op, args, COMMANDS[op])
        return {"v": compile_scene(request).summary()}
    if op == "help":
        arity(op, args, COMMANDS[op])
        return {"v": {**COMMANDS, **READ_OPS}}
    if op in COMMANDS:
        arity(op, args, COMMANDS[op])
        if op not in ("plan", "track"):
            require(write, "requires_write")
    with state(root) as db:
        if op == "recover":
            recover(root, db)
            return {"r": scan(root).rev, "v": "recovered"}
        require(not db.execute("SELECT 1 FROM pending").fetchone(), "recovery_required")
        snap = scan(root)
        result: object
        if op in ("plan", "apply", "undo"):
            require(string(args[0]) == snap.rev, "stale", snap.rev)
            if op == "undo":
                result = reverse(root, db, snap)
            else:
                new = edit(root, snap, args[1])
                if op == "plan":
                    result = {"next": new.rev, "diff": preview(snap, new)}
                else:
                    jobs = number(args[2], 1, 8) if len(args) > 2 else 1
                    result = install(root, db, snap, new, jobs=jobs)
            if op != "plan":
                snap = scan(root)
        elif op == "track":
            result = track(db, Graph(db, snap), args[0])
        elif op == "check":
            result = verify(snap, jobs=number(args[0], 1, 8) if args else 1)
        elif op == "remember":
            key, value = string(args[0], 100), string(args[1], 8192)
            require(key, "name")
            db.execute("INSERT OR REPLACE INTO notes VALUES (?,?,?)", (key, value, snap.rev))
            result = key
        elif op == "def":
            result = Program(db).define(string(args[0]), number(args[1], 0, 12), args[2])
        else:
            program = Program(db)
            expr = program.expand(request)
            result = program.evaluate(Graph(db, snap), expr)
        response = {"r": snap.rev, "v": result}
        require(len(encode(response).encode()) <= MAX_OUTPUT, "output_limit", MAX_OUTPUT)
        return response


def respond(root: Path, raw: str, *, write: bool = False, blocks: bool = False) -> str:
    try:
        require(len(raw.encode()) <= MAX_INPUT, "input_limit", MAX_INPUT)
        request = framing.unpack(raw) if blocks else decode(raw)
        result = execute(root, request, write=write)
        return framing.pack(result) if blocks else encode(result)
    except Fault as exc:
        return encode({"error": exc.code, "detail": exc.details})
    except (OSError, sqlite3.Error, RecursionError, UnicodeError, ValueError) as exc:
        return encode({"error": "runtime", "detail": type(exc).__name__})
