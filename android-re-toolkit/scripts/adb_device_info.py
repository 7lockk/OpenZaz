#!/usr/bin/env python3
# openzaz/android-re-toolkit/scripts/adb_device_info.py
# Python 3.11+ / adb_device_info.py / Termux Android ARM64 / OpenZaz Android RE Toolkit
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from typing import Any


def _adb(adb_bin: str, args: list[str], serial: str = "", timeout: float = 10.0) -> tuple[int, str]:
    cmd = [adb_bin]
    if serial:
        cmd.extend(["-s", serial])
    cmd.extend(args)
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout or "").strip()
    except Exception as exc:
        return -1, str(exc)


def list_devices(adb_bin: str) -> list[dict[str, str]]:
    rc, out = _adb(adb_bin, ["devices", "-l"], timeout=6.0)
    if rc != 0:
        return []
    devices: list[dict[str, str]] = []
    for line in out.splitlines()[1:]:
        line = line.strip()
        if not line or line.startswith("*"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        item = {"serial": parts[0], "state": parts[1], "model": "", "product": "", "device": ""}
        for tok in parts[2:]:
            if ":" in tok:
                k, v = tok.split(":", 1)
                if k in item:
                    item[k] = v
        devices.append(item)
    return devices


def collect_device_info(
    *,
    serial: str = "",
    include_packages: bool = False,
    include_processes: bool = False,
    pkg_id: str = "",
) -> dict[str, Any]:
    adb_bin = shutil.which("adb")
    if not adb_bin:
        return {
            "ok": False,
            "adb_installed": False,
            "error": "ADB não está instalado. Instale via `pkg install -y android-tools` ou em OpenZaz → Mais → ADB Pair.",
        }

    devices = list_devices(adb_bin)
    online = [d for d in devices if d.get("state") == "device"]
    if not online:
        return {
            "ok": False,
            "adb_installed": True,
            "adb_path": adb_bin,
            "devices": devices,
            "error": "Nenhum dispositivo ADB conectado. Faça o pareamento em OpenZaz → Mais → ADB Pair (adb pair + adb connect).",
        }

    target = serial or online[0]["serial"]
    props_keys = {
        "manufacturer": "ro.product.manufacturer",
        "model": "ro.product.model",
        "android_version": "ro.build.version.release",
        "sdk": "ro.build.version.sdk",
        "security_patch": "ro.build.version.security_patch",
        "abi": "ro.product.cpu.abi",
        "abilist": "ro.product.cpu.abilist",
        "build_type": "ro.build.type",
        "build_tags": "ro.build.tags",
        "debuggable": "ro.debuggable",
        "secure": "ro.secure",
        "crypto_state": "ro.crypto.state",
    }
    props: dict[str, str] = {}
    for label, prop in props_keys.items():
        rc, val = _adb(adb_bin, ["shell", "getprop", prop], serial=target, timeout=5.0)
        props[label] = val if rc == 0 else ""

    rc_se, selinux = _adb(adb_bin, ["shell", "getenforce"], serial=target, timeout=5.0)
    rc_id, shell_id = _adb(adb_bin, ["shell", "id"], serial=target, timeout=5.0)

    result: dict[str, Any] = {
        "ok": True,
        "adb_installed": True,
        "adb_path": adb_bin,
        "devices": devices,
        "target_serial": target,
        "properties": props,
        "selinux": selinux if rc_se == 0 else "unknown",
        "shell_identity": shell_id if rc_id == 0 else "",
    }

    if include_packages:
        rc_p, pout = _adb(adb_bin, ["shell", "pm", "list", "packages", "-3", "-f"], serial=target, timeout=15.0)
        pkgs: list[dict[str, str]] = []
        if rc_p == 0:
            for ln in pout.splitlines():
                ln = ln.strip()
                if ln.startswith("package:") and "=" in ln:
                    apk_p, pname = ln[8:].rsplit("=", 1)
                    pkgs.append({"package": pname, "apk_path": apk_p})
        result["third_party_packages"] = pkgs

    if include_processes:
        rc_ps, psout = _adb(adb_bin, ["shell", "ps", "-A", "-o", "USER,PID,PPID,NAME"], serial=target, timeout=10.0)
        lines = psout.splitlines() if rc_ps == 0 else []
        result["processes_count"] = max(0, len(lines) - 1)
        result["processes_sample"] = lines[:80]

    if pkg_id:
        rc_path, apk_paths = _adb(adb_bin, ["shell", "pm", "path", pkg_id], serial=target, timeout=8.0)
        rc_dump, dump_out = _adb(adb_bin, ["shell", "dumpsys", "package", pkg_id], serial=target, timeout=12.0)
        perms = [ln.strip() for ln in dump_out.splitlines() if "permission." in ln and ("granted=true" in ln or "android.permission." in ln)][:50]
        flags_line = next((ln.strip() for ln in dump_out.splitlines() if "pkgFlags=[" in ln or "flags=[" in ln), "")
        result["package_detail"] = {
            "package": pkg_id,
            "apk_paths": [ln.replace("package:", "").strip() for ln in apk_paths.splitlines() if ln.startswith("package:")] if rc_path == 0 else [],
            "flags": flags_line,
            "permissions_sample": perms,
            "found": rc_path == 0 and bool(apk_paths.strip()),
        }

    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Inspect connected Android devices via ADB.")
    parser.add_argument("--serial", default="", help="Target ADB device serial")
    parser.add_argument("--packages", action="store_true", help="List third-party packages")
    parser.add_argument("--processes", action="store_true", help="List visible running processes")
    parser.add_argument("--pkg", default="", help="Inspect a specific package ID via pm/dumpsys")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    args = parser.parse_args(argv)

    res = collect_device_info(
        serial=args.serial,
        include_packages=args.packages,
        include_processes=args.processes,
        pkg_id=args.pkg,
    )
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ADB STATUS:", res.get("error"))
            return 1
        p = res["properties"]
        print(f"Device: {p['manufacturer']} {p['model']} ({res['target_serial']})")
        print(f"Android: {p['android_version']} (SDK {p['sdk']}) | Patch: {p['security_patch']} | ABI: {p['abi']}")
        print(f"SELinux: {res['selinux']} | Build: {p['build_type']}/{p['build_tags']} | Shell: {res['shell_identity']}")
        if "third_party_packages" in res:
            print(f"Third-party packages: {len(res['third_party_packages'])}")
            for it in res["third_party_packages"][:25]:
                print(f"  - {it['package']} ({it['apk_path']})")
        if "processes_count" in res:
            print(f"Visible processes: {res['processes_count']}")
        if "package_detail" in res:
            pd = res["package_detail"]
            print(f"\nPackage {pd['package']}: found={pd['found']} flags={pd['flags']}")
            for path in pd["apk_paths"]:
                print(f"  APK: {path}")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
