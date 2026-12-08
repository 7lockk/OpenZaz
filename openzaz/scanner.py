# openzaz/openzaz/scanner.py
# Python 3.11+ / scanner.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import hashlib
import math
import os
import re
import time
import zipfile
from pathlib import Path
from typing import Any

MAX_FILES = 3000
MAX_TEXT_BYTES = 1_200_000
MAX_FINDINGS = 200
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", ".idea"}

TEXT_EXT = {
    ".c", ".h", ".cpp", ".hpp", ".cs", ".java", ".kt", ".go", ".rs", ".py",
    ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".lua", ".php", ".rb",
    ".sh", ".bash", ".zsh", ".bat", ".cmd", ".ps1", ".vbs", ".hta",
    ".json", ".xml", ".yaml", ".yml", ".toml", ".ini", ".cfg", ".cmake",
    ".vcxproj", ".csproj", ".props", ".targets", ".txt", ".md", ".html", ".sql",
}

DANGEROUS_EXT = {
    ".exe": ("high", "Executável .exe na pasta"),
    ".scr": ("critical", "Executável .scr suspeito"),
    ".hta": ("critical", "Arquivo .hta executável"),
    ".vbs": ("high", "Script .vbs"),
    ".vbe": ("critical", "Script .vbe ofuscado"),
    ".lnk": ("high", "Atalho .lnk suspeito"),
    ".ps1": ("medium", "Script PowerShell .ps1"),
    ".bat": ("medium", "Script Batch .bat"),
    ".apk": ("info", "Pacote Android .apk"),
}

PE_OK_EXT = {".exe", ".dll", ".sys", ".ocx", ".scr", ".cpl", ".pyd", ".node"}

RE_BUILD_TAG = re.compile(r"<(PreBuildEvent|PostBuildEvent|PreLinkEvent|CustomBuild|Exec)\b[^>]*>([\s\S]*?)</\1>", re.I)
RE_BUILD_DANGER = re.compile(r"(powershell|pwsh|cmd\s*/c|curl\b|wget\b|certutil|bitsadmin|mshta|frombase64string|-enc\b|-w\s+hidden|https?://|\.(exe|ps1|bat|sh)\b)", re.I)

LINE_RULES: list[tuple[str, str, re.Pattern[str]]] = [
    ("critical", "Webhook Discord", re.compile(r"https?://(?:ptb\.|canary\.)?discord(?:app)?\.com/api/webhooks/\d+/[\w\-]+", re.I)),
    ("critical", "Bot API Telegram", re.compile(r"https?://api\.telegram\.org/bot\d+:[A-Za-z0-9_\-]{20,}", re.I)),
    ("critical", "PowerShell ofuscado", re.compile(r"(powershell|pwsh)[^\r\n]{0,140}(-enc\b|-encodedcommand|-w\s+hidden|frombase64string|downloadstring\s*\()", re.I)),
    ("critical", "Pipe curl/wget para shell", re.compile(r"(?:curl|wget)[^\r\n]{4,140}\|\s*(?:sh|bash|zsh|python3?)\b", re.I)),
    ("high", "Alvo navegador / token", re.compile(r"(Local\s+Storage[\\/]+leveldb|User\s+Data[\\/]+Default[\\/]+Login\s+Data|Local\s+State)", re.I)),
    ("high", "Alvo carteira / tdata", re.compile(r"([\\/]+tdata\b|Exodus[\\/]+exodus\.wallet|nkbihfbeogaeaoehlefnkodbefgpgknn|Electrum[\\/]+wallets)", re.I)),
    ("high", "Execução dinâmica base64", re.compile(r"(?:eval|exec)\s*\(\s*(?:base64\.b64decode|atob|Buffer\.from)\s*\(", re.I)),
    ("medium", "Acesso a credenciais", re.compile(r"(~/\.ssh/id_|/\.aws/credentials|route64\.conf)", re.I)),
]


def _entropy(data: bytes) -> float:
    if not data:
        return 0.0
    freq = [0] * 256
    for b in data:
        freq[b] += 1
    n = len(data)
    return round(-sum((c / n) * math.log2(c / n) for c in freq if c), 2)


def _scan_text(rel: str, raw: bytes, findings: list[dict[str, Any]]) -> None:
    text = raw[:MAX_TEXT_BYTES].decode("utf-8", errors="replace")
    if Path(rel).suffix.lower() in {".vcxproj", ".csproj", ".props", ".targets"}:
        for m in RE_BUILD_TAG.finditer(text):
            body = m.group(2) or ""
            if RE_BUILD_DANGER.search(body):
                findings.append({"severity": "critical", "title": f"Evento {m.group(1)} suspeito", "file": rel, "line": text[: m.start()].count("\n") + 1, "snippet": body.strip()[:160]})
    for lineno, line in enumerate(text.splitlines(), 1):
        if len(findings) >= MAX_FINDINGS:
            break
        if len(line) > 350 and line[:220].isspace() and line.strip():
            findings.append({"severity": "high", "title": "Código escondido por espaços", "file": rel, "line": lineno, "snippet": line.strip()[:140]})
        for sev, title, rx in LINE_RULES:
            if rx.search(line):
                findings.append({"severity": sev, "title": title, "file": rel, "line": lineno, "snippet": line.strip()[:160]})
                break


