# openzaz/openzaz/proxy_pool.py
# Python 3.11+ / proxy_pool.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import http.client
import ipaddress
import json
import re
import ssl
import threading
import time
import urllib.request
from typing import Any

from .paths import APP_DATA_DIR, atomic_write_json, ensure_app_dirs, record_event

POOL_FILE = APP_DATA_DIR / "proxy_pool.json"
USER_AGENT = "OpenZaz/1.0"
BURNT_COOLDOWN_SECONDS = 15 * 60

BR_SOURCES: tuple[tuple[str, str, str], ...] = (
    ("ProxyScrape BR", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=http&timeout=10000&country=BR&ssl=all&anonymity=all", "text"),
    ("ProxySpace BR", "https://proxyspace.pro/country/br/http.txt", "text"),
    ("Proxifly BR", "https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/countries/BR/data.txt", "text"),
    ("Geonode BR", "https://proxylist.geonode.com/api/proxy-list?limit=300&page=1&sort_by=lastChecked&sort_type=desc&protocols=http,https&country=BR", "geonode"),
)

GLOBAL_SOURCES: tuple[tuple[str, str, str], ...] = (
    ("ProxyScrape", "https://api.proxyscrape.com/v2/?request=getproxies&protocol=http&timeout=8000&country=all&ssl=yes&anonymity=all", "text"),
    ("Proxifly HTTP", "https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/http/data.txt", "text"),
    ("ProxySpace", "https://proxyspace.pro/http.txt", "text"),
    ("Geonode", "https://proxylist.geonode.com/api/proxy-list?limit=300&page=1&sort_by=lastChecked&sort_type=desc&protocols=http,https", "geonode"),
)

_IP_PORT_RE = re.compile(r"\b(\d{1,3}(?:\.\d{1,3}){3}):(\d{2,5})\b")


def _valid_public_ipv4(host: str, port: int) -> bool:
    if not (1 <= port <= 65535):
        return False
    try:
        addr = ipaddress.IPv4Address(host)
        return addr.is_global and not addr.is_multicast and not addr.is_reserved
    except ValueError:
        return False


def _fetch_source(name: str, url: str, fmt: str) -> list[tuple[str, str]]:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read(2 * 1024 * 1024).decode("utf-8", errors="replace")
    except Exception:
        return []

    found: list[tuple[str, str]] = []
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
                if _valid_public_ipv4(ip, port):
                    found.append((f"{ip}:{port}", name))
        except ValueError:
            return []
    else:
        for ip, p_str in _IP_PORT_RE.findall(raw):
            port = int(p_str)
            if _valid_public_ipv4(ip, port):
                found.append((f"{ip}:{port}", name))
    return found


def _validate_https_proxy(addr: str, source: str, timeout: float = 5.5) -> dict[str, Any] | None:
    host, _, p_str = addr.partition(":")
    try:
        port = int(p_str)
    except ValueError:
        return None
    t0 = time.monotonic()
    ctx = ssl.create_default_context()
    conn = http.client.HTTPSConnection(host, port, timeout=timeout, context=ctx)
    try:
        conn.set_tunnel("opencode.ai", 443)
        conn.request("HEAD", "/", headers={"User-Agent": USER_AGENT, "Host": "opencode.ai"})
        resp = conn.getresponse()
        resp.read(128)
        ms = int((time.monotonic() - t0) * 1000)
        if 200 <= resp.status < 500:
            return {
                "addr": addr,
                "url": f"http://{addr}",
                "ms": ms,
                "status": resp.status,
                "source": source,
                "checked_at": int(time.time()),
                "fails": 0,
            }
    except Exception:
        return None
    finally:
        try:
            conn.close()
        except Exception:
            pass
    return None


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
                        self._items = [i for i in items if isinstance(i, dict) and i.get("addr")]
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
                return {"ok": False, "error": "Pool vazio. Toque em Buscar Proxies primeiro."}
            n = len(self._items)
            cur_idx = self._index % n
            if mark_fail:
                cur = self._items[cur_idx]
                cur["fails"] = int(cur.get("fails") or 0) + 1
                cur["burnt_until"] = now + BURNT_COOLDOWN_SECONDS

            # Prefer the next proxy whose burnt cooldown has expired.
            next_idx: int | None = None
            for step in range(1, n + 1):
                cand_idx = (cur_idx + step) % n
                if int(self._items[cand_idx].get("burnt_until") or 0) <= now:
                    next_idx = cand_idx
                    break
            all_burnt = next_idx is None
            if next_idx is None:
                # Every proxy is in cooldown: pick the one closest to recovering (excluding current if n > 1).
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
        record_event("proxy", f"Proxy #{self._index}: {chosen['addr']} ({chosen['ms']}ms){note}", "ok")
        return {
            "ok": True,
            "index": self._index,
            "proxy": chosen,
            "hops": self._hops,
            "all_burnt": all_burnt,
            "message": f"Proxy #{self._index}: {chosen['addr']} ({chosen['ms']}ms){note}",
        }

    def select(self, addr: str) -> dict[str, Any]:
        addr = str(addr or "").strip()
        with self._lock:
            for i, item in enumerate(self._items):
                if item.get("addr") == addr:
                    self._index = i
                    chosen = dict(item)
                    break
            else:
                return {"ok": False, "error": "Proxy não encontrado no pool."}
        self._save()
        record_event("proxy", f"Proxy selecionado: {chosen['addr']}", "ok")
        return {"ok": True, "index": self._index, "proxy": chosen, "message": f"Usando {chosen['addr']}"}

    def clear(self) -> dict[str, Any]:
        with self._lock:
            self._items = []
            self._index = 0
        self._save()
        return {"ok": True, "message": "Pool limpo."}

    def start_harvest(self, *, region: str = "all", target: int = 15, max_ms: int = 4000, custom_text: str = "") -> dict[str, Any]:
        with self._lock:
            if self._job["running"]:
                return {"ok": True, "job": dict(self._job)}
            self._cancel.clear()
            target = max(3, min(int(target or 15), 50))
            max_ms = max(800, min(int(max_ms or 4000), 10000))
            self._job = {
                "running": True,
                "region": region,
                "candidates": 0,
                "tested": 0,
                "approved": 0,
                "target": target,
                "message": "Coletando listas de proxies…",
            }

        def _worker() -> None:
            try:
                candidates: dict[str, str] = {}
                if custom_text.strip():
                    for ip, p_str in _IP_PORT_RE.findall(custom_text):
                        if _valid_public_ipv4(ip, int(p_str)):
                            candidates[f"{ip}:{p_str}"] = "Lista manual"
                else:
                    sources = BR_SOURCES if region == "br" else (BR_SOURCES + GLOBAL_SOURCES)
                    with ThreadPoolExecutor(max_workers=min(len(sources), 6)) as ex:
                        futs = [ex.submit(_fetch_source, n, u, f) for n, u, f in sources]
                        for fut in as_completed(futs):
                            for addr, src in fut.result():
                                candidates.setdefault(addr, src)

                cand_list = list(candidates.items())[:360]
                with self._lock:
                    self._job["candidates"] = len(cand_list)
                    self._job["message"] = f"Validando {len(cand_list)} proxies contra opencode.ai…"

                if not cand_list:
                    with self._lock:
                        self._job["running"] = False
                        self._job["message"] = "Nenhum candidato encontrado nas fontes."
                    return

                approved_map: dict[str, dict[str, Any]] = {it["addr"]: it for it in self._items}
                new_ok = 0

                with ThreadPoolExecutor(max_workers=28) as ex:
                    futs = {ex.submit(_validate_https_proxy, addr, src, min(5.5, max_ms / 1000.0 + 1.0)): addr for addr, src in cand_list}
                    for fut in as_completed(futs):
                        if self._cancel.is_set():
                            break
                        res = fut.result()
                        with self._lock:
                            self._job["tested"] += 1
                            if res and res["ms"] <= max_ms:
                                approved_map[res["addr"]] = res
                                new_ok += 1
                                self._job["approved"] = new_ok
                                self._items = sorted(approved_map.values(), key=lambda x: x["ms"])[:80]
                                self._index = min(self._index, max(0, len(self._items) - 1))
                        if new_ok >= target:
                            self._cancel.set()
                            break

                self._save()
                with self._lock:
                    msg = f"{new_ok} proxy(s) validado(s) para opencode.ai (pool: {len(self._items)})."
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
