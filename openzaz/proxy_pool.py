# openzaz/openzaz/proxy_pool.py
# Python 3.11+ / proxy_pool.py / Termux Android ARM64 / OpenZaz
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import ipaddress
import json
import re
import socket
import ssl
import struct
import threading
import time
import urllib.request
from typing import Any

from .paths import APP_DATA_DIR, atomic_write_json, ensure_app_dirs, record_event

POOL_FILE = APP_DATA_DIR / "proxy_pool.json"
USER_AGENT = "Mozilla/5.0 (Linux; Android 14) OpenZaz/1.0"
BURNT_COOLDOWN_SECONDS = 15 * 60

# (name, protocol, url, fmt)
GLOBAL_SOURCES: tuple[tuple[str, str, str, str], ...] = (
    ("Proxifly SOCKS5", "socks5", "https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/protocols/socks5/data.txt", "text"),
    ("ProxyScrape SOCKS5", "socks5", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=socks5&timeout=10000&country=all", "text"),
    ("ProxyScrape HTTP", "http", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=http&timeout=10000&country=all&ssl=yes&anonymity=all", "text"),
    ("Proxifly HTTP", "http", "https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/protocols/http/data.txt", "text"),
    ("TheSpeedX SOCKS5", "socks5", "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/socks5.txt", "text"),
    ("Monosans SOCKS5", "socks5", "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/socks5.txt", "text"),
    ("TheSpeedX HTTP", "http", "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt", "text"),
    ("Monosans HTTP", "http", "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt", "text"),
    ("Vakhov SOCKS5", "socks5", "https://raw.githubusercontent.com/vakhov/fresh-proxy-list/master/socks5.txt", "text"),
    ("Vakhov HTTP", "http", "https://raw.githubusercontent.com/vakhov/fresh-proxy-list/master/http.txt", "text"),
    ("Hookzof SOCKS5", "socks5", "https://raw.githubusercontent.com/hookzof/socks5_list/master/proxy.txt", "text"),
    ("ProxyScrape SOCKS4", "socks4", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=socks4&timeout=10000&country=all", "text"),
    ("Komutan HTTP", "http", "https://raw.githubusercontent.com/komutan234/Proxy-List-Free/main/proxies/http.txt", "text"),
)

BR_SOURCES: tuple[tuple[str, str, str, str], ...] = (
    ("Proxifly BR", "http", "https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/countries/BR/data.txt", "text"),
    ("ProxyScrape BR SOCKS5", "socks5", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=socks5&timeout=10000&country=BR", "text"),
    ("ProxyScrape BR HTTP", "http", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=http&timeout=10000&country=BR&ssl=all&anonymity=all", "text"),
    ("Geonode BR", "socks5", "https://proxylist.geonode.com/api/proxy-list?limit=150&page=1&sort_by=lastChecked&sort_type=desc&protocols=socks5,http,https&country=BR", "geonode"),
)

_TYPED_PROXY_RE = re.compile(r"(?:(https?|socks5h?|socks4a?)://)?(\d{1,3}(?:\.\d{1,3}){3}):(\d{2,5})", re.IGNORECASE)


def _valid_public_ipv4(host: str, port: int) -> bool:
    if not (1 <= port <= 65535):
        return False
    try:
        addr = ipaddress.IPv4Address(host)
        return addr.is_global and not addr.is_multicast and not addr.is_reserved
    except ValueError:
        return False


def _norm_proto(raw: str) -> str:
    p = (raw or "http").strip().lower()
    if p.startswith("socks5"):
        return "socks5"
    if p.startswith("socks4"):
        return "socks4"
    return "http"


def _proxy_url(proto: str, addr: str) -> str:
    if proto == "socks5":
        return f"socks5h://{addr}"
    if proto == "socks4":
        return f"socks4a://{addr}"
    return f"http://{addr}"


def _fetch_source(name: str, default_proto: str, url: str, fmt: str) -> list[tuple[str, str, str]]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=9) as resp:
            raw = resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")
    except Exception:
        return []

    found: list[tuple[str, str, str]] = []
    if fmt == "geonode":
        try:
            rows = json.loads(raw).get("data") or []
            for row in rows:
                if not isinstance(row, dict):
                    continue
                ip = str(row.get("ip") or "").strip()
                try:
                    port = int(row.get("port") or 0)
                except (TypeError, ValueError):
                    continue
                protos = row.get("protocols") or [default_proto]
                proto = _norm_proto(protos[0] if isinstance(protos, list) and protos else default_proto)
                if _valid_public_ipv4(ip, port):
                    found.append((proto, f"{ip}:{port}", name))
        except ValueError:
            return []
    else:
        for scheme, ip, p_str in _TYPED_PROXY_RE.findall(raw):
            port = int(p_str)
            if _valid_public_ipv4(ip, port):
                proto = _norm_proto(scheme) if scheme else default_proto
                found.append((proto, f"{ip}:{port}", name))
    return found


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise OSError("EOF")
        buf.extend(chunk)
    return bytes(buf)


def socks5_tunnel_socket(proxy_host: str, proxy_port: int, target_host: str, target_port: int, timeout: float = 10.0) -> socket.socket:
    """Open a TCP socket tunnelled through a SOCKS5 proxy (RFC 1928, remote DNS)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect((proxy_host, proxy_port))
        s.sendall(b"\x05\x01\x00")
        if _recv_exact(s, 2) != b"\x05\x00":
            raise OSError("SOCKS5 auth failed")
        host_b = target_host.encode("ascii")
        s.sendall(b"\x05\x01\x00\x03" + bytes([len(host_b)]) + host_b + struct.pack("!H", target_port))
        hdr = _recv_exact(s, 4)
        if hdr[0] != 5 or hdr[1] != 0:
            raise OSError(f"SOCKS5 connect status {hdr[1]}")
        atyp = hdr[3]
        if atyp == 1:
            _recv_exact(s, 6)
        elif atyp == 3:
            ln = _recv_exact(s, 1)[0]
            _recv_exact(s, ln + 2)
        elif atyp == 4:
            _recv_exact(s, 18)
        return s
    except Exception:
        try:
            s.close()
        except Exception:
            pass
        raise


def socks4a_tunnel_socket(proxy_host: str, proxy_port: int, target_host: str, target_port: int, timeout: float = 10.0) -> socket.socket:
    """Open a TCP socket tunnelled through a SOCKS4a proxy (remote DNS)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect((proxy_host, proxy_port))
        pkt = b"\x04\x01" + struct.pack("!H", target_port) + b"\x00\x00\x00\x01\x00" + target_host.encode("ascii") + b"\x00"
        s.sendall(pkt)
        rep = _recv_exact(s, 8)
        if rep[1] != 0x5A:
            raise OSError(f"SOCKS4a rejected: {rep[1]}")
        return s
    except Exception:
        try:
            s.close()
        except Exception:
            pass
        raise


def _http_connect_socket(proxy_host: str, proxy_port: int, target_host: str, target_port: int, timeout: float = 5.0) -> socket.socket:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        s.connect((proxy_host, proxy_port))
        req = f"CONNECT {target_host}:{target_port} HTTP/1.1\r\nHost: {target_host}:{target_port}\r\nUser-Agent: {USER_AGENT}\r\n\r\n"
        s.sendall(req.encode("ascii"))
        head = b""
        while b"\r\n\r\n" not in head and len(head) < 4096:
            chunk = s.recv(512)
            if not chunk:
                break
            head += chunk
        first = head.split(b"\r\n", 1)[0]
        if b" 200 " not in first:
            raise OSError("CONNECT rejected")
        return s
    except Exception:
        try:
            s.close()
        except Exception:
            pass
        raise


def _validate_proxy(proto: str, addr: str, source: str, timeout: float = 4.8) -> dict[str, Any] | None:
    host, _, p_str = addr.partition(":")
    try:
        port = int(p_str)
    except ValueError:
        return None
    t0 = time.monotonic()
    raw_sock: socket.socket | None = None
    tls_sock: ssl.SSLSocket | None = None
    try:
        if proto == "socks5":
            raw_sock = socks5_tunnel_socket(host, port, "opencode.ai", 443, timeout=timeout)
        elif proto == "socks4":
            raw_sock = socks4a_tunnel_socket(host, port, "opencode.ai", 443, timeout=timeout)
        else:
            raw_sock = _http_connect_socket(host, port, "opencode.ai", 443, timeout=timeout)
        ctx = ssl.create_default_context()
        tls_sock = ctx.wrap_socket(raw_sock, server_hostname="opencode.ai")
        tls_sock.settimeout(timeout)
        tls_sock.sendall(b"HEAD / HTTP/1.1\r\nHost: opencode.ai\r\nUser-Agent: OpenZaz/1.0\r\nConnection: close\r\n\r\n")
        resp = tls_sock.recv(128)
        if not resp.startswith(b"HTTP/"):
            return None
        parts = resp.split(b" ", 2)
        status = int(parts[1]) if len(parts) >= 2 and parts[1].isdigit() else 200
        if not (200 <= status < 500):
            return None
        ms = int((time.monotonic() - t0) * 1000)
        return {
            "addr": addr,
            "proto": proto,
            "url": _proxy_url(proto, addr),
            "ms": ms,
            "status": status,
            "source": source,
            "checked_at": int(time.time()),
            "fails": 0,
        }
    except Exception:
        return None
    finally:
        for sock in (tls_sock, raw_sock):
            if sock is not None:
                try:
                    sock.close()
                except Exception:
                    pass


def _interleave_lists(groups: list[list[tuple[str, str, str]]], limit: int) -> list[tuple[str, str, str]]:
    """Round-robin interleave across sources so fresh feeds aren't starved by one dead list."""
    out: list[tuple[str, str, str]] = []
    seen: set[tuple[str, str]] = set()
    max_len = max((len(g) for g in groups), default=0)
    for idx in range(max_len):
        for g in groups:
            if idx >= len(g):
                continue
            proto, addr, src = g[idx]
            key = (proto, addr)
            if key in seen:
                continue
            seen.add(key)
            out.append((proto, addr, src))
            if len(out) >= limit:
                return out
    return out


class ProxyPool:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._cancel = threading.Event()
        self._items: list[dict[str, Any]] = []
        self._index: int = 0
        self._hops: int = 0
        self._job: dict[str, Any] = {
            "running": False,
            "region": "all",
            "candidates": 0,
            "tested": 0,
            "approved": 0,
            "target": 15,
            "message": "",
        }
        self._load()

    def _load(self) -> None:
        try:
            if POOL_FILE.is_file():
                data = json.loads(POOL_FILE.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    items = data.get("items") or []
                    if isinstance(items, list):
                        clean = []
                        for i in items:
                            if not isinstance(i, dict) or not i.get("addr"):
                                continue
                            if not i.get("proto"):
                                u = str(i.get("url") or "")
                                i["proto"] = "socks5" if u.startswith("socks5") else ("socks4" if u.startswith("socks4") else "http")
                            clean.append(i)
                        self._items = clean
                    self._index = min(int(data.get("index") or 0), max(0, len(self._items) - 1))
        except (OSError, ValueError):
            pass

    def _save(self) -> None:
        ensure_app_dirs()
        with self._lock:
            payload = {"index": self._index, "updated": int(time.time()), "items": self._items}
        try:
            atomic_write_json(POOL_FILE, payload, mode=0o600)
        except OSError:
            pass

    def active(self) -> dict[str, Any] | None:
        with self._lock:
            if not self._items:
                return None
            idx = self._index % len(self._items)
            return dict(self._items[idx])

    def active_url(self) -> str | None:
        cur = self.active()
        return str(cur["url"]) if cur else None

    def rotate(self, mark_fail: bool = False) -> dict[str, Any]:
        now = int(time.time())
        with self._lock:
            if not self._items:
                return {"ok": False, "error": "Pool vazio. Toque em Buscar Proxies (HTTP + SOCKS5) ou use Tor."}
            n = len(self._items)
            cur_idx = self._index % n
            if mark_fail:
                cur = self._items[cur_idx]
                cur["fails"] = int(cur.get("fails") or 0) + 1
                cur["burnt_until"] = now + BURNT_COOLDOWN_SECONDS

            next_idx: int | None = None
            for step in range(1, n + 1):
                cand_idx = (cur_idx + step) % n
                if int(self._items[cand_idx].get("burnt_until") or 0) <= now:
                    next_idx = cand_idx
                    break
            all_burnt = next_idx is None
            if next_idx is None:
                order = sorted(
                    range(n),
                    key=lambda i: (1 if (n > 1 and i == cur_idx) else 0, int(self._items[i].get("burnt_until") or 0)),
                )
                next_idx = order[0]

            self._index = next_idx
            self._hops += 1
            chosen = dict(self._items[self._index])
        self._save()
        note = " (todos em cooldown)" if all_burnt else ""
        proto = str(chosen.get("proto") or "http").upper()
        record_event("proxy", f"Proxy #{self._index} [{proto}]: {chosen['addr']} ({chosen['ms']}ms){note}", "ok")
        return {
            "ok": True,
            "index": self._index,
            "proxy": chosen,
            "hops": self._hops,
            "all_burnt": all_burnt,
            "message": f"Proxy #{self._index} [{proto}]: {chosen['addr']} ({chosen['ms']}ms){note}",
        }

    def select(self, addr: str) -> dict[str, Any]:
        addr = str(addr or "").strip()
        with self._lock:
            for i, item in enumerate(self._items):
                if item.get("addr") == addr or item.get("url") == addr:
                    self._index = i
                    chosen = dict(item)
                    break
            else:
                return {"ok": False, "error": "Proxy não encontrado no pool."}
        self._save()
        proto = str(chosen.get("proto") or "http").upper()
        record_event("proxy", f"Proxy selecionado [{proto}]: {chosen['addr']}", "ok")
        return {"ok": True, "index": self._index, "proxy": chosen, "message": f"Usando {proto} {chosen['addr']}"}

    def clear(self) -> dict[str, Any]:
        with self._lock:
            self._items = []
            self._index = 0
        self._save()
        return {"ok": True, "message": "Pool limpo."}

    def start_harvest(self, *, region: str = "all", target: int = 15, max_ms: int = 4500, custom_text: str = "") -> dict[str, Any]:
        with self._lock:
            if self._job["running"]:
                return {"ok": True, "job": dict(self._job)}
            self._cancel.clear()
            target = max(3, min(int(target or 15), 50))
            max_ms = max(1200, min(int(max_ms or 4500), 10000))
            self._job = {
                "running": True,
                "region": region,
                "candidates": 0,
                "tested": 0,
                "approved": 0,
                "target": target,
                "message": "Coletando fontes HTTP + SOCKS5 + SOCKS4…",
            }

        def _worker() -> None:
            try:
                cand_list: list[tuple[str, str, str]] = []
                if custom_text.strip():
                    seen_m: set[tuple[str, str]] = set()
                    for scheme, ip, p_str in _TYPED_PROXY_RE.findall(custom_text):
                        if not _valid_public_ipv4(ip, int(p_str)):
                            continue
                        if scheme:
                            p = _norm_proto(scheme)
                            if (p, f"{ip}:{p_str}") not in seen_m:
                                seen_m.add((p, f"{ip}:{p_str}"))
                                cand_list.append((p, f"{ip}:{p_str}", "Lista manual"))
                        else:
                            # Bare ip:port — test both SOCKS5 and HTTP
                            for p in ("socks5", "http"):
                                if (p, f"{ip}:{p_str}") not in seen_m:
                                    seen_m.add((p, f"{ip}:{p_str}"))
                                    cand_list.append((p, f"{ip}:{p_str}", "Lista manual"))
                else:
                    sources = list(BR_SOURCES) if region == "br" else list(GLOBAL_SOURCES)
                    groups: list[list[tuple[str, str, str]]] = []
                    with ThreadPoolExecutor(max_workers=min(len(sources), 8)) as ex:
                        futs = [ex.submit(_fetch_source, n, pr, u, f) for n, pr, u, f in sources]
                        for fut in as_completed(futs):
                            res_g = fut.result()
                            if res_g:
                                groups.append(res_g)
                    cand_list = _interleave_lists(groups, 420)

                    # If BR mode returned too few candidates, append fast global feeds automatically
                    if region == "br" and len(cand_list) < 60:
                        g_groups: list[list[tuple[str, str, str]]] = []
                        with ThreadPoolExecutor(max_workers=6) as ex:
                            futs = [ex.submit(_fetch_source, n, pr, u, f) for n, pr, u, f in GLOBAL_SOURCES[:6]]
                            for fut in as_completed(futs):
                                rg = fut.result()
                                if rg:
                                    g_groups.append(rg)
                        cand_list.extend(_interleave_lists(g_groups, 240))

                with self._lock:
                    self._job["candidates"] = len(cand_list)
                    self._job["message"] = f"Validando {len(cand_list)} proxies (HTTP/SOCKS5) em opencode.ai…"

                if not cand_list:
                    with self._lock:
                        self._job["running"] = False
                        self._job["message"] = "Nenhuma fonte respondeu — verifique a internet ou use Tor."
                    return

                approved_map: dict[str, dict[str, Any]] = {f"{it.get('proto','http')}:{it['addr']}": it for it in self._items}
                new_ok = 0
                timeout_s = min(4.8, max(3.0, max_ms / 1000.0))

                with ThreadPoolExecutor(max_workers=55) as ex:
                    futs = {ex.submit(_validate_proxy, proto, addr, src, timeout_s): addr for proto, addr, src in cand_list}
                    for fut in as_completed(futs):
                        if self._cancel.is_set():
                            break
                        res = fut.result()
                        with self._lock:
                            self._job["tested"] += 1
                            if res and res["ms"] <= max_ms:
                                approved_map[f"{res['proto']}:{res['addr']}"] = res
                                new_ok += 1
                                self._job["approved"] = new_ok
                                self._items = sorted(approved_map.values(), key=lambda x: x["ms"])[:80]
                                self._index = min(self._index, max(0, len(self._items) - 1))
                        if new_ok >= target:
                            self._cancel.set()
                            break

                self._save()
                with self._lock:
                    if new_ok > 0:
                        msg = f"{new_ok} proxy(s) validado(s) para opencode.ai (pool: {len(self._items)})."
                    else:
                        msg = "Nenhum proxy respondeu a tempo — tente de novo ou ative o modo Tor."
                    self._job["message"] = msg
                record_event("proxy", msg, "ok" if new_ok > 0 else "info")
            except Exception as exc:
                with self._lock:
                    self._job["message"] = f"Erro: {exc}"
            finally:
                with self._lock:
                    self._job["running"] = False

        threading.Thread(target=_worker, daemon=True).start()
        return {"ok": True, "job": self.status()["job"]}

    def stop_harvest(self) -> dict[str, Any]:
        self._cancel.set()
        return {"ok": True, "message": "Busca interrompida."}

    def status(self) -> dict[str, Any]:
        now = int(time.time())
        with self._lock:
            cur = self._items[self._index % len(self._items)] if self._items else None
            burnt = sum(1 for it in self._items if int(it.get("burnt_until") or 0) > now)
            return {
                "ok": True,
                "count": len(self._items),
                "burnt": burnt,
                "index": self._index if self._items else -1,
                "hops": self._hops,
                "active": dict(cur) if cur else None,
                "items": [dict(i) for i in self._items[:50]],
                "job": dict(self._job),
            }
