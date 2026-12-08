# openzaz/openzaz/marketplace.py
# Python 3.11+ / marketplace.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import json
import os
import queue
import re
import shutil
import subprocess
import threading
import time
import urllib.request
import uuid
import zipfile
from pathlib import Path, PurePosixPath
from typing import Any

from .backups import record_backup
from .paths import (
    APP_DATA_DIR,
    HOME,
    INFINITE_OPENCODE_CONFIG_DIR,
    MARKETPLACE_DIR,
    OPENCODE_CONFIG_DIR,
    atomic_write_bytes,
    atomic_write_json,
    ensure_app_dirs,
    record_event,
)


def _strip_jsonc(text: str) -> dict[str, Any]:
    pattern = r'"(?:\\.|[^"\\])*"|//[^\r\n]*|/\*[\s\S]*?\*/'
    cleaned = re.sub(pattern, lambda m: m[0] if m[0].startswith('"') else " " * len(m[0]), text.lstrip("\ufeff"))
    cleaned = re.sub(r'"(?:\\.|[^"\\])*"|,(?=\s*[}\]])', lambda m: m[0] if m[0].startswith('"') else "", cleaned)
    data = json.loads(cleaned or "{}")
    if not isinstance(data, dict):
        raise ValueError("opencode.json inválido.")
    return data


def _adapt_cmd(cmd: list[str]) -> list[str]:
    return [str(HOME) if arg in ("C:\\", "C:/", "C:\\\\") else arg for arg in cmd]


