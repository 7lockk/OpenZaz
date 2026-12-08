# openzaz/openzaz/android_re.py
# Python 3.11+ / android_re.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import time
from pathlib import Path
from typing import Any

from .backups import record_backup
from .paths import (
    INFINITE_OPENCODE_CONFIG_DIR,
    OPENCODE_CONFIG_DIR,
    PROJECT_ROOT,
    atomic_write_json,
    atomic_write_text,
    record_event,
)

TOOLKIT_DIR = PROJECT_ROOT / "android-re-toolkit"
SKILL_NAME = "android-reverse-engineering"
AGENT_NAME = "android-reverse-engineer"
AGENT_CONFIG_FILE = TOOLKIT_DIR / "config" / "opencode-agent.json"
ROUTING_FILE = TOOLKIT_DIR / "config" / "routing-instructions.md"
AGENT_MD_SRC = TOOLKIT_DIR / "agents" / f"{AGENT_NAME}.md"
DETECT_SCRIPT = TOOLKIT_DIR / "scripts" / "detect_tools.py"


def _target_opencode_dirs() -> list[Path]:
    dirs = [OPENCODE_CONFIG_DIR]
    if INFINITE_OPENCODE_CONFIG_DIR.is_dir() and INFINITE_OPENCODE_CONFIG_DIR != OPENCODE_CONFIG_DIR:
        dirs.append(INFINITE_OPENCODE_CONFIG_DIR)
    return dirs


