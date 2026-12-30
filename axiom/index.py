"""Static project evidence. A reference is a clue, never permission to skip tests."""

import ast
import io
import json
import sqlite3
from collections import defaultdict
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import PurePosixPath

from .common import Fault, encode, require
from .workspace import Snapshot

Definition = ast.FunctionDef | ast.AsyncFunctionDef | ast.ClassDef


@dataclass(frozen=True)
class Symbol:
    name: str
    kind: str
    path: str
    start: int
    end: int
    refs: list[str]


def imports(tree: ast.Module, package: str) -> dict[str, str]:
    names = {}
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                first = alias.name.split(".")[0]
                names[alias.asname or first] = alias.name if alias.asname else first
        elif isinstance(node, ast.ImportFrom):
            prefix = []
            if node.level:
                parts = package.split(".")
                prefix = parts[: len(parts) - node.level + 1]
            if node.module:
                prefix.append(node.module)
            for alias in node.names:
                names[alias.asname or alias.name] = ".".join([*prefix, alias.name])
    return names


def assignments(node: ast.FunctionDef | ast.AsyncFunctionDef) -> Iterator[ast.Assign]:
    """Include control-flow branches without importing nested scopes' locals."""
    pending: list[ast.AST] = list(node.body)
    while pending:
        current = pending.pop()
        if isinstance(current, ast.Assign):
            yield current
        elif not isinstance(current, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            pending.extend(
                child
                for child in ast.iter_child_nodes(current)
                if isinstance(child, (ast.stmt, ast.excepthandler, ast.match_case))
            )


def references(node: Definition, module: str, aliases: dict[str, str], owner: str) -> list[str]:
    refs = set()
    # Resolve simple receivers (graph.method() when graph: Graph). Keep
    # them local, since names in different functions can have different types.
    receivers: dict[str, set[str]] = defaultdict(set)
    if not isinstance(node, ast.ClassDef):
        args = node.args
        for arg in [*args.posonlyargs, *args.args, *args.kwonlyargs]:
            if isinstance(arg.annotation, ast.Name):
                type_name = arg.annotation.id
                receivers[arg.arg].add(aliases.get(type_name, f"{module}.{type_name}"))
        for stmt in assignments(node):
            if isinstance(stmt.value, ast.Call) and isinstance(stmt.value.func, ast.Name):
                name = stmt.value.func.id
                for target in stmt.targets:
                    if isinstance(target, ast.Name):
                        receivers[target.id].add(aliases.get(name, f"{module}.{name}"))
    # Methods have their own graph nodes. Only bases and decorators belong
    # to the class itself. Nested function bodies belong to the outer function.
    roots = [*node.bases, *node.decorator_list] if isinstance(node, ast.ClassDef) else [node]
    for root in roots:
        for expr in ast.walk(root):
            if not isinstance(expr, (ast.Name, ast.Attribute)) or not isinstance(
                expr.ctx, ast.Load
            ):
                continue
            attrs = []
            while isinstance(expr, ast.Attribute):
                attrs.append(expr.attr)
                expr = expr.value
            if attrs and isinstance(expr, ast.Call) and isinstance(expr.func, ast.Name):
                name = expr.func.id
                refs.add(".".join([aliases.get(name, f"{module}.{name}"), *reversed(attrs)]))
                continue
            if not isinstance(expr, ast.Name):
                continue
            if owner and expr.id in ("self", "cls"):
                if not attrs:
                    continue
                head = owner
            elif attrs and expr.id in receivers:
                for receiver in receivers[expr.id]:
                    refs.add(".".join([receiver, *reversed(attrs)]))
                continue
            else:
                head = aliases.get(expr.id, f"{module}.{expr.id}")
            refs.add(".".join([head, *reversed(attrs)]))
    return sorted(refs)


def parse(path: str, text: str) -> tuple[list[Symbol], list[object]]:
    try:
        tree = ast.parse(text, filename=path)
    except SyntaxError as exc:
        return [], [path, exc.lineno, exc.msg]
    except (ValueError, RecursionError, OverflowError) as exc:
        return [], [path, None, type(exc).__name__]
    parts = list(PurePosixPath(path).with_suffix("").parts)
    package = ".".join(parts[:-1])
    module = package if parts[-1] == "__init__" and package else ".".join(parts)
    aliases = imports(tree, package)
    symbols = []

    def visit(body: list[ast.stmt], owner: str = "") -> None:
        for node in body:
            if not isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
                continue
            name = f"{owner or module}.{node.name}"
            kind = "class" if isinstance(node, ast.ClassDef) else "method" if owner else "fn"
            line = min([node.lineno, *(d.lineno for d in node.decorator_list)])
            refs = references(node, module, aliases, owner)
            symbols.append(Symbol(name, kind, path, line, node.end_lineno or node.lineno, refs))
            if isinstance(node, ast.ClassDef):
                visit(node.body, name)

    visit(tree.body)
    return symbols, []


class Graph:
    def __init__(self, db: sqlite3.Connection, snap: Snapshot):
        self.snap = snap
        self.parsed = 0
        self.errors = []
        self.symbols: dict[str, Symbol] = {}
        self.duplicates: set[str] = set()
        old = {p: (h, r) for p, h, r in db.execute("SELECT * FROM files")}
        for path, key in snap.hashes.items():
            if path in old and old[path][0] == key:
                records, error = json.loads(old[path][1])
                items = [Symbol(**r) for r in records]
            else:
                items, error = parse(path, snap.files[path])
                self.parsed += 1
                payload = encode([[vars(s) for s in items], error])
                db.execute("INSERT OR REPLACE INTO files VALUES (?,?,?)", (path, key, payload))
            if error:
                self.errors.append(error)
            for item in items:
                if item.name in self.symbols:
                    self.duplicates.add(item.name)
                self.symbols[item.name] = item
        db.executemany(
            "DELETE FROM files WHERE path=?", [(p,) for p in old.keys() - snap.files.keys()]
        )
        self.outgoing: dict[str, set[str]] = {}
        self.incoming: dict[str, set[str]] = defaultdict(set)
        for name, symbol in self.symbols.items():
            targets = {ref for ref in symbol.refs if ref in self.symbols and ref != name}
            self.outgoing[name] = targets
            for target in targets:
                self.incoming[target].add(name)

    def resolve(self, query: str) -> str:
        if query in self.symbols:
            matches = [query]
        else:
            matches = sorted(name for name in self.symbols if name.endswith("." + query))
        require(matches, "unknown", query)
        if len(matches) > 1 or matches[0] in self.duplicates:
            raise Fault("ambiguous", matches[:12])
        return matches[0]

    def source(self, query: str) -> str:
        item = self.symbols[self.resolve(query)]
        return lines(self.snap.files[item.path], item.start, item.end)

    def find(self, query: str, limit: int) -> list[list[object]]:
        key = query.casefold()
        matches = [n for n in self.symbols if key in n.casefold()]
        matches.sort(key=lambda n: (n.rsplit(".", 1)[-1].casefold() != key, len(n), n))
        return [
            [s.name, s.kind, s.path, s.start, s.end]
            for s in (self.symbols[n] for n in matches[:limit])
        ]

    def impact(self, query: str, depth: int) -> list[list[str]]:
        """Group possible users by shortest reverse-reference distance."""
        frontier = {self.resolve(query)}
        seen = set(frontier)
        levels = []
        for _ in range(depth):
            users = {user for name in frontier for user in self.incoming.get(name, ())}
            frontier = users - seen
            if not frontier:
                break
            levels.append(sorted(frontier))
            seen.update(frontier)
        return levels

    def edges(self, query: str, direction: str) -> list[str]:
        require(direction in ("in", "out"), "direction")
        table = self.incoming if direction == "in" else self.outgoing
        return sorted(table.get(self.resolve(query), set()))


def lines(text: str, start: int, end: int) -> str:
    # splitlines also splits form feeds and Unicode separators that aren't
    # physical Python source lines. Keep CRLF intact.
    return "".join(io.StringIO(text, newline="").readlines()[start - 1 : end])
