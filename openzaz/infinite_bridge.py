# openzaz/openzaz/infinite_bridge.py
# Python 3.11+ / infinite_bridge.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import ipaddress
import json
import os
import re
import socket
import subprocess
import tempfile
import threading
import time
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .paths import (
    INFINITE_CONFIG_DIR,
    INFINITE_DATA_DIR,
    INFINITE_OPENCODE_CONFIG_DIR,
    INFINITE_UI_ROOT,
    OPENCODE_CONFIG_DIR,
    OPENCODE_WEB_LOG,
    atomic_write_json,
    atomic_write_text,
    detect_termux_binaries,
    ensure_app_dirs,
    load_settings,
    record_event,
    save_settings,
    tail_file,
    which_bin,
)


def _compute_lanes(prefix: str) -> list[str]:
    try:
        net = ipaddress.ip_network(prefix, strict=False)
        if net.version != 6 or net.prefixlen > 64:
            return []
        return [str(sub.network_address + 2) for sub in net.subnets(new_prefix=64)]
    except ValueError:
        return []


def _read_json(path: Path) -> dict[str, Any]:
    try:
        if path.is_file():
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def _port_open(host: str, port: int, timeout: float = 0.35) -> bool:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(timeout)
    try:
        return sock.connect_ex((host, port)) == 0
    except OSError:
        return False
    finally:
        sock.close()