def _read_json_obj(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _sync_skill_dir(dst_skill_dir: Path) -> None:
    dst_skill_dir.mkdir(parents=True, exist_ok=True)
    # Copy SKILL.md, references/, scripts/, config/ cleanly so OpenCode reads real files reliably
    shutil.copy2(TOOLKIT_DIR / "SKILL.md", dst_skill_dir / "SKILL.md")
    for sub in ("references", "scripts", "config"):
        src_sub = TOOLKIT_DIR / sub
        dst_sub = dst_skill_dir / sub
        if src_sub.is_dir():
            if dst_sub.exists():
                shutil.rmtree(dst_sub)
            shutil.copytree(src_sub, dst_sub)
            if sub == "scripts":
                for sc in dst_sub.glob("*.py"):
                    try:
                        os.chmod(sc, 0o755)
                    except OSError:
                        pass


def _is_installed_in(cfg_dir: Path) -> bool:
    skill_ok = (cfg_dir / "skills" / SKILL_NAME / "SKILL.md").is_file()
    agent_md_ok = (cfg_dir / "agents" / f"{AGENT_NAME}.md").is_file()
    cfg = _read_json_obj(cfg_dir / "opencode.json")
    agents_map = cfg.get("agents") if isinstance(cfg.get("agents"), dict) else {}
    agent_cfg_ok = AGENT_NAME in agents_map
    return skill_ok and (agent_md_ok or agent_cfg_ok)


class AndroidREModule:
    """Manages installation, ADB gating, and real tool detection for the OpenCode Android RE module."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._tools_cache: dict[str, Any] | None = None
        self._tools_ts: float = 0.0

    def detect_tools(self, force: bool = False) -> dict[str, Any]:
        now = time.monotonic()
        with self._lock:
            if not force and self._tools_cache is not None and (now - self._tools_ts) < 30.0:
                return self._tools_cache
        if not DETECT_SCRIPT.is_file():
            return {"ok": False, "error": "detect_tools.py ausente."}
        try:
            proc = subprocess.run(
                [sys.executable, str(DETECT_SCRIPT), "--json"],
                capture_output=True,
                text=True,
                timeout=15.0,
            )
            if proc.returncode != 0:
                return {"ok": False, "error": (proc.stderr or proc.stdout).strip()[:200]}
            parsed = json.loads(proc.stdout)
            with self._lock:
                self._tools_cache = parsed
                self._tools_ts = time.monotonic()
            return parsed
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:180]}

    def status(self, *, adb_connected: bool = False) -> dict[str, Any]:
        targets = _target_opencode_dirs()
        installed_dirs = [str(d) for d in targets if _is_installed_in(d)]
        installed = bool(installed_dirs)
        tools_summary = self._tools_cache.get("summary") if isinstance(self._tools_cache, dict) else None
        return {
            "ok": True,
            "toolkit_present": (TOOLKIT_DIR / "SKILL.md").is_file(),
            "skill_id": SKILL_NAME,
            "agent_id": AGENT_NAME,
            "installed": installed,
            "installed_in": installed_dirs,
            "adb_required": True,
            "adb_connected": bool(adb_connected),
            "unlocked": bool(adb_connected),
            "tools_summary": tools_summary,
        }

    def install(self, *, adb_connected: bool = False, force: bool = False) -> dict[str, Any]:
        if not (TOOLKIT_DIR / "SKILL.md").is_file() or not AGENT_CONFIG_FILE.is_file():
            return {"ok": False, "error": "Arquivos do android-re-toolkit não encontrados."}
        if not adb_connected and not force:
            return {
                "ok": False,
                "requires_adb": True,
                "error": "Faça o pareamento ADB primeiro (Mais → ADB Pair) para ativar o módulo Android RE no OpenCode.",
            }

        agent_meta = _read_json_obj(AGENT_CONFIG_FILE)
        agent_cfg = agent_meta.get("agent_config")
        if not isinstance(agent_cfg, dict):
            return {"ok": False, "error": "Configuração do agente inválida."}

        installed_paths: list[str] = []
        with self._lock:
            for cfg_dir in _target_opencode_dirs():
                cfg_dir.mkdir(parents=True, exist_ok=True)
                skill_dir = cfg_dir / "skills" / SKILL_NAME
                _sync_skill_dir(skill_dir)

                # Write standalone agent markdown file for OpenCode agent discovery
                agents_dir = cfg_dir / "agents"
                agents_dir.mkdir(parents=True, exist_ok=True)
                if AGENT_MD_SRC.is_file():
                    shutil.copy2(AGENT_MD_SRC, agents_dir / f"{AGENT_NAME}.md")

                # Build concrete routing instruction copy with absolute script paths for this OpenCode config dir
                routing_dst = skill_dir / "config" / "routing-instructions.md"
                routing_text = ROUTING_FILE.read_text(encoding="utf-8").replace(
                    "<SKILL_DIR>", str(skill_dir)
                )
                atomic_write_text(routing_dst, routing_text, mode=0o644)

                # Merge cleanly into opencode.json (preserving existing plugins/providers/mcp)
                oc_json = cfg_dir / "opencode.json"
                if oc_json.is_file():
                    try:
                        record_backup(
                            name="opencode.json",
                            target_path=oc_json,
                            before=oc_json.read_bytes(),
                            kind="config",
                            reason="before android-re install",
                        )
                    except OSError:
                        pass
                data = _read_json_obj(oc_json)
                if "$schema" not in data:
                    data["$schema"] = "https://opencode.ai/config.json"

                agents_map = data.get("agents") if isinstance(data.get("agents"), dict) else {}
                concrete_agent_cfg = dict(agent_cfg)
                concrete_agent_cfg["system"] = (
                    str(agent_cfg.get("system") or "")
                    + f"\n\nDiretório real dos scripts executáveis desta skill: `{skill_dir / 'scripts'}`."
                )
                agents_map[AGENT_NAME] = concrete_agent_cfg
                data["agents"] = agents_map

                instructions = data.get("instructions") if isinstance(data.get("instructions"), list) else []
                r_str = str(routing_dst)
                if r_str not in instructions:
                    instructions.append(r_str)
                data["instructions"] = instructions

                atomic_write_json(oc_json, data, mode=0o644)
                installed_paths.append(str(cfg_dir))

        record_event("android_re", f"Módulo Android RE ativado no OpenCode ({len(installed_paths)} perfil).", "ok")
        return {
            "ok": True,
            "installed": True,
            "installed_in": installed_paths,
            "skill_id": SKILL_NAME,
            "agent_id": AGENT_NAME,
            "message": "Skill + Agente Android Reverse Engineer ativados no OpenCode!",
        }

    def uninstall(self) -> dict[str, Any]:
        removed_from: list[str] = []
        with self._lock:
            for cfg_dir in _target_opencode_dirs():
                changed = False
                skill_dir = cfg_dir / "skills" / SKILL_NAME
                if skill_dir.exists():
                    shutil.rmtree(skill_dir, ignore_errors=True)
                    changed = True
                agent_md = cfg_dir / "agents" / f"{AGENT_NAME}.md"
                if agent_md.exists():
                    agent_md.unlink(missing_ok=True)
                    changed = True

                oc_json = cfg_dir / "opencode.json"
                if oc_json.is_file():
                    data = _read_json_obj(oc_json)
                    agents_map = data.get("agents")
                    if isinstance(agents_map, dict) and AGENT_NAME in agents_map:
                        agents_map.pop(AGENT_NAME, None)
                        if not agents_map:
                            data.pop("agents", None)
                        changed = True
                    instructions = data.get("instructions")
                    if isinstance(instructions, list):
                        filtered = [i for i in instructions if SKILL_NAME not in str(i)]
                        if len(filtered) != len(instructions):
                            if filtered:
                                data["instructions"] = filtered
                            else:
                                data.pop("instructions", None)
                            changed = True
                    if changed:
                        atomic_write_json(oc_json, data, mode=0o644)
                if changed:
                    removed_from.append(str(cfg_dir))

        record_event("android_re", "Módulo Android RE desativado no OpenCode.", "info")
        return {
            "ok": True,
            "installed": False,
            "removed_from": removed_from,
            "message": "Módulo Android RE removido do OpenCode.",
        }
