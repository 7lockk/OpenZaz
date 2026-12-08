#!/usr/bin/env python3
# openzaz/android-re-toolkit/scripts/apk_inspect.py
# Python 3.11+ / apk_inspect.py / Termux Android ARM64 / OpenZaz Android RE Toolkit
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path
from typing import Any

DANGEROUS_PERMISSIONS: set[str] = {
    "android.permission.READ_SMS",
    "android.permission.SEND_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.READ_CALL_LOG",
    "android.permission.PROCESS_OUTGOING_CALLS",
    "android.permission.READ_PHONE_STATE",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.BIND_ACCESSIBILITY_SERVICE",
    "android.permission.BIND_DEVICE_ADMIN",
    "android.permission.QUERY_ALL_PACKAGES",
}

HTTP_URL_RE = re.compile(rb"http://[a-zA-Z0-9._-]+(?::\d+)?(?:/[a-zA-Z0-9._~:/?#\[\]@!$&'()*+,;=%-]*)?")
SECRET_PATTERNS: tuple[tuple[str, re.Pattern[bytes]], ...] = (
    ("AWS Access Key", re.compile(rb"AKIA[0-9A-Z]{16}")),
    ("Google API Key", re.compile(rb"AIza[0-9A-Za-z_\-]{35}")),
    ("Private Key Header", re.compile(rb"-----BEGIN (?:RSA |EC |DSA )?PRIVATE KEY-----")),
    ("Firebase URL", re.compile(rb"https://[a-z0-9-]+\.firebaseio\.com")),
)


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def _run_cmd(cmd: list[str], timeout: float = 20.0) -> tuple[int, str]:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
    except Exception as exc:
        return -1, str(exc)


def _parse_aapt_badging(apk: Path) -> dict[str, Any]:
    aapt2 = shutil.which("aapt2")
    aapt = shutil.which("aapt")
    if aapt2:
        rc, out = _run_cmd([aapt2, "dump", "badging", str(apk)])
        tool_used = "aapt2"
    elif aapt:
        rc, out = _run_cmd([aapt, "dump", "badging", str(apk)])
        tool_used = "aapt"
    else:
        return {"tool": None}

    if rc != 0:
        return {"tool": tool_used, "error": out.strip()[:240]}

    info: dict[str, Any] = {
        "tool": tool_used,
        "package": "",
        "version_code": "",
        "version_name": "",
        "app_label": "",
        "min_sdk": "",
        "target_sdk": "",
        "permissions": [],
        "dangerous_permissions": [],
        "debuggable": False,
        "launchable_activities": [],
        "native_codes": [],
    }
    for line in out.splitlines():
        if line.startswith("package:"):
            m = re.search(r"name='([^']+)'", line)
            if m:
                info["package"] = m.group(1)
            m = re.search(r"versionCode='([^']+)'", line)
            if m:
                info["version_code"] = m.group(1)
            m = re.search(r"versionName='([^']+)'", line)
            if m:
                info["version_name"] = m.group(1)
        elif line.startswith("application-label:"):
            m = re.search(r"application-label:'([^']*)'", line)
            if m:
                info["app_label"] = m.group(1)
        elif line.startswith("sdkVersion:"):
            m = re.search(r"'([^']+)'", line)
            if m:
                info["min_sdk"] = m.group(1)
        elif line.startswith("targetSdkVersion:"):
            m = re.search(r"'([^']+)'", line)
            if m:
                info["target_sdk"] = m.group(1)
        elif line.startswith("uses-permission:"):
            m = re.search(r"name='([^']+)'", line)
            if m:
                perm = m.group(1)
                if perm not in info["permissions"]:
                    info["permissions"].append(perm)
                if perm in DANGEROUS_PERMISSIONS and perm not in info["dangerous_permissions"]:
                    info["dangerous_permissions"].append(perm)
        elif line.startswith("application-debuggable"):
            info["debuggable"] = True
        elif line.startswith("launchable-activity:"):
            m = re.search(r"name='([^']+)'", line)
            if m:
                info["launchable_activities"].append(m.group(1))
        elif line.startswith("native-code:"):
            info["native_codes"] = re.findall(r"'([^']+)'", line)
    return info


