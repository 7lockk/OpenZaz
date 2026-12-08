#!/data/data/com.termux/files/usr/bin/bash
# openzaz/start.sh — OpenZaz [by Zaz]
set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
export PYTHONPATH="$ROOT${PYTHONPATH:+:$PYTHONPATH}"
exec python3 -B -m openzaz "$@"
