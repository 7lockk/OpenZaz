# openzaz/openzaz/limit_guard.py
# Python 3.11+ / limit_guard.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from .paths import (
    APP_DATA_DIR,
    HOME,
    INFINITE_OPENCODE_DATA_DIR,
    OPENCODE_DATA_DIR,
    atomic_write_json,
    load_settings,
    opencode_db_paths,
    record_event,
)

GUARD_STATE_FILE = APP_DATA_DIR / "guard_state.json"

# Combined free-tier wall markers (OpenCode v2.4.5 + Switchback v5.0)
WALL_MARKERS: tuple[str, ...] = (
    "freeusagelimiterror",
    "free usage limit",
    "free-limit",
    "provider.free-limit",
    "usage limit reached",
    "exceeded your current quota",
    "credits exhausted",
    "resource_exhausted",
)

# Loop-protection parameters (aligned with Switchback v5.0)
POLL_SECONDS = 2.0
HOP_COOLDOWN_SECONDS = 20.0
REWALL_SECONDS = 180.0
MAX_CONSECUTIVE_WALL_HOPS = 2
BREATHER_SECONDS = 20 * 60.0
RESUME_DELAY_SECONDS = 1.8

LOCKOUT_KEYS: tuple[str, ...] = (
    "free-limit",
    "go-upsell",
    "free_usage_limit",
    "usage_limit",
    "quota_exceeded",
)


def extract_error_text(error: Any) -> str:
    """Flatten an OpenCode error object or string into searchable lowercase-friendly text."""
    if not error:
        return ""
    if isinstance(error, str):
        return error.strip()
    if not isinstance(error, dict):
        return str(error).strip()
    parts: list[str] = []
    for slot in (error, error.get("data") if isinstance(error.get("data"), dict) else None):
        if not isinstance(slot, dict):
            continue
        for key in ("type", "name", "code", "message", "error"):
            val = slot.get(key)
            if isinstance(val, str) and val.strip():
                parts.append(val.strip())
    if parts:
        return " | ".join(dict.fromkeys(parts))
    try:
        return json.dumps(error, ensure_ascii=False)[:400]
    except Exception:
        return str(error)[:400]


def is_wall_text(text: str) -> bool:
    """Return True when text matches a known free-tier quota wall."""
    low = (text or "").lower()
    if not low:
        return False
    if any(m in low for m in WALL_MARKERS):
        return True
    return "free" in low and any(w in low for w in ("limit", "exceed", "usage", "quota"))


def is_wall_http(status: int, body_prefix: bytes | str) -> bool:
    """Return True when an upstream HTTP status + body prefix indicates a quota wall."""
    if status not in (403, 429):
        return False
    text = body_prefix.decode("utf-8", "replace") if isinstance(body_prefix, (bytes, bytearray)) else str(body_prefix or "")
    if is_wall_text(text):
        return True
    return status == 429


def clear_client_lockouts() -> int:
    """Remove stale client-side rate-limit lockout keys from drafts.sqlite if present."""
    candidates = [
        OPENCODE_DATA_DIR / "drafts.sqlite",
        INFINITE_OPENCODE_DATA_DIR / "drafts.sqlite",
        HOME / ".config" / "opencode" / "drafts.sqlite",
    ]
    deleted = 0
    placeholders = ",".join("?" for _ in LOCKOUT_KEYS)
    for db in candidates:
        if not db.is_file():
            continue
        con: sqlite3.Connection | None = None
        try:
            con = sqlite3.connect(str(db), timeout=2.0)
            tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            if "kv" in tables:
                cur = con.execute(f"DELETE FROM kv WHERE key IN ({placeholders})", LOCKOUT_KEYS)
                deleted += max(0, cur.rowcount)
                con.commit()
        except (sqlite3.Error, OSError):
            pass
        finally:
            if con is not None:
                try:
                    con.close()
                except Exception:
                    pass
    return deleted