def _parse_manifest_xmltree(apk: Path) -> dict[str, Any]:
    aapt2 = shutil.which("aapt2")
    aapt = shutil.which("aapt")
    if aapt2:
        rc, out = _run_cmd([aapt2, "dump", "xmltree", str(apk), "--file", "AndroidManifest.xml"], timeout=25.0)
    elif aapt:
        rc, out = _run_cmd([aapt, "dump", "xmltree", str(apk), "AndroidManifest.xml"], timeout=25.0)
    else:
        return {"available": False}

    if rc != 0:
        return {"available": False, "error": out.strip()[:240]}

    flags: dict[str, Any] = {
        "debuggable": False,
        "allow_backup": None,
        "uses_cleartext_traffic": None,
        "has_network_security_config": False,
    }
    exported: list[dict[str, Any]] = []
    cur_elem = ""
    cur_indent = -1
    cur_attrs: dict[str, str] = {}
    cur_has_intent_filter = False

    def _flush_component() -> None:
        nonlocal cur_elem, cur_attrs, cur_has_intent_filter
        if cur_elem in ("activity", "activity-alias", "service", "receiver", "provider"):
            exp_raw = cur_attrs.get("exported", "")
            is_exp = exp_raw == "true" or (exp_raw == "" and cur_has_intent_filter)
            if is_exp:
                exported.append({
                    "type": cur_elem,
                    "name": cur_attrs.get("name", "(unnamed)"),
                    "permission": cur_attrs.get("permission", ""),
                    "implicit_via_intent_filter": exp_raw == "" and cur_has_intent_filter,
                })
        cur_elem = ""
        cur_attrs = {}
        cur_has_intent_filter = False

    for line in out.splitlines():
        stripped = line.lstrip()
        indent = len(line) - len(stripped)
        if stripped.startswith("E: "):
            em = re.match(r"E:\s+([a-zA-Z0-9_.:-]+)", stripped)
            tag = em.group(1) if em else ""
            if tag == "intent-filter" and cur_elem and indent > cur_indent:
                cur_has_intent_filter = True
                continue
            if cur_elem and indent <= cur_indent:
                _flush_component()
            if tag in ("activity", "activity-alias", "service", "receiver", "provider"):
                cur_elem = tag
                cur_indent = indent
                cur_attrs = {}
                cur_has_intent_filter = False
        elif stripped.startswith("A: "):
            # Application-level flags
            if "android:debuggable" in stripped and "=true" in stripped.lower():
                flags["debuggable"] = True
            elif "android:allowBackup" in stripped:
                flags["allow_backup"] = "=true" in stripped.lower() or "0xffffffff" in stripped.lower()
            elif "android:usesCleartextTraffic" in stripped:
                flags["uses_cleartext_traffic"] = "=true" in stripped.lower() or "0xffffffff" in stripped.lower()
            elif "android:networkSecurityConfig" in stripped:
                flags["has_network_security_config"] = True

            if cur_elem and indent > cur_indent:
                if "android:name" in stripped:
                    m = re.search(r'="([^"]+)"', stripped)
                    if m:
                        cur_attrs["name"] = m.group(1)
                elif "android:exported" in stripped:
                    if "=true" in stripped.lower() or "0xffffffff" in stripped.lower():
                        cur_attrs["exported"] = "true"
                    elif "=false" in stripped.lower() or "0x0" in stripped.lower():
                        cur_attrs["exported"] = "false"
                elif "android:permission" in stripped:
                    m = re.search(r'="([^"]+)"', stripped)
                    if m:
                        cur_attrs["permission"] = m.group(1)
    _flush_component()

    return {"available": True, "flags": flags, "exported_components": exported}


def _check_elf_hardening(so_bytes: bytes) -> dict[str, Any]:
    if len(so_bytes) < 20 or so_bytes[:4] != b"\x7fELF":
        return {"valid_elf": False}
    ei_class = so_bytes[4]
    bits = 64 if ei_class == 2 else (32 if ei_class == 1 else 0)
    readelf = shutil.which("readelf") or shutil.which("llvm-readelf")
    info: dict[str, Any] = {"valid_elf": True, "bits": bits, "pie": None, "nx": None, "relro": "unknown", "canary": None}
    if not readelf:
        return info
    with tempfile.NamedTemporaryFile(suffix=".so", delete=False) as tf:
        tf.write(so_bytes)
        tmp_path = Path(tf.name)
    try:
        rc_h, out_h = _run_cmd([readelf, "-h", str(tmp_path)], timeout=6.0)
        if rc_h == 0:
            info["pie"] = "DYN" in out_h
        rc_l, out_l = _run_cmd([readelf, "-l", str(tmp_path)], timeout=6.0)
        if rc_l == 0:
            has_relro = "GNU_RELRO" in out_l
            for ln in out_l.splitlines():
                if "GNU_STACK" in ln:
                    info["nx"] = "RWE" not in ln and "E" not in ln.split()[-1:]
            rc_d, out_d = _run_cmd([readelf, "-d", str(tmp_path)], timeout=6.0)
            bind_now = rc_d == 0 and ("BIND_NOW" in out_d or "NOW" in out_d)
            info["relro"] = "full" if (has_relro and bind_now) else ("partial" if has_relro else "none")
        info["canary"] = (b"__stack_chk_fail" in so_bytes) or (b"__stack_chk_guard" in so_bytes)
    finally:
        tmp_path.unlink(missing_ok=True)
    return info


