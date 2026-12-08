# openzaz/openzaz/gateway.py
# Python 3.11+ / gateway.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import http.client
import json
import ssl
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

from .infinite_bridge import InfiniteBridge
from .limit_guard import is_wall_http
from .paths import APP_DATA_DIR, GATEWAY_LOG, append_log, atomic_write_json, load_settings, record_event
from .proxy_pool import socks4a_tunnel_socket, socks5_tunnel_socket

STATE_FILE = APP_DATA_DIR / "gateway_cooldowns.json"
PRIMARY_BASES: tuple[str, ...] = (
    "https://opencode.ai/inference/openai/v1",
    "https://opencode.ai/zen/v1",
)
PRIMARY_AUTH = "Bearer public"
MAX_BODY = 16 * 1024 * 1024
WALL_SCAN_BYTES = 8192

DEFAULT_MODELS: tuple[str, ...] = (
    "deepseek-v4.1-flash-free",
    "big-pickle",
    "minimax-m2.5-free",
    "glm-4.5-air-free",
)

FALLBACK_BACKENDS: tuple[dict[str, str], ...] = (
    {"id": "pollinations", "url": "https://text.pollinations.ai/openai/chat/completions", "model": "openai"},
    {"id": "kilo", "url": "https://api.kilo.ai/api/openrouter/chat/completions", "model": "minimax/minimax-m2.5:free"},
    {"id": "apisfreellm", "url": "https://apifreellm.com/api/v1/chat/completions", "model": "default"},
)