class LimitGuard:
    """Watches OpenCode SQLite DBs + SSE errors for quota walls, rotates egress, and resumes safely."""

    def __init__(self, bridge: Any, chat: Any) -> None:
        self._bridge = bridge
        self._chat = chat
        self._lock = threading.RLock()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._cursors: dict[str, tuple[int, int]] = {}
        self._seen_msgs: set[str] = set()
        self._resumed_msgs: set[str] = set()

        # Runtime & loop-protection state
        self._walls_detected: int = 0
        self._auto_hops: int = 0
        self._auto_resumes: int = 0
        self._consecutive_rewalls: int = 0
        self._last_hop_ts: float = 0.0
        self._breather_until: float = 0.0
        self._last_wall: str = ""
        self._last_wall_ts: float = 0.0
        self._last_action: str = "aguardando"
        self._load_state()

    def _load_state(self) -> None:
        try:
            if GUARD_STATE_FILE.is_file():
                raw = json.loads(GUARD_STATE_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    self._walls_detected = int(raw.get("walls_detected") or 0)
                    self._auto_hops = int(raw.get("auto_hops") or 0)
                    self._auto_resumes = int(raw.get("auto_resumes") or 0)
                    self._breather_until = float(raw.get("breather_until") or 0.0)
                    self._last_wall = str(raw.get("last_wall") or "")
                    self._last_wall_ts = float(raw.get("last_wall_ts") or 0.0)
                    self._last_action = str(raw.get("last_action") or "aguardando")
        except (OSError, ValueError):
            pass

    def _save_state(self) -> None:
        with self._lock:
            payload = {
                "walls_detected": self._walls_detected,
                "auto_hops": self._auto_hops,
                "auto_resumes": self._auto_resumes,
                "consecutive_rewalls": self._consecutive_rewalls,
                "breather_until": round(self._breather_until, 1),
                "last_wall": self._last_wall,
                "last_wall_ts": round(self._last_wall_ts, 1),
                "last_action": self._last_action,
            }
        try:
            atomic_write_json(GUARD_STATE_FILE, payload, mode=0o600)
        except OSError:
            pass

    def start(self) -> None:
        with self._lock:
            if self._thread is not None and self._thread.is_alive():
                return
            self._stop.clear()
            self._seed_cursors()
            self._thread = threading.Thread(target=self._loop, name="openzaz-limit-guard", daemon=True)
            self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        t = self._thread
        if t is not None and t.is_alive():
            t.join(timeout=3.0)

    def reset_breather(self) -> dict[str, Any]:
        with self._lock:
            self._breather_until = 0.0
            self._consecutive_rewalls = 0
            self._last_action = "pausa limpa manualmente"
        self._save_state()
        record_event("guard", "Proteção anti-loop resetada.", "info")
        return {"ok": True, "guard": self.status()}

    def _seed_cursors(self) -> None:
        for db in opencode_db_paths():
            key = str(db)
            con: sqlite3.Connection | None = None
            try:
                con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=1.0)
                tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
                if "session_message" not in tables:
                    continue
                row = con.execute("SELECT COALESCE(MAX(rowid), 0), COALESCE(MAX(time_updated), 0) FROM session_message").fetchone()
                if row:
                    self._cursors[key] = (int(row[0] or 0), int(row[1] or 0))
            except (sqlite3.Error, OSError):
                continue
            finally:
                if con is not None:
                    try:
                        con.close()
                    except Exception:
                        pass

    def _loop(self) -> None:
        while not self._stop.is_set():
            try:
                self.poll_once()
            except Exception:
                pass
            self._stop.wait(POLL_SECONDS)

    def poll_once(self) -> None:
        for db in opencode_db_paths():
            self._poll_db(db)

    def _poll_db(self, db: Path) -> None:
        key = str(db)
        con: sqlite3.Connection | None = None
        try:
            con = sqlite3.connect(f"file:{db.as_posix()}?mode=ro", uri=True, timeout=1.0)
            tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
            if "session_message" not in tables:
                return
            if key not in self._cursors:
                row = con.execute("SELECT COALESCE(MAX(rowid), 0), COALESCE(MAX(time_updated), 0) FROM session_message").fetchone()
                self._cursors[key] = (int(row[0] or 0), int(row[1] or 0)) if row else (0, 0)
                return

            since_row, since_upd = self._cursors[key]
            rows = con.execute(
                "SELECT rowid, id, session_id, time_updated, data "
                "FROM session_message WHERE type = 'assistant' "
                "AND (rowid > ? OR time_updated > ?) ORDER BY rowid ASC LIMIT 40",
                (since_row, since_upd),
            ).fetchall()
            if not rows:
                return

            max_row, max_upd = since_row, since_upd
            for rid, mid, sid, t_upd, raw in rows:
                max_row = max(max_row, int(rid or 0))
                max_upd = max(max_upd, int(t_upd or 0))
                self._inspect_row(str(mid or ""), str(sid or ""), str(raw or ""))
            self._cursors[key] = (max_row, max_upd)
        except (sqlite3.Error, OSError):
            return
        finally:
            if con is not None:
                try:
                    con.close()
                except Exception:
                    pass

    def _inspect_row(self, msg_id: str, session_id: str, raw: str) -> None:
        if not raw:
            return
        try:
            data = json.loads(raw)
        except ValueError:
            return
        if not isinstance(data, dict):
            return

        # A clean completed assistant message resets loop-protection counter.
        if data.get("finish") and data.get("finish") != "error":
            with self._lock:
                if self._consecutive_rewalls > 0:
                    self._consecutive_rewalls = 0
                    self._breather_until = 0.0
                    self._last_action = "tráfego normalizado"
                    self._save_state()
            return

        err_text = ""
        if data.get("error"):
            err_text = extract_error_text(data.get("error"))
        elif isinstance(data.get("retry"), dict) and data["retry"].get("error"):
            err_text = extract_error_text(data["retry"]["error"])
        elif data.get("finish") == "error":
            err_text = raw[:500]

        if err_text and is_wall_text(err_text):
            self.handle_wall(session_id=session_id, message_id=msg_id, reason=err_text, source="db")

    def notify_sse_line(self, raw_line: bytes) -> None:
        """Inspect a raw SSE line from OpenCode /api/event for immediate wall detection."""
        if not raw_line or not raw_line.startswith(b"data:"):
            return
        low = raw_line.lower()
        if b"failed" not in low and b"error" not in low and b"limit" not in low:
            return
        try:
            payload = json.loads(raw_line[5:].decode("utf-8", "replace").strip())
        except ValueError:
            return
        if not isinstance(payload, dict):
            return
        ev_type = str(payload.get("type") or "")
        if ev_type not in ("session.execution.failed", "session.step.failed", "session.error"):
            return
        props = payload.get("properties") or payload.get("data") or payload
        if not isinstance(props, dict):
            return
        err_text = extract_error_text(props.get("error") or props.get("message"))
        if not is_wall_text(err_text):
            return
        sid = str(props.get("sessionID") or props.get("sessionId") or payload.get("sessionID") or "")
        mid = str(props.get("assistantMessageID") or props.get("messageID") or "")
        threading.Thread(
            target=self.handle_wall,
            kwargs={"session_id": sid, "message_id": mid, "reason": err_text, "source": "sse"},
            daemon=True,
        ).start()

    def handle_wall(self, *, session_id: str = "", message_id: str = "", reason: str = "", source: str = "db") -> dict[str, Any]:
        """Handle a detected quota wall: enforce anti-loop guard, rotate egress, sync proxy, and auto-resume."""
        now = time.time()
        with self._lock:
            if message_id:
                if message_id in self._seen_msgs:
                    return {"ok": True, "skipped": "duplicate"}
                self._seen_msgs.add(message_id)
                if len(self._seen_msgs) > 300:
                    self._seen_msgs = set(list(self._seen_msgs)[-150:])

            self._walls_detected += 1
            self._last_wall = reason[:180]
            self._last_wall_ts = now

            cfg = load_settings()
            if not bool(cfg.get("auto_hop_on_limit", True)):
                self._last_action = "limite detectado (auto-hop desligado)"
                self._save_state()
                return {"ok": False, "skipped": "disabled"}

            # Breather active: don't burn more lanes/proxies when the wall isn't following the IP.
            if self._breather_until > now:
                rem = int(self._breather_until - now)
                self._last_action = f"pausa anti-loop ({rem}s restantes)"
                self._save_state()
                return {"ok": False, "skipped": "breather", "wait_s": rem}

            # Short cooldown between hops so concurrent events don't trigger double hops.
            since_last = now - self._last_hop_ts
            if self._last_hop_ts and since_last < HOP_COOLDOWN_SECONDS:
                self._last_action = f"cooldown de troca ({int(HOP_COOLDOWN_SECONDS - since_last)}s)"
                self._save_state()
                return {"ok": False, "skipped": "cooldown"}

            # Re-wall detection: if a fresh IP hit the wall again within REWALL_SECONDS, count it.
            if self._last_hop_ts and since_last <= REWALL_SECONDS:
                self._consecutive_rewalls += 1
            else:
                self._consecutive_rewalls = 0

            if self._consecutive_rewalls >= MAX_CONSECUTIVE_WALL_HOPS:
                self._breather_until = now + BREATHER_SECONDS
                self._last_action = "limite persistiu após 2 trocas — pausa de 20min (sessão bloqueada ou cota global)"
                self._save_state()
                record_event("guard", self._last_action, "bad")
                return {"ok": False, "skipped": "rewall_limit"}

            self._last_hop_ts = now

        # Perform egress rotation outside the guard lock to avoid deadlocks.
        prev_proxy = self._bridge.active_proxy_url() or ""
        hop = self._bridge.hop_lane(mark_previous_spent=True, verify=False)
        if not hop.get("ok"):
            with self._lock:
                self._last_action = f"limite ({source}), mas sem rota livre: {hop.get('error', '')}"
            self._save_state()
            record_event("guard", self._last_action, "bad")
            return {"ok": False, "error": hop.get("error", "sem rota")}

        new_proxy = self._bridge.active_proxy_url() or ""
        with self._lock:
            self._auto_hops += 1
            self._last_action = f"auto-hop ({source}): {hop.get('message') or 'nova rota'}"

        record_event("guard", f"Limite detectado ({source}) → {hop.get('message') or 'rota trocada'}", "ok")

        # If the proxy URL itself changed (proxy pool mode), restart OpenCode so it picks up the new proxy.
        if new_proxy != prev_proxy and self._chat is not None:
            self._chat.sync_proxy(blocking=True)

        cleared = clear_client_lockouts()
        if cleared:
            record_event("guard", f"{cleared} trava(s) local(is) limpa(s).", "info")

        # Auto-resume the interrupted session if enabled and not already resumed for this message.
        resumed = False
        if session_id and bool(load_settings().get("auto_resume_on_limit", True)) and self._chat is not None:
            dedup_key = message_id or f"{session_id}:{int(now // 30)}"
            should_resume = False
            with self._lock:
                if dedup_key not in self._resumed_msgs:
                    self._resumed_msgs.add(dedup_key)
                    if len(self._resumed_msgs) > 200:
                        self._resumed_msgs = set(list(self._resumed_msgs)[-100:])
                    should_resume = True
            if should_resume:
                time.sleep(RESUME_DELAY_SECONDS)
                r = self._chat.send_prompt(session_id=session_id, text="continue")
                if r.get("ok"):
                    resumed = True
                    with self._lock:
                        self._auto_resumes += 1
                        self._last_action = f"rota trocada e sessão retomada ({session_id[:8]})"
                    record_event("guard", f"Sessão {session_id[:8]} retomada automaticamente.", "ok")

        self._save_state()
        return {"ok": True, "hop": hop, "resumed": resumed}

    def status(self) -> dict[str, Any]:
        now = time.time()
        with self._lock:
            breather_rem = max(0, int(self._breather_until - now)) if self._breather_until > now else 0
            return {
                "running": bool(self._thread is not None and self._thread.is_alive()),
                "enabled": bool(load_settings().get("auto_hop_on_limit", True)),
                "auto_resume": bool(load_settings().get("auto_resume_on_limit", True)),
                "walls_detected": self._walls_detected,
                "auto_hops": self._auto_hops,
                "auto_resumes": self._auto_resumes,
                "consecutive_rewalls": self._consecutive_rewalls,
                "breather_remaining_s": breather_rem,
                "last_wall": self._last_wall,
                "last_wall_ts": int(self._last_wall_ts),
                "last_action": self._last_action,
            }
