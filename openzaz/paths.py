# openzaz/openzaz/paths.py
# Python 3.11+ / paths.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import os
import shutil
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

PKG_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PKG_DIR.parent
UI_DIR = PROJECT_ROOT / "ui"
ASSETS_DIR = PROJECT_ROOT / "assets"
MARKETPLACE_DIR = ASSETS_DIR / "marketplace"

HOME = Path.home()
PREFIX = Path(os.environ.get("PREFIX", "/data/data/com.termux/files/usr"))
TERMUX_BIN = PREFIX / "bin"

XDG_DATA_HOME = Path(os.environ.get("XDG_DATA_HOME") or (HOME / ".local" / "share"))
XDG_CONFIG_HOME = Path(os.environ.get("XDG_CONFIG_HOME") or (HOME / ".config"))

APP_DATA_DIR = XDG_DATA_HOME / "openzaz"
LOGS_DIR = APP_DATA_DIR / "logs"
BACKUPS_DIR = APP_DATA_DIR / "backups"
SETTINGS_FILE = APP_DATA_DIR / "settings.json"
EVENTS_FILE = APP_DATA_DIR / "events.jsonl"
GATEWAY_LOG = LOGS_DIR / "gateway.log"
APP_LOG = LOGS_DIR / "app.log"
OPENCODE_WEB_LOG = LOGS_DIR / "opencode-web.log"

OPENCODE_CONFIG_DIR = XDG_CONFIG_HOME / "opencode"
OPENCODE_DATA_DIR = XDG_DATA_HOME / "opencode"

INFINITE_DATA_DIR = Path(
    os.environ.get("LINGLING_DATA_DIR") or (XDG_DATA_HOME / "infinite-termux")
)
INFINITE_CONFIG_DIR = XDG_CONFIG_HOME / "infinite-termux"
INFINITE_UI_ROOT = INFINITE_DATA_DIR / "ui"
INFINITE_OPENCODE_CONFIG_DIR = INFINITE_UI_ROOT / "config" / "opencode"
INFINITE_OPENCODE_DATA_DIR = INFINITE_UI_ROOT / "data" / "opencode"

_SETTINGS_LOCK = threading.RLock()
_EVENTS_LOCK = threading.RLock()

DEFAULT_SETTINGS: dict[str, Any] = {
    "ui_theme": "amoled",
    "complexity": "simple",
    "evil_mode": False,
    "ultrat_color": "green",
    "ultrat_reduced": False,
    "ultrat_muted": False,
    "agent_target": "opencode",
    "egress_mode": "direct",
    "custom_proxy_type": "http",
    "custom_proxy_addr": "",
    "opencode_profile": "standard",
    "opencode_web_port": 4096,
    "gateway_port": 4199,
    "auto_hop_on_limit": True,
    "auto_resume_on_limit": True,
    "wakelock_enabled": False,
    "home_ascii_bg": "none",
    "home_ascii_glyphs": "ascii",
    "home_ascii_scale": "normal",
}


def ensure_app_dirs() -> None:
    for folder in (APP_DATA_DIR, LOGS_DIR, BACKUPS_DIR):
        folder.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(folder, 0o700)
        except OSError:
            pass


