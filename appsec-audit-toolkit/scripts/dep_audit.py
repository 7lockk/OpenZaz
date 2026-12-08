#!/usr/bin/env python3
# openzaz/appsec-audit-toolkit/scripts/dep_audit.py
# Python 3.11+ / dep_audit.py / Termux Android ARM64 / OpenZaz AppSec Audit Toolkit
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from typing import Any


def audit_dependencies(root: Path) -> dict[str, Any]:
    if not root.exists():
        return {"ok": False, "error": f"Pasta não encontrada: {root}"}

    manifests: list[dict[str, Any]] = []
    findings: list[dict[str, str]] = []

    pkg_json = root / "package.json"
    if pkg_json.is_file():
        try:
            data = json.loads(pkg_json.read_text(encoding="utf-8"))
            deps = {}
            for sec in ("dependencies", "devDependencies"):
                if isinstance(data.get(sec), dict):
                    deps.update(data[sec])
            has_lock = any((root / lf).is_file() for lf in ("package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"))
            floating = [f"{k}:{v}" for k, v in deps.items() if str(v).strip() in ("*", "latest", "") or str(v).startswith(("http://", "git+http://"))]
            manifests.append({"ecosystem": "npm", "file": "package.json", "count": len(deps), "lockfile": has_lock})
            if not has_lock and deps:
                findings.append({"severity": "medium", "title": "Lockfile npm/pnpm/yarn ausente", "detail": "package.json sem lockfile dificulta builds reproduzíveis e defesa contra supply chain."})
            if floating:
                findings.append({"severity": "high", "title": f"{len(floating)} dependência(s) npm sem pin de versão", "detail": ", ".join(floating[:8])})
        except (OSError, ValueError) as exc:
            findings.append({"severity": "low", "title": "Falha ao ler package.json", "detail": str(exc)})

    req_txt = root / "requirements.txt"
    if req_txt.is_file():
        lines = [ln.strip() for ln in req_txt.read_text(encoding="utf-8", errors="ignore").splitlines() if ln.strip() and not ln.strip().startswith("#")]
        unpinned = [ln for ln in lines if "==" not in ln and not ln.startswith("-")]
        manifests.append({"ecosystem": "python", "file": "requirements.txt", "count": len(lines), "lockfile": bool(lines and not unpinned)})
        if unpinned:
            findings.append({"severity": "medium", "title": f"{len(unpinned)} dependência(s) Python sem == fixado", "detail": ", ".join(unpinned[:8])})

    pyproj = root / "pyproject.toml"
    if pyproj.is_file():
        has_lock = any((root / lf).is_file() for lf in ("uv.lock", "poetry.lock", "pdm.lock"))
        manifests.append({"ecosystem": "python", "file": "pyproject.toml", "count": None, "lockfile": has_lock})

    go_mod = root / "go.mod"
    if go_mod.is_file():
        txt = go_mod.read_text(encoding="utf-8", errors="ignore")
        reqs = re.findall(r"^\s*([a-zA-Z0-9._/-]+)\s+v[0-9]", txt, re.MULTILINE)
        has_sum = (root / "go.sum").is_file()
        manifests.append({"ecosystem": "go", "file": "go.mod", "count": len(reqs), "lockfile": has_sum})
        if reqs and not has_sum:
            findings.append({"severity": "medium", "title": "go.sum ausente", "detail": "go.mod com dependências sem go.sum para verificação criptográfica."})

    cargo = root / "Cargo.toml"
    if cargo.is_file():
        has_lock = (root / "Cargo.lock").is_file()
        manifests.append({"ecosystem": "rust", "file": "Cargo.toml", "count": None, "lockfile": has_lock})

    return {
        "ok": True,
        "target": str(root.resolve()),
        "manifests": manifests,
        "findings": findings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit dependency manifests and lockfile hygiene.")
    parser.add_argument("target", nargs="?", default=".", help="Project root directory")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--out", default="", help="Write JSON output to file")
    args = parser.parse_args(argv)

    res = audit_dependencies(Path(args.target).expanduser())
    if args.out:
        Path(args.out).write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ERROR:", res.get("error"))
            return 1
        print(f"Manifests in {res['target']}: {len(res['manifests'])}")
        for m in res["manifests"]:
            print(f"  - {m['ecosystem']}: {m['file']} (deps={m['count']}, lockfile={m['lockfile']})")
        for f in res["findings"]:
            print(f"  [{f['severity'].upper()}] {f['title']} — {f['detail']}")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
