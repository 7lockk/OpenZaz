# openzaz/openzaz/server.py
# Python 3.11+ / server.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import mimetypes
import signal
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from . import APP_NAME, AUTHOR, DEFAULT_HOST, DEFAULT_PORT, VERSION
from . import agents as agents_mod
from . import backups as backups_mod
from . import usage as usage_mod
from .adb_bridge import AdbBridge
from .android_re import AndroidREModule
from .appsec_audit import AppSecAuditModule
from .gateway import ComplexGateway
from .infinite_bridge import InfiniteBridge
from .limit_guard import LimitGuard
from .local_skills import LocalSkillsManager
from .marketplace import Marketplace
from .opencode_client import OpenCodeClient
from .proxy_pool import ProxyPool
from .tor_bridge import TorBridge
from .paths import (
    APP_LOG,
    GATEWAY_LOG,
    INFINITE_DATA_DIR,
    OPENCODE_WEB_LOG,
    UI_DIR,
    ensure_app_dirs,
    load_settings,
    recent_events,
    record_event,
    save_settings,
    tail_file,
)

mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


class AppController:
    def __init__(self) -> None:
        ensure_app_dirs()
        self.proxies = ProxyPool()
        self.tor = TorBridge()
        self.bridge = InfiniteBridge(proxy_pool=self.proxies, tor_bridge=self.tor)
        self.chat = OpenCodeClient(bridge=self.bridge)
        self.adb = AdbBridge()
        self.android_re = AndroidREModule()
        self.appsec = AppSecAuditModule()
        self.local_skills = LocalSkillsManager()
        self.market = Marketplace()
        self.gateway = ComplexGateway(self.bridge)
        self.guard = LimitGuard(self.bridge, self.chat)
        self.guard.start()
        self.started_at = time.time()

    def state(self) -> dict[str, Any]:
        adb_st = self.adb.status()
        return {
            "ok": True,
            "app": {"name": APP_NAME, "author": AUTHOR, "version": VERSION, "uptime_s": int(time.time() - self.started_at)},
            "settings": load_settings(),
            "infinite": self.bridge.snapshot(),
            "chat": self.chat.status_quick(),
            "adb": adb_st,
            "android_re": self.android_re.status(adb_connected=bool(adb_st.get("connected"))),
            "appsec": self.appsec.status(),
            "proxies": self.proxies.status(),
            "tor": self.tor.status(),
            "gateway": self.gateway.status(),
            "guard": self.guard.status(),
            "agents": agents_mod.status(),
            "events": recent_events(25),
        }

    def logs(self, kind: str) -> dict[str, Any]:
        mapping = {
            "route": INFINITE_DATA_DIR / "route.log",
            "tunnel": INFINITE_DATA_DIR / "tunnel.log",
            "gateway": GATEWAY_LOG,
            "opencode": OPENCODE_WEB_LOG,
            "app": APP_LOG,
        }
        path = mapping.get((kind or "route").lower(), INFINITE_DATA_DIR / "route.log")
        return {"ok": True, "kind": kind, "path": str(path), "text": tail_file(path, max_lines=140) or "(vazio)"}

    def shutdown(self) -> None:
        try:
            self.guard.stop()
        except Exception:
            pass
        try:
            self.gateway.stop()
        except Exception:
            pass
        try:
            self.tor.stop()
        except Exception:
            pass
        try:
            self.bridge.shutdown()
        except Exception:
            pass


