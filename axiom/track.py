"""Immutable local cursors for requests whose results the client still holds."""

import json
import sqlite3
from typing import Any

from .common import encode, require, string
from .index import Graph
from .language import Program
from .workspace import digest


def track(db: sqlite3.Connection, graph: Graph, request: object) -> dict[str, Any]:
    previous = None
    if isinstance(request, str):
        saved = db.execute(
            "SELECT expr, hashes FROM cursors WHERE id=?", (string(request, 24),)
        ).fetchone()
        require(saved, "cursor_expired")
        request, previous = map(json.loads, saved)
    expr = encode(request)
    require(len(expr.encode()) <= 8192, "cursor_request")
    program = Program(db)
    result = program.evaluate(graph, program.expand(request))
    items = result if isinstance(result, list) else [result]
    require(len(items) <= 512, "cursor_items")
    keys = [digest(encode(item).encode()) for item in items]
    encoded = encode(keys)
    cursor = digest((expr + "\n" + encoded).encode())[:24]
    db.execute("INSERT OR IGNORE INTO cursors VALUES(?,?,?)", (cursor, expr, encoded))
    db.execute(
        "DELETE FROM cursors WHERE rowid IN "
        "(SELECT rowid FROM cursors ORDER BY rowid DESC LIMIT -1 OFFSET 128)"
    )
    if previous is None:
        return {"id": cursor, "items": items}
    changes = [
        [i, items[i]] for i, key in enumerate(keys) if i >= len(previous) or key != previous[i]
    ]
    return {"id": cursor, "len": len(items), "set": changes}
