"""Shared wire conventions and validation."""

import json
from typing import Any


class Fault(Exception):
    def __init__(self, code: str, details: object = None):
        super().__init__(code, details)
        self.code = code
        self.details = details


def require(condition: object, code: str, details: object = None) -> None:
    if not condition:
        raise Fault(code, details)


def number(value: object, minimum: int, maximum: int) -> int:
    if type(value) is not int or not minimum <= value <= maximum:
        raise Fault("integer", [minimum, maximum])
    return value


def string(value: object, limit: int = 512) -> str:
    if not isinstance(value, str) or len(value) > limit:
        raise Fault("string", limit)
    return value


def encode(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def decode(text: str) -> Any:
    def unique(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        result = dict(pairs)
        require(len(result) == len(pairs), "duplicate_key")
        return result

    def invalid(_: str) -> None:
        raise Fault("invalid_json")

    try:
        value = json.loads(text, object_pairs_hook=unique, parse_constant=invalid)
        # Also reject escaped lone surrogates and non-finite values such as 1e999.
        encode(value).encode()
        return value
    except (ValueError, RecursionError) as exc:
        raise Fault("invalid_json") from exc
