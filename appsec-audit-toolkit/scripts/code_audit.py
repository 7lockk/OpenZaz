#!/usr/bin/env python3
# openzaz/appsec-audit-toolkit/scripts/code_audit.py
# Python 3.11+ / code_audit.py / Termux Android ARM64 / OpenZaz AppSec Audit Toolkit
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any

SKIP_DIRS = {".git", "node_modules", "__pycache__", ".venv", "venv", "dist", "build", ".next", "target"}
TEXT_EXTS = {
    ".py", ".js", ".ts", ".jsx", ".tsx", ".mjs", ".cjs",
    ".go", ".rs", ".java", ".kt", ".php", ".rb", ".sh",
    ".yml", ".yaml", ".json", ".env", ".ini", ".conf", ".toml", ".sql",
}
MAX_FILE_BYTES = 512 * 1024

RULES: tuple[dict[str, Any], ...] = (
    {
        "id": "SECRET_PRIVATE_KEY",
        "severity": "critical",
        "owasp": "A02:2021 Cryptographic Failures",
        "title": "Chave privada hardcoded no código",
        "pattern": re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----"),
        "fix": "Remova a chave do repositório, rotacione-a e carregue via secret manager ou variável de ambiente.",
    },
    {
        "id": "SECRET_AWS_KEY",
        "severity": "critical",
        "owasp": "A02:2021 Cryptographic Failures",
        "title": "Possível AWS Access Key hardcoded",
        "pattern": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
        "fix": "Revogue a chave no IAM e use credenciais temporárias / variáveis de ambiente.",
    },
    {
        "id": "SECRET_GH_TOKEN",
        "severity": "critical",
        "owasp": "A02:2021 Cryptographic Failures",
        "title": "Possível token GitHub hardcoded",
        "pattern": re.compile(r"\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{36}\b"),
        "fix": "Revogue o token no GitHub e injete-o apenas via ambiente em runtime.",
    },
    {
        "id": "INJ_SUBPROCESS_SHELL",
        "severity": "high",
        "owasp": "A03:2021 Injection",
        "title": "subprocess com shell=True",
        "pattern": re.compile(r"subprocess\.(?:run|Popen|call|check_output|check_call)\([^)]*shell\s*=\s*True"),
        "fix": "Passe lista de argumentos com shell=False para evitar injeção de comando.",
    },
    {
        "id": "INJ_EVAL_EXEC",
        "severity": "high",
        "owasp": "A03:2021 Injection",
        "title": "Uso de eval() / exec() dinâmico",
        "pattern": re.compile(r"(?<![.\w])(?:eval|exec)\s*\("),
        "fix": "Substitua por ast.literal_eval(), JSON.parse() ou despacho explícito.",
    },
    {
        "id": "DESER_PICKLE_YAML",
        "severity": "high",
        "owasp": "A08:2021 Integrity Failures",
        "title": "Desserialização insegura (pickle.loads / yaml.load)",
        "pattern": re.compile(r"\bpickle\.loads?\s*\(|\byaml\.load\s*\((?![^)]*SafeLoader)"),
        "fix": "Use JSON ou yaml.safe_load() para dados externos.",
    },
    {
        "id": "TLS_VERIFY_DISABLED",
        "severity": "high",
        "owasp": "A02:2021 Cryptographic Failures",
        "title": "Verificação TLS desabilitada",
        "pattern": re.compile(r"verify\s*=\s*False|rejectUnauthorized\s*:\s*false|InsecureSkipVerify\s*:\s*true"),
        "fix": "Mantenha a validação de certificado TLS ativada em produção.",
    },
    {
        "id": "SQL_FORMAT_CONCAT",
        "severity": "high",
        "owasp": "A03:2021 Injection",
        "title": "Possível SQL montado por interpolação/concatenação",
        "pattern": re.compile(r"""(?:SELECT|INSERT|UPDATE|DELETE)\b[^\n"']*(?:\+\s*\w+|\{\w+\}|%s\b)""", re.IGNORECASE),
        "fix": "Use queries parametrizadas (? / $1 / :param) em vez de interpolar strings.",
    },
    {
        "id": "JWT_NONE_OR_UNVERIFIED",
        "severity": "high",
        "owasp": "A07:2021 Auth Failures",
        "title": "JWT sem verificação de assinatura ou alg=none",
        "pattern": re.compile(r"verify_signature[\"']?\s*:\s*False|algorithms\s*=\s*\[\s*[\"']none[\"']|jwt\.decode\([^)]*verify\s*=\s*False"),
        "fix": "Fixe algoritmos seguros explícitos (ex: ['RS256']) e exija verificação de assinatura.",
    },
    {
        "id": "CRYPTO_WEAK_HASH",
        "severity": "medium",
        "owasp": "A02:2021 Cryptographic Failures",
        "title": "Hash fraco (MD5/SHA1) detectado",
        "pattern": re.compile(r"\b(?:hashlib\.(?:md5|sha1)|createHash\(\s*[\"'](?:md5|sha1)[\"']\s*\))"),
        "fix": "Se usado para integridade/senhas, migre para SHA-256 ou argon2/scrypt/bcrypt.",
    },
    {
        "id": "XSS_INNERHTML",
        "severity": "medium",
        "owasp": "A03:2021 Injection",
        "title": "Uso de dangerouslySetInnerHTML / document.write",
        "pattern": re.compile(r"\bdangerouslySetInnerHTML\b|\bdocument\.write\s*\("),
        "fix": "Use textContent ou sanitize HTML com DOMPurify antes de renderizar.",
    },
    {
        "id": "CORS_WILDCARD_CREDS",
        "severity": "medium",
        "owasp": "A05:2021 Security Misconfiguration",
        "title": "CORS permissivo com wildcard (*)",
        "pattern": re.compile(r"Access-Control-Allow-Origin[\"']?\s*[:=]\s*[\"']\*[\"']"),
        "fix": "Restrinja origens permitidas a uma allowlist explícita quando houver autenticação.",
    },
)