class Marketplace:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._cancel = threading.Event()
        self._job: dict[str, Any] = {"id": "", "running": False, "total": 0, "done": 0, "current": "", "results": [], "cancelled": False}
        self._entries_cache: list[dict[str, Any]] | None = None

    def _load_entries(self) -> list[dict[str, Any]]:
        if self._entries_cache is not None:
            return self._entries_cache
        cat = MARKETPLACE_DIR / "catalog.json"
        if not cat.is_file():
            self._entries_cache = []
            return self._entries_cache
        data = json.loads(cat.read_text(encoding="utf-8"))
        entries = data.get("entries", []) if isinstance(data, dict) else []
        self._entries_cache = [e for e in entries if isinstance(e, dict) and e.get("id")]
        return self._entries_cache

    def _skill_dirs(self) -> list[Path]:
        dirs = [OPENCODE_CONFIG_DIR / "skills"]
        if INFINITE_OPENCODE_CONFIG_DIR.parent.is_dir():
            dirs.append(INFINITE_OPENCODE_CONFIG_DIR / "skills")
        return dirs

    def _installed_skills(self) -> set[str]:
        found: set[str] = set()
        for base in self._skill_dirs():
            if not base.is_dir():
                continue
            try:
                for c in base.iterdir():
                    if c.is_dir() and not c.name.startswith("."):
                        found.add(c.name)
            except OSError:
                pass
        return found

    def _opencode_configs(self) -> list[Path]:
        paths: list[Path] = []
        for folder in (OPENCODE_CONFIG_DIR, INFINITE_OPENCODE_CONFIG_DIR):
            chosen = folder / ("opencode.jsonc" if (folder / "opencode.jsonc").is_file() else "opencode.json")
            if folder == OPENCODE_CONFIG_DIR or folder.parent.is_dir():
                paths.append(chosen)
        return paths

    def _configured_mcps(self) -> dict[str, dict[str, Any]]:
        merged: dict[str, dict[str, Any]] = {}
        for p in self._opencode_configs():
            if not p.is_file():
                continue
            try:
                mcp = _strip_jsonc(p.read_text(encoding="utf-8-sig")).get("mcp")
                if isinstance(mcp, dict):
                    servers = mcp.get("servers") if isinstance(mcp.get("servers"), dict) else mcp
                    for k, v in servers.items():
                        if isinstance(v, dict):
                            merged[k] = v
            except Exception:
                continue
        return merged

    def catalog(self, *, kind: str = "all", query: str = "", installed_only: bool = False, offset: int = 0, limit: int = 60) -> dict[str, Any]:
        entries = self._load_entries()
        inst_skills = self._installed_skills()
        mcps = self._configured_mcps()
        repos_dir = HOME / "projects"
        q = query.strip().lower()
        filtered: list[dict[str, Any]] = []
        counts = {"all": 0, "skill": 0, "mcp": 0, "repo": 0, "installed": 0}

        for e in entries:
            ek = str(e.get("kind") or "skill")
            name = str(e.get("name") or "")
            is_inst = (
                name in inst_skills if ek == "skill"
                else (name in mcps if ek == "mcp" else (repos_dir / str(e.get("repo") or name).split("/")[-1]).is_dir())
            )
            counts["all"] += 1
            if ek in counts:
                counts[ek] += 1
            if is_inst:
                counts["installed"] += 1
            if (kind != "all" and ek != kind) or (installed_only and not is_inst):
                continue
            if q and q not in f"{name} {e.get('category','')} {e.get('repo','')} {e.get('description','')}".lower():
                continue
            filtered.append({
                "id": e["id"], "kind": ek, "name": name, "repo": e.get("repo", ""),
                "category": e.get("category", ek.upper()), "description": e.get("description", ""), "installed": is_inst,
            })

        total = len(filtered)
        page = filtered[offset : offset + max(1, min(limit, 200))]
        return {"ok": True, "counts": counts, "total": total, "offset": offset, "items": page, "job": self.job_status()}

    def detail(self, item_id: str) -> dict[str, Any]:
        entry = next((e for e in self._load_entries() if e["id"] == item_id), None)
        if not entry:
            return {"ok": False, "error": "Item não encontrado."}
        out = dict(entry)
        ek = out.get("kind")
        if ek == "skill":
            out["installed"] = out.get("name") in self._installed_skills()
        elif ek == "mcp":
            cur = self._configured_mcps().get(out.get("name", ""))
            out["installed"] = cur is not None
            out["command"] = (cur.get("command") if cur else None) or _adapt_cmd(out.get("command") or [])
            out["environment"] = (cur.get("environment") or cur.get("env") if cur else None) or out.get("environment") or {}
            out["enabled"] = bool(cur.get("enabled", not cur.get("disabled", False))) if cur else True
        return {"ok": True, "item": out}

    def _install_skill(self, entry: dict[str, Any]) -> str:
        zip_path = MARKETPLACE_DIR / "skills.zip"
        if not zip_path.is_file():
            raise RuntimeError("skills.zip ausente.")
        slug = str(entry.get("name") or "").strip()
        if not slug or "/" in slug or "\\" in slug or slug in (".", ".."):
            raise ValueError(f"Skill inválida: {slug!r}")
        prefix = slug + "/"
        extracted = 0
        targets = self._skill_dirs()
        with zipfile.ZipFile(zip_path, "r") as zf:
            members = [m for m in zf.infolist() if m.filename.startswith(prefix) and not m.is_dir()]
            if not members:
                raise RuntimeError(f"Skill '{slug}' não encontrada no pacote.")
            for base in targets:
                dest_root = (base / slug).resolve()
                dest_root.mkdir(parents=True, exist_ok=True)
                for m in members:
                    rel = PurePosixPath(m.filename[len(prefix) :])
                    if rel.is_absolute() or ".." in rel.parts:
                        continue
                    out = (dest_root / Path(*rel.parts)).resolve()
                    if str(out).startswith(str(dest_root)):
                        atomic_write_bytes(out, zf.read(m.filename))
                        extracted += 1
        return f"Skill '{slug}' instalada ({extracted} arquivos)."

    def uninstall_skill(self, item_id: str) -> dict[str, Any]:
        entry = next((e for e in self._load_entries() if e["id"] == item_id), None)
        slug = str(entry["name"]) if entry else item_id.removeprefix("skill:")
        if not slug or "/" in slug or ".." in slug:
            return {"ok": False, "error": "Skill inválida."}
        removed = 0
        for base in self._skill_dirs():
            target = base / slug
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
                removed += 1
        record_event("market", f"Skill removida: {slug}", "info")
        return {"ok": True, "removed": removed, "message": f"Skill '{slug}' removida."}

    def _download_repo(self, entry: dict[str, Any]) -> str:
        repo = str(entry.get("repo") or "").strip()
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            raise ValueError(f"Repo inválido: {repo!r}")
        dest = (HOME / "projects" / repo.split("/")[-1]).resolve()
        raw, last_err = b"", None
        for branch in ("main", "master"):
            req = urllib.request.Request(f"https://github.com/{repo}/archive/refs/heads/{branch}.zip", headers={"User-Agent": "OpenZaz/1.0"})
            try:
                with urllib.request.urlopen(req, timeout=45) as r:
                    raw = r.read(64 * 1024 * 1024)
                    break
            except Exception as exc:
                last_err = exc
        if not raw:
            raise RuntimeError(f"Falha ao baixar {repo}: {last_err}")
        ensure_app_dirs()
        tmp_zip = APP_DATA_DIR / f".repo-{uuid.uuid4().hex[:8]}.zip"
        try:
            tmp_zip.write_bytes(raw)
            dest.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(tmp_zip, "r") as zf:
                for m in zf.infolist():
                    if m.is_dir():
                        continue
                    parts = PurePosixPath(m.filename).parts
                    if len(parts) < 2 or ".." in parts:
                        continue
                    out = (dest / Path(*parts[1:])).resolve()
                    if str(out).startswith(str(dest)):
                        atomic_write_bytes(out, zf.read(m.filename))
        finally:
            tmp_zip.unlink(missing_ok=True)
        return f"Baixado em {dest}"

    def save_mcp(self, item_id: str, command: list[str], environment: dict[str, str] | None = None, enabled: bool = True) -> dict[str, Any]:
        entry = next((e for e in self._load_entries() if e["id"] == item_id), None)
        if not entry:
            return {"ok": False, "error": "MCP não encontrado."}
        if not isinstance(command, list) or not command or not all(isinstance(x, str) and x for x in command):
            return {"ok": False, "error": "Comando precisa ser array JSON de strings."}
        name = str(entry["name"])
        mcp_entry = {"type": "local", "command": command, "environment": {str(k): str(v) for k, v in (environment or {}).items()}, "enabled": bool(enabled)}
        updated: list[str] = []
        with self._lock:
            for p in self._opencode_configs():
                before = p.read_bytes() if p.is_file() else b""
                data = _strip_jsonc(before.decode("utf-8-sig")) if before else {"$schema": "https://opencode.ai/config.json"}
                mcp_obj = data.setdefault("mcp", {})
                if not isinstance(mcp_obj, dict):
                    mcp_obj = {}
                    data["mcp"] = mcp_obj
                mcp_obj[name] = mcp_entry
                if before:
                    record_backup(name=f"{p.name} (MCP {name})", target_path=p, before=before, kind="opencode-config", reason=f"MCP {name}")
                atomic_write_json(p, data, mode=0o600)
                updated.append(str(p))
        record_event("market", f"MCP salvo: {name}", "ok")
        return {"ok": True, "paths": updated, "message": f"MCP '{name}' salvo."}

    def test_mcp(self, item_id: str) -> dict[str, Any]:
        det = self.detail(item_id)
        if not det.get("ok"):
            return det
        item = det["item"]
        cmd = item.get("command") or []
        if not cmd:
            return {"ok": False, "error": "Comando ausente."}
        exe = shutil.which(cmd[0]) or (cmd[0] if Path(cmd[0]).is_file() else None)
        if not exe:
            return {"ok": False, "error": f"Executável não encontrado: {cmd[0]}"}
        proc = subprocess.Popen(
            [exe, *cmd[1:]], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
            env={**os.environ, **(item.get("environment") or {})},
        )
        msgs: queue.Queue[dict[str, Any] | None] = queue.Queue(maxsize=64)

        def _read() -> None:
            try:
                assert proc.stdout is not None
                while line := proc.stdout.readline(1024 * 1024):
                    try:
                        msgs.put(json.loads(line), timeout=0.1)
                    except (ValueError, queue.Full):
                        pass
            finally:
                try:
                    msgs.put(None, timeout=0.1)
                except queue.Full:
                    pass

        threading.Thread(target=_read, daemon=True).start()
        try:
            assert proc.stdin is not None
            req = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "OpenZaz", "version": "1.0.0"}}}
            proc.stdin.write((json.dumps(req) + "\n").encode("utf-8"))
            proc.stdin.flush()
            deadline = time.monotonic() + 25.0
            while time.monotonic() < deadline:
                try:
                    msg = msgs.get(timeout=max(0.05, deadline - time.monotonic()))
                except queue.Empty:
                    break
                if msg is None:
                    return {"ok": False, "error": "Servidor MCP encerrou antes do handshake."}
                if isinstance(msg, dict) and msg.get("id") == 1:
                    return {"ok": False, "error": f"Erro MCP: {msg['error']}"} if "error" in msg else {"ok": True, "message": "Handshake MCP OK."}
            return {"ok": False, "error": "Timeout no handshake MCP."}
        finally:
            try:
                proc.terminate()
                proc.wait(timeout=2.0)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
            for s in (proc.stdin, proc.stdout):
                if s:
                    try:
                        s.close()
                    except OSError:
                        pass

    def start_install(self, ids: list[str]) -> dict[str, Any]:
        if not isinstance(ids, list) or not ids:
            return {"ok": False, "error": "Selecione ao menos 1 item."}
        by_id = {e["id"]: e for e in self._load_entries()}
        chosen = [by_id[i] for i in dict.fromkeys(ids) if i in by_id]
        if not chosen:
            return {"ok": False, "error": "Nenhum item válido."}
        with self._lock:
            if self._job["running"]:
                return {"ok": False, "error": "Instalação em andamento."}
            self._cancel.clear()
            self._job = {"id": uuid.uuid4().hex[:10], "running": True, "total": len(chosen), "done": 0, "current": "", "results": [], "cancelled": False}

        def _run() -> None:
            for e in chosen:
                if self._cancel.is_set():
                    break
                with self._lock:
                    self._job["current"] = str(e.get("name") or "")
                try:
                    ek = e.get("kind")
                    if ek == "skill":
                        msg = self._install_skill(e)
                    elif ek == "repo":
                        msg = self._download_repo(e)
                    else:
                        r = self.save_mcp(e["id"], _adapt_cmd(e.get("command") or []), e.get("environment") or {}, True)
                        if not r.get("ok"):
                            raise RuntimeError(r.get("error", "falha MCP"))
                        msg = str(r.get("message") or "OK")
                    row = {"id": e["id"], "name": e["name"], "ok": True, "message": msg}
                except Exception as exc:
                    row = {"id": e["id"], "name": e["name"], "ok": False, "message": str(exc)}
                with self._lock:
                    self._job["results"].append(row)
                    self._job["done"] += 1
            with self._lock:
                self._job["running"] = False
                self._job["current"] = ""
                self._job["cancelled"] = self._cancel.is_set()
                ok_n = sum(1 for r in self._job["results"] if r["ok"])
            record_event("market", f"Instalados {ok_n}/{len(chosen)} itens.", "ok")

        threading.Thread(target=_run, daemon=True).start()
        return {"ok": True, "job": self.job_status()}

    def job_status(self) -> dict[str, Any]:
        with self._lock:
            return json.loads(json.dumps(self._job))

    def cancel_install(self) -> dict[str, Any]:
        self._cancel.set()
        return {"ok": True, "message": "Cancelamento solicitado."}
