# openzaz/openzaz/opencode_client.py
# Python 3.11+ / opencode_client.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import base64
import http.client
import json
import os
import re
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from .paths import (
    HOME,
    INFINITE_OPENCODE_CONFIG_DIR,
    INFINITE_UI_ROOT,
    OPENCODE_CONFIG_DIR,
    load_settings,
    record_event,
    which_bin,
)

URL_RE = re.compile(r"https?://127\.0\.0\.1:\d+", re.IGNORECASE)
DEFAULT_FALLBACK_PORTS = (52031, 4096)


class OpenCodeClient:
    """Direct local client for OpenCode v2 service API (auth via service-stable.json + pair)."""

    def __init__(self, bridge: Any = None) -> None:
        self._bridge = bridge
        self._lock = threading.RLock()
        self._base_url: str = ""
        self._password: str = ""
        self._profile: str = "standard"
        self._version: str = ""
        self._active_proxy: str = ""

    def _select_profile(self, requested: str | None = None) -> str:
        cfg = load_settings()
        prof = (requested or cfg.get("opencode_profile") or "standard").strip().lower()
        if prof == "infinite" and (INFINITE_UI_ROOT / "config" / "opencode" / "service-stable.json").is_file():
            return "infinite"
        return "standard"

    def _service_json_paths(self, profile: str) -> list[Path]:
        std = OPENCODE_CONFIG_DIR / "service-stable.json"
        inf = INFINITE_OPENCODE_CONFIG_DIR / "service-stable.json"
        return [inf, std] if profile == "infinite" else [std, inf]

    def _profile_env(self, profile: str) -> dict[str, str]:
        env = dict(os.environ)
        if profile == "infinite" and INFINITE_UI_ROOT.exists():
            env["XDG_CONFIG_HOME"] = str(INFINITE_UI_ROOT / "config")
            env["XDG_DATA_HOME"] = str(INFINITE_UI_ROOT / "data")
            env["XDG_STATE_HOME"] = str(INFINITE_UI_ROOT / "state")
            env["XDG_CACHE_HOME"] = str(INFINITE_UI_ROOT / "cache")
            if self._bridge is not None:
                proxy = self._bridge.active_proxy_url()
                if proxy:
                    for key in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
                        env[key] = proxy
                    env["NO_PROXY"] = "127.0.0.1,localhost,::1"
                    env["no_proxy"] = "127.0.0.1,localhost,::1"
        elif self._bridge is not None:
            proxy = self._bridge.active_proxy_url()
            if proxy:
                for key in ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"):
                    env[key] = proxy
                env["NO_PROXY"] = "127.0.0.1,localhost,::1"
                env["no_proxy"] = "127.0.0.1,localhost,::1"
        return env

    def _read_password(self, profile: str) -> str:
        for path in self._service_json_paths(profile):
            if path.is_file():
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                    pw = str(data.get("password") or "").strip()
                    if pw:
                        return pw
                except (OSError, ValueError):
                    continue
        return ""

    def _auth_header(self, password: str) -> str:
        raw = base64.b64encode(f"opencode:{password}".encode("utf-8")).decode("ascii")
        return f"Basic {raw}"

    def _probe_info(self, base_url: str, password: str, timeout: float = 3.0) -> dict[str, Any] | None:
        if not base_url or not password:
            return None
        req = urllib.request.Request(
            f"{base_url.rstrip('/')}/api/info",
            headers={"Authorization": self._auth_header(password), "Accept": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                if resp.status == 200:
                    data = json.loads(resp.read().decode("utf-8"))
                    if isinstance(data, dict) and data.get("version"):
                        return data
        except Exception:
            return None
        return None

    def _service_status_url(self, oc_bin: str, env: dict[str, str]) -> str:
        try:
            proc = subprocess.run(
                [oc_bin, "service", "status"],
                env=env,
                capture_output=True,
                text=True,
                timeout=8,
            )
            combined = f"{proc.stdout}\n{proc.stderr}"
            m = URL_RE.search(combined)
            return m.group(0) if m else ""
        except Exception:
            return ""

    def ensure_connected(self, *, profile: str | None = None, start_if_needed: bool = True) -> dict[str, Any]:
        oc_bin = which_bin("opencode")
        if not oc_bin:
            return {"ok": False, "needs_install": True, "error": "OpenCode não está instalado."}

        with self._lock:
            prof = self._select_profile(profile)
            pw = self._read_password(prof)

            # Fast path: existing cached connection still alive.
            if self._base_url and pw:
                info = self._probe_info(self._base_url, pw, timeout=2.5)
                if info:
                    self._password = pw
                    self._profile = prof
                    self._version = str(info.get("version") or "")
                    return {"ok": True, "url": self._base_url, "version": self._version, "info": info}

            env = self._profile_env(prof)
            url = self._service_status_url(oc_bin, env)
            if url:
                pw = self._read_password(prof)
                info = self._probe_info(url, pw, timeout=3.0)
                if info:
                    self._base_url = url
                    self._password = pw
                    self._profile = prof
                    self._version = str(info.get("version") or "")
                    return {"ok": True, "url": url, "version": self._version, "info": info}

            # Probe known local ports in case a service is already running under another profile.
            for port in DEFAULT_FALLBACK_PORTS:
                cand = f"http://127.0.0.1:{port}"
                for path in self._service_json_paths(prof):
                    if not path.is_file():
                        continue
                    try:
                        cand_pw = str(json.loads(path.read_text(encoding="utf-8")).get("password") or "").strip()
                    except (OSError, ValueError):
                        continue
                    info = self._probe_info(cand, cand_pw, timeout=2.0)
                    if info:
                        self._base_url = cand
                        self._password = cand_pw
                        self._profile = prof
                        self._version = str(info.get("version") or "")
                        return {"ok": True, "url": cand, "version": self._version, "info": info}

            if not start_if_needed:
                return {"ok": False, "connected": False, "error": "Serviço OpenCode parado."}

            # Start background OpenCode service.
            try:
                proc = subprocess.run(
                    [oc_bin, "service", "start"],
                    env=env,
                    capture_output=True,
                    text=True,
                    timeout=25,
                )
                combined = f"{proc.stdout}\n{proc.stderr}"
                m = URL_RE.search(combined)
                url = m.group(0) if m else self._service_status_url(oc_bin, env)
                if not url and "already in use" in combined.lower():
                    subprocess.run([oc_bin, "service", "restart"], env=env, capture_output=True, text=True, timeout=25)
                    url = self._service_status_url(oc_bin, env)
            except subprocess.TimeoutExpired:
                url = self._service_status_url(oc_bin, env)
            except OSError as exc:
                return {"ok": False, "error": str(exc)}

            if not url:
                return {"ok": False, "error": "Não foi possível iniciar o serviço local do OpenCode."}

            # Wait briefly for HTTP API readiness.
            deadline = time.monotonic() + 8.0
            while time.monotonic() < deadline:
                pw = self._read_password(prof)
                info = self._probe_info(url, pw, timeout=2.5)
                if info:
                    self._base_url = url
                    self._password = pw
                    self._profile = prof
                    self._version = str(info.get("version") or "")
                    self._active_proxy = str(self._bridge.active_proxy_url() or "") if self._bridge else ""
                    record_event("opencode", f"OpenCode v{self._version} pareado em {url}" + (f" (proxy {self._active_proxy})" if self._active_proxy else ""), "ok")
                    return {"ok": True, "url": url, "version": self._version, "info": info}
                time.sleep(0.35)

            return {"ok": False, "error": f"OpenCode iniciou em {url}, mas a API não respondeu."}

    def _request(
        self,
        method: str,
        path: str,
        *,
        payload: dict[str, Any] | None = None,
        timeout: float = 30.0,
        directory: str | None = None,
    ) -> dict[str, Any]:
        conn = self.ensure_connected(start_if_needed=True)
        if not conn.get("ok"):
            return conn
        url = f"{self._base_url.rstrip('/')}{path}"
        headers = {
            "Authorization": self._auth_header(self._password),
            "Accept": "application/json",
        }
        if directory:
            headers["X-OpenCode-Directory"] = directory
        data = None
        if payload is not None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = "application/json"

        req = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if not raw:
                    return {"ok": True, "data": None}
                parsed = json.loads(raw.decode("utf-8"))
                return {"ok": True, "data": parsed}
        except urllib.error.HTTPError as exc:
            err_body = ""
            try:
                err_body = exc.read(600).decode("utf-8", "replace")
            except Exception:
                pass
            return {"ok": False, "status": exc.code, "error": f"HTTP {exc.code}: {err_body or exc.reason}"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def sync_proxy(self, *, blocking: bool = False) -> dict[str, Any]:
        """Restart OpenCode service with updated HTTP_PROXY/HTTPS_PROXY when tunnel/proxy changes."""
        oc_bin = which_bin("opencode")
        if not oc_bin:
            return {"ok": False, "error": "OpenCode não instalado."}
        proxy = str(self._bridge.active_proxy_url() or "") if self._bridge else ""

        def _restart() -> None:
            with self._lock:
                prof = self._select_profile(None)
                env = self._profile_env(prof)
                try:
                    subprocess.run([oc_bin, "service", "restart"], env=env, capture_output=True, text=True, timeout=25)
                except Exception:
                    pass
                self._base_url = ""
                self._active_proxy = proxy
                conn = self.ensure_connected(profile=prof, start_if_needed=True)
                if conn.get("ok"):
                    self._active_proxy = proxy
                    msg = f"OpenCode ligado no proxy {proxy}" if proxy else "OpenCode em modo direto."
                    record_event("opencode", msg, "ok")

        if blocking:
            _restart()
            return {"ok": True, "proxy": proxy}
        threading.Thread(target=_restart, daemon=True).start()
        return {"ok": True, "proxy": proxy}

    def status_quick(self) -> dict[str, Any]:
        conn = self.ensure_connected(start_if_needed=False)
        proxy = self._active_proxy or (str(self._bridge.active_proxy_url() or "") if self._bridge else "")
        return {
            "connected": bool(conn.get("ok")),
            "url": conn.get("url", ""),
            "version": conn.get("version", ""),
            "proxy": proxy if conn.get("ok") else "",
        }

    def bootstrap(self, *, profile: str | None = None) -> dict[str, Any]:
        conn = self.ensure_connected(profile=profile, start_if_needed=True)
        if not conn.get("ok"):
            return conn

        sessions = self.list_sessions()
        models_res = self._request("GET", "/api/model")
        def_res = self._request("GET", "/api/model/default")
        agents_res = self._request("GET", "/api/agent")
        perms_res = self._request("GET", "/api/permission/request")

        raw_models = (models_res.get("data") or {}).get("data", []) if models_res.get("ok") else []
        models: list[dict[str, Any]] = []
        for m in raw_models if isinstance(raw_models, list) else []:
            if not isinstance(m, dict):
                continue
            caps = m.get("capabilities") if isinstance(m.get("capabilities"), dict) else {}
            inputs = caps.get("input") if isinstance(caps.get("input"), list) else []
            cost = m.get("cost")
            is_free = False
            if isinstance(cost, list) and cost and isinstance(cost[0], dict):
                is_free = float(cost[0].get("input") or 0) == 0 and float(cost[0].get("output") or 0) == 0
            elif "free" in str(m.get("id") or "").lower():
                is_free = True
            raw_variants = m.get("variants") if isinstance(m.get("variants"), list) else []
            variants = [str(v.get("id")) for v in raw_variants if isinstance(v, dict) and v.get("id")]
            models.append(
                {
                    "id": str(m.get("id") or ""),
                    "providerID": str(m.get("providerID") or ""),
                    "name": str(m.get("name") or m.get("id") or ""),
                    "free": is_free,
                    "vision": "image" in inputs,
                    "tools": bool(caps.get("tools", True)),
                    "variants": variants,
                }
            )
        # Put free models first, then alphabetically by name.
        models.sort(key=lambda x: (0 if x["free"] else 1, 0 if x["vision"] else 1, x["name"].lower()))

        raw_agents = (agents_res.get("data") or {}).get("data", []) if agents_res.get("ok") else []
        agents = [
            {
                "id": str(a.get("id") or a.get("name") or ""),
                "name": str(a.get("name") or a.get("id") or ""),
                "description": str(a.get("description") or ""),
                "mode": str(a.get("mode") or "primary"),
            }
            for a in (raw_agents if isinstance(raw_agents, list) else [])
            if isinstance(a, dict)
            and not a.get("hidden")
            and str(a.get("mode") or "primary") in ("primary", "all")
        ]
        if not agents:
            agents = [
                {"id": "build", "name": "Build", "description": "Executa código e ferramentas"},
                {"id": "plan", "name": "Plan", "description": "Planeja sem alterar arquivos"},
            ]

        default_model = (def_res.get("data") or {}).get("data") if def_res.get("ok") else None
        raw_perms = (perms_res.get("data") or {}).get("data", []) if perms_res.get("ok") else []

        return {
            "ok": True,
            "connected": True,
            "url": conn["url"],
            "version": conn["version"],
            "directory": str(HOME),
            "sessions": sessions.get("sessions", []) if sessions.get("ok") else [],
            "models": models,
            "default_model": default_model,
            "agents": agents,
            "permissions": raw_perms if isinstance(raw_perms, list) else [],
        }

    def list_sessions(self) -> dict[str, Any]:
        res = self._request("GET", "/api/session")
        if not res.get("ok"):
            return res
        raw = res.get("data")
        items = raw.get("data", []) if isinstance(raw, dict) else (raw if isinstance(raw, list) else [])
        sessions: list[dict[str, Any]] = []
        for s in items if isinstance(items, list) else []:
            if not isinstance(s, dict):
                continue
            tm = s.get("time") if isinstance(s.get("time"), dict) else {}
            loc = s.get("location") if isinstance(s.get("location"), dict) else {}
            sessions.append(
                {
                    "id": str(s.get("id") or ""),
                    "title": str(s.get("title") or "Nova conversa"),
                    "agent": str(s.get("agent") or "build"),
                    "model": s.get("model") if isinstance(s.get("model"), dict) else None,
                    "outcome": str(s.get("outcome") or ""),
                    "directory": str(loc.get("directory") or ""),
                    "created": int(tm.get("created") or 0),
                    "updated": int(tm.get("updated") or tm.get("created") or 0),
                    "busy": bool(tm.get("busy") and (not tm.get("idle") or int(tm.get("busy") or 0) > int(tm.get("idle") or 0))),
                    "tokens": s.get("tokens") if isinstance(s.get("tokens"), dict) else {},
                }
            )
        sessions.sort(key=lambda x: x["updated"], reverse=True)
        return {"ok": True, "sessions": sessions}

    def create_session(
        self,
        *,
        title: str | None = None,
        model: dict[str, Any] | None = None,
        agent: str | None = None,
        directory: str | None = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {}
        if title:
            body["title"] = title
        if agent:
            body["agent"] = agent
        ref = self._model_ref(model)
        if ref:
            body["model"] = ref
        if directory:
            body["location"] = {"directory": directory}
        res = self._request("POST", "/api/session", payload=body)
        if not res.get("ok"):
            return res
        raw = res.get("data")
        sess = raw.get("data", raw) if isinstance(raw, dict) else {}
        return {"ok": True, "session": sess}

    def delete_session(self, session_id: str) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        if not sid:
            return {"ok": False, "error": "session_id ausente."}
        return self._request("DELETE", f"/api/session/{sid}")

    def _normalize_message(self, m: dict[str, Any]) -> dict[str, Any] | None:
        mtype = str(m.get("type") or "")
        if mtype not in ("user", "assistant", "error"):
            return None
        tm = m.get("time") if isinstance(m.get("time"), dict) else {}
        created = int(tm.get("created") or 0)
        if mtype == "user":
            files_out = []
            for f in m.get("files") or []:
                if not isinstance(f, dict):
                    continue
                mime = str(f.get("mime") or "")
                raw_data = str(f.get("data") or "")
                src = f.get("source") if isinstance(f.get("source"), dict) else {}
                uri = str(f.get("uri") or src.get("uri") or "")
                preview_url = ""
                if uri.startswith("media:"):
                    h = uri.split(":", 1)[1].strip()
                    preview_url = f"/api/chat/media/{urllib.parse.quote(h, safe='')}"
                elif raw_data.startswith("media:"):
                    h = raw_data.split(":", 1)[1].strip()
                    preview_url = f"/api/chat/media/{urllib.parse.quote(h, safe='')}"
                elif raw_data.startswith("data:"):
                    preview_url = raw_data
                elif raw_data and mime.startswith("image/"):
                    preview_url = f"data:{mime};base64,{raw_data}"
                elif uri.startswith("data:"):
                    preview_url = uri
                is_img = (
                    mime.startswith("image/")
                    or preview_url.startswith("data:image/")
                    or preview_url.startswith("/api/chat/media/")
                    or str(f.get("name") or "").lower().endswith((".png", ".jpg", ".jpeg", ".webp", ".gif"))
                )
                files_out.append(
                    {
                        "name": str(f.get("name") or "imagem"),
                        "mime": mime,
                        "uri": uri,
                        "url": preview_url,
                        "is_image": is_img,
                    }
                )
            return {
                "id": str(m.get("id") or ""),
                "role": "user",
                "text": str(m.get("text") or ""),
                "files": files_out,
                "created": created,
            }
        if mtype == "assistant":
            parts = []
            for p in m.get("content") or []:
                if not isinstance(p, dict):
                    continue
                pt = str(p.get("type") or "")
                if pt == "text":
                    parts.append({"type": "text", "text": str(p.get("text") or "")})
                elif pt == "reasoning":
                    parts.append({"type": "reasoning", "text": str(p.get("text") or "")})
                elif pt == "tool":
                    st = p.get("state") if isinstance(p.get("state"), dict) else {}
                    parts.append(
                        {
                            "type": "tool",
                            "id": str(p.get("id") or ""),
                            "name": str(p.get("name") or "tool"),
                            "status": str(st.get("status") or ("completed" if p.get("executed") else "running")),
                            "input": st.get("input"),
                            "output": st.get("output") if isinstance(st.get("output"), str) else (json.dumps(st.get("output"), ensure_ascii=False)[:1200] if st.get("output") is not None else ""),
                            "error": str(st.get("error") or ""),
                        }
                    )
            err_obj = m.get("error")
            if err_obj:
                if isinstance(err_obj, dict):
                    err_txt = str(
                        err_obj.get("message")
                        or (err_obj.get("data") or {}).get("message")
                        or err_obj.get("type")
                        or json.dumps(err_obj, ensure_ascii=False)
                    ).strip()
                else:
                    err_txt = str(err_obj).strip()
                if err_txt:
                    parts.append({"type": "error", "text": err_txt})
            return {
                "id": str(m.get("id") or ""),
                "role": "assistant",
                "agent": str(m.get("agent") or ""),
                "model": m.get("model") if isinstance(m.get("model"), dict) else None,
                "parts": parts,
                "tokens": m.get("tokens") if isinstance(m.get("tokens"), dict) else {},
                "created": created,
                "completed": int(tm.get("completed") or 0),
            }
        return {
            "id": str(m.get("id") or ""),
            "role": "error",
            "text": str(m.get("message") or m.get("error") or "Erro na sessão"),
            "created": created,
        }

    def get_messages(self, session_id: str) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        if not sid:
            return {"ok": False, "error": "session_id ausente."}
        res = self._request("GET", f"/api/session/{sid}/message")
        if not res.get("ok"):
            return res
        raw = res.get("data")
        items = raw.get("data", []) if isinstance(raw, dict) else (raw if isinstance(raw, list) else [])
        out: list[dict[str, Any]] = []
        for item in items if isinstance(items, list) else []:
            if isinstance(item, dict):
                norm = self._normalize_message(item)
                if norm is not None:
                    out.append(norm)
        out.sort(key=lambda x: x["created"])
        return {"ok": True, "session_id": session_id, "messages": out}

    @staticmethod
    def _model_ref(model: Any) -> dict[str, str] | None:
        if not isinstance(model, dict) or not model.get("id") or not model.get("providerID"):
            return None
        ref = {"id": str(model["id"]), "providerID": str(model["providerID"])}
        variant = str(model.get("variant") or "").strip()
        if variant:
            ref["variant"] = variant
        return ref

    def set_model(self, session_id: str, model: dict[str, Any]) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        ref = self._model_ref(model)
        if not sid or ref is None:
            return {"ok": False, "error": "Modelo inválido."}
        return self._request("POST", f"/api/session/{sid}/model", payload={"model": ref})

    def set_agent(self, session_id: str, agent: str) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        if not sid or not agent.strip():
            return {"ok": False, "error": "Agent inválido."}
        return self._request("POST", f"/api/session/{sid}/agent", payload={"agent": agent.strip()})

    def send_prompt(
        self,
        *,
        session_id: str,
        text: str,
        images: list[dict[str, Any]] | None = None,
        model: dict[str, Any] | None = None,
        agent: str | None = None,
    ) -> dict[str, Any]:
        sid_raw = session_id.strip()
        if not sid_raw:
            created = self.create_session(model=model, agent=agent)
            if not created.get("ok"):
                return created
            sid_raw = str((created.get("session") or {}).get("id") or "")
            if not sid_raw:
                return {"ok": False, "error": "Falha ao criar sessão."}
        else:
            if isinstance(model, dict) and model.get("id") and model.get("providerID"):
                self.set_model(sid_raw, model)
            if agent and agent.strip():
                self.set_agent(sid_raw, agent.strip())

        files: list[dict[str, Any]] = []
        for idx, img in enumerate(images or []):
            if not isinstance(img, dict):
                continue
            uri = str(img.get("data_url") or img.get("uri") or "").strip()
            if not uri:
                continue
            name = str(img.get("name") or f"imagem_{idx + 1}.png").strip()[:120]
            files.append({"uri": uri, "name": name})

        prompt_text = text.strip()
        if not prompt_text and files:
            prompt_text = "Analise a imagem enviada."
        if not prompt_text and not files:
            return {"ok": False, "error": "Mensagem vazia."}

        payload: dict[str, Any] = {"text": prompt_text}
        if files:
            payload["files"] = files

        sid = urllib.parse.quote(sid_raw, safe="")
        res = self._request("POST", f"/api/session/{sid}/prompt", payload=payload, timeout=45.0)
        if not res.get("ok"):
            return res
        return {"ok": True, "session_id": sid_raw, "data": res.get("data")}

    def interrupt(self, session_id: str) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        if not sid:
            return {"ok": False, "error": "session_id ausente."}
        return self._request("POST", f"/api/session/{sid}/interrupt", payload={})

    def reply_permission(self, session_id: str, request_id: str, decision: str = "once", message: str | None = None) -> dict[str, Any]:
        sid = urllib.parse.quote(session_id.strip(), safe="")
        rid = urllib.parse.quote(request_id.strip(), safe="")
        if not sid or not rid:
            return {"ok": False, "error": "Parâmetros ausentes."}
        dec = decision if decision in ("once", "always", "reject") else "once"
        body: dict[str, Any] = {"decision": dec}
        if message:
            body["message"] = message
        return self._request("POST", f"/api/session/{sid}/permission/{rid}/reply", payload=body)

    def fetch_media(self, media_hash: str) -> tuple[int, bytes, str]:
        conn = self.ensure_connected(start_if_needed=True)
        if not conn.get("ok"):
            return 503, b"OpenCode offline", "text/plain; charset=utf-8"
        safe_h = urllib.parse.quote(media_hash.strip(), safe="")
        req = urllib.request.Request(
            f"{self._base_url.rstrip('/')}/api/experimental/media/{safe_h}",
            headers={"Authorization": self._auth_header(self._password)},
        )
        try:
            with urllib.request.urlopen(req, timeout=15.0) as resp:
                ctype = resp.headers.get("Content-Type") or "application/octet-stream"
                return resp.status, resp.read(), ctype
        except urllib.error.HTTPError as exc:
            return exc.code, b"Not found", "text/plain; charset=utf-8"
        except Exception:
            return 502, b"Media error", "text/plain; charset=utf-8"

    def open_sse(self) -> tuple[http.client.HTTPConnection, http.client.HTTPResponse] | None:
        conn = self.ensure_connected(start_if_needed=True)
        if not conn.get("ok"):
            return None
        parsed = urllib.parse.urlparse(self._base_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 52031
        hc = http.client.HTTPConnection(host, port, timeout=60.0)
        try:
            hc.request(
                "GET",
                "/api/event",
                headers={
                    "Authorization": self._auth_header(self._password),
                    "Accept": "text/event-stream",
                    "Cache-Control": "no-cache",
                },
            )
            resp = hc.getresponse()
            if resp.status != 200:
                resp.close()
                hc.close()
                return None
            return hc, resp
        except Exception:
            try:
                hc.close()
            except Exception:
                pass
            return None
