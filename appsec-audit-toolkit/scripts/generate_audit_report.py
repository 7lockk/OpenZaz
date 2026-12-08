#!/usr/bin/env python3
# openzaz/appsec-audit-toolkit/scripts/generate_audit_report.py
# Python 3.11+ / generate_audit_report.py / Termux Android ARM64 / OpenZaz AppSec Audit Toolkit
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any


def _load(path_str: str) -> dict[str, Any] | None:
    if not path_str:
        return None
    p = Path(path_str)
    if not p.is_file():
        return None
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else None
    except (OSError, ValueError):
        return None


def build_report(
    *,
    title: str = "Relatório de Auditoria AppSec",
    code: dict[str, Any] | None = None,
    deps: dict[str, Any] | None = None,
    headers: dict[str, Any] | None = None,
) -> str:
    lines = [
        f"# {title}",
        "",
        f"- **Data:** {time.strftime('%Y-%m-%d %H:%M:%S')}",
        "- **Gerado por:** OpenZaz AppSec Defensive Audit Toolkit (OpenCode)",
        "",
    ]

    if code and code.get("ok"):
        c = code.get("counts") or {}
        lines.extend([
            "## 1. Revisão Estática de Código & Segredos",
            "",
            f"- **Alvo:** `{code.get('target')}` ({code.get('files_scanned', 0)} arquivos analisados)",
            f"- **Resumo:** Crítico `{c.get('critical', 0)}` | Alto `{c.get('high', 0)}` | Médio `{c.get('medium', 0)}` | Baixo `{c.get('low', 0)}`",
            "",
        ])
        findings = code.get("findings") or []
        if findings:
            lines.append("| Severidade | Local | Achado | OWASP | Correção |")
            lines.append("|---|---|---|---|---|")
            for f in findings[:60]:
                lines.append(f"| **{str(f.get('severity','')).upper()}** | `{f.get('file')}:{f.get('line')}` | {f.get('title')} | {f.get('owasp')} | {f.get('fix')} |")
        else:
            lines.append("Nenhum padrão crítico ou alto identificado na varredura estática.")
        lines.append("")

    if deps and deps.get("ok"):
        lines.extend([
            "## 2. Dependências & Lockfiles",
            "",
            f"- **Manifests encontrados:** {len(deps.get('manifests') or [])}",
        ])
        for m in deps.get("manifests") or []:
            lines.append(f"  - `{m.get('ecosystem')}` `{m.get('file')}` (lockfile=`{m.get('lockfile')}`)")
        for f in deps.get("findings") or []:
            lines.append(f"- **[{str(f.get('severity','')).upper()}]** {f.get('title')} — {f.get('detail')}")
        lines.append("")

    if headers and headers.get("ok"):
        lines.extend([
            "## 3. Headers HTTP & CORS",
            "",
            f"- **URL:** `{headers.get('url')}` (HTTP `{headers.get('status')}`)",
        ])
        for f in headers.get("findings") or []:
            lines.append(f"- **[{str(f.get('severity','')).upper()}]** {f.get('title')} — {f.get('detail')}")
        lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate a defensive AppSec Markdown report.")
    parser.add_argument("--title", default="Relatório de Auditoria AppSec")
    parser.add_argument("--code-json", default="")
    parser.add_argument("--dep-json", default="")
    parser.add_argument("--headers-json", default="")
    parser.add_argument("--out", default="")
    args = parser.parse_args(argv)

    md = build_report(
        title=args.title,
        code=_load(args.code_json),
        deps=_load(args.dep_json),
        headers=_load(args.headers_json),
    )
    if args.out:
        out_p = Path(args.out)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        out_p.write_text(md, encoding="utf-8")
        print(f"Report written to {out_p}")
    else:
        print(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