def inspect_apk(apk_path: Path, extract_so_dir: Path | None = None) -> dict[str, Any]:
    if not apk_path.is_file():
        return {"ok": False, "error": f"Arquivo não encontrado: {apk_path}"}
    if not zipfile.is_zipfile(apk_path):
        return {"ok": False, "error": f"Arquivo não é um ZIP/APK válido: {apk_path}"}

    badging = _parse_aapt_badging(apk_path)
    xmltree = _parse_manifest_xmltree(apk_path)

    dex_files: list[dict[str, Any]] = []
    native_libs: list[dict[str, Any]] = []
    abis: set[str] = set()
    cert_files: list[str] = []
    assets_count = 0
    cleartext_urls: set[str] = set()
    secret_hits: list[dict[str, str]] = []

    with zipfile.ZipFile(apk_path, "r") as zf:
        infos = zf.infolist()
        total_entries = len(infos)
        for zi in infos:
            name = zi.filename
            if name.endswith(".dex") and "/" not in name:
                dex_files.append({"name": name, "size": zi.file_size})
                if zi.file_size <= 24 * 1024 * 1024:
                    raw = zf.read(zi)
                    for m in HTTP_URL_RE.findall(raw):
                        u = m.decode("utf-8", "ignore")
                        if not any(u.startswith(ign) for ign in ("http://schemas.android.com", "http://www.w3.org", "http://xmlpull.org", "http://ns.adobe.com", "http://localhost", "http://127.0.0.1")):
                            cleartext_urls.add(u[:140])
                            if len(cleartext_urls) >= 40:
                                break
                    for label, pat in SECRET_PATTERNS:
                        for sm in pat.findall(raw)[:3]:
                            val = sm.decode("utf-8", "ignore")
                            secret_hits.append({"type": label, "source": name, "sample": val[:12] + "…" + val[-4:] if len(val) > 20 else val})
            elif name.startswith("lib/") and name.endswith(".so"):
                parts = name.split("/")
                abi = parts[1] if len(parts) >= 3 else "unknown"
                abis.add(abi)
                so_bytes = zf.read(zi) if zi.file_size <= 32 * 1024 * 1024 else b""
                hardening = _check_elf_hardening(so_bytes) if so_bytes else {"valid_elf": None, "note": "skipped >32MB"}
                native_libs.append({"path": name, "abi": abi, "size": zi.file_size, "elf": hardening})
                if extract_so_dir is not None and so_bytes:
                    out_p = extract_so_dir / abi / Path(name).name
                    out_p.parent.mkdir(parents=True, exist_ok=True)
                    out_p.write_bytes(so_bytes)
            elif name.startswith("META-INF/") and name.upper().endswith((".RSA", ".DSA", ".EC", ".SF")):
                cert_files.append(name)
            elif name.startswith("assets/"):
                assets_count += 1

    # Derive security findings from verified static facts
    findings: list[dict[str, str]] = []
    flags = xmltree.get("flags") if isinstance(xmltree.get("flags"), dict) else {}
    is_debuggable = bool(badging.get("debuggable") or flags.get("debuggable"))
    if is_debuggable:
        findings.append({"severity": "high", "title": "android:debuggable=true", "detail": "O APK permite depuração direta (run-as / JDWP). Em produção deve ser false."})
    if flags.get("uses_cleartext_traffic") is True:
        findings.append({"severity": "medium", "title": "android:usesCleartextTraffic=true", "detail": "Tráfego HTTP sem TLS permitido globalmente pelo manifest."})
    if flags.get("allow_backup") is True:
        findings.append({"severity": "low", "title": "android:allowBackup=true", "detail": "Dados locais podem ser incluídos em backups ADB/cloud se não houver regras de exclusão."})

    unprotected_exported = [c for c in (xmltree.get("exported_components") or []) if not c.get("permission")]
    if unprotected_exported:
        findings.append({
            "severity": "medium",
            "title": f"{len(unprotected_exported)} componente(s) exportado(s) sem permissão explícita",
            "detail": ", ".join(f"{c['type']}:{c['name']}" for c in unprotected_exported[:6]),
        })
    if badging.get("dangerous_permissions"):
        findings.append({
            "severity": "info",
            "title": f"{len(badging['dangerous_permissions'])} permissão(ões) sensível(is)",
            "detail": ", ".join(badging["dangerous_permissions"][:8]),
        })
    if cleartext_urls:
        findings.append({
            "severity": "low",
            "title": f"{len(cleartext_urls)} URL(s) HTTP em texto claro encontradas no DEX",
            "detail": ", ".join(sorted(cleartext_urls)[:5]),
        })
    if secret_hits:
        findings.append({
            "severity": "high",
            "title": f"{len(secret_hits)} indicador(es) potencial(is) de segredo/chave em DEX",
            "detail": ", ".join(f"{s['type']} ({s['source']})" for s in secret_hits[:5]),
        })
    weak_so = [lib["path"] for lib in native_libs if lib.get("elf", {}).get("pie") is False or lib.get("elf", {}).get("nx") is False]
    if weak_so:
        findings.append({
            "severity": "medium",
            "title": "Biblioteca(s) nativa(s) sem PIE ou NX",
            "detail": ", ".join(weak_so[:5]),
        })

    return {
        "ok": True,
        "file": str(apk_path.resolve()),
        "size_bytes": apk_path.stat().st_size,
        "sha256": _sha256(apk_path),
        "zip_entries": total_entries,
        "assets_count": assets_count,
        "signing_files": cert_files,
        "dex_files": dex_files,
        "abis": sorted(abis),
        "native_libs": native_libs,
        "manifest": {
            "tool": badging.get("tool"),
            "package": badging.get("package", ""),
            "app_label": badging.get("app_label", ""),
            "version_name": badging.get("version_name", ""),
            "version_code": badging.get("version_code", ""),
            "min_sdk": badging.get("min_sdk", ""),
            "target_sdk": badging.get("target_sdk", ""),
            "debuggable": is_debuggable,
            "allow_backup": flags.get("allow_backup"),
            "uses_cleartext_traffic": flags.get("uses_cleartext_traffic"),
            "has_network_security_config": flags.get("has_network_security_config", False),
            "permissions_count": len(badging.get("permissions") or []),
            "permissions": badging.get("permissions") or [],
            "dangerous_permissions": badging.get("dangerous_permissions") or [],
            "exported_components": xmltree.get("exported_components") or [],
        },
        "cleartext_urls": sorted(cleartext_urls),
        "secret_hits": secret_hits[:20],
        "findings": findings,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Static APK security and structure analyzer.")
    parser.add_argument("apk", help="Path to the .apk file")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    parser.add_argument("--out", default="", help="Write JSON output to file")
    parser.add_argument("--extract-so", default="", help="Extract native .so libraries into directory")
    args = parser.parse_args(argv)

    res = inspect_apk(Path(args.apk), Path(args.extract_so) if args.extract_so else None)
    if args.out:
        Path(args.out).write_text(json.dumps(res, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ERROR:", res.get("error"))
            return 1
        m = res["manifest"]
        print(f"APK: {res['file']} ({res['size_bytes']:,} bytes)")
        print(f"SHA256: {res['sha256']}")
        print(f"Package: {m['package'] or '(aapt2 unavailable)'} | v{m['version_name']} ({m['version_code']}) | SDK {m['min_sdk']}->{m['target_sdk']}")
        print(f"Flags: debuggable={m['debuggable']} allowBackup={m['allow_backup']} cleartext={m['uses_cleartext_traffic']} netSecCfg={m['has_network_security_config']}")
        print(f"DEX: {len(res['dex_files'])} | ABIs: {', '.join(res['abis']) or 'none'} | Native libs: {len(res['native_libs'])}")
        print(f"Permissions: {m['permissions_count']} ({len(m['dangerous_permissions'])} dangerous) | Exported components: {len(m['exported_components'])}")
        if res["findings"]:
            print("\nFindings:")
            for f in res["findings"]:
                print(f"  [{f['severity'].upper()}] {f['title']} — {f['detail']}")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
