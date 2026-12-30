"""CLI and persistent JSON Lines transport."""

import argparse
import sys
from pathlib import Path

from .engine import MAX_INPUT, respond


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="project to open")
    parser.add_argument(
        "--write", action="store_true", help="allow local writes and test execution"
    )
    parser.add_argument("--blocks", action="store_true", help="one raw-block message")
    parser.add_argument("request", nargs="?", help="JSON array, or read one per line on stdin")
    args = parser.parse_args()
    if args.blocks:
        raw = args.request
        if raw is None:
            raw = sys.stdin.buffer.read(MAX_INPUT + 1).decode(errors="surrogateescape")
        response = respond(args.root, raw, write=args.write, blocks=True)
        sys.stdout.buffer.write(response.encode() + b"\n")
        return int(response.startswith('{"error":'))
    failed = False
    for raw in [args.request] if args.request is not None else sys.stdin:
        response = respond(args.root, raw, write=args.write)
        print(response, flush=True)
        failed |= response.startswith('{"error":')
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
