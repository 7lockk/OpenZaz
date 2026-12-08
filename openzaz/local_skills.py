# openzaz/openzaz/local_skills.py
# Python 3.11+ / local_skills.py / Termux Android ARM64 / OpenZaz
from __future__ import annotations

import re
import shutil
import threading
from pathlib import Path
from typing import Any

from .paths import (
    INFINITE_OPENCODE_CONFIG_DIR,
    OPENCODE_CONFIG_DIR,
    atomic_write_text,
    record_event,
)

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,63}$")
MAX_SKILL_BYTES = 512 * 1024


def _target_dirs() -> list[Path]:
    dirs = [OPENCODE_CONFIG_DIR]
    if INFINITE_OPENCODE_CONFIG_DIR.is_dir() and INFINITE_OPENCODE_CONFIG_DIR != OPENCODE_CONFIG_DIR:
        dirs.append(INFINITE_OPENCODE_CONFIG_DIR)
    return dirs


def _slugify(raw: str) -> str:
    s = re.sub(r"[^a-z0-9._-]+", "-", (raw or "").strip().lower()).strip("-._")
    return s[:64]


def _parse_frontmatter(md_text: str, fallback_name: str) -> tuple[str, str]:
    name = fallback_name
    desc = ""
    lines = md_text.splitlines()
    if lines and lines[0].strip() == "---":
        for ln in lines[1:40]:
            s = ln.strip()
            if s == "---":
                break
            if s.lower().startswith("name:"):
                val = s.split(":", 1)[1].strip().strip("\"'")
                if val:
                    name = val
            elif s.lower().startswith("description:"):
                val = s.split(":", 1)[1].strip().strip("\"'")
                if val:
                    desc = val[:220]
    if not desc:
        for ln in lines:
            s = ln.strip()
            if s and not s.startswith(("#", "---")) and ":" not in s[:24]:
                desc = s[:180]
                break
    return name, desc