def _check_entry(rel: str, size: int, head: bytes, full_reader, findings: list[dict[str, Any]]) -> None:
    if len(findings) >= MAX_FINDINGS:
        return
    ext = Path(rel).suffix.lower()
    if ext in DANGEROUS_EXT:
        sev, title = DANGEROUS_EXT[ext]
        findings.append({"severity": sev, "title": title, "file": rel, "line": 0, "snippet": f"{rel} ({size:,} bytes)"})
    if len(head) >= 64 and head[:2] == b"MZ" and ext not in PE_OK_EXT:
        findings.append({"severity": "critical", "title": f"PE disfarçado como {ext or 'sem extensão'}", "file": rel, "line": 0, "snippet": "Header MZ detectado"})
    if ext in TEXT_EXT and size <= MAX_TEXT_BYTES:
        _scan_text(rel, full_reader(), findings)
    elif ext in {".exe", ".dll", ".so"} and size <= 8_000_000:
        ent = _entropy(full_reader()[:262_144])
        if ent >= 7.35:
            findings.append({"severity": "medium", "title": f"Entropia alta ({ent}/8.0)", "file": rel, "line": 0, "snippet": f"Shannon {ent}"})


def scan_target(target_path: str) -> dict[str, Any]:
    started = time.perf_counter()
    raw_path = str(target_path or "").strip()
    if not raw_path:
        return {"ok": False, "error": "Informe um caminho."}
    p = Path(raw_path).expanduser()
    if not p.exists():
        return {"ok": False, "error": f"Caminho não encontrado: {p}"}

    findings: list[dict[str, Any]] = []
    files_scanned, truncated, sha256, kind = 0, False, "", "folder"

    if p.is_file():
        kind = "archive" if p.suffix.lower() in (".zip", ".apk") else "file"
        try:
            h = hashlib.sha256()
            with p.open("rb") as fh:
                while chunk := fh.read(65536):
                    h.update(chunk)
            sha256 = h.hexdigest()
        except OSError:
            pass
        if kind == "archive" and zipfile.is_zipfile(p):
            try:
                with zipfile.ZipFile(p, "r") as zf:
                    for info in zf.infolist():
                        if info.is_dir():
                            continue
                        files_scanned += 1
                        if files_scanned > MAX_FILES or len(findings) >= MAX_FINDINGS:
                            truncated = True
                            break
                        try:
                            data = zf.read(info.filename)
                        except Exception:
                            continue
                        _check_entry(info.filename, info.file_size, data[:256], lambda d=data: d, findings)
            except zipfile.BadZipFile:
                return {"ok": False, "error": "Arquivo ZIP/APK corrompido."}
        else:
            files_scanned = 1
            data = p.read_bytes()[: 8 * 1024 * 1024]
            _check_entry(p.name, p.stat().st_size, data[:256], lambda d=data: d, findings)
    else:
        for root, dirs, files in os.walk(p):
            dirs[:] = [d for d in dirs if d.lower() not in SKIP_DIRS]
            for fname in files:
                fp = Path(root) / fname
                files_scanned += 1
                if files_scanned > MAX_FILES or len(findings) >= MAX_FINDINGS:
                    truncated = True
                    break
                try:
                    size = fp.stat().st_size
                    with fp.open("rb") as fh:
                        head = fh.read(256)
                except OSError:
                    continue
                _check_entry(fp.relative_to(p).as_posix(), size, head, lambda f=fp: f.read_bytes()[:MAX_TEXT_BYTES], findings)
            if truncated:
                break

    order = {"critical": 0, "high": 1, "medium": 2, "info": 3}
    findings.sort(key=lambda x: (order.get(x["severity"], 9), x["file"], x["line"]))
    counts = {"critical": 0, "high": 0, "medium": 0, "info": 0}
    for f in findings:
        counts[f["severity"]] = counts.get(f["severity"], 0) + 1
    score = min(100, min(75, counts["critical"] * 45) + min(45, counts["high"] * 18) + min(20, counts["medium"] * 5) + min(5, counts["info"]))
    if counts["critical"] >= 1 or score >= 60:
        verdict, label = "danger", "Alto risco · Provável stealer ou armadilha"
    elif counts["high"] >= 2:
        verdict, label = "suspicious", "Suspeito · Revise antes de usar"
    elif counts["high"] >= 1 or counts["medium"] >= 1:
        verdict, label = "review", "Atenção · Revise os pontos marcados"
    else:
        verdict, label = "clean", "Limpo · Nenhum indicador suspeito"

    return {
        "ok": True, "target": str(p), "name": p.name, "kind": kind, "sha256": sha256,
        "elapsed_ms": int((time.perf_counter() - started) * 1000), "files_scanned": files_scanned,
        "truncated": truncated, "verdict": verdict, "verdict_label": label, "score": score,
        "counts": counts, "findings": findings,
    }
