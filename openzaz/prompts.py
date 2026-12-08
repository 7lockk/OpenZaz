# openzaz/openzaz/prompts.py
# Python 3.11+ / prompts.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import http.client
import json
import ssl
import threading
import urllib.parse
import urllib.request
import uuid
from typing import Any

BASE_URL = "https://arescentral.duckdns.org/upgrader/"
USER_AGENT = "OpenZaz/1.0"
_LOCK = threading.RLock()
_JOBS: dict[str, dict[str, Any]] = {}


def health() -> dict[str, Any]:
    req = urllib.request.Request(BASE_URL + "api/health", headers={"User-Agent": USER_AGENT, "Cache-Control": "no-cache"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read(65536).decode("utf-8", errors="replace"))
        return {"ok": True, "online": True, "model": str(data.get("model") or ""), "available": [str(m) for m in (data.get("available") or []) if m], "site_url": BASE_URL}
    except Exception as exc:
        return {"ok": False, "online": False, "model": "", "available": [], "site_url": BASE_URL, "error": str(exc)[:140]}


def start_job(*, prompt: str, target: str = "", model: str = "", lang: str = "pt", mode: str = "standard") -> dict[str, Any]:
    prompt = str(prompt or "").strip()
    if not prompt:
        return {"ok": False, "error": "Digite um prompt."}
    job_id = uuid.uuid4().hex[:12]
    body: dict[str, Any] = {"prompt": prompt, "mode": mode or "standard"}
    if target:
        body["target"] = target
    if model:
        body["model"] = model
    if lang:
        body["lang"] = lang

    cancel = threading.Event()
    job: dict[str, Any] = {"id": job_id, "done": False, "cancel": cancel, "conn": None, "chunks": [], "final": "", "error": "", "phase": "Conectando…"}
    with _LOCK:
        _JOBS[job_id] = job
        if len(_JOBS) > 20:
            oldest = next(iter(_JOBS))
            if oldest != job_id:
                _JOBS.pop(oldest, None)

    def _run() -> None:
        parsed = urllib.parse.urlparse(BASE_URL + "api/upgrade")
        conn: http.client.HTTPSConnection | None = None
        try:
            conn = http.client.HTTPSConnection(parsed.hostname or "", parsed.port or 443, timeout=180, context=ssl.create_default_context())
            with _LOCK:
                job["conn"], job["phase"] = conn, "Gerando…"
            conn.request("POST", parsed.path, body=json.dumps(body, ensure_ascii=False).encode("utf-8"), headers={"Content-Type": "application/json", "Accept": "text/event-stream", "User-Agent": USER_AGENT})
            resp = conn.getresponse()
            if resp.status >= 400:
                with _LOCK:
                    job["error"] = f"HTTP {resp.status}"
                    job["done"] = True
                return
            ctype = (resp.getheader("Content-Type") or "").lower()
            if "json" in ctype and "event-stream" not in ctype:
                j = json.loads(resp.read(1024 * 1024).decode("utf-8", errors="replace"))
                txt = str(j.get("text") or j.get("result") or "")
                with _LOCK:
                    job["final"], job["phase"], job["done"] = txt, "Concluído", True
                return
            buf_data: list[str] = []
            ev = ""
            while not cancel.is_set():
                line_b = resp.readline()
                if not line_b:
                    break
                line = line_b.decode("utf-8", errors="replace").rstrip("\r\n")
                if line.startswith("event:"):
                    ev = line[6:].strip()
                elif line.startswith("data:"):
                    buf_data.append(line[5:].lstrip())
                elif line == "" and buf_data:
                    raw_d = "\n".join(buf_data)
                    buf_data.clear()
                    try:
                        d = json.loads(raw_d)
                    except ValueError:
                        d = {"delta": raw_d}
                    with _LOCK:
                        if ev == "error":
                            job["error"] = str(d.get("detail") or d.get("error") or raw_d)
                        elif isinstance(d, dict):
                            piece = d.get("delta") or d.get("chunk") or d.get("token") or ""
                            if piece:
                                job["chunks"].append(str(piece))
                            if d.get("text"):
                                job["final"] = str(d["text"])
                            if d.get("phase"):
                                job["phase"] = str(d["phase"])
                    ev = ""
            with _LOCK:
                job["final"] = job["final"] or "".join(job["chunks"])
                job["phase"] = "Abortado" if cancel.is_set() else "Concluído"
                job["done"] = True
        except Exception as exc:
            with _LOCK:
                if not cancel.is_set():
                    job["error"] = str(exc)[:180]
                job["done"] = True
        finally:
            if conn:
                try:
                    conn.close()
                except Exception:
                    pass

    threading.Thread(target=_run, daemon=True).start()
    return {"ok": True, "job_id": job_id}


def poll_job(job_id: str) -> dict[str, Any]:
    with _LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return {"ok": False, "error": "Job não encontrado."}
        return {"ok": True, "job_id": job_id, "done": bool(job["done"]), "phase": str(job["phase"]), "text": str(job["final"] or "".join(job["chunks"])), "error": str(job["error"])}


def abort_job(job_id: str) -> dict[str, Any]:
    with _LOCK:
        job = _JOBS.get(job_id)
        if not job:
            return {"ok": True}
        job["cancel"].set()
        if job.get("conn"):
            try:
                job["conn"].close()
            except Exception:
                pass
        job["done"], job["phase"] = True, "Abortado"
    return {"ok": True}
