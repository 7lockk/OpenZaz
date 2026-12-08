#!/data/data/com.termux/files/usr/bin/bash
# openzaz/install.sh — OpenZaz [by Zaz]
set -euo pipefail

PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
BIN="$PREFIX/bin"
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET="$BIN/openzaz"

case "${1:-install}" in
  --uninstall)
    rm -f "$TARGET"
    echo "openzaz removido."
    ;;
  --check)
    echo "OpenZaz [by Zaz]"
    [ -x "$ROOT/start.sh" ] && echo "  ✓ start.sh" || echo "  ✗ start.sh"
    [ -x "$TARGET" ] && echo "  ✓ openzaz ($TARGET)" || echo "  ! openzaz não instalado"
    command -v opencode >/dev/null 2>&1 && echo "  ✓ opencode" || echo "  ✗ opencode"
    command -v infinite-termux >/dev/null 2>&1 && echo "  ✓ infinite-termux" || echo "  ✗ infinite-termux"
    command -v infinite-tunnel >/dev/null 2>&1 && echo "  ✓ infinite-tunnel" || echo "  ✗ infinite-tunnel"
    ;;
  install|"")
    chmod +x "$ROOT/start.sh" "$ROOT/install.sh"
    cat >"$TARGET" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
exec "$ROOT/start.sh" "\$@"
EOF
    chmod 755 "$TARGET"
    echo "OpenZaz [by Zaz] instalado em $TARGET"
    echo "Execute: openzaz"
    ;;
  *)
    echo "uso: bash install.sh [--check | --uninstall]" >&2
    exit 1
    ;;
esac
