# openzaz/openzaz/tor_bridge.py
# Python 3.11+ / tor_bridge.py / Termux Android ARM64 / OpenZaz
from __future__ import annotations

import os
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

from .paths import APP_DATA_DIR, LOGS_DIR, ensure_app_dirs, record_event, tail_file, which_bin

TOR_DIR = APP_DATA_DIR / "tor"
TOR_LOG = LOGS_DIR / "tor.log"
TOR_SOCKS_PORT = 9055
TOR_CTRL_PORT = 9056


def _port_open(host: str, port: int, timeout: float = 0.35) -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(timeout)
    try:
        return s.connect_ex((host, port)) == 0
    except OSError:
        return False
    finally:
        s.close()


class TorBridge:
    """Zero-root local Tor SOCKS5 egress for Termux with 1-tap NEWNYM circuit rotation."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._proc: subprocess.Popen[bytes] | None = None
        self._log_fh = None
        self._started_at: float = 0.0
        self._hops: int = 0
        self._install_job: dict[str, Any] = {"running": False, "ok": None, "message": ""}

    def _tor_bin(self) -> str:
        return which_bin("tor") or ""

    def running(self) -> bool:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                return _port_open("127.0.0.1", TOR_SOCKS_PORT, timeout=0.25)
            if self._proc is not None and self._proc.poll() is not None:
                self._cleanup_unlocked()
            return _port_open("127.0.0.1", TOR_SOCKS_PORT, timeout=0.25)

    def active_url(self) -> str | None:
        return f"socks5h://127.0.0.1:{TOR_SOCKS_PORT}" if self.running() else None

    def _cleanup_unlocked(self) -> None:
        proc = self._proc
        self._proc = None
        self._started_at = 0.0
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
        if self._log_fh is not None:
            try:
                self._log_fh.close()
            except OSError:
                pass
            self._log_fh = None

    def install(self) -> dict[str, Any]:
        if self._tor_bin():
            return {"ok": True, "installed": True, "message": "Tor já está instalado."}
        pkg = which_bin("pkg") or which_bin("apt-get")
        if not pkg:
            return {"ok": False, "error": "Gerenciador pkg não encontrado."}
        with self._lock:
            if self._install_job["running"]:
                return {"ok": True, "running": True, "message": self._install_job["message"]}
            self._install_job = {"running": True, "ok": None, "message": "Instalando Tor no Termux…"}

        def _worker() -> None:
            try:
                proc = subprocess.run([pkg, "install", "-y", "tor"], capture_output=True, text=True, timeout=180)
                ok = proc.returncode == 0 and bool(self._tor_bin())
                msg = "Tor instalado com sucesso." if ok else ((proc.stderr or proc.stdout or "Falha ao instalar tor.").strip()[-180:])
                with self._lock:
                    self._install_job = {"running": False, "ok": ok, "message": msg}
                record_event("tor", msg, "ok" if ok else "bad")
            except Exception as exc:
                with self._lock:
                    self._install_job = {"running": False, "ok": False, "message": str(exc)[:160]}

        threading.Thread(target=_worker, daemon=True).start()
        return {"ok": True, "running": True, "message": "Instalando Tor…"}

    def start(self) -> dict[str, Any]:
        with self._lock:
            if self.running():
                return {
                    "ok": True,
                    "running": True,
                    "proxy_url": f"socks5h://127.0.0.1:{TOR_SOCKS_PORT}",
                    "message": f"Tor ativo em 127.0.0.1:{TOR_SOCKS_PORT}",
                }
            tor_bin = self._tor_bin()
            if not tor_bin:
                return {"ok": False, "needs_install": True, "error": "Tor não instalado. Toque em Instalar Tor."}

            ensure_app_dirs()
            TOR_DIR.mkdir(parents=True, exist_ok=True)
            try:
                os.chmod(TOR_DIR, 0o700)
            except OSError:
                pass

            cookie_file = TOR_DIR / "control_auth_cookie"
            torrc = TOR_DIR / "torrc"
            torrc.write_text(
                f"DataDirectory {TOR_DIR}\n"
                f"SocksPort 127.0.0.1:{TOR_SOCKS_PORT}\n"
                f"ControlPort 127.0.0.1:{TOR_CTRL_PORT}\n"
                f"CookieAuthentication 1\n"
                f"CookieAuthFile {cookie_file}\n"
                f"ClientOnly 1\n",
                encoding="utf-8",
            )

            TOR_LOG.parent.mkdir(parents=True, exist_ok=True)
            log_fh = TOR_LOG.open("wb")
            try:
                proc = subprocess.Popen([tor_bin, "-f", str(torrc)], stdout=log_fh, stderr=log_fh)
            except OSError as exc:
                log_fh.close()
                return {"ok": False, "error": f"Falha ao iniciar Tor: {exc}"}

            self._proc = proc
            self._log_fh = log_fh

            # Wait up to 25s for bootstrap 100%
            deadline = time.monotonic() + 25.0
            bootstrapped = False
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    detail = tail_file(TOR_LOG, max_lines=6)
                    self._cleanup_unlocked()
                    return {"ok": False, "error": detail or "Tor encerrou antes de conectar."}
                txt = tail_file(TOR_LOG, max_lines=30)
                if "Bootstrapped 100%" in txt and _port_open("127.0.0.1", TOR_SOCKS_PORT, timeout=0.25):
                    bootstrapped = True
                    break
                time.sleep(0.4)

            if not bootstrapped and not _port_open("127.0.0.1", TOR_SOCKS_PORT, timeout=0.25):
                detail = tail_file(TOR_LOG, max_lines=5)
                self._cleanup_unlocked()
                return {"ok": False, "error": detail or "Tor demorou para conectar."}

            self._started_at = time.time()
            record_event("tor", f"Tor ativo em socks5h://127.0.0.1:{TOR_SOCKS_PORT}", "ok")
            return {
                "ok": True,
                "running": True,
                "bootstrapped": bootstrapped,
                "proxy_url": f"socks5h://127.0.0.1:{TOR_SOCKS_PORT}",
                "message": "Tor conectado!" if bootstrapped else "Tor iniciando em segundo plano…",
            }

    def new_identity(self) -> dict[str, Any]:
        if not self.running():
            return {"ok": False, "error": "Tor está parado."}
        cookie_file = TOR_DIR / "control_auth_cookie"
        if not cookie_file.is_file():
            return {"ok": False, "error": "Cookie de controle do Tor ausente."}
        try:
            cookie_hex = cookie_file.read_bytes().hex()
            with socket.create_connection(("127.0.0.1", TOR_CTRL_PORT), timeout=4.0) as s:
                s.sendall(f"AUTHENTICATE {cookie_hex}\r\n".encode("ascii"))
                if not s.recv(256).startswith(b"250"):
                    return {"ok": False, "error": "Falha ao autenticar no ControlPort do Tor."}
                s.sendall(b"SIGNAL NEWNYM\r\n")
                rep = s.recv(256)
                if not rep.startswith(b"250"):
                    return {"ok": False, "error": rep.decode("utf-8", "replace").strip()}
            with self._lock:
                self._hops += 1
                hops = self._hops
            record_event("tor", f"Novo circuito Tor solicitado (NEWNYM #{hops}).", "ok")
            return {"ok": True, "hops": hops, "message": f"Novo IP Tor solicitado (#{hops})!"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:160]}

    def stop(self) -> dict[str, Any]:
        with self._lock:
            was = self._proc is not None
            self._cleanup_unlocked()
        if was:
            record_event("tor", "Tor parado.", "info")
        return {"ok": True, "running": False, "message": "Tor parado."}

    def status(self) -> dict[str, Any]:
        running = self.running()
        with self._lock:
            job = dict(self._install_job)
            hops = self._hops
            uptime = int(time.time() - self._started_at) if running and self._started_at else 0
        return {
            "ok": True,
            "installed": bool(self._tor_bin()),
            "running": running,
            "proxy_url": f"socks5h://127.0.0.1:{TOR_SOCKS_PORT}" if running else "",
            "socks_port": TOR_SOCKS_PORT,
            "hops": hops,
            "uptime_s": uptime,
            "install_job": job,
        }