def _iter_files(target: Path) -> list[Path]:
    if target.is_file():
        return [target]
    out: list[Path] = []
    for p in target.rglob("*"):
        if any(part in SKIP_DIRS for part in p.parts):
            continue
        if not p.is_file():
            continue
        if p.suffix.lower() in TEXT_EXTS or p.name.startswith(".env"):
            try:
                if p.stat().st_size <= MAX_FILE_BYTES:
                    out.append(p)
            except OSError:
                continue
        if len(out) >= 1500:
            break
    return sorted(out)


def audit_path(target: Path) -> dict[str, Any]:
    if not target.exists():
        return {"ok": False, "error": f"Caminho não encontrado: {target}"}

    files = _iter_files(target)
    findings: list[dict[str, Any]] = []
    counts = {"critical": 0, "high": 0, "medium": 0, "low": 0}
    base = target if target.is_dir() else target.parent

    for f in files:
        try:
            text = f.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        rel = str(f.relative_to(base)) if f != base else f.name
        for lineno, line in enumerate(text.splitlines(), 1):
            stripped = line.strip()
            if not stripped or stripped.startswith(("#", "//", "/*", "*")):
                continue
            for rule in RULES:
                if rule["pattern"].search(line):
                    sev = rule["severity"]
                    counts[sev] = counts.get(sev, 0) + 1
                    findings.append({
                        "rule_id": rule["id"],
                        "severity": sev,
                        "owasp": rule["owasp"],
                        "title": rule["title"],
                        "file": rel,
                        "line": lineno,
                        "snippet": stripped[:160],
                        "fix": rule["fix"],
                    })
                    if len(findings) >= 200:
                        break
            if len(findings) >= 200:
                break
        if len(findings) >= 200:
            break

    order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    findings.sort(key=lambda x: (order.get(x["severity"], 9), x["file"], x["line"]))
    return {
        "ok": True,
        "target": str(target.resolve()),
        "files_scanned": len(files),
        "counts": counts,
        "findings": findings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Defensive static OWASP code and secret auditor.")
    parser.add_argument("target", help="Directory or file to scan")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--out", default="", help="Write JSON output to file")
    args = parser.parse_args(argv)

    res = audit_path(Path(args.target).expanduser())
    if args.out:
        Path(args.out).write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ERROR:", res.get("error"))
            return 1
        c = res["counts"]
        print(f"Scanned {res['files_scanned']} files in {res['target']}")
        print(f"Findings: critical={c['critical']} high={c['high']} medium={c['medium']} low={c['low']}")
        for it in res["findings"][:40]:
            print(f"  [{it['severity'].upper()}] {it['file']}:{it['line']} — {it['title']} ({it['owasp']})")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
