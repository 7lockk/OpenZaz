# openzaz/openzaz/agents.py
# Python 3.11+ / agents.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import re
import threading
import time
from pathlib import Path
from typing import Any

from .backups import record_backup
from .paths import (
    APP_DATA_DIR,
    INFINITE_OPENCODE_CONFIG_DIR,
    OPENCODE_CONFIG_DIR,
    UI_DIR,
    atomic_write_json,
    atomic_write_text,
    ensure_app_dirs,
    load_settings,
    record_event,
    save_settings,
)

_LOCK = threading.RLock()
CUSTOM_FILE = APP_DATA_DIR / "custom_agents.json"
STATE_FILE = APP_DATA_DIR / "agents_state.json"
MAX_TEXT = 256_000
_SEED_CACHE: list[dict[str, Any]] | None = None


def _load_seed() -> list[dict[str, Any]]:
    global _SEED_CACHE
    if _SEED_CACHE is not None:
        return _SEED_CACHE
    p = UI_DIR / "catalogs.js"
    if not p.is_file():
        _SEED_CACHE = []
        return _SEED_CACHE
    try:
        raw = p.read_text(encoding="utf-8", errors="replace")
        parsed = json.loads(raw[raw.index("{") :].rstrip().rstrip(";"))
        jbs = parsed.get("jailbreaks") if isinstance(parsed, dict) else []
        if isinstance(jbs, list):
            _SEED_CACHE = [i for i in jbs if isinstance(i, dict) and i.get("slug")]
            return _SEED_CACHE
    except (OSError, ValueError):
        pass
    _SEED_CACHE = []
    return _SEED_CACHE