class InfiniteBridge:
    def __init__(self, proxy_pool: Any = None, tor_bridge: Any = None) -> None:
        self._lock = threading.RLock()
        self._proxy_pool = proxy_pool
        self._tor = tor_bridge
        self._tunnel_proc: subprocess.Popen[str] | None = None
        self._tunnel_port: int | None = None
        self._tunnel_started_at: float = 0.0
        self._tunnel_log_fh = None
        self._last_exit_ip: str = ""
        self._last_latency_ms: int = 0
        self._hops: int = 0
        self._opencode_proc: subprocess.Popen[bytes] | None = None
        self._opencode_port: int = 4096
        self._opencode_log_fh = None
        self._last_pair_url: str = ""
        self._install_job: dict[str, Any] = {"running": False, "ok": False, "message": ""}
        self._test_job: dict[str, Any] = {"running": False, "total": 0, "done": 0, "results": [], "error": ""}
        self._opencode_version_cache: str | None = None

    def profile(self) -> dict[str, Any]:
        prof = _read_json(INFINITE_DATA_DIR / "profile.json")
        cfg = _read_json(INFINITE_CONFIG_DIR / "config.json")
        prefix = str(prof.get("prefix") or cfg.get("prefix") or "")
        lanes = _compute_lanes(prefix) if prefix else []
        tunnel_conf = INFINITE_DATA_DIR / "tunnel.conf"
        return {
            "configured": bool(prefix and tunnel_conf.is_file()),
            "prefix": prefix,
            "lanes_total": len(lanes),
            "endpoint": str(cfg.get("endpoint") or ""),
            "address": str(cfg.get("address") or ""),
            "data_dir": str(INFINITE_DATA_DIR),
            "tunnel_conf": str(tunnel_conf),
            "lanes": lanes,
        }

    def route_state(self) -> dict[str, Any]:
        raw = _read_json(INFINITE_DATA_DIR / "route-state.json")
        today = time.strftime("%Y-%m-%d")
        spent = raw.get("spent") if isinstance(raw.get("spent"), list) else []
        if raw.get("reset") and raw.get("reset") != today:
            spent = []
        lane_file = INFINITE_DATA_DIR / "lane"
        current_lane = ""
        if lane_file.is_file():
            try:
                current_lane = lane_file.read_text(encoding="utf-8", errors="replace").strip()
            except OSError:
                pass
        if not current_lane:
            current_lane = str(raw.get("last") or "")
        return {
            "reset": str(raw.get("reset") or today),
            "spent": [str(x) for x in spent],
            "served": raw.get("served") if isinstance(raw.get("served"), dict) else {},
            "last": str(raw.get("last") or current_lane),
            "current_lane": current_lane,
        }

    def lane_status_map(self) -> dict[str, Any]:
        raw = _read_json(INFINITE_DATA_DIR / "lane-status.json")
        return {
            "at": str(raw.get("at") or ""),
            "results": raw.get("results") if isinstance(raw.get("results"), dict) else {},
        }

    def _write_lane(self, lane: str) -> None:
        target = lane.strip()
        if not target:
            raise ValueError("Lane IPv6 vazia.")
        ipaddress.IPv6Address(target)
        INFINITE_DATA_DIR.mkdir(parents=True, exist_ok=True)
        atomic_write_text(INFINITE_DATA_DIR / "lane", target + "\n", mode=0o600)

    def _save_route_state(self, lane: str, mark_spent: str | None = None) -> None:
        rs = self.route_state()
        spent = list(dict.fromkeys(rs["spent"]))
        if mark_spent and mark_spent not in spent:
            spent.append(mark_spent)
        atomic_write_json(
            INFINITE_DATA_DIR / "route-state.json",
            {"reset": time.strftime("%Y-%m-%d"), "spent": spent, "served": rs["served"], "last": lane},
            mode=0o600,
        )

    def opencode_version(self) -> str:
        if self._opencode_version_cache is not None:
            return self._opencode_version_cache
        oc = which_bin("opencode")
        if not oc:
            self._opencode_version_cache = ""
            return ""
        try:
            proc = subprocess.run([oc, "--version"], capture_output=True, text=True, timeout=5)
            out = (proc.stdout or proc.stderr or "").strip()
            self._opencode_version_cache = out.splitlines()[0] if out else ""
        except Exception:
            self._opencode_version_cache = ""
        return self._opencode_version_cache

    def tunnel_running(self) -> bool:
        with self._lock:
            if self._tunnel_proc is None:
                return False
            if self._tunnel_proc.poll() is not None:
                self._cleanup_tunnel_unlocked()
                return False
            return self._tunnel_port is not None

    def _cleanup_tunnel_unlocked(self) -> None:
        proc = self._tunnel_proc
        self._tunnel_proc = None
        self._tunnel_port = None
        self._tunnel_started_at = 0.0
        if proc is not None:
            try:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=4.0)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait(timeout=2.0)
            except OSError:
                pass
            if proc.stdout is not None:
                try:
                    proc.stdout.close()
                except OSError:
                    pass
        if self._tunnel_log_fh is not None:
            try:
                self._tunnel_log_fh.close()
            except OSError:
                pass
            self._tunnel_log_fh = None

    def start_tunnel(self, lane: str | None = None) -> dict[str, Any]:
        with self._lock:
            if self.tunnel_running():
                return {
                    "ok": True,
                    "running": True,
                    "port": self._tunnel_port,
                    "proxy_url": f"http://127.0.0.1:{self._tunnel_port}",
                    "lane": self.route_state()["current_lane"],
                    "message": f"Túnel ativo em 127.0.0.1:{self._tunnel_port}",
                }
            helper = which_bin("infinite-tunnel")
            if not helper:
                return {"ok": False, "error": "infinite-tunnel não encontrado."}
            prof = self.profile()
            if not prof["configured"]:
                return {"ok": False, "error": "Perfil Route64 não configurado. Rode: infinite-termux setup"}

            rs = self.route_state()
            chosen = (lane or rs["current_lane"] or (prof["lanes"][0] if prof["lanes"] else "")).strip()
            if not chosen:
                return {"ok": False, "error": "Nenhuma lane IPv6 disponível."}
            self._write_lane(chosen)
            self._save_route_state(chosen)

            log_path = INFINITE_DATA_DIR / "tunnel.log"
            log_path.parent.mkdir(parents=True, exist_ok=True)
            log_fh = log_path.open("ab")
            try:
                proc = subprocess.Popen(
                    [helper, "-config", prof["tunnel_conf"], "-lane-file", str(INFINITE_DATA_DIR / "lane"), "-listen", "127.0.0.1:0"],
                    stdout=subprocess.PIPE,
                    stderr=log_fh,
                    text=True,
                    bufsize=1,
                )
            except OSError as exc:
                log_fh.close()
                return {"ok": False, "error": f"Falha ao iniciar túnel: {exc}"}

            self._tunnel_proc = proc
            self._tunnel_log_fh = log_fh
            box: list[str] = []

            def _read() -> None:
                try:
                    if proc.stdout:
                        box.append(proc.stdout.readline())
                except Exception:
                    pass

            threading.Thread(target=_read, daemon=True).start()
            deadline = time.monotonic() + 20.0
            first_line = ""
            while time.monotonic() < deadline:
                if box:
                    first_line = box[0].strip()
                    break
                if proc.poll() is not None:
                    time.sleep(0.05)
                    first_line = box[0].strip() if box else ""
                    break
                time.sleep(0.05)

            parts = first_line.split()
            if len(parts) != 2 or parts[0] != "PROXY":
                self._cleanup_tunnel_unlocked()
                return {"ok": False, "error": tail_file(log_path, max_lines=8) or first_line or "Túnel não respondeu."}
            try:
                port = int(parts[1])
            except ValueError:
                self._cleanup_tunnel_unlocked()
                return {"ok": False, "error": f"Porta inválida: {first_line!r}"}

            self._tunnel_port = port
            self._tunnel_started_at = time.time()
            record_event("tunnel", f"Route64 ativo em 127.0.0.1:{port} ({chosen})", "ok")
            return {
                "ok": True,
                "running": True,
                "port": port,
                "proxy_url": f"http://127.0.0.1:{port}",
                "lane": chosen,
                "message": f"Túnel ativo na porta {port}",
            }

    def stop_tunnel(self) -> dict[str, Any]:
        with self._lock:
            was = self.tunnel_running()
            self._cleanup_tunnel_unlocked()
            if was:
                record_event("tunnel", "Túnel parado.", "info")
            return {"ok": True, "running": False, "message": "Túnel parado."}

    def active_proxy_url(self) -> str | None:
        cfg = load_settings()
        mode = str(cfg.get("egress_mode") or "direct").lower()
        if mode == "infinite":
            with self._lock:
                if self.tunnel_running() and self._tunnel_port:
                    return f"http://127.0.0.1:{self._tunnel_port}"
            return None
        if mode == "tor":
            return self._tor.active_url() if self._tor is not None else None
        if mode == "pool":
            return self._proxy_pool.active_url() if self._proxy_pool is not None else None
        if mode == "custom":
            addr = str(cfg.get("custom_proxy_addr") or "").strip()
            ptype = str(cfg.get("custom_proxy_type") or "http").strip().lower()
            if not addr:
                return None
            if "://" in addr:
                return addr
            scheme = "socks5h" if ptype == "socks5" else ("socks4a" if ptype == "socks4" else ptype)
            return f"{scheme}://{addr}"
        return None

    def probe_exit_ip(self, proxy_url: str | None = None, timeout: float = 12.0) -> dict[str, Any]:
        curl = which_bin("curl")
        if not curl:
            return {"ok": False, "error": "curl ausente."}
        cfg = load_settings()
        mode = str(cfg.get("egress_mode") or "direct").lower()
        proxy = proxy_url or self.active_proxy_url()
        # Use IPv6 endpoint only for IPv6 WireGuard tunnel; IPv4/SOCKS5/Tor proxies use ipify/icanhazip
        urls = (
            ["https://ipv6.icanhazip.com", "https://api64.ipify.org"]
            if (mode == "infinite" and proxy)
            else ["https://api.ipify.org", "https://ipv4.icanhazip.com"]
        )
        last_err = "falha"
        for url in urls:
            cmd = [curl, "-sS", "--max-time", str(int(timeout)), "-w", "\n%{time_total}"]
            if proxy:
                cmd.extend(["--proxy", proxy])
            cmd.append(url)
            try:
                proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout + 2)
                if proc.returncode != 0:
                    last_err = (proc.stderr or "falha").strip()[:140]
                    continue
                lines = proc.stdout.strip().splitlines()
                if not lines:
                    last_err = "resposta vazia"
                    continue
                ip_str = lines[0].strip()
                ms = int(float(lines[-1]) * 1000) if len(lines) > 1 else 0
                ipaddress.ip_address(ip_str)
                with self._lock:
                    self._last_exit_ip = ip_str
                    self._last_latency_ms = ms
                return {"ok": True, "ip": ip_str, "ms": ms, "proxy": proxy or "direct"}
            except Exception as exc:
                last_err = str(exc)[:140]
        return {"ok": False, "error": last_err}

    def hop_lane(self, *, lane_index: int | None = None, mark_previous_spent: bool = True, verify: bool = True) -> dict[str, Any]:
        cfg = load_settings()
        mode = str(cfg.get("egress_mode") or "direct").lower()
        if mode == "tor" and self._tor is not None:
            return self._tor.new_identity()
        if mode == "pool" and self._proxy_pool is not None:
            return self._proxy_pool.rotate(mark_fail=mark_previous_spent)
        prof = self.profile()
        if not prof["configured"] or not prof["lanes"]:
            if self._proxy_pool is not None and self._proxy_pool.active_url():
                return self._proxy_pool.rotate(mark_fail=mark_previous_spent)
            return {"ok": False, "error": "Sem Route64 nem pool de proxies. Busque proxies grátis na aba Túnel."}
        lanes = prof["lanes"]
        rs = self.route_state()
        prev = rs["current_lane"]
        spent = set(rs["spent"])

        if lane_index is not None:
            if not (0 <= lane_index < len(lanes)):
                return {"ok": False, "error": "Índice inválido."}
            next_idx, next_lane = lane_index, lanes[lane_index]
        else:
            start = (lanes.index(prev) + 1) % len(lanes) if prev in lanes else 0
            next_idx, next_lane = start, lanes[start]
            for step in range(len(lanes)):
                ci = (start + step) % len(lanes)
                if lanes[ci] not in spent and lanes[ci] != prev:
                    next_idx, next_lane = ci, lanes[ci]
                    break

        self._write_lane(next_lane)
        self._save_route_state(next_lane, mark_spent=prev if mark_previous_spent and prev else None)
        with self._lock:
            self._hops += 1

        if not self.tunnel_running():
            res = self.start_tunnel(lane=next_lane)
            if not res.get("ok"):
                return {"ok": True, "lane": next_lane, "index": next_idx, "hops": self._hops, "verified": False, "message": f"Lane #{next_idx}: {next_lane}"}

        probe = self.probe_exit_ip(timeout=10.0) if (verify and self.tunnel_running()) else {}
        record_event("hop", f"Lane #{next_idx} -> {next_lane}" + (f" ({probe.get('ms')}ms)" if probe.get("ok") else ""), "ok")
        return {
            "ok": True,
            "lane": next_lane,
            "index": next_idx,
            "hops": self._hops,
            "verified": bool(probe.get("ok")),
            "exit_ip": probe.get("ip", ""),
            "ms": probe.get("ms", 0),
            "message": f"Nova lane #{next_idx}: {next_lane}",
        }

    def reset_spent_lanes(self) -> dict[str, Any]:
        rs = self.route_state()
        atomic_write_json(
            INFINITE_DATA_DIR / "route-state.json",
            {"reset": time.strftime("%Y-%m-%d"), "spent": [], "served": {}, "last": rs["current_lane"]},
            mode=0o600,
        )
        record_event("hop", "256 lanes liberadas.", "info")
        return {"ok": True, "message": "Todas as 256 lanes liberadas."}

    def start_lane_test(self, limit: int = 5) -> dict[str, Any]:
        with self._lock:
            if self._test_job["running"]:
                return {"ok": True, "job": dict(self._test_job)}
            prof = self.profile()
            if not prof["configured"]:
                return {"ok": False, "error": "Perfil Route64 não configurado."}
            limit = max(1, min(int(limit or 5), 25))
            spent = set(self.route_state()["spent"])
            targets = [(i, l) for i, l in enumerate(prof["lanes"]) if l not in spent][:limit] or list(enumerate(prof["lanes"][:limit]))
            self._test_job = {"running": True, "total": len(targets), "done": 0, "results": [], "error": ""}

        def _worker() -> None:
            helper = which_bin("infinite-tunnel")
            curl = which_bin("curl")
            if not helper or not curl:
                with self._lock:
                    self._test_job.update(running=False, error="infinite-tunnel ou curl ausente.")
                return
            tmp_dir = Path(tempfile.mkdtemp(prefix="oz-test-"))
            lane_file = tmp_dir / "lane"
            err_fh = (tmp_dir / "err.log").open("ab")
            proc: subprocess.Popen[str] | None = None
            saved = self.lane_status_map()["results"]
            try:
                atomic_write_text(lane_file, targets[0][1] + "\n", mode=0o600)
                proc = subprocess.Popen(
                    [helper, "-config", prof["tunnel_conf"], "-lane-file", str(lane_file), "-listen", "127.0.0.1:0"],
                    stdout=subprocess.PIPE, stderr=err_fh, text=True, bufsize=1,
                )
                parts = (proc.stdout.readline().strip() if proc.stdout else "").split()
                if len(parts) != 2 or parts[0] != "PROXY":
                    raise RuntimeError("Túnel de teste não iniciou.")
                proxy_url = f"http://127.0.0.1:{int(parts[1])}"
                for idx, lane in targets:
                    atomic_write_text(lane_file, lane + "\n", mode=0o600)
                    res = self.probe_exit_ip(proxy_url=proxy_url, timeout=10.0)
                    row = {"index": idx, "address": lane, "ms": int(res.get("ms") or 0), "exit": str(res.get("ip") or ""), "ok": bool(res.get("ok"))}
                    saved[lane] = row
                    with self._lock:
                        self._test_job["results"].append(row)
                        self._test_job["done"] += 1
                atomic_write_json(
                    INFINITE_DATA_DIR / "lane-status.json",
                    {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "results": saved},
                    mode=0o600,
                )
                record_event("test", f"{len(targets)} lanes testadas.", "ok")
            except Exception as exc:
                with self._lock:
                    self._test_job["error"] = str(exc)
            finally:
                if proc is not None:
                    try:
                        proc.terminate()
                        proc.wait(timeout=3.0)
                    except Exception:
                        try:
                            proc.kill()
                        except Exception:
                            pass
                    if proc.stdout:
                        try:
                            proc.stdout.close()
                        except OSError:
                            pass
                try:
                    err_fh.close()
                except OSError:
                    pass
                for child in tmp_dir.iterdir():
                    child.unlink(missing_ok=True)
                try:
                    tmp_dir.rmdir()
                except OSError:
                    pass
                with self._lock:
                    self._test_job["running"] = False

        threading.Thread(target=_worker, daemon=True).start()
        return {"ok": True, "job": self.lane_test_status()}

    def lane_test_status(self) -> dict[str, Any]:
        with self._lock:
            return json.loads(json.dumps(self._test_job))

    def opencode_web_running(self) -> bool:
        with self._lock:
            if self._opencode_proc is not None and self._opencode_proc.poll() is None:
                return True
            if self._opencode_proc is not None and self._opencode_proc.poll() is not None:
                self._cleanup_opencode_unlocked()
            return _port_open("127.0.0.1", self._opencode_port, timeout=0.25)

    def _cleanup_opencode_unlocked(self) -> None:
        proc = self._opencode_proc
        self._opencode_proc = None
        if proc is not None:
            try:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=4.0)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait(timeout=2.0)
            except OSError:
                pass
        if self._opencode_log_fh is not None:
            try:
                self._opencode_log_fh.close()
            except OSError:
                pass
            self._opencode_log_fh = None

    def _opencode_env(self, profile: str | None = None) -> tuple[dict[str, str], str, str]:
        cfg = load_settings()
        prof_mode = profile or str(cfg.get("opencode_profile") or "infinite")
        env = os.environ.copy()
        if prof_mode == "infinite" and INFINITE_UI_ROOT.is_dir():
            for name in ("home", "config", "data", "cache"):
                (INFINITE_UI_ROOT / name).mkdir(parents=True, exist_ok=True)
            env["HOME"] = str(INFINITE_UI_ROOT / "home")
            env["XDG_CONFIG_HOME"] = str(INFINITE_UI_ROOT / "config")
            env["XDG_DATA_HOME"] = str(INFINITE_UI_ROOT / "data")
            env["XDG_CACHE_HOME"] = str(INFINITE_UI_ROOT / "cache")
            env["OPENCODE_CONFIG_DIR"] = str(INFINITE_OPENCODE_CONFIG_DIR)
        proxy_url = self.active_proxy_url()
        if not proxy_url and str(cfg.get("egress_mode") or "infinite") == "infinite" and self.profile()["configured"]:
            t_res = self.start_tunnel()
            if t_res.get("ok"):
                proxy_url = str(t_res.get("proxy_url") or "")
        if proxy_url:
            env["HTTP_PROXY"] = env["HTTPS_PROXY"] = env["ALL_PROXY"] = proxy_url
            env["NO_PROXY"] = env["no_proxy"] = "127.0.0.1,localhost,::1"
        return env, prof_mode, proxy_url or ""

    def pair_opencode(self, profile: str | None = None) -> dict[str, Any]:
        with self._lock:
            oc = which_bin("opencode")
            if not oc:
                return {"ok": False, "needs_install": True, "error": "OpenCode ainda não está instalado."}
            env, prof_mode, proxy_url = self._opencode_env(profile)
            try:
                proc = subprocess.run([oc, "pair"], capture_output=True, text=True, env=env, timeout=25)
            except Exception as exc:
                return {"ok": False, "error": f"Falha ao parear OpenCode: {exc}"}
            output = (proc.stdout or "") + "\n" + (proc.stderr or "")
            m = re.search(r"https?://127\.0\.0\.1:\d+/auth/connect/[A-Za-z0-9_\-]+", output)
            if not m:
                m = re.search(r"https?://127\.0\.0\.1:\d+[^\s]*", output)
            if not m:
                return {"ok": False, "error": (output.strip()[:180] or "Não foi possível gerar link de acesso do OpenCode.")}
            url = m.group(0).strip()
            parsed = urllib.parse.urlparse(url)
            if parsed.port:
                self._opencode_port = parsed.port
            self._last_pair_url = url
            record_event("opencode", f"OpenCode pareado ({prof_mode}) em :{self._opencode_port}", "ok")
            return {
                "ok": True,
                "running": True,
                "url": url,
                "port": self._opencode_port,
                "proxy": proxy_url or "direct",
                "profile": prof_mode,
                "message": "OpenCode pronto — abrindo no navegador.",
            }

    def start_opencode_web(self, port: int | None = None, profile: str | None = None) -> dict[str, Any]:
        res = self.pair_opencode(profile=profile)
        if res.get("ok") or res.get("needs_install"):
            return res
        with self._lock:
            cfg = load_settings()
            port = int(port or cfg.get("opencode_web_port") or 4096)
            self._opencode_port = port
            url = f"http://127.0.0.1:{port}"
            oc = which_bin("opencode")
            if not oc:
                return {"ok": False, "needs_install": True, "error": "OpenCode não instalado."}
            env, prof_mode, proxy_url = self._opencode_env(profile)
            ensure_app_dirs()
            log_fh = OPENCODE_WEB_LOG.open("ab")
            try:
                proc = subprocess.Popen(
                    [oc, "serve", "--hostname", "127.0.0.1", "--port", str(port)],
                    stdout=log_fh, stderr=log_fh, env=env, cwd=str(Path.home()),
                )
            except OSError as exc:
                log_fh.close()
                return {"ok": False, "error": f"Falha ao iniciar opencode serve: {exc}"}
            self._opencode_proc = proc
            self._opencode_log_fh = log_fh
            deadline = time.monotonic() + 12.0
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    detail = tail_file(OPENCODE_WEB_LOG, max_lines=8)
                    self._cleanup_opencode_unlocked()
                    return {"ok": False, "error": f"opencode serve encerrou: {detail or 'sem saída'}"}
                if _port_open("127.0.0.1", port, timeout=0.3):
                    break
                time.sleep(0.2)
            record_event("opencode", f"OpenCode Web em {url} ({prof_mode})", "ok")
            return {"ok": True, "running": True, "url": url, "port": port, "proxy": proxy_url or "direct", "profile": prof_mode, "message": f"OpenCode Web em {url}"}

    def stop_opencode_web(self) -> dict[str, Any]:
        with self._lock:
            self._cleanup_opencode_unlocked()
            oc = which_bin("opencode")
            if oc:
                for prof in ("infinite", "standard"):
                    try:
                        env, _, _ = self._opencode_env(prof)
                        subprocess.run([oc, "service", "stop"], capture_output=True, env=env, timeout=6)
                    except Exception:
                        pass
            self._last_pair_url = ""
            record_event("opencode", "OpenCode Web parado.", "info")
            return {"ok": True, "running": False, "message": "OpenCode parado."}

    def install_opencode(self) -> dict[str, Any]:
        with self._lock:
            if which_bin("opencode"):
                self._opencode_version_cache = None
                return {"ok": True, "installed": True, "message": f"OpenCode já instalado ({self.opencode_version()})."}
            if self._install_job["running"]:
                return {"ok": True, "running": True, "message": "Instalação já em andamento…"}
            self._install_job = {"running": True, "ok": False, "message": "Baixando OpenCode v2.4.5…"}

        def _run() -> None:
            script = Path(__file__).resolve().parent.parent / "install.sh"
            try:
                env = os.environ.copy()
                env["OPENZAZ_SKIP_DEPS"] = "1"
                proc = subprocess.run(["bash", str(script)], capture_output=True, text=True, env=env, timeout=240)
                ok = proc.returncode == 0 and bool(which_bin("opencode"))
                self._opencode_version_cache = None
                msg = f"OpenCode {self.opencode_version()} instalado!" if ok else ((proc.stderr or proc.stdout).strip()[-180:] or "Falha na instalação.")
                with self._lock:
                    self._install_job = {"running": False, "ok": ok, "message": msg}
                record_event("opencode", msg, "ok" if ok else "bad")
            except Exception as exc:
                with self._lock:
                    self._install_job = {"running": False, "ok": False, "message": str(exc)[:160]}

        threading.Thread(target=_run, daemon=True).start()
        return {"ok": True, "running": True, "message": "Instalando OpenCode v2.4.5…"}

    def install_opencode_status(self) -> dict[str, Any]:
        with self._lock:
            return dict(self._install_job)

    def set_wakelock(self, enable: bool) -> dict[str, Any]:
        cmd = which_bin("termux-wake-lock" if enable else "termux-wake-unlock")
        if not cmd:
            return {"ok": False, "error": "termux-wake-lock indisponível."}
        try:
            proc = subprocess.run([cmd], capture_output=True, text=True, timeout=5)
            if proc.returncode != 0:
                return {"ok": False, "error": (proc.stderr or "falha").strip()}
            save_settings({"wakelock_enabled": bool(enable)})
            record_event("termux", f"Wake-lock {'ativo' if enable else 'desligado'}.", "info")
            return {"ok": True, "enabled": bool(enable), "message": f"Wake-lock {'ativo' if enable else 'desligado'}."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_url(self, url: str) -> dict[str, Any]:
        parsed = urllib.parse.urlparse(str(url or "").strip())
        if parsed.scheme not in ("http", "https"):
            return {"ok": False, "error": "URL inválida."}
        opener = which_bin("termux-open-url")
        if not opener:
            return {"ok": True, "opened_server": False, "url": url}
        try:
            subprocess.Popen([opener, url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {"ok": True, "opened_server": True, "url": url}
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    def list_opencode_models(self) -> dict[str, Any]:
        oc = which_bin("opencode")
        if not oc:
            return {"ok": False, "models": [], "error": "opencode ausente."}
        try:
            proc = subprocess.run([oc, "models"], capture_output=True, text=True, timeout=10)
            lines = [ln.strip() for ln in (proc.stdout or "").splitlines() if ln.strip()]
            return {"ok": True, "models": lines[:120], "count": len(lines)}
        except Exception as exc:
            return {"ok": False, "models": [], "error": str(exc)}

    def doctor(self) -> dict[str, Any]:
        bins = detect_termux_binaries()
        prof = self.profile()
        rs = self.route_state()
        checks: list[dict[str, Any]] = [
            {"name": "OpenCode CLI", "ok": bool(bins["opencode"]), "detail": self.opencode_version() or "ausente"},
            {"name": "Infinite Termux [by Zaz]", "ok": bool(bins["infinite-termux"]), "detail": bins["infinite-termux"] or "ausente"},
            {"name": "infinite-tunnel", "ok": bool(bins["infinite-tunnel"]), "detail": bins["infinite-tunnel"] or "ausente"},
            {"name": "Perfil Route64 /56", "ok": bool(prof["configured"]), "detail": f"{prof['prefix']} ({prof['lanes_total']})" if prof["configured"] else "rode infinite-termux setup"},
            {"name": "AGENTS.md (Infinite)", "ok": (INFINITE_OPENCODE_CONFIG_DIR / "AGENTS.md").is_file(), "detail": "ok" if (INFINITE_OPENCODE_CONFIG_DIR / "AGENTS.md").is_file() else "ausente"},
            {"name": "AGENTS.md (OpenCode)", "ok": (OPENCODE_CONFIG_DIR / "AGENTS.md").is_file(), "detail": "ok" if (OPENCODE_CONFIG_DIR / "AGENTS.md").is_file() else "ausente"},
            {"name": "Termux API (wake/open)", "ok": bool(bins["termux-wake-lock"] and bins["termux-open-url"]), "detail": "ok"},
        ]
        if bins["infinite-tunnel"] and prof["configured"]:
            try:
                p = subprocess.run([bins["infinite-tunnel"], "-config", prof["tunnel_conf"], "-check"], capture_output=True, text=True, timeout=8)
                checks.append({"name": "WireGuard tunnel.conf", "ok": p.returncode == 0, "detail": "válido" if p.returncode == 0 else (p.stderr or p.stdout).strip()[:120]})
            except Exception as exc:
                checks.append({"name": "WireGuard tunnel.conf", "ok": False, "detail": str(exc)})
            try:
                conf_txt = Path(prof["tunnel_conf"]).read_text(encoding="utf-8", errors="replace")
                has_dns = bool(re.search(r"^\s*DNS\s*=\s*\S+", conf_txt, re.IGNORECASE | re.MULTILINE))
                checks.append({
                    "name": "DNS no tunnel.conf",
                    "ok": has_dns,
                    "detail": "ok" if has_dns else "sem linha DNS= (pode causar timeout/502 em IPv6-only)",
                })
            except OSError:
                pass
        return {"ok": True, "all_ok": all(c["ok"] for c in checks), "checks": checks, "current_lane": rs["current_lane"], "spent_count": len(rs["spent"])}

    def snapshot(self) -> dict[str, Any]:
        prof = self.profile()
        rs = self.route_state()
        status_map = self.lane_status_map()
        bins = detect_termux_binaries()
        cur_lane = rs["current_lane"]
        cur_idx = prof["lanes"].index(cur_lane) if cur_lane in prof["lanes"] else -1
        cur_meta = status_map["results"].get(cur_lane, {}) if cur_lane else {}
        with self._lock:
            t_run = self.tunnel_running()
            t_port = self._tunnel_port if t_run else None
            uptime = int(time.time() - self._tunnel_started_at) if t_run and self._tunnel_started_at else 0
            exit_ip = self._last_exit_ip or str(cur_meta.get("exit") or "")
            lat_ms = self._last_latency_ms or int(cur_meta.get("ms") or 0)
            hops = self._hops
            oc_web = self.opencode_web_running()
            oc_port = self._opencode_port
        return {
            "configured": prof["configured"],
            "prefix": prof["prefix"],
            "endpoint": prof["endpoint"],
            "address": prof["address"],
            "lanes_total": prof["lanes_total"],
            "lanes_spent": len(rs["spent"]),
            "lanes_free": max(0, prof["lanes_total"] - len(rs["spent"])),
            "current_lane": cur_lane,
            "current_index": cur_idx,
            "tunnel_running": t_run,
            "tunnel_port": t_port,
            "proxy_url": f"http://127.0.0.1:{t_port}" if t_port else "",
            "uptime_s": uptime,
            "exit_ip": exit_ip,
            "latency_ms": lat_ms,
            "hops": hops,
            "opencode_installed": bool(bins["opencode"]),
            "opencode_version": self.opencode_version(),
            "opencode_web_running": oc_web,
            "opencode_web_url": self._last_pair_url or f"http://127.0.0.1:{oc_port}",
            "opencode_install_job": self.install_opencode_status(),
            "infinite_installed": bool(bins["infinite-termux"] and bins["infinite-tunnel"]),
            "wakelock_available": bool(bins["termux-wake-lock"]),
            "test_job": self.lane_test_status(),
        }

    def shutdown(self) -> None:
        with self._lock:
            self._cleanup_opencode_unlocked()
            self._cleanup_tunnel_unlocked()
