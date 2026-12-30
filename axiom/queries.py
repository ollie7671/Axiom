"""Read instructions used directly and in reusable Axiom programs."""

import sqlite3
from typing import Any

from .common import Fault, encode, number, require, string
from .index import Graph, lines

# Minimum and maximum number of positional operands.
READS = {
    "status": (0, 0),
    "find": (1, 2),
    "get": (1, 1),
    "edges": (1, 2),
    "impact": (1, 2),
    "focus": (1, 2),
    "file": (1, 3),
    "note": (1, 1),
    "notes": (0, 0),
    "ops": (0, 0),
}


def focus(graph: Graph, query: str, budget: int) -> dict[str, Any]:
    """Prioritize the target, then reference names, then complete short definitions."""
    name = graph.resolve(query)
    item = graph.symbols[name]
    neighbors = [(d, n) for d in ("in", "out") for n in graph.edges(name, d)]
    refs: list[list[str]] = []
    result = {
        "at": [name, item.path, item.start, item.end],
        "source": graph.source(name),
        "refs": refs,
        "omitted": len(neighbors),
    }
    minimum = len(encode(result).encode())
    require(minimum <= budget, "budget", minimum)
    room = budget - minimum
    for direction, target in neighbors:
        ref = [direction, target]
        cost = len(encode(ref).encode()) + int(bool(refs))
        if cost <= room:
            refs.append(ref)
            room -= cost
    result["omitted"] = len(neighbors) - len(refs)
    # Only inspect a bounded number of candidates, with no duplicated bodies.
    used = set()
    choices = []
    for ref in refs[:32]:
        target = ref[1]
        if target in used or target in graph.duplicates:
            continue
        used.add(target)
        body = graph.source(target)
        cost = len(encode(body).encode()) + 1
        if cost <= room:
            choices.append((cost, ref, body))
    for cost, ref, body in sorted(choices):
        if cost <= room:
            ref.append(body)
            room -= cost
    return result


def query(db: sqlite3.Connection, graph: Graph, op: str, args: list[Any]) -> object:
    if op == "status":
        return {
            "files": len(graph.snap.files),
            "parsed": graph.parsed,
            "symbols": len(graph.symbols),
            "edges": sum(len(refs) for refs in graph.outgoing.values()),
            "ambiguous": sorted(graph.duplicates),
            "errors": graph.errors,
        }
    if op == "ops":
        return dict(db.execute("SELECT name,argc FROM recipes ORDER BY name"))
    if op == "notes":
        return [key for (key,) in db.execute("SELECT key FROM notes ORDER BY key")]
    name = string(args[0])
    if op == "get":
        return graph.source(name)
    if op == "focus":
        return focus(graph, name, number(args[1], 128, 131072) if len(args) > 1 else 2048)
    if op == "impact":
        return graph.impact(name, number(args[1], 1, 32) if len(args) > 1 else 4)
    if op == "edges":
        return graph.edges(name, string(args[1]) if len(args) > 1 else "out")
    if op == "find":
        return graph.find(name, number(args[1], 1, 100) if len(args) > 1 else 12)
    if op == "file":
        require(name in graph.snap.files, "missing", name)
        start = number(args[1], 1, 10**7) if len(args) >= 2 else 1
        end = number(args[2], start, 10**7) if len(args) >= 3 else 10**7
        return lines(graph.snap.files[name], start, end)
    if op == "note":
        row = db.execute("SELECT rev,value FROM notes WHERE key=?", (name,)).fetchone()
        require(row is not None, "missing", name)
        return {"at": row[0], "text": row[1]}
    raise Fault("operation", op)
