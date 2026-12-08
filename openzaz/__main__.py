# openzaz/openzaz/__main__.py
# Python 3.11+ / __main__.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import argparse

from . import APP_NAME, AUTHOR, DEFAULT_HOST, DEFAULT_PORT, VERSION
from .server import run_server


def main() -> int:
    parser = argparse.ArgumentParser(prog="openzaz")
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--lan", action="store_true")
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--version", "-v", action="store_true")
    args = parser.parse_args()

    if args.version:
        print(f"{APP_NAME} [by {AUTHOR}] v{VERSION}")
        return 0

    host = "0.0.0.0" if args.lan else args.host
    run_server(host=host, port=args.port, open_browser=not args.no_open)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
