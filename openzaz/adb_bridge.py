# openzaz/openzaz/adb_bridge.py
# Python 3.11+ / adb_bridge.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import re
import subprocess
import threading
from typing import Any

from .paths import load_settings, record_event, save_settings, which_bin

HOST_PORT_RE = re.compile(r"^[a-zA-Z0-9._-]+:\d{2,5}$")
PORT_ONLY_RE = re.compile(r"^\d{2,5}$")
CODE_RE = re.compile(r"^\d{6}$")


class AdbBridge:
    """Optional Wireless ADB pairing & local device control for Termux."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._install_job: dict[str, Any] = {"running": False, "ok": None, "message": ""}

    @staticmethod
    def _normalize_addr(raw: str) -> str:
        s = (raw or "").strip()
        if PORT_ONLY_RE.match(s):
            return f"127.0.0.1:{s}"
        if HOST_PORT_RE.match(s):
            return s
        return ""

    def _adb_bin(self) -> str:
        return which_bin("adb") or ""

    def list_devices(self) -> list[dict[str, str]]:
        adb = self._adb_bin()
        if not adb:
            return []
        try:
            proc = subprocess.run([adb, "devices", "-l"], capture_output=True, text=True, timeout=6)
            if proc.returncode != 0:
                return []
            out: list[dict[str, str]] = []
            for line in proc.stdout.splitlines()[1:]:
                line = line.strip()
                if not line or line.startswith("*"):
                    continue
                parts = line.split()
                if len(parts) < 2:
                    continue
                serial, state = parts[0], parts[1]
                model = ""
                for tok in parts[2:]:
                    if tok.startswith("model:"):
                        model = tok.split(":", 1)[1].replace("_", " ")
                        break
                out.append({"serial": serial, "state": state, "model": model})
            return out
        except Exception:
            return []

    def status(self) -> dict[str, Any]:
        cfg = load_settings()
        adb = self._adb_bin()
        enabled = bool(cfg.get("adb_enabled", False))
        devices = self.list_devices() if (adb and enabled) else []
        with self._lock:
            job = dict(self._install_job)
        return {
            "ok": True,
            "enabled": enabled,
            "installed": bool(adb),
            "adb_path": adb,
            "devices": devices,
            "connected": any(d.get("state") == "device" for d in devices),
            "install_job": job,
        }

    def set_enabled(self, enabled: bool) -> dict[str, Any]:
        save_settings({"adb_enabled": bool(enabled)})
        record_event("adb", f"ADB {'ativado' if enabled else 'desativado'}.", "info")
        return self.status()

    def install_adb(self) -> dict[str, Any]:
        if self._adb_bin():
            return {"ok": True, "installed": True, "message": "ADB já está instalado."}
        pkg = which_bin("pkg") or which_bin("apt-get")
        if not pkg:
            return {"ok": False, "error": "Gerenciador pkg não encontrado no Termux."}

        with self._lock:
            if self._install_job["running"]:
                return {"ok": True, "running": True, "message": self._install_job["message"]}
            self._install_job = {"running": True, "ok": None, "message": "Instalando android-tools (adb)…"}

        def _worker() -> None:
            try:
                proc = subprocess.run(
                    [pkg, "install", "-y", "android-tools"],
                    capture_output=True,
                    text=True,
                    timeout=180,
                )
                ok = proc.returncode == 0 and bool(self._adb_bin())
                msg = "ADB instalado com sucesso." if ok else ((proc.stderr or proc.stdout or "Falha ao instalar android-tools.").strip()[-180:])
                with self._lock:
                    self._install_job = {"running": False, "ok": ok, "message": msg}
                record_event("adb", msg, "ok" if ok else "err")
            except Exception as exc:
                with self._lock:
                    self._install_job = {"running": False, "ok": False, "message": str(exc)[:160]}

        threading.Thread(target=_worker, daemon=True).start()
        return {"ok": True, "running": True, "message": "Instalando android-tools…"}

    def pair(self, host_port: str, code: str) -> dict[str, Any]:
        adb = self._adb_bin()
        if not adb:
            return {"ok": False, "error": "ADB não instalado. Toque em Instalar ADB primeiro."}
        addr = self._normalize_addr(host_port)
        clean_code = re.sub(r"\s+", "", code or "")
        if not addr:
            return {"ok": False, "error": "Informe a porta (ex: 37123) ou IP:porta (ex: 127.0.0.1:37123)."}
        if not CODE_RE.match(clean_code):
            return {"ok": False, "error": "O código de pareamento precisa ter 6 números."}
        try:
            proc = subprocess.run([adb, "pair", addr, clean_code], capture_output=True, text=True, timeout=18)
            out = f"{proc.stdout}\n{proc.stderr}".strip()
            ok = proc.returncode == 0 and "successfully paired" in out.lower()
            if ok:
                record_event("adb", f"Pareado com {addr}", "ok")
                return {"ok": True, "message": f"Pareado com {addr}! Agora conecte usando a porta principal."}
            return {"ok": False, "error": out[:200] or "Falha ao parear. Confira a porta e o código."}
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Tempo esgotado. Mantenha a tela de Depuração por Wi-Fi aberta."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def connect(self, host_port: str) -> dict[str, Any]:
        adb = self._adb_bin()
        if not adb:
            return {"ok": False, "error": "ADB não instalado."}
        addr = self._normalize_addr(host_port)
        if not addr:
            return {"ok": False, "error": "Informe a porta de conexão (ex: 41234) ou IP:porta."}
        try:
            proc = subprocess.run([adb, "connect", addr], capture_output=True, text=True, timeout=15)
            out = f"{proc.stdout}\n{proc.stderr}".strip()
            ok = proc.returncode == 0 and ("connected to" in out.lower() or "already connected" in out.lower())
            if ok:
                record_event("adb", f"Conectado em {addr}", "ok")
                return {"ok": True, "message": f"Conectado em {addr}!", "devices": self.list_devices()}
            return {"ok": False, "error": out[:200] or "Não foi possível conectar."}
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Tempo esgotado ao conectar."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def disconnect(self, serial: str | None = None) -> dict[str, Any]:
        adb = self._adb_bin()
        if not adb:
            return {"ok": True, "message": "ADB desconectado.", "devices": []}
        cmd = [adb, "disconnect"]
        if serial and HOST_PORT_RE.match(serial.strip()):
            cmd.append(serial.strip())
        try:
            subprocess.run(cmd, capture_output=True, text=True, timeout=8)
        except Exception:
            pass
        record_event("adb", "ADB desconectado.", "info")
        return {"ok": True, "message": "Desconectado.", "devices": self.list_devices()}

    def quick_action(self, action: str) -> dict[str, Any]:
        adb = self._adb_bin()
        if not adb:
            return {"ok": False, "error": "ADB não instalado."}
        devices = [d for d in self.list_devices() if d.get("state") == "device"]
        if not devices:
            return {"ok": False, "error": "Nenhum aparelho conectado via ADB."}
        serial = devices[0]["serial"]
        act = (action or "").strip().lower()
        if act == "device_info":
            cmd = [adb, "-s", serial, "shell", "echo Model: $(getprop ro.product.model); echo Android: $(getprop ro.build.version.release); wm size; dumpsys battery | grep -E 'level|status'"]
        elif act == "fix_phantom":
            cmd = [adb, "-s", serial, "shell", "settings put global settings_enable_monitor_phantom_procs false && echo 'OK: phantom process killer desativado.'"]
        else:
            return {"ok": False, "error": "Ação desconhecida."}
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=12)
            out = (proc.stdout or proc.stderr or "").strip()
            return {"ok": proc.returncode == 0, "output": out[:800], "message": "Comando executado." if proc.returncode == 0 else (out[:160] or "Falha no comando.")}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}