def atomic_write_bytes(path: Path, data: bytes, mode: int | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".oz-", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            os.fsync(fh.fileno())
        if mode is not None:
            try:
                os.chmod(tmp_path, mode)
            except OSError:
                pass
        os.replace(tmp_path, path)
    finally:
        tmp_path.unlink(missing_ok=True)


def atomic_write_text(path: Path, text: str, mode: int | None = None) -> None:
    atomic_write_bytes(path, text.encode("utf-8"), mode=mode)


def atomic_write_json(path: Path, obj: Any, mode: int | None = 0o600) -> None:
    atomic_write_text(path, json.dumps(obj, ensure_ascii=False, indent=2) + "\n", mode=mode)


def load_settings() -> dict[str, Any]:
    with _SETTINGS_LOCK:
        merged = dict(DEFAULT_SETTINGS)
        try:
            if SETTINGS_FILE.is_file():
                raw = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    merged.update(raw)
        except (OSError, ValueError):
            pass
        return merged


def save_settings(updates: dict[str, Any]) -> dict[str, Any]:
    with _SETTINGS_LOCK:
        ensure_app_dirs()
        cur = load_settings()
        for k, v in updates.items():
            if isinstance(k, str):
                cur[k] = v
        atomic_write_json(SETTINGS_FILE, cur, mode=0o600)
        return cur


def append_log(path: Path, message: str) -> None:
    ensure_app_dirs()
    line = f"{time.strftime('%Y-%m-%d %H:%M:%S')} {message}\n"
    try:
        if path.is_file() and path.stat().st_size > 512 * 1024:
            atomic_write_bytes(path, path.read_bytes()[-256 * 1024 :])
        with path.open("a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        pass


def tail_file(path: Path, max_lines: int = 120, max_bytes: int = 48_000) -> str:
    if not path.is_file():
        return ""
    try:
        size = path.stat().st_size
        with path.open("rb") as fh:
            if size > max_bytes:
                fh.seek(size - max_bytes)
            raw = fh.read()
        return "\n".join(raw.decode("utf-8", errors="replace").splitlines()[-max_lines:])
    except OSError:
        return ""


def record_event(kind: str, message: str, level: str = "info") -> None:
    ensure_app_dirs()
    entry = {
        "ts": int(time.time()),
        "clock": time.strftime("%H:%M:%S"),
        "kind": kind,
        "level": level,
        "message": message,
    }
    with _EVENTS_LOCK:
        try:
            if EVENTS_FILE.is_file() and EVENTS_FILE.stat().st_size > 256 * 1024:
                lines = EVENTS_FILE.read_text(encoding="utf-8", errors="replace").splitlines()[-200:]
                atomic_write_text(EVENTS_FILE, "\n".join(lines) + "\n")
            with EVENTS_FILE.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(entry, ensure_ascii=False) + "\n")
        except OSError:
            pass


def recent_events(limit: int = 30) -> list[dict[str, Any]]:
    if not EVENTS_FILE.is_file():
        return []
    out: list[dict[str, Any]] = []
    try:
        lines = EVENTS_FILE.read_text(encoding="utf-8", errors="replace").splitlines()
        for raw in reversed(lines[-limit * 2 :]):
            if not raw.strip():
                continue
            try:
                item = json.loads(raw)
                if isinstance(item, dict):
                    out.append(item)
                    if len(out) >= limit:
                        break
            except ValueError:
                continue
    except OSError:
        pass
    return out


def which_bin(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    candidate = TERMUX_BIN / name
    if candidate.is_file() and os.access(candidate, os.X_OK):
        return str(candidate)
    return None


def detect_termux_binaries() -> dict[str, str | None]:
    names = (
        "opencode",
        "infinite-termux",
        "infinite-tunnel",
        "termux-open-url",
        "termux-wake-lock",
        "termux-wake-unlock",
        "curl",
        "node",
        "npm",
        "python3",
    )
    return {n: which_bin(n) for n in names}


def opencode_db_paths() -> list[Path]:
    candidates = [
        INFINITE_OPENCODE_DATA_DIR / "opencode-stable.db",
        INFINITE_OPENCODE_DATA_DIR / "opencode.db",
        OPENCODE_DATA_DIR / "opencode-stable.db",
        OPENCODE_DATA_DIR / "opencode.db",
    ]
    found: list[Path] = []
    seen: set[str] = set()
    for p in candidates:
        try:
            if p.is_file():
                key = str(p.resolve())
                if key not in seen:
                    seen.add(key)
                    found.append(p)
        except OSError:
            continue
    return found


def quick_scan_paths() -> list[dict[str, str]]:
    candidates = [
        ("Downloads", HOME / "downloads"),
        ("Projects", HOME / "projects"),
        ("Work", HOME / "work"),
        ("Android Downloads", HOME / "storage" / "downloads"),
        ("SDCard Download", Path("/sdcard/Download")),
        ("OpenCode Skills", OPENCODE_CONFIG_DIR / "skills"),
        ("Infinite Skills", INFINITE_OPENCODE_CONFIG_DIR / "skills"),
    ]
    out: list[dict[str, str]] = []
    for label, p in candidates:
        try:
            if p.exists():
                out.append({"label": label, "path": str(p)})
        except OSError:
            continue
    return out
