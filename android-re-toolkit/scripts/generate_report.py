#!/usr/bin/env python3
# openzaz/android-re-toolkit/scripts/generate_report.py
# Python 3.11+ / generate_report.py / Termux Android ARM64 / OpenZaz Android RE Toolkit
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any


def _load_json(path_str: str) -> dict[str, Any] | None:
    if not path_str:
        return None
    p = Path(path_str)
    if not p.is_file():
        return None
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def build_report(
    *,
    title: str = "Relatório Técnico — Análise Android",
    apk: dict[str, Any] | None = None,
    adb: dict[str, Any] | None = None,
    binary: dict[str, Any] | None = None,
    tools: dict[str, Any] | None = None,
) -> str:
    lines: list[str] = [
        f"# {title}",
        "",
        f"- **Data:** {time.strftime('%Y-%m-%d %H:%M:%S')}",
        "- **Gerado por:** OpenZaz Android Reverse Engineering Toolkit (OpenCode)",
        "",
    ]

    if apk and apk.get("ok"):
        m = apk.get("manifest") or {}
        lines.extend([
            "## 1. Análise Estática de APK",
            "",
            f"- **Arquivo:** `{apk.get('file')}` ({apk.get('size_bytes', 0):,} bytes)",
            f"- **SHA-256:** `{apk.get('sha256')}`",
            f"- **Pacote:** `{m.get('package') or 'não decodificado'}` (v{m.get('version_name') or '?'} / code {m.get('version_code') or '?'})",
            f"- **SDK:** min `{m.get('min_sdk') or '?'}` → target `{m.get('target_sdk') or '?'}`",
            f"- **Flags:** `debuggable={m.get('debuggable')}`, `allowBackup={m.get('allow_backup')}`, `usesCleartextTraffic={m.get('uses_cleartext_traffic')}`, `networkSecurityConfig={m.get('has_network_security_config')}`",
            f"- **DEX:** {len(apk.get('dex_files') or [])} | **ABIs:** {', '.join(apk.get('abis') or []) or 'nenhuma'} | **Bibliotecas nativas:** {len(apk.get('native_libs') or [])}",
            "",
        ])

        findings = apk.get("findings") or []
        lines.append("### Achados Estáticos")
        lines.append("")
        if findings:
            lines.append("| Severidade | Achado | Evidência |")
            lines.append("|---|---|---|")
            for f in findings:
                lines.append(f"| **{str(f.get('severity', '')).upper()}** | {f.get('title', '')} | {f.get('detail', '')} |")
        else:
            lines.append("Nenhum indicador crítico ou de risco evidente encontrado na varredura estática básica.")
        lines.append("")

        exp = m.get("exported_components") or []
        if exp:
            lines.append("### Componentes Exportados")
            lines.append("")
            for c in exp[:25]:
                perm = c.get("permission") or "*(sem permissão explícita)*"
                lines.append(f"- `{c.get('type')}` `{c.get('name')}` — permissão: {perm}")
            lines.append("")

        libs = apk.get("native_libs") or []
        if libs:
            lines.append("### Bibliotecas Nativas (.so)")
            lines.append("")
            lines.append("| Biblioteca | ABI | PIE | NX | RELRO | Canary |")
            lines.append("|---|---|---|---|---|---|")
            for lib in libs[:30]:
                e = lib.get("elf") or {}
                lines.append(f"| `{lib.get('path')}` | {lib.get('abi')} | {e.get('pie')} | {e.get('nx')} | {e.get('relro')} | {e.get('canary')} |")
            lines.append("")

    if binary and binary.get("ok"):
        lines.extend([
            "## 2. Inspeção de Binário / Firmware",
            "",
            f"- **Arquivo:** `{binary.get('file')}` ({binary.get('size_bytes', 0):,} bytes)",
            f"- **Tipo:** `{binary.get('kind')}` (`{binary.get('file_command') or '-'}`)",
            f"- **SHA-256:** `{binary.get('sha256')}`",
        ])
        if "elf" in binary:
            e = binary["elf"]
            lines.append(f"- **ELF:** {e.get('bits')}-bit {e.get('machine')} | PIE=`{e.get('pie')}` | NX=`{e.get('nx')}` | RELRO=`{e.get('relro')}` | Canary=`{e.get('stack_canary')}`")
            if e.get("jni_exports"):
                lines.append(f"- **Símbolos JNI:** `{', '.join(e['jni_exports'][:15])}`")
        if "ota_payload" in binary:
            o = binary["ota_payload"]
            lines.append(f"- **OTA Payload:** v{o.get('file_format_version')} (manifest {o.get('manifest_size_bytes', 0):,} bytes)")
        lines.append("")

    if adb and adb.get("ok"):
        p = adb.get("properties") or {}
        lines.extend([
            "## 3. Diagnóstico de Dispositivo (ADB)",
            "",
            f"- **Dispositivo:** {p.get('manufacturer')} {p.get('model')} (`{adb.get('target_serial')}`)",
            f"- **Android:** {p.get('android_version')} (SDK {p.get('sdk')}) | Patch: `{p.get('security_patch')}` | ABI: `{p.get('abi')}`",
            f"- **SELinux:** `{adb.get('selinux')}` | Build: `{p.get('build_type')}/{p.get('build_tags')}`",
            "",
        ])

    if tools and tools.get("ok"):
        s = tools.get("summary") or {}
        installed = [t["name"] for t in (tools.get("tools") or []) if t.get("installed")]
        lines.extend([
            "## 4. Ambiente e Ferramentas Verificadas",
            "",
            f"- **Instaladas ({s.get('installed', 0)}/{s.get('total', 0)}):** {', '.join(installed) or 'nenhuma'}",
            f"- **Somente PC/Linux:** {s.get('desktop_only', 0)} | **Exigem Root:** {s.get('requires_root', 0)}",
            "",
        ])

    return "\n".join(lines).rstrip() + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate a Markdown Android RE technical report from tool JSON outputs.")
    parser.add_argument("--title", default="Relatório Técnico — Análise Android")
    parser.add_argument("--apk-json", default="")
    parser.add_argument("--adb-json", default="")
    parser.add_argument("--binary-json", default="")
    parser.add_argument("--tools-json", default="")
    parser.add_argument("--out", default="", help="Write report to Markdown file (stdout if omitted)")
    args = parser.parse_args(argv)

    md = build_report(
        title=args.title,
        apk=_load_json(args.apk_json),
        adb=_load_json(args.adb_json),
        binary=_load_json(args.binary_json),
        tools=_load_json(args.tools_json),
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
