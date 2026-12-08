#!/usr/bin/env python3
# openzaz/android-re-toolkit/scripts/detect_tools.py
# Python 3.11+ / detect_tools.py / Termux Android ARM64 / OpenZaz Android RE Toolkit
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

TOOLKIT_DIR = Path(__file__).resolve().parent.parent
CATALOG_FILE = TOOLKIT_DIR / "config" / "tools-catalog.json"


def _detect_env() -> dict[str, Any]:
    prefix = os.environ.get("PREFIX", "")
    is_termux = "com.termux" in prefix or bool(os.environ.get("TERMUX_VERSION"))
    su_bin = shutil.which("su")
    is_root = False
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        is_root = True
    return {
        "os": platform.system(),
        "machine": platform.machine(),
        "python": platform.python_version(),
        "is_termux": is_termux,
        "termux_version": os.environ.get("TERMUX_VERSION", ""),
        "prefix": prefix,
        "is_root": is_root,
        "su_present": bool(su_bin),
    }


def _probe_version(cmd: list[str], timeout: float = 2.5) -> str:
    if not cmd:
        return ""
    if not shutil.which(cmd[0]):
        return ""
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        out = (proc.stdout or proc.stderr or "").strip()
        for line in out.splitlines():
            clean = line.strip()
            if clean:
                return clean[:120]
    except Exception:
        return ""
    return ""


def _check_one(entry: dict[str, Any], env: dict[str, Any]) -> dict[str, Any]:
    found_bins: dict[str, str] = {}
    for b in entry.get("binaries") or []:
        path = shutil.which(b)
        if path:
            found_bins[b] = path

    py_mod = entry.get("python_module") or ""
    py_installed = False
    if py_mod:
        try:
            py_installed = importlib.util.find_spec(py_mod) is not None
        except Exception:
            py_installed = False

    installed = bool(found_bins) or py_installed
    version = ""
    if installed:
        vcmd = entry.get("version_cmd") or []
        if vcmd:
            version = _probe_version(list(vcmd))
        if not version and found_bins:
            first_bin = next(iter(found_bins.keys()))
            version = _probe_version([first_bin, "--version"])

    # Determine availability classification clearly so the AI never confuses documented vs installed
    if installed:
        status = "installed"
    elif env["is_termux"] and entry.get("requires_desktop"):
        status = "desktop_only"
    elif env["is_termux"] and entry.get("termux_support") == "no":
        status = "unsupported_on_termux"
    elif entry.get("requires_root") and not env["is_root"] and not env["su_present"]:
        status = "requires_root"
    else:
        status = "missing_installable"

    return {
        "id": entry["id"],
        "name": entry["name"],
        "category": entry["category"],
        "repo": entry["repo"],
        "installed": installed,
        "status": status,
        "binaries_found": found_bins,
        "python_module_found": py_installed if py_mod else None,
        "version": version,
        "termux_support": entry.get("termux_support", "unknown"),
        "requires_root": bool(entry.get("requires_root", False)),
        "requires_desktop": bool(entry.get("requires_desktop", False)),
        "termux_install": entry.get("termux_install", ""),
        "requirements": entry.get("requirements", []),
    }


def detect_all(tool_filter: str = "") -> dict[str, Any]:
    env = _detect_env()
    catalog = json.loads(CATALOG_FILE.read_text(encoding="utf-8"))
    items = catalog.get("tools", [])
    if tool_filter:
        q = tool_filter.strip().lower()
        items = [t for t in items if q in t["id"].lower() or q in t["name"].lower() or q in t["category"].lower()]

    results = [_check_one(t, env) for t in items]
    installed = [r for r in results if r["installed"]]
    missing_inst = [r for r in results if r["status"] == "missing_installable"]
    desktop_only = [r for r in results if r["status"] in ("desktop_only", "unsupported_on_termux")]
    root_req = [r for r in results if r["status"] == "requires_root"]

    return {
        "ok": True,
        "environment": env,
        "summary": {
            "total": len(results),
            "installed": len(installed),
            "installable": len(missing_inst),
            "desktop_only": len(desktop_only),
            "requires_root": len(root_req),
        },
        "tools": results,
    }


def _print_table(data: dict[str, Any]) -> None:
    env = data["environment"]
    s = data["summary"]
    print(f"Environment: {env['os']} {env['machine']} | Python {env['python']} | Termux={env['is_termux']} | Root={env['is_root']}")
    print(f"Summary: {s['installed']}/{s['total']} installed | {s['installable']} installable | {s['desktop_only']} PC/Linux only | {s['requires_root']} root-gated\n")
    labels = {
        "installed": "[OK]      ",
        "missing_installable": "[MISSING] ",
        "desktop_only": "[PC/LINUX]",
        "unsupported_on_termux": "[PC/LINUX]",
        "requires_root": "[ROOT]    ",
    }
    for t in data["tools"]:
        tag = labels.get(t["status"], "[?]       ")
        detail = t["version"] or (", ".join(t["binaries_found"].keys()) if t["binaries_found"] else t["termux_install"])
        print(f"{tag} {t['name']:<32} ({t['category']}) -> {detail}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Detect installed Android Reverse Engineering tools and environment limits.")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--tool", default="", help="Filter by tool id, name, or category")
    args = parser.parse_args(argv)

    data = detect_all(tool_filter=args.tool)
    if args.json:
        print(json.dumps(data, ensure_ascii=False, indent=2))
    else:
        _print_table(data)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