def _load_custom() -> list[dict[str, Any]]:
    try:
        if CUSTOM_FILE.is_file():
            data = json.loads(CUSTOM_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return [i for i in data if isinstance(i, dict) and i.get("slug")]
    except (OSError, ValueError):
        pass
    return []


def _save_custom(items: list[dict[str, Any]]) -> None:
    ensure_app_dirs()
    atomic_write_json(CUSTOM_FILE, items, mode=0o600)


def _read_state() -> dict[str, Any]:
    try:
        if STATE_FILE.is_file():
            data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except (OSError, ValueError):
        pass
    return {}


def _write_state(data: dict[str, Any]) -> None:
    ensure_app_dirs()
    atomic_write_json(STATE_FILE, data, mode=0o600)


def _first_heading(text: str) -> str:
    for line in text.splitlines():
        s = line.strip().lstrip("#").strip()
        if s:
            return s[:120]
    return ""


def _target_paths(target_mode: str, project_path: str = "") -> list[tuple[str, Path]]:
    mode = (target_mode or "both").strip().lower()
    if mode == "project":
        p = Path(project_path).expanduser()
        if not p.is_dir():
            raise ValueError(f"Pasta não encontrada: {p}")
        return [("project", p / "AGENTS.md")]
    if mode == "infinite":
        return [("infinite", INFINITE_OPENCODE_CONFIG_DIR / "AGENTS.md")]
    if mode == "opencode":
        return [("opencode", OPENCODE_CONFIG_DIR / "AGENTS.md")]
    return [
        ("infinite", INFINITE_OPENCODE_CONFIG_DIR / "AGENTS.md"),
        ("opencode", OPENCODE_CONFIG_DIR / "AGENTS.md"),
    ]


def _inspect(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"exists": False, "path": str(path), "bytes": 0, "heading": ""}
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
        return {"exists": True, "path": str(path), "bytes": path.stat().st_size, "heading": _first_heading(text)}
    except OSError:
        return {"exists": False, "path": str(path), "bytes": 0, "heading": ""}


def list_presets() -> dict[str, Any]:
    with _LOCK:
        items = [
            {
                "slug": it["slug"],
                "title": it.get("title", it["slug"]),
                "models": it.get("models") or ["todos os modelos"],
                "author": it.get("author") or "Zaz",
                "custom": True,
                "bytes": len(str(it.get("body") or "").encode("utf-8")),
            }
            for it in _load_custom()
        ]
        for it in _load_seed():
            items.append({
                "slug": it["slug"],
                "title": it.get("title", it["slug"]),
                "models": it.get("models") or ["todos os modelos"],
                "author": it.get("author") or "OpenZaz",
                "custom": False,
                "bytes": len(str(it.get("body") or "").encode("utf-8")),
            })
        return {"ok": True, "items": items, "count": len(items), "status": status()}


def get_preset(slug: str) -> dict[str, Any]:
    slug = str(slug or "").strip()
    with _LOCK:
        for it in _load_custom():
            if it.get("slug") == slug:
                return {"ok": True, "item": {**it, "custom": True}}
        for it in _load_seed():
            if it.get("slug") == slug:
                return {"ok": True, "item": {**it, "custom": False}}
    return {"ok": False, "error": "Preset não encontrado."}


def save_custom_preset(title: str, body: str, models: list[str] | str | None = None) -> dict[str, Any]:
    title, body = str(title or "").strip(), str(body or "").strip()
    if len(title) < 2 or len(title) > 120:
        return {"ok": False, "error": "Nome precisa ter entre 2 e 120 caracteres."}
    if not body or len(body) > MAX_TEXT:
        return {"ok": False, "error": "Conteúdo vazio ou acima de 256 KB."}
    if isinstance(models, str):
        mlist = [m.strip() for m in models.split(",") if m.strip()] or ["todos os modelos"]
    elif isinstance(models, list):
        mlist = [str(m).strip() for m in models if str(m).strip()] or ["todos os modelos"]
    else:
        mlist = ["todos os modelos"]

    slug = "custom-" + (re.sub(r"[^a-z0-9_-]+", "-", title.lower()).strip("-")[:50] or str(int(time.time())))
    entry = {"slug": slug, "title": title, "models": mlist, "author": "Zaz", "body": body, "updated": int(time.time())}
    with _LOCK:
        items = [it for it in _load_custom() if it.get("slug") != slug]
        items.insert(0, entry)
        _save_custom(items)
    record_event("agents", f"Preset salvo: {title}", "ok")
    return {"ok": True, "item": {**entry, "custom": True}, "message": f'Preset "{title}" salvo.'}


def delete_custom_preset(slug: str) -> dict[str, Any]:
    slug = str(slug or "").strip()
    if not slug.startswith("custom-"):
        return {"ok": False, "error": "Apenas presets personalizados podem ser excluídos."}
    with _LOCK:
        items = _load_custom()
        kept = [it for it in items if it.get("slug") != slug]
        if len(kept) == len(items):
            return {"ok": False, "error": "Preset não encontrado."}
        _save_custom(kept)
    return {"ok": True, "message": "Preset removido."}


def apply_preset(*, slug: str = "", body: str = "", title: str = "", target: str = "both", project_path: str = "") -> dict[str, Any]:
    with _LOCK:
        if slug:
            found = get_preset(slug)
            if not found.get("ok"):
                return found
            item = found["item"]
            body = str(item.get("body") or "")
            title = str(item.get("title") or slug)
        body = body.strip()
        if not body or len(body) > MAX_TEXT:
            return {"ok": False, "error": "Conteúdo inválido."}
        label = title or _first_heading(body) or "Agent"
        payload = (body + "\n").encode("utf-8")
        try:
            targets = _target_paths(target, project_path)
        except ValueError as exc:
            return {"ok": False, "error": str(exc)}

        written: list[str] = []
        backup_ids: list[str] = []
        for tag, path in targets:
            before = path.read_bytes() if path.is_file() else b""
            if before and before != payload:
                bk = record_backup(
                    name=f"AGENTS.md ({tag}: {label})",
                    target_path=path,
                    before=before,
                    kind="agents-md",
                    reason=f'Preset "{label}" aplicado pelo OpenZaz.',
                )
                if bk.get("ok"):
                    backup_ids.append(str(bk["id"]))
            atomic_write_text(path, body + "\n", mode=0o644)
            written.append(str(path))

        st = _read_state()
        st.update(active_slug=slug, active_title=label, target=target, updated=int(time.time()), paths=written)
        _write_state(st)
        if target in ("both", "infinite", "opencode"):
            save_settings({"agent_target": target})
        record_event("agents", f'Agent "{label}" aplicado ({target}).', "ok")
        return {
            "ok": True,
            "title": label,
            "slug": slug,
            "target": target,
            "written": written,
            "backups": backup_ids,
            "message": f'"{label}" aplicado em {len(written)} destino(s).',
            "status": status(),
        }


def read_current_agent(which: str = "infinite") -> dict[str, Any]:
    path = (INFINITE_OPENCODE_CONFIG_DIR if which == "infinite" else OPENCODE_CONFIG_DIR) / "AGENTS.md"
    if not path.is_file():
        return {"ok": True, "exists": False, "path": str(path), "text": ""}
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
        return {"ok": True, "exists": True, "path": str(path), "text": text, "bytes": len(text.encode("utf-8"))}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def status() -> dict[str, Any]:
    st = _read_state()
    cfg = load_settings()
    inf_info = _inspect(INFINITE_OPENCODE_CONFIG_DIR / "AGENTS.md")
    oc_info = _inspect(OPENCODE_CONFIG_DIR / "AGENTS.md")
    active_title = st.get("active_title") or inf_info["heading"] or oc_info["heading"] or "Nenhum"
    return {
        "active_slug": st.get("active_slug", ""),
        "active_title": active_title,
        "target": cfg.get("agent_target", "both"),
        "infinite": inf_info,
        "opencode": oc_info,
        "synced": bool(inf_info["exists"] and oc_info["exists"] and inf_info["bytes"] == oc_info["bytes"]),
    }