class LocalSkillsManager:
    """Manage local OpenCode SKILL.md folders: list, import from disk or markdown, toggle on/off, and delete."""

    def __init__(self) -> None:
        self._lock = threading.RLock()

    def list_skills(self) -> dict[str, Any]:
        found: dict[str, dict[str, Any]] = {}
        with self._lock:
            for cfg_dir in _target_dirs():
                for enabled, folder_name in ((True, "skills"), (False, "skills-disabled")):
                    base = cfg_dir / folder_name
                    if not base.is_dir():
                        continue
                    for entry in sorted(base.iterdir(), key=lambda p: p.name.lower()):
                        if not entry.is_dir():
                            continue
                        skill_md = entry / "SKILL.md"
                        if not skill_md.is_file():
                            continue
                        slug = entry.name
                        if slug in found:
                            # If enabled in primary, keep enabled state
                            if enabled:
                                found[slug]["enabled"] = True
                            continue
                        try:
                            text = skill_md.read_text(encoding="utf-8", errors="replace")
                            size = skill_md.stat().st_size
                        except OSError:
                            continue
                        name, desc = _parse_frontmatter(text, slug)
                        found[slug] = {
                            "slug": slug,
                            "name": name,
                            "description": desc,
                            "enabled": enabled,
                            "path": str(entry),
                            "bytes": size,
                            "has_scripts": (entry / "scripts").is_dir(),
                        }
        items = sorted(found.values(), key=lambda x: (0 if x["enabled"] else 1, x["name"].lower()))
        return {
            "ok": True,
            "total": len(items),
            "enabled_count": sum(1 for i in items if i["enabled"]),
            "items": items,
        }

    def import_skill(self, *, source_path: str = "", name: str = "", content: str = "") -> dict[str, Any]:
        src_str = (source_path or "").strip()
        raw_name = (name or "").strip()
        raw_content = (content or "").strip()

        if src_str:
            src = Path(src_str).expanduser()
            if not src.exists():
                return {"ok": False, "error": f"Caminho não encontrado: {src}"}
            if src.is_file():
                if src.name.lower() != "skill.md" and src.suffix.lower() != ".md":
                    return {"ok": False, "error": "Informe uma pasta com SKILL.md ou um arquivo .md."}
                if src.stat().st_size > MAX_SKILL_BYTES:
                    return {"ok": False, "error": "Arquivo muito grande (máx 512KB)."}
                slug = _slugify(raw_name or (src.parent.name if src.name.lower() == "skill.md" else src.stem))
                if not SLUG_RE.match(slug):
                    return {"ok": False, "error": "Nome de skill inválido."}
                md_text = src.read_text(encoding="utf-8", errors="replace")
                with self._lock:
                    for cfg_dir in _target_dirs():
                        dst = cfg_dir / "skills" / slug
                        dst.mkdir(parents=True, exist_ok=True)
                        atomic_write_text(dst / "SKILL.md", md_text, mode=0o644)
                record_event("skills", f"Skill local importada: {slug}", "ok")
                return {"ok": True, "slug": slug, "message": f"Skill `{slug}` importada no OpenCode."}

            skill_md = src / "SKILL.md"
            if not skill_md.is_file():
                return {"ok": False, "error": f"Nenhum SKILL.md encontrado em {src}"}
            slug = _slugify(raw_name or src.name)
            if not SLUG_RE.match(slug):
                return {"ok": False, "error": "Nome de skill inválido."}
            with self._lock:
                for cfg_dir in _target_dirs():
                    dst = cfg_dir / "skills" / slug
                    if dst.resolve() == src.resolve():
                        continue
                    if dst.exists():
                        shutil.rmtree(dst, ignore_errors=True)
                    shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules"))
            record_event("skills", f"Pasta de skill importada: {slug}", "ok")
            return {"ok": True, "slug": slug, "message": f"Skill `{slug}` importada no OpenCode."}

        if not raw_name or not raw_content:
            return {"ok": False, "error": "Informe um caminho local OU nome + conteúdo do SKILL.md."}
        if len(raw_content.encode("utf-8")) > MAX_SKILL_BYTES:
            return {"ok": False, "error": "Conteúdo muito grande (máx 512KB)."}
        slug = _slugify(raw_name)
        if not SLUG_RE.match(slug):
            return {"ok": False, "error": "Nome inválido (use letras, números ou hífen)."}

        if not raw_content.lstrip().startswith("---"):
            md_text = f"---\nname: {slug}\ndescription: Skill local personalizada ({raw_name}).\n---\n\n{raw_content}\n"
        else:
            md_text = raw_content + ("\n" if not raw_content.endswith("\n") else "")

        with self._lock:
            for cfg_dir in _target_dirs():
                dst = cfg_dir / "skills" / slug
                dst.mkdir(parents=True, exist_ok=True)
                atomic_write_text(dst / "SKILL.md", md_text, mode=0o644)
        record_event("skills", f"Skill local criada: {slug}", "ok")
        return {"ok": True, "slug": slug, "message": f"Skill `{slug}` salva e ativa no OpenCode."}

    def toggle_skill(self, slug: str, enabled: bool) -> dict[str, Any]:
        clean = _slugify(slug)
        if not SLUG_RE.match(clean):
            return {"ok": False, "error": "Skill inválida."}
        moved = False
        with self._lock:
            for cfg_dir in _target_dirs():
                active = cfg_dir / "skills" / clean
                disabled = cfg_dir / "skills-disabled" / clean
                if enabled:
                    if disabled.is_dir() and not active.exists():
                        active.parent.mkdir(parents=True, exist_ok=True)
                        shutil.move(str(disabled), str(active))
                        moved = True
                else:
                    if active.is_dir():
                        disabled.parent.mkdir(parents=True, exist_ok=True)
                        if disabled.exists():
                            shutil.rmtree(disabled, ignore_errors=True)
                        shutil.move(str(active), str(disabled))
                        moved = True
        if not moved:
            return {"ok": False, "error": f"Skill `{clean}` não encontrada para alternar."}
        record_event("skills", f"Skill {clean} {'ativada' if enabled else 'desativada'}.", "info")
        return {"ok": True, "slug": clean, "enabled": bool(enabled), "message": f"Skill `{clean}` {'ativada' if enabled else 'desativada'}."}

    def delete_skill(self, slug: str) -> dict[str, Any]:
        clean = _slugify(slug)
        if not SLUG_RE.match(clean):
            return {"ok": False, "error": "Skill inválida."}
        removed = False
        with self._lock:
            for cfg_dir in _target_dirs():
                for folder in ("skills", "skills-disabled"):
                    p = cfg_dir / folder / clean
                    if p.is_dir():
                        shutil.rmtree(p, ignore_errors=True)
                        removed = True
        if not removed:
            return {"ok": False, "error": f"Skill `{clean}` não encontrada."}
        record_event("skills", f"Skill removida: {clean}", "info")
        return {"ok": True, "slug": clean, "message": f"Skill `{clean}` removida."}
