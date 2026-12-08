#!/data/data/com.termux/files/usr/bin/bash
# openzaz/install.sh — OpenZaz [by Zaz]
set -euo pipefail

PREFIX="${PREFIX:-/data/data/com.termux/files/usr}"
BIN="$PREFIX/bin"
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET="$BIN/openzaz"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/openzaz"

OPENCODE_VERSION="2.4.5"
OPENCODE_SHA="34d103df7beb5c2a0ca8170889edf42e233a2d555f35c5d072e5d0a77cd08ffb"
OPENCODE_URL="https://github.com/bd-loser/opencode-bionic/releases/download/v${OPENCODE_VERSION}/opencode_${OPENCODE_VERSION}_aarch64.deb"

export PATH="$BIN:$PATH"

if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  BOLD=$'\033[1m'
  GREEN=$'\033[32m'
  YELLOW=$'\033[33m'
  RED=$'\033[31m'
  RESET=$'\033[0m'
else
  BOLD="" GREEN="" YELLOW="" RED="" RESET=""
fi

ok()   { printf '  %s✓%s %s\n' "$GREEN" "$RESET" "$*"; }
warn() { printf '  %s!%s %s\n' "$YELLOW" "$RESET" "$*"; }
fail() { printf '%serro:%s %s\n' "$RED" "$RESET" "$*" >&2; exit 1; }

opencode_ver() {
  command -v opencode >/dev/null 2>&1 || return 1
  local raw
  raw="$(opencode --version 2>/dev/null | head -n 1 || true)"
  raw="${raw#opencode }"
  raw="${raw#v}"
  printf '%s\n' "$raw"
}

ensure_termux() {
  [ -d "$PREFIX" ] || fail "execute dentro do Termux."
  local arch
  arch="$(uname -m)"
  case "$arch" in
    aarch64|arm64) ok "Termux $arch" ;;
    *) fail "arquitetura $arch não suportada (requer ARM64)." ;;
  esac
}

ensure_deps() {
  [ "${OPENZAZ_SKIP_DEPS:-0}" = "1" ] && { warn "deps: pulado"; return 0; }
  local missing=()
  command -v python3 >/dev/null 2>&1 || missing+=(python)
  command -v curl >/dev/null 2>&1 || missing+=(curl)
  command -v dpkg >/dev/null 2>&1 || missing+=(dpkg)
  command -v tar >/dev/null 2>&1 || missing+=(tar)
  if [ "${#missing[@]}" -gt 0 ]; then
    command -v pkg >/dev/null 2>&1 || fail "pkg não encontrado."
    printf '  instalando %s...\n' "${missing[*]}"
    pkg install -y "${missing[@]}" ca-certificates || fail "pkg install falhou."
    hash -r
  fi
  ok "Python $(python3 -c 'import sys; print("%d.%d.%d" % sys.version_info[:3])')"
}

ensure_opencode() {
  [ "${OPENZAZ_SKIP_OPENCODE:-0}" = "1" ] && { warn "OpenCode: pulado"; return 0; }
  local cur
  cur="$(opencode_ver || true)"
  if [ -n "$cur" ] && [ "${OPENZAZ_FORCE_OPENCODE:-0}" != "1" ]; then
    ok "OpenCode $cur já instalado"
    return 0
  fi

  mkdir -p "$CACHE"
  local deb="$CACHE/opencode_${OPENCODE_VERSION}_aarch64.deb"
  if [ ! -f "$deb" ] || [ "$(sha256sum "$deb" | awk '{print $1}')" != "$OPENCODE_SHA" ]; then
    printf '  baixando OpenCode %s...\n' "$OPENCODE_VERSION"
    curl -fL --retry 3 --progress-bar -o "$deb.part" "$OPENCODE_URL" ||
      fail "falha ao baixar OpenCode."
    mv "$deb.part" "$deb"
  fi

  local got
  got="$(sha256sum "$deb" | awk '{print $1}')"
  [ "$got" = "$OPENCODE_SHA" ] || fail "SHA256 do OpenCode inválido."

  printf '  instalando OpenCode %s...\n' "$OPENCODE_VERSION"
  DEBIAN_FRONTEND=noninteractive dpkg -i "$deb" || fail "dpkg falhou."
  hash -r
  ok "OpenCode $(opencode_ver || echo "$OPENCODE_VERSION")"
}

install_cmd() {
  chmod +x "$ROOT/start.sh" "$ROOT/install.sh"
  cat >"$TARGET" <<EOF
#!/data/data/com.termux/files/usr/bin/bash
exec "$ROOT/start.sh" "\$@"
EOF
  chmod 755 "$TARGET"
  ok "comando openzaz ($TARGET)"
}

case "${1:-install}" in
  --uninstall)
    rm -f "$TARGET"
    echo "openzaz removido."
    ;;
  --check)
    printf '%sOpenZaz [by Zaz]%s\n' "$BOLD" "$RESET"
    [ -x "$ROOT/start.sh" ] && ok "start.sh" || warn "start.sh sem permissão"
    [ -x "$TARGET" ] && ok "openzaz ($TARGET)" || warn "openzaz não instalado (rode: bash install.sh)"
    command -v python3 >/dev/null 2>&1 && ok "python3" || warn "python3 ausente"
    cur="$(opencode_ver || true)"
    [ -n "$cur" ] && ok "opencode $cur" || warn "opencode ausente"
    command -v infinite-termux >/dev/null 2>&1 && ok "infinite-termux" || warn "infinite-termux (opcional)"
    command -v infinite-tunnel >/dev/null 2>&1 && ok "infinite-tunnel" || warn "infinite-tunnel (opcional)"
    ;;
  install|"")
    printf '%sOpenZaz [by Zaz]%s\n\n' "$BOLD" "$RESET"
    printf '%s[1/4]%s Ambiente\n' "$BOLD" "$RESET"
    ensure_termux
    printf '%s[2/4]%s Dependências\n' "$BOLD" "$RESET"
    ensure_deps
    printf '%s[3/4]%s OpenCode\n' "$BOLD" "$RESET"
    ensure_opencode
    printf '%s[4/4]%s Launcher\n' "$BOLD" "$RESET"
    install_cmd
    printf '\n%sPronto.%s Rode agora:\n  openzaz\n' "$GREEN" "$RESET"
    ;;
  *)
    echo "uso: bash install.sh [--check | --uninstall]" >&2
    exit 1
    ;;
esac
