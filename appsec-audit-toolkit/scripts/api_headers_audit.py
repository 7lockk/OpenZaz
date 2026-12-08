#!/usr/bin/env python3
# openzaz/appsec-audit-toolkit/scripts/api_headers_audit.py
# Python 3.11+ / api_headers_audit.py / Termux Android ARM64 / OpenZaz AppSec Audit Toolkit
from __future__ import annotations

import argparse
import json
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REQUIRED_HEADERS: tuple[tuple[str, str, str], ...] = (
    ("x-content-type-options", "medium", "Adicione `X-Content-Type-Options: nosniff`."),
    ("content-security-policy", "medium", "Defina uma `Content-Security-Policy` restritiva."),
    ("x-frame-options", "low", "Defina `X-Frame-Options: DENY` ou `frame-ancestors` na CSP."),
    ("referrer-policy", "low", "Defina `Referrer-Policy: strict-origin-when-cross-origin` ou `no-referrer`."),
)


def audit_url(url: str, timeout: float = 10.0) -> dict[str, Any]:
    parsed = urllib.parse.urlparse((url or "").strip())
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return {"ok": False, "error": "URL inválida (use http:// ou https://)."}

    req = urllib.request.Request(url, headers={"User-Agent": "OpenZaz-AppSecAudit/1.0"}, method="GET")
    status = 0
    raw_headers: dict[str, str] = {}
    cookies: list[str] = []
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.status
            raw_headers = {k.lower(): v for k, v in resp.headers.items()}
            cookies = resp.headers.get_all("Set-Cookie") or []
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw_headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
        cookies = exc.headers.get_all("Set-Cookie") if exc.headers else []
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:200]}

    findings: list[dict[str, str]] = []
    if parsed.scheme == "https" and "strict-transport-security" not in raw_headers:
        findings.append({"severity": "medium", "title": "HSTS ausente", "detail": "Adicione `Strict-Transport-Security: max-age=31536000; includeSubDomains`."})

    for hdr, sev, fix in REQUIRED_HEADERS:
        if hdr not in raw_headers:
            findings.append({"severity": sev, "title": f"Header ausente: {hdr}", "detail": fix})

    acao = raw_headers.get("access-control-allow-origin", "")
    acac = raw_headers.get("access-control-allow-credentials", "").lower()
    if acao == "*" and acac == "true":
        findings.append({"severity": "high", "title": "CORS wildcard com credenciais", "detail": "Nunca combine `Access-Control-Allow-Origin: *` com `Allow-Credentials: true`."})

    if "server" in raw_headers and any(ch.isdigit() for ch in raw_headers["server"]):
        findings.append({"severity": "info", "title": "Versão exposta no header Server", "detail": f"Server: {raw_headers['server']}"})

    for ck in cookies:
        low = ck.lower()
        name = ck.split("=", 1)[0].strip()
        missing = [f for f in ("httponly", "samesite") if f not in low]
        if parsed.scheme == "https" and "secure" not in low:
            missing.append("secure")
        if missing:
            findings.append({"severity": "medium", "title": f"Cookie `{name}` sem flags: {', '.join(missing)}", "detail": "Ative HttpOnly, Secure (em HTTPS) e SameSite=Lax/Strict."})

    return {
        "ok": True,
        "url": url,
        "status": status,
        "headers": raw_headers,
        "findings": findings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Read-only defensive HTTP security headers & CORS auditor.")
    parser.add_argument("url", help="Authorized URL to inspect (http:// or https://)")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--out", default="", help="Write JSON output to file")
    args = parser.parse_args(argv)

    res = audit_url(args.url)
    if args.out:
        Path(args.out).write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ERROR:", res.get("error"))
            return 1
        print(f"URL: {res['url']} (HTTP {res['status']})")
        for f in res["findings"]:
            print(f"  [{f['severity'].upper()}] {f['title']} — {f['detail']}")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