def create_server(host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> tuple[ThreadingHTTPServer, AppController]:
    ctrl = AppController()
    ui_root = UI_DIR.resolve()

    class _Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt: str, *args: Any) -> None:
            return

        def _send_bytes(self, code: int, data: bytes, ctype: str, cache: str = "no-store") -> None:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", cache)
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            self.wfile.write(data)

        def _send_json(self, obj: Any, code: int = 200) -> None:
            self._send_bytes(code, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

        def _read_json(self, max_bytes: int = 2 * 1024 * 1024) -> dict[str, Any]:
            n = min(int(self.headers.get("Content-Length") or "0"), max_bytes)
            if n <= 0:
                return {}
            try:
                data = json.loads(self.rfile.read(n).decode("utf-8"))
                return data if isinstance(data, dict) else {}
            except ValueError:
                return {}

        def _stream_chat_events(self) -> None:
            pair = ctrl.chat.open_sse()
            if pair is None:
                self._send_json({"ok": False, "error": "OpenCode offline."}, code=503)
                return
            hc, upstream = pair
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache, no-store")
            self.send_header("Connection", "keep-alive")
            self.send_header("X-Accel-Buffering", "no")
            self.end_headers()
            try:
                self.wfile.write(b": connected\n\n")
                self.wfile.flush()
                while True:
                    line = upstream.readline()
                    if not line:
                        break
                    ctrl.guard.notify_sse_line(line)
                    self.wfile.write(line)
                    if line in (b"\n", b"\r\n"):
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                try:
                    upstream.close()
                except Exception:
                    pass
                try:
                    hc.close()
                except Exception:
                    pass

        def _serve_static(self, rel_path: str) -> None:
            clean = urllib.parse.unquote(rel_path).lstrip("/") or "index.html"
            target = (ui_root / clean).resolve()
            if not str(target).startswith(str(ui_root)) or not target.is_file():
                self._send_bytes(404, b"Not found", "text/plain; charset=utf-8")
                return
            ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
            if ctype.startswith(("text/", "application/javascript", "application/json")):
                ctype = f"{ctype}; charset=utf-8"
            cache = "public, max-age=3600" if "/assets/" in f"/{clean}" else "no-cache"
            self._send_bytes(200, target.read_bytes(), ctype, cache=cache)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)
            q1 = lambda k, d="": (qs.get(k, [d])[0] or d)

            if not path.startswith("/api/"):
                self._serve_static(path)
                return

            try:
                if path == "/api/state":
                    self._send_json(ctrl.state())
                elif path == "/api/usage":
                    self._send_json(usage_mod.get_usage(force=q1("force") == "1"))
                elif path == "/api/lanes":
                    prof, rs = ctrl.bridge.profile(), ctrl.bridge.route_state()
                    st_map = ctrl.bridge.lane_status_map()["results"]
                    spent = set(rs["spent"])
                    rows = [{"index": i, "address": l, "current": l == rs["current_lane"], "spent": l in spent, "ms": int(st_map.get(l, {}).get("ms") or 0), "ok": st_map.get(l, {}).get("ok")} for i, l in enumerate(prof["lanes"])]
                    self._send_json({"ok": True, "prefix": prof["prefix"], "total": len(rows), "spent": len(spent), "lanes": rows})
                elif path == "/api/lanes/test":
                    self._send_json({"ok": True, "job": ctrl.bridge.lane_test_status()})
                elif path == "/api/doctor":
                    self._send_json(ctrl.bridge.doctor())
                elif path == "/api/models":
                    self._send_json(ctrl.bridge.list_opencode_models())
                elif path == "/api/logs":
                    self._send_json(ctrl.logs(q1("kind", "route")))
                elif path == "/api/market/catalog":
                    self._send_json(ctrl.market.catalog(kind=q1("kind", "all"), query=q1("q", ""), installed_only=q1("installed") == "1", offset=int(q1("offset", "0") or 0), limit=int(q1("limit", "60") or 60)))
                elif path == "/api/market/detail":
                    self._send_json(ctrl.market.detail(q1("id", "")))
                elif path == "/api/market/job":
                    self._send_json({"ok": True, "job": ctrl.market.job_status()})
                elif path == "/api/agents/list":
                    self._send_json(agents_mod.list_presets())
                elif path == "/api/agents/detail":
                    self._send_json(agents_mod.get_preset(q1("slug", "")))
                elif path == "/api/agents/current":
                    self._send_json(agents_mod.read_current_agent(q1("which", "infinite")))
                elif path == "/api/backups":
                    self._send_json(backups_mod.list_backups())
                elif path == "/api/gateway/status":
                    self._send_json({"ok": True, "gateway": ctrl.gateway.status()})
                elif path == "/api/guard/status":
                    self._send_json({"ok": True, "guard": ctrl.guard.status()})
                elif path == "/api/proxies":
                    self._send_json(ctrl.proxies.status())
                elif path == "/api/tor/status":
                    self._send_json(ctrl.tor.status())
                elif path == "/api/adb/status":
                    self._send_json(ctrl.adb.status())
                elif path == "/api/re/status":
                    adb_st = ctrl.adb.status()
                    self._send_json(ctrl.android_re.status(adb_connected=bool(adb_st.get("connected"))))
                elif path == "/api/re/tools":
                    self._send_json(ctrl.android_re.detect_tools(force=q1("force") == "1"))
                elif path == "/api/appsec/status":
                    self._send_json(ctrl.appsec.status())
                elif path == "/api/skills/local":
                    self._send_json(ctrl.local_skills.list_skills())
                elif path == "/api/chat/bootstrap":
                    self._send_json(ctrl.chat.bootstrap(profile=q1("profile") or None))
                elif path == "/api/chat/sessions":
                    self._send_json(ctrl.chat.list_sessions())
                elif path == "/api/chat/messages":
                    self._send_json(ctrl.chat.get_messages(q1("session_id", "")))
                elif path == "/api/chat/events":
                    self._stream_chat_events()
                elif path.startswith("/api/chat/media/"):
                    h = urllib.parse.unquote(path[len("/api/chat/media/"):])
                    code, data, ctype = ctrl.chat.fetch_media(h)
                    self._send_bytes(code, data, ctype, cache="public, max-age=3600")
                else:
                    self._send_json({"ok": False, "error": "Rota não encontrada."}, code=404)
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, code=500)

        def do_POST(self) -> None:
            path = urllib.parse.urlparse(self.path).path
            limit = 22 * 1024 * 1024 if path == "/api/chat/send" else 2 * 1024 * 1024
            body = self._read_json(max_bytes=limit)
            try:
                if path == "/api/settings":
                    saved = save_settings(body)
                    if any(k in body for k in ("egress_mode", "custom_proxy_addr", "custom_proxy_type")):
                        ctrl.chat.sync_proxy()
                    self._send_json({"ok": True, "settings": saved})
                elif path == "/api/tunnel/start":
                    res = ctrl.bridge.start_tunnel(lane=body.get("lane"))
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/tunnel/stop":
                    res = ctrl.bridge.stop_tunnel()
                    ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/tunnel/hop":
                    idx = body.get("index")
                    lane_idx = int(idx) if idx is not None and str(idx) != "" else None
                    prev_proxy = ctrl.bridge.active_proxy_url() or ""
                    res = ctrl.bridge.hop_lane(
                        lane_index=lane_idx,
                        mark_previous_spent=bool(body.get("mark_spent", True)),
                        verify=bool(body.get("verify", True)),
                    )
                    if res.get("ok") and (ctrl.bridge.active_proxy_url() or "") != prev_proxy:
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/tunnel/probe":
                    self._send_json(ctrl.bridge.probe_exit_ip())
                elif path == "/api/tunnel/reset-spent":
                    self._send_json(ctrl.bridge.reset_spent_lanes())
                elif path == "/api/lanes/test":
                    self._send_json(ctrl.bridge.start_lane_test(limit=int(body.get("limit") or 5)))
                elif path == "/api/opencode/start":
                    self._send_json(ctrl.bridge.start_opencode_web(port=body.get("port"), profile=body.get("profile")))
                elif path == "/api/opencode/pair":
                    self._send_json(ctrl.bridge.pair_opencode(profile=body.get("profile")))
                elif path == "/api/opencode/install":
                    self._send_json(ctrl.bridge.install_opencode())
                elif path == "/api/opencode/stop":
                    self._send_json(ctrl.bridge.stop_opencode_web())
                elif path == "/api/wakelock":
                    self._send_json(ctrl.bridge.set_wakelock(bool(body.get("enabled"))))
                elif path == "/api/open-url":
                    self._send_json(ctrl.bridge.open_url(str(body.get("url") or "")))
                elif path == "/api/gateway/start":
                    self._send_json(ctrl.gateway.start(port=body.get("port")))
                elif path == "/api/gateway/stop":
                    self._send_json(ctrl.gateway.stop())
                elif path == "/api/gateway/test":
                    self._send_json(ctrl.gateway.test_upstream())
                elif path == "/api/guard/reset":
                    self._send_json(ctrl.guard.reset_breather())
                elif path == "/api/market/install":
                    self._send_json(ctrl.market.start_install(body.get("ids") or []))
                elif path == "/api/market/cancel":
                    self._send_json(ctrl.market.cancel_install())
                elif path == "/api/market/uninstall":
                    self._send_json(ctrl.market.uninstall_skill(str(body.get("id") or "")))
                elif path == "/api/market/mcp/save":
                    self._send_json(ctrl.market.save_mcp(str(body.get("id") or ""), body.get("command") or [], body.get("environment") or {}, bool(body.get("enabled", True))))
                elif path == "/api/market/mcp/test":
                    self._send_json(ctrl.market.test_mcp(str(body.get("id") or "")))
                elif path == "/api/agents/apply":
                    self._send_json(agents_mod.apply_preset(slug=str(body.get("slug") or ""), body=str(body.get("body") or ""), title=str(body.get("title") or ""), target=str(body.get("target") or "both"), project_path=str(body.get("project_path") or "")))
                elif path == "/api/agents/custom/save":
                    self._send_json(agents_mod.save_custom_preset(title=str(body.get("title") or ""), body=str(body.get("body") or ""), models=body.get("models")))
                elif path == "/api/agents/custom/delete":
                    self._send_json(agents_mod.delete_custom_preset(str(body.get("slug") or "")))
                elif path == "/api/backups/restore":
                    self._send_json(backups_mod.restore_backup(str(body.get("id") or "")))
                elif path == "/api/backups/prune":
                    self._send_json(backups_mod.prune_backups(int(body.get("keep") or 15)))
                elif path == "/api/proxies/harvest":
                    self._send_json(
                        ctrl.proxies.start_harvest(
                            region=str(body.get("region") or "all"),
                            target=int(body.get("target") or 15),
                            max_ms=int(body.get("max_ms") or 4000),
                            custom_text=str(body.get("custom_text") or ""),
                        )
                    )
                elif path == "/api/proxies/stop":
                    self._send_json(ctrl.proxies.stop_harvest())
                elif path == "/api/proxies/select":
                    res = ctrl.proxies.select(str(body.get("addr") or ""))
                    if res.get("ok"):
                        save_settings({"egress_mode": "pool"})
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/proxies/rotate":
                    res = ctrl.proxies.rotate(mark_fail=bool(body.get("mark_fail", False)))
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/proxies/clear":
                    self._send_json(ctrl.proxies.clear())
                elif path == "/api/tor/install":
                    self._send_json(ctrl.tor.install())
                elif path == "/api/tor/start":
                    res = ctrl.tor.start()
                    if res.get("ok"):
                        save_settings({"egress_mode": "tor"})
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/tor/stop":
                    res = ctrl.tor.stop()
                    ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/tor/newnym":
                    self._send_json(ctrl.tor.new_identity())
                elif path == "/api/chat/connect":
                    self._send_json(ctrl.chat.bootstrap(profile=body.get("profile")))
                elif path == "/api/chat/sessions/new":
                    self._send_json(
                        ctrl.chat.create_session(
                            title=body.get("title"),
                            model=body.get("model"),
                            agent=body.get("agent"),
                            directory=body.get("directory"),
                        )
                    )
                elif path == "/api/chat/sessions/delete":
                    self._send_json(ctrl.chat.delete_session(str(body.get("session_id") or "")))
                elif path == "/api/chat/model":
                    self._send_json(ctrl.chat.set_model(str(body.get("session_id") or ""), body.get("model") or {}))
                elif path == "/api/chat/agent":
                    self._send_json(ctrl.chat.set_agent(str(body.get("session_id") or ""), str(body.get("agent") or "")))
                elif path == "/api/chat/send":
                    self._send_json(
                        ctrl.chat.send_prompt(
                            session_id=str(body.get("session_id") or ""),
                            text=str(body.get("text") or ""),
                            images=body.get("images") or [],
                            model=body.get("model"),
                            agent=body.get("agent"),
                        )
                    )
                elif path == "/api/chat/abort":
                    self._send_json(ctrl.chat.interrupt(str(body.get("session_id") or "")))
                elif path == "/api/chat/permission":
                    self._send_json(
                        ctrl.chat.reply_permission(
                            session_id=str(body.get("session_id") or ""),
                            request_id=str(body.get("request_id") or ""),
                            decision=str(body.get("decision") or "once"),
                            message=body.get("message"),
                        )
                    )
                elif path == "/api/adb/toggle":
                    self._send_json(ctrl.adb.set_enabled(bool(body.get("enabled"))))
                elif path == "/api/adb/install":
                    self._send_json(ctrl.adb.install_adb())
                elif path == "/api/adb/pair":
                    self._send_json(ctrl.adb.pair(str(body.get("addr") or ""), str(body.get("code") or "")))
                elif path == "/api/adb/connect":
                    self._send_json(ctrl.adb.connect(str(body.get("addr") or "")))
                elif path == "/api/adb/disconnect":
                    self._send_json(ctrl.adb.disconnect(body.get("serial")))
                elif path == "/api/adb/action":
                    self._send_json(ctrl.adb.quick_action(str(body.get("action") or "")))
                elif path == "/api/re/install":
                    adb_st = ctrl.adb.status()
                    res = ctrl.android_re.install(adb_connected=bool(adb_st.get("connected")))
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/re/uninstall":
                    res = ctrl.android_re.uninstall()
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/appsec/install":
                    res = ctrl.appsec.install()
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/appsec/uninstall":
                    res = ctrl.appsec.uninstall()
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/skills/import":
                    res = ctrl.local_skills.import_skill(
                        source_path=str(body.get("source_path") or ""),
                        name=str(body.get("name") or ""),
                        content=str(body.get("content") or ""),
                    )
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/skills/toggle":
                    res = ctrl.local_skills.toggle_skill(
                        str(body.get("slug") or ""),
                        bool(body.get("enabled", True)),
                    )
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                elif path == "/api/skills/delete":
                    res = ctrl.local_skills.delete_skill(str(body.get("slug") or ""))
                    if res.get("ok"):
                        ctrl.chat.sync_proxy()
                    self._send_json(res)
                else:
                    self._send_json({"ok": False, "error": "Rota não encontrada."}, code=404)
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, code=500)

    class _Server(ThreadingHTTPServer):
        allow_reuse_address = True
        daemon_threads = True

    srv = _Server((host, port), _Handler)
    record_event("server", f"{APP_NAME} v{VERSION} em http://{host}:{port}", "ok")
    return srv, ctrl


def run_server(host: str = DEFAULT_HOST, port: int = DEFAULT_PORT, open_browser: bool = True) -> None:
    srv, ctrl = create_server(host=host, port=port)
    url = f"http://{'127.0.0.1' if host == '0.0.0.0' else host}:{port}"
    print("╔══════════════════════════════════════════╗", flush=True)
    print(f"║  {APP_NAME}  (v{VERSION})                      ║", flush=True)
    print("╚══════════════════════════════════════════╝", flush=True)
    print(f"  {url}", flush=True)

    if open_browser:
        threading.Timer(0.6, lambda: ctrl.bridge.open_url(url)).start()

    stop = threading.Event()

    def _on_sig(_s: int, _f: Any) -> None:
        if not stop.is_set():
            stop.set()
            threading.Thread(target=srv.shutdown, daemon=True).start()

    signal.signal(signal.SIGINT, _on_sig)
    signal.signal(signal.SIGTERM, _on_sig)
    try:
        srv.serve_forever()
    finally:
        ctrl.shutdown()
        srv.server_close()
        print(f"\n{APP_NAME} encerrado.", flush=True)
