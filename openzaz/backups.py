# openzaz/openzaz/backups.py
# Python 3.11+ / backups.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from .paths import BACKUPS_DIR, atomic_write_bytes, atomic_write_json, ensure_app_dirs, record_event

_LOCK = threading.RLock()
MAX_BACKUPS = 80


def _index_path() -> Path:
    return BACKUPS_DIR / "index.json"


def _load_index() -> list[dict[str, Any]]:
    try:
        if _index_path().is_file():
            data = json.loads(_index_path().read_text(encoding="utf-8"))
            if isinstance(data, list):
                return [i for i in data if isinstance(i, dict)]
    except (OSError, ValueError):
        pass
    return []


def _save_index(items: list[dict[str, Any]]) -> None:
    ensure_app_dirs()
    atomic_write_json(_index_path(), items, mode=0o600)


def record_backup(
    *,
    name: str,
    target_path: Path,
    before: bytes,
    kind: str = "file",
    reason: str = "",
) -> dict[str, Any]:
    with _LOCK:
        ensure_app_dirs()
        bid = f"{int(time.time())}-{uuid.uuid4().hex[:8]}"
        blob_file = BACKUPS_DIR / f"{bid}.bak"
        atomic_write_bytes(blob_file, before, mode=0o600)
        entry = {
            "id": bid,
            "name": name[:120],
            "kind": kind,
            "reason": reason[:240],
            "target": str(target_path),
            "bytes": len(before),
            "created": int(time.time()),
            "created_label": time.strftime("%d/%m %H:%M:%S"),
            "blob": blob_file.name,
        }
        items = _load_index()
        items.insert(0, entry)
        if len(items) > MAX_BACKUPS:
            for old in items[MAX_BACKUPS:]:
                (BACKUPS_DIR / str(old.get("blob") or "")).unlink(missing_ok=True)
            items = items[:MAX_BACKUPS]
        _save_index(items)
        return {"ok": True, "id": bid, "entry": entry}


def list_backups() -> dict[str, Any]:
    with _LOCK:
        valid = [i for i in _load_index() if (BACKUPS_DIR / str(i.get("blob") or "")).is_file()]
        return {"ok": True, "items": valid, "count": len(valid), "folder": str(BACKUPS_DIR)}


def restore_backup(backup_id: str) -> dict[str, Any]:
    with _LOCK:
        found = next((i for i in _load_index() if i.get("id") == backup_id), None)
        if not found:
            return {"ok": False, "error": "Backup não encontrado."}
        blob = BACKUPS_DIR / str(found.get("blob") or "")
        if not blob.is_file():
            return {"ok": False, "error": "Arquivo de backup ausente."}
        target = Path(str(found.get("target") or ""))
        if not str(target):
            return {"ok": False, "error": "Destino inválido."}
        data = blob.read_bytes()
        if target.is_file():
            current = target.read_bytes()
            if current != data:
                record_backup(
                    name=f"Snapshot pré-reversão: {target.name}",
                    target_path=target,
                    before=current,
                    kind=str(found.get("kind") or "file"),
                    reason=f"Antes de restaurar {backup_id}",
                )
        atomic_write_bytes(target, data)
        record_event("backup", f"Restaurado {target.name}")
        return {"ok": True, "restored": str(target), "id": backup_id, "message": f"Restaurado em {target}"}


def prune_backups(keep: int = 15) -> dict[str, Any]:
    with _LOCK:
        items = _load_index()
        removed = 0
        if len(items) > keep:
            for old in items[keep:]:
                blob = BACKUPS_DIR / str(old.get("blob") or "")
                if blob.is_file():
                    blob.unlink(missing_ok=True)
                    removed += 1
            _save_index(items[:keep])
        return {"ok": True, "removed": removed, "remaining": min(len(items), keep)}
