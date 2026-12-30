"""CLI and persistent JSON Lines transport."""

import argparse
import sys
from pathlib import Path

from .engine import respond


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="project to open")
    parser.add_argument(
        "--write", action="store_true", help="allow local writes and test execution"
    )
    parser.add_argument("request", nargs="?", help="JSON array, or read one per line on stdin")
    args = parser.parse_args()
    failed = False
    for raw in [args.request] if args.request is not None else sys.stdin:
        response = respond(args.root, raw, write=args.write)
        print(response, flush=True)
        failed |= response.startswith('{"error":')
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
