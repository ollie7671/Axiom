"""A small expression language. Only bounded read expressions may be composed."""

import re
import sqlite3
from typing import Any

from .common import Fault, decode, encode, number, require, string
from .index import Graph
from .queries import READS, query

COMMANDS = {
    "help": (0, 0),
    "remember": (2, 2),
    "def": (3, 3),
    "plan": (2, 2),
    "check": (0, 0),
    "apply": (2, 2),
    "undo": (1, 1),
    "recover": (0, 0),
}
READ_OPS = {**READS, "do": (1, 32)}
MAX_OUTPUT = 256 * 1024


def unpack(expr: object) -> tuple[str, list[Any]]:
    if not isinstance(expr, list) or not expr:
        raise Fault("instruction")
    return string(expr[0], 64), expr[1:]


def arity(name: str, args: list[Any], limits: tuple[int, int]) -> None:
    low, high = limits
    require(low <= len(args) <= high, "arity", [name, low, high])


class Program:
    def __init__(self, db: sqlite3.Connection):
        self.db = db
        self.fuel = 128
        self.room = MAX_OUTPUT

    def expand(self, expr: object, depth: int = 0) -> list[Any]:
        self.fuel -= 1
        require(self.fuel >= 0 and depth < 16, "complexity")
        op, args = unpack(expr)
        if op in READ_OPS:
            arity(op, args, READ_OPS[op])
            if op == "do":
                return [op, *(self.expand(arg, depth + 1) for arg in args)]
            for value in args:
                require(type(value) in (str, int), "operand")
            return [op, *args]
        row = self.db.execute("SELECT argc,body FROM recipes WHERE name=?", (op,)).fetchone()
        require(row is not None, "operation", op)
        argc, body = row
        arity(op, args, (argc, argc))
        for value in args:
            require(type(value) in (str, int), "operand")

        def bind(node: Any) -> Any:
            if isinstance(node, list):
                return [node[0], *(bind(x) for x in node[1:])] if node else []
            if isinstance(node, dict):
                require(set(node) == {"$"}, "parameter")
                return args[number(node["$"], 0, argc - 1)]
            return node

        return self.expand(bind(decode(body)), depth + 1)

    def evaluate(self, graph: Graph, expr: list[Any]) -> object:
        op, args = unpack(expr)
        if op == "do":
            return [self.evaluate(graph, arg) for arg in args]
        result = query(self.db, graph, op, args)
        self.room -= len(encode(result).encode())
        require(self.room >= 0, "output_limit", MAX_OUTPUT)
        return result

    def define(self, name: str, argc: int, body: object) -> str:
        require(re.fullmatch("[a-z][a-z0-9_]{0,31}", name), "name")
        require(name not in READ_OPS and name not in COMMANDS, "reserved", name)
        encoded = encode(body)
        require(len(encoded.encode()) <= 8192, "body_size")
        row = self.db.execute("SELECT argc,body FROM recipes WHERE name=?", (name,)).fetchone()
        if row:
            require(row == (argc, encoded), "defined", name)
        else:
            self.db.execute("INSERT INTO recipes VALUES(?,?,?)", (name, argc, encoded))
        # Expand a dummy call before committing. This rejects recursive or
        # write-capable definitions and references to missing operations.
        self.expand([name, *range(argc)])
        return name
