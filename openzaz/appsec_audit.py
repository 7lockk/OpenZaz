# openzaz/openzaz/appsec_audit.py
# Python 3.11+ / appsec_audit.py / Termux Android ARM64 / OpenZaz
from __future__ import annotations

import json
import os
import shutil
import threading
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

TOOLKIT_DIR = PROJECT_ROOT / "appsec-audit-toolkit"
SKILL_NAME = "appsec-defensive-audit"
AGENT_NAME = "appsec-auditor"
AGENT_CONFIG_FILE = TOOLKIT_DIR / "config" / "opencode-agent.json"
ROUTING_FILE = TOOLKIT_DIR / "config" / "routing-instructions.md"
AGENT_MD_SRC = TOOLKIT_DIR / "agents" / f"{AGENT_NAME}.md"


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
    return skill_ok and (agent_md_ok or AGENT_NAME in agents_map)


class AppSecAuditModule:
    """Manages installation of the defensive AppSec Audit Skill + Agent inside OpenCode."""

    def __init__(self) -> None:
        self._lock = threading.RLock()

    def status(self) -> dict[str, Any]:
        targets = _target_opencode_dirs()
        installed_dirs = [str(d) for d in targets if _is_installed_in(d)]
        return {
            "ok": True,
            "toolkit_present": (TOOLKIT_DIR / "SKILL.md").is_file(),
            "skill_id": SKILL_NAME,
            "agent_id": AGENT_NAME,
            "installed": bool(installed_dirs),
            "installed_in": installed_dirs,
            "scripts": ["code_audit.py", "dep_audit.py", "api_headers_audit.py", "generate_audit_report.py"],
        }

    def install(self) -> dict[str, Any]:
        if not (TOOLKIT_DIR / "SKILL.md").is_file() or not AGENT_CONFIG_FILE.is_file():
            return {"ok": False, "error": "Arquivos do appsec-audit-toolkit não encontrados."}
        agent_meta = _read_json_obj(AGENT_CONFIG_FILE)
        agent_cfg = agent_meta.get("agent_config")
        if not isinstance(agent_cfg, dict):
            return {"ok": False, "error": "Configuração do agente AppSec inválida."}

        installed_paths: list[str] = []
        with self._lock:
            for cfg_dir in _target_opencode_dirs():
                cfg_dir.mkdir(parents=True, exist_ok=True)
                skill_dir = cfg_dir / "skills" / SKILL_NAME
                _sync_skill_dir(skill_dir)

                agents_dir = cfg_dir / "agents"
                agents_dir.mkdir(parents=True, exist_ok=True)
                if AGENT_MD_SRC.is_file():
                    shutil.copy2(AGENT_MD_SRC, agents_dir / f"{AGENT_NAME}.md")

                routing_dst = skill_dir / "config" / "routing-instructions.md"
                routing_text = ROUTING_FILE.read_text(encoding="utf-8").replace(
                    "<SKILL_DIR>", str(skill_dir)
                )
                atomic_write_text(routing_dst, routing_text, mode=0o644)

                oc_json = cfg_dir / "opencode.json"
                if oc_json.is_file():
                    try:
                        record_backup(
                            name="opencode.json",
                            target_path=oc_json,
                            before=oc_json.read_bytes(),
                            kind="config",
                            reason="before appsec-audit install",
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

        record_event("appsec", f"AppSec Audit ativado no OpenCode ({len(installed_paths)} perfil).", "ok")
        return {
            "ok": True,
            "installed": True,
            "installed_in": installed_paths,
            "skill_id": SKILL_NAME,
            "agent_id": AGENT_NAME,
            "message": "Skill + Agente AppSec Auditor ativados no OpenCode!",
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

        record_event("appsec", "AppSec Audit desativado no OpenCode.", "info")
        return {
            "ok": True,
            "installed": False,
            "removed_from": removed_from,
            "message": "AppSec Audit removido do OpenCode.",
        }