class ComplexGateway:
    def __init__(self, bridge: InfiniteBridge) -> None:
        self._bridge = bridge
        self._lock = threading.RLock()
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None
        self._port: int = 4199
        self._started_at: float = 0.0
        self._cooldowns: dict[str, float] = {}
        self._stats: dict[str, Any] = {
            "requests": 0,
            "failovers": 0,
            "rotations": 0,
            "walls": 0,
            "errors": 0,
            "last_model": "",
            "last_status": 0,
        }
        self._load_cooldowns()

    def _load_cooldowns(self) -> None:
        now = time.time()
        try:
            if STATE_FILE.is_file():
                raw = json.loads(STATE_FILE.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    with self._lock:
                        self._cooldowns = {
                            str(k): float(v)
                            for k, v in raw.items()
                            if isinstance(v, (int, float)) and float(v) > now
                        }
        except (OSError, ValueError):
            pass

    def _save_cooldowns(self) -> None:
        now = time.time()
        with self._lock:
            active = {k: round(v, 1) for k, v in self._cooldowns.items() if v > now}
            self._cooldowns = active
        try:
            atomic_write_json(STATE_FILE, active, mode=0o600)
        except OSError:
            pass

    def _in_cooldown(self, key: str) -> bool:
        now = time.time()
        with self._lock:
            until = self._cooldowns.get(key, 0.0)
            if until <= now:
                self._cooldowns.pop(key, None)
                return False
            return True

    def _mark_cooldown(self, key: str, seconds: float = 120.0) -> None:
        with self._lock:
            self._cooldowns[key] = time.time() + max(10.0, seconds)
        self._save_cooldowns()

    def _open_conn(self, url: str, proxy_url: str | None, timeout: float = 90.0) -> tuple[http.client.HTTPConnection, str]:
        p = urllib.parse.urlparse(url)
        host = p.hostname or ""
        port = p.port or (443 if p.scheme == "https" else 80)
        path = p.path + (f"?{p.query}" if p.query else "")
        ctx = ssl.create_default_context()
        if proxy_url and proxy_url.startswith(("socks5://", "socks5h://", "socks4://", "socks4a://")):
            pp = urllib.parse.urlparse(proxy_url)
            phost = pp.hostname or "127.0.0.1"
            pport = pp.port or 1080
            raw = (
                socks4a_tunnel_socket(phost, pport, host, port, timeout=timeout)
                if proxy_url.startswith("socks4")
                else socks5_tunnel_socket(phost, pport, host, port, timeout=timeout)
            )
            if p.scheme == "https":
                conn: http.client.HTTPConnection = http.client.HTTPSConnection(host, port, timeout=timeout, context=ctx)
                conn.sock = ctx.wrap_socket(raw, server_hostname=host)
            else:
                conn = http.client.HTTPConnection(host, port, timeout=timeout)
                conn.sock = raw
            return conn, path
        if proxy_url and proxy_url.startswith(("http://", "https://")):
            pp = urllib.parse.urlparse(proxy_url)
            conn = http.client.HTTPSConnection(
                pp.hostname or "127.0.0.1",
                pp.port or 8080,
                timeout=timeout,
                context=ctx,
            )
            conn.set_tunnel(host, port)
            return conn, path
        if p.scheme == "https":
            return http.client.HTTPSConnection(host, port, timeout=timeout, context=ctx), path
        return http.client.HTTPConnection(host, port, timeout=timeout), path

    def _open_response(
        self,
        url: str,
        payload: dict[str, Any],
        auth: str | None,
        proxy_url: str | None,
        *,
        accept_stream: bool = False,
    ) -> tuple[http.client.HTTPConnection, http.client.HTTPResponse]:
        conn, path = self._open_conn(url, proxy_url, timeout=120.0)
        try:
            hdrs = {
                "Content-Type": "application/json",
                "Accept": "text/event-stream" if accept_stream else "application/json",
                "User-Agent": "OpenZaz/1.0",
            }
            if auth:
                hdrs["Authorization"] = auth
            conn.request("POST", path, body=json.dumps(payload, ensure_ascii=False).encode("utf-8"), headers=hdrs)
            resp = conn.getresponse()
            return conn, resp
        except Exception:
            try:
                conn.close()
            except Exception:
                pass
            raise

    def _forward(self, url: str, payload: dict[str, Any], auth: str | None, proxy_url: str | None) -> tuple[int, bytes]:
        conn, resp = self._open_response(url, payload, auth, proxy_url, accept_stream=False)
        try:
            return resp.status, resp.read(MAX_BODY)
        finally:
            try:
                resp.close()
            except Exception:
                pass
            try:
                conn.close()
            except Exception:
                pass

    def _try_hop(self) -> tuple[bool, str | None]:
        hop_res = self._bridge.hop_lane(mark_previous_spent=True, verify=False)
        if hop_res.get("ok"):
            with self._lock:
                self._stats["rotations"] += 1
            return True, self._bridge.active_proxy_url()
        return False, self._bridge.active_proxy_url()

    def _primary_urls(self, endpoint: str) -> list[str]:
        ep = endpoint if endpoint.startswith("/") else f"/{endpoint}"
        return [f"{base}{ep}" for base in PRIMARY_BASES]

    def handle_stream_request(self, endpoint: str, req_obj: dict[str, Any], handler: BaseHTTPRequestHandler) -> bool:
        """Handle a streaming SSE request with transparent 403/429 wall hop + same-model retry."""
        with self._lock:
            self._stats["requests"] += 1
        req_model = str(req_obj.get("model") or DEFAULT_MODELS[0]).removeprefix("opencode/")
        proxy_url = self._bridge.active_proxy_url()
        auto_hop = bool(load_settings().get("auto_hop_on_limit", True))
        hopped = False

        for url in self._primary_urls(endpoint):
            attempts = 2 if auto_hop else 1
            for _ in range(attempts):
                conn: http.client.HTTPConnection | None = None
                resp: http.client.HTTPResponse | None = None
                try:
                    body = {**req_obj, "model": req_model, "stream": True}
                    conn, resp = self._open_response(url, body, PRIMARY_AUTH, proxy_url, accept_stream=True)
                    with self._lock:
                        self._stats["last_model"], self._stats["last_status"] = req_model, resp.status

                    if 200 <= resp.status < 300:
                        ctype = resp.getheader("Content-Type") or "text/event-stream; charset=utf-8"
                        handler.send_response(resp.status)
                        handler.send_header("Content-Type", ctype)
                        handler.send_header("Cache-Control", "no-cache")
                        handler.send_header("Connection", "close")
                        handler.end_headers()
                        while True:
                            chunk = resp.read(4096)
                            if not chunk:
                                break
                            handler.wfile.write(chunk)
                            handler.wfile.flush()
                        append_log(GATEWAY_LOG, f"STREAM OK {resp.status} {req_model}")
                        return True

                    prefix = resp.read(WALL_SCAN_BYTES)
                    if is_wall_http(resp.status, prefix):
                        with self._lock:
                            self._stats["walls"] += 1
                        append_log(GATEWAY_LOG, f"WALL {resp.status} {req_model} (stream)")
                        if auto_hop and not hopped:
                            hopped = True
                            ok_hop, proxy_url = self._try_hop()
                            if ok_hop:
                                continue
                    break
                except Exception as exc:
                    append_log(GATEWAY_LOG, f"STREAM ERR {req_model}: {exc}")
                    break
                finally:
                    if resp is not None:
                        try:
                            resp.close()
                        except Exception:
                            pass
                    if conn is not None:
                        try:
                            conn.close()
                        except Exception:
                            pass
        return False

    def handle_chat(self, req_obj: dict[str, Any], endpoint: str = "/chat/completions") -> tuple[int, bytes]:
        with self._lock:
            self._stats["requests"] += 1
        req_model = str(req_obj.get("model") or DEFAULT_MODELS[0]).removeprefix("opencode/")
        candidates = [req_model, *[m for m in DEFAULT_MODELS if m != req_model]]
        proxy_url = self._bridge.active_proxy_url()
        auto_hop = bool(load_settings().get("auto_hop_on_limit", True))
        hopped = False
        urls = self._primary_urls(endpoint)

        for model in candidates:
            if self._in_cooldown(model):
                continue
            body = {**req_obj, "model": model, "stream": False}
            wall_seen = False

            for url in urls:
                attempts = 2 if (auto_hop and not hopped) else 1
                for _ in range(attempts):
                    try:
                        status, raw = self._forward(url, body, PRIMARY_AUTH, proxy_url)
                        with self._lock:
                            self._stats["last_model"], self._stats["last_status"] = model, status
                        if 200 <= status < 300:
                            append_log(GATEWAY_LOG, f"OK {status} {model}")
                            return status, raw

                        if is_wall_http(status, raw[:WALL_SCAN_BYTES]):
                            wall_seen = True
                            with self._lock:
                                self._stats["walls"] += 1
                            append_log(GATEWAY_LOG, f"WALL {status} {model}")
                            if auto_hop and not hopped:
                                hopped = True
                                ok_hop, proxy_url = self._try_hop()
                                if ok_hop:
                                    # Retry the SAME model on the fresh IP before putting it in cooldown.
                                    continue
                            break

                        if status in (502, 503, 504):
                            append_log(GATEWAY_LOG, f"HTTP {status} {model} ({url})")
                            break

                        # Non-wall 4xx (e.g. 400 bad request): pass straight back without burning cooldowns.
                        if 400 <= status < 500 and status != 404:
                            return status, raw
                        break
                    except Exception as exc:
                        append_log(GATEWAY_LOG, f"ERR {model}: {exc}")
                        break

                if wall_seen:
                    break

            self._mark_cooldown(model, 120.0 if wall_seen else 45.0)
            with self._lock:
                self._stats["failovers"] += 1

        if endpoint == "/chat/completions":
            for fb in FALLBACK_BACKENDS:
                key = "fb:" + fb["id"]
                if self._in_cooldown(key):
                    continue
                try:
                    status, raw = self._forward(
                        fb["url"],
                        {**req_obj, "model": fb["model"], "stream": False},
                        None,
                        proxy_url,
                    )
                    if 200 <= status < 300:
                        with self._lock:
                            self._stats["last_model"] = f"{fb['id']}/{fb['model']}"
                            self._stats["last_status"] = status
                            self._stats["failovers"] += 1
                        return status, raw
                    self._mark_cooldown(key, 90.0)
                except Exception:
                    self._mark_cooldown(key, 90.0)

        with self._lock:
            self._stats["errors"] += 1
            self._stats["last_status"] = 502
        return 502, b'{"error":{"message":"Todos os upstreams indisponiveis."}}'

    def start(self, port: int | None = None) -> dict[str, Any]:
        with self._lock:
            if self._server is not None:
                return {"ok": True, "running": True, "port": self._port, "url": f"http://127.0.0.1:{self._port}"}
            port = int(port or load_settings().get("gateway_port") or 4199)
            gw = self

            class _H(BaseHTTPRequestHandler):
                def log_message(self, fmt: str, *args: Any) -> None:
                    return

                def _send(self, code: int, body: bytes) -> None:
                    self.send_response(code)
                    self.send_header("Content-Type", "application/json")
                    self.send_header("Content-Length", str(len(body)))
                    self.end_headers()
                    self.wfile.write(body)

                def do_GET(self) -> None:
                    if self.path.startswith("/health"):
                        self._send(200, json.dumps(gw.status()).encode("utf-8"))
                    elif self.path.startswith("/v1/models"):
                        data = {
                            "object": "list",
                            "data": [{"id": m, "object": "model", "owned_by": "openzaz"} for m in DEFAULT_MODELS],
                        }
                        self._send(200, json.dumps(data).encode("utf-8"))
                    else:
                        self._send(404, b'{"error":"not_found"}')

                def do_POST(self) -> None:
                    if self.path.startswith("/v1/chat/completions"):
                        endpoint = "/chat/completions"
                    elif self.path.startswith("/v1/responses"):
                        endpoint = "/responses"
                    else:
                        self._send(404, b'{"error":"not_found"}')
                        return
                    try:
                        n = min(int(self.headers.get("Content-Length") or "0"), MAX_BODY)
                        obj = json.loads(self.rfile.read(n).decode("utf-8"))
                        if not isinstance(obj, dict):
                            raise ValueError("JSON inválido")
                    except Exception as exc:
                        self._send(400, json.dumps({"error": str(exc)}).encode("utf-8"))
                        return
                    if bool(obj.get("stream")):
                        if gw.handle_stream_request(endpoint, obj, self):
                            return
                    code, out = gw.handle_chat(obj, endpoint=endpoint)
                    self._send(code, out)

            try:
                srv = ThreadingHTTPServer(("127.0.0.1", port), _H)
            except OSError as exc:
                return {"ok": False, "error": f"Porta {port} ocupada: {exc}"}

            self._server, self._port, self._started_at = srv, port, time.time()
            self._thread = threading.Thread(target=srv.serve_forever, daemon=True)
            self._thread.start()
            record_event("gateway", f"Gateway ativo em 127.0.0.1:{port}", "ok")
            return {
                "ok": True,
                "running": True,
                "port": port,
                "url": f"http://127.0.0.1:{port}",
                "message": f"Gateway ativo em :{port}",
            }

    def stop(self) -> dict[str, Any]:
        with self._lock:
            srv = self._server
            self._server = None
            self._started_at = 0.0
        if srv is not None:
            try:
                srv.shutdown()
                srv.server_close()
            except Exception:
                pass
            record_event("gateway", "Gateway parado.", "info")
        return {"ok": True, "running": False, "message": "Gateway parado."}

    def test_upstream(self) -> dict[str, Any]:
        proxy_url = self._bridge.active_proxy_url()
        t0 = time.monotonic()
        last_err = ""
        for base in PRIMARY_BASES:
            url = f"{base}/models"
            try:
                conn, path = self._open_conn(url, proxy_url, timeout=10.0)
                try:
                    conn.request("GET", path, headers={"Authorization": PRIMARY_AUTH, "User-Agent": "OpenZaz/1.0"})
                    resp = conn.getresponse()
                    resp.read(512)
                    ms = int((time.monotonic() - t0) * 1000)
                    if 200 <= resp.status < 500:
                        return {
                            "ok": True,
                            "status": resp.status,
                            "ms": ms,
                            "endpoint": base,
                            "proxy": proxy_url or "direct",
                            "message": f"Inference HTTP {resp.status} ({ms}ms)",
                        }
                finally:
                    conn.close()
            except Exception as exc:
                last_err = str(exc)[:160]
        return {"ok": False, "error": last_err or "Falha ao conectar no upstream.", "proxy": proxy_url or "direct"}

    def status(self) -> dict[str, Any]:
        now = time.time()
        with self._lock:
            running = self._server is not None
            return {
                "running": running,
                "port": self._port,
                "url": f"http://127.0.0.1:{self._port}",
                "uptime_s": int(now - self._started_at) if running and self._started_at else 0,
                "proxy_url": self._bridge.active_proxy_url() or "direct",
                "cooldowns": {k: int(v - now) for k, v in self._cooldowns.items() if v > now},
                "stats": dict(self._stats),
            }
