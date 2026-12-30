"""Lossless one-request framing for code-heavy inputs and results."""

from typing import Any

from .common import decode, encode, require

SEP = "\n@@\n"


def pack(value: object) -> str:
    blocks: list[str] = []

    def extract(item: Any) -> Any:
        if isinstance(item, list):
            return [extract(v) for v in item]
        if isinstance(item, dict):
            return {k: extract(v) for k, v in item.items()}
        if isinstance(item, str) and ("\n" in item or item == "@"):
            blocks.append(item)
            return "@"
        return item

    header = encode(extract(value))
    plain = encode(value)
    if not blocks or any(SEP in "\n" + s + "\n" for s in blocks):
        return plain
    framed = header + SEP + SEP.join(blocks) + "\n@@"
    return framed if len(framed) < len(plain) else plain


def unpack(raw: str) -> Any:
    header, marker, tail = raw.partition(SEP)
    if not marker:
        return decode(raw)
    tail = tail.removesuffix("\n")
    require(tail.endswith("\n@@"), "block_terminator")
    blocks = iter(tail[:-3].split(SEP))

    def fill(item: Any) -> Any:
        if isinstance(item, list):
            return [fill(v) for v in item]
        if isinstance(item, dict):
            return {k: fill(v) for k, v in item.items()}
        if item == "@":
            block = next(blocks, None)
            require(block is not None, "block_count")
            return block
        return item

    value = fill(decode(header))
    require(next(blocks, None) is None, "block_count")
    return value
