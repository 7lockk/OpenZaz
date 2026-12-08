#!/usr/bin/env python3
# openzaz/android-re-toolkit/scripts/binary_inspect.py
# Python 3.11+ / binary_inspect.py / Termux Android ARM64 / OpenZaz Android RE Toolkit
from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import struct
import subprocess
from pathlib import Path
from typing import Any

ELF_MACHINES = {
    3: "x86",
    40: "ARM (32-bit)",
    62: "x86_64",
    183: "AArch64 (ARM64)",
    243: "RISC-V",
}
ELF_TYPES = {1: "REL", 2: "EXEC", 3: "DYN (PIE/Shared)", 4: "CORE"}

EMBEDDED_SIGNATURES: tuple[tuple[str, bytes], ...] = (
    ("ELF Binary", b"\x7fELF"),
    ("Android OTA Payload (CrAU)", b"CrAU"),
    ("Android Boot Image", b"ANDROID!"),
    ("Android Sparse Image", b"\x3a\xff\x26\xed"),
    ("SquashFS (LE)", b"hsqs"),
    ("SquashFS (BE)", b"sqsh"),
    ("GZIP Archive", b"\x1f\x8b\x08"),
    ("XZ Compressed", b"\xfd7zXZ\x00"),
    ("ZIP / APK", b"PK\x03\x04"),
    ("DEX Bytecode", b"dex\n"),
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


def _run(cmd: list[str], timeout: float = 12.0) -> tuple[int, str]:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return proc.returncode, (proc.stdout or "")
    except Exception:
        return -1, ""


def _parse_elf(path: Path, head: bytes) -> dict[str, Any]:
    if len(head) < 20 or head[:4] != b"\x7fELF":
        return {}
    bits = 64 if head[4] == 2 else (32 if head[4] == 1 else 0)
    endian = "<" if head[5] == 1 else ">"
    e_type, e_machine = struct.unpack(endian + "HH", head[16:20])
    info: dict[str, Any] = {
        "bits": bits,
        "endianness": "little" if endian == "<" else "big",
        "type": ELF_TYPES.get(e_type, f"0x{e_type:x}"),
        "machine": ELF_MACHINES.get(e_machine, f"0x{e_machine:x}"),
        "pie": e_type == 3,
        "nx": None,
        "relro": "unknown",
        "stack_canary": None,
        "needed_libs": [],
        "jni_exports": [],
        "tool_used": "python-struct",
    }

    readelf = shutil.which("readelf") or shutil.which("llvm-readelf")
    if readelf:
        info["tool_used"] = Path(readelf).name
        rc_l, out_l = _run([readelf, "-l", str(path)])
        has_relro = "GNU_RELRO" in out_l
        if rc_l == 0:
            for ln in out_l.splitlines():
                if "GNU_STACK" in ln:
                    info["nx"] = "RWE" not in ln
        rc_d, out_d = _run([readelf, "-d", str(path)])
        if rc_d == 0:
            bind_now = "BIND_NOW" in out_d or "(NOW)" in out_d
            info["relro"] = "full" if (has_relro and bind_now) else ("partial" if has_relro else "none")
            info["needed_libs"] = re.findall(r"Shared library:\s+\[([^\]]+)\]", out_d)
        rc_s, out_s = _run([readelf, "--dyn-syms", str(path)])
        if rc_s == 0:
            info["stack_canary"] = "__stack_chk_fail" in out_s or "__stack_chk_guard" in out_s
            jnis = re.findall(r"\b(JNI_OnLoad|JNI_OnUnload|Java_[A-Za-z0-9_]+)\b", out_s)
            info["jni_exports"] = list(dict.fromkeys(jnis))[:40]
    return info


def _parse_ota_payload(head: bytes) -> dict[str, Any]:
    if len(head) < 24 or head[:4] != b"CrAU":
        return {}
    version, manifest_size = struct.unpack(">QQ", head[4:20])
    meta_sig_size = struct.unpack(">I", head[20:24])[0] if version >= 2 else 0
    return {
        "format": "Android A/B OTA payload.bin (CrAU)",
        "file_format_version": version,
        "manifest_size_bytes": manifest_size,
        "metadata_signature_size": meta_sig_size,
        "extractor_installed": bool(shutil.which("payload-dumper-go")),
        "extract_hint": "payload-dumper-go -l <payload.bin>" if shutil.which("payload-dumper-go") else "Install via: go install github.com/ssut/payload-dumper-go@latest",
    }


def _scan_signatures(path: Path, max_scan_bytes: int = 8 * 1024 * 1024) -> list[dict[str, Any]]:
    hits: list[dict[str, Any]] = []
    with path.open("rb") as fh:
        data = fh.read(max_scan_bytes)
    for name, magic in EMBEDDED_SIGNATURES:
        pos = 0
        count = 0
        while count < 5:
            idx = data.find(magic, pos)
            if idx < 0:
                break
            hits.append({"offset": idx, "offset_hex": f"0x{idx:x}", "signature": name})
            pos = idx + max(len(magic), 512)
            count += 1
    hits.sort(key=lambda x: x["offset"])
    return hits[:30]


def inspect_binary(path: Path) -> dict[str, Any]:
    if not path.is_file():
        return {"ok": False, "error": f"Arquivo não encontrado: {path}"}

    with path.open("rb") as fh:
        head = fh.read(64)

    file_desc = ""
    if shutil.which("file"):
        rc, out = _run(["file", "-b", str(path)], timeout=6.0)
        if rc == 0:
            file_desc = out.strip()

    kind = "unknown"
    if head.startswith(b"\x7fELF"):
        kind = "elf"
    elif head.startswith(b"CrAU"):
        kind = "android-ota-payload"
    elif head.startswith(b"ANDROID!"):
        kind = "android-boot-image"
    elif head.startswith(b"PK\x03\x04"):
        kind = "zip-or-apk"
    elif head.startswith(b"dex\n"):
        kind = "dex"
    elif head.startswith(b"\x3a\xff\x26\xed"):
        kind = "android-sparse-image"

    result: dict[str, Any] = {
        "ok": True,
        "file": str(path.resolve()),
        "size_bytes": path.stat().st_size,
        "sha256": _sha256(path),
        "kind": kind,
        "file_command": file_desc,
        "binwalk_installed": bool(shutil.which("binwalk")),
        "ghidra_installed": bool(shutil.which("analyzeHeadless") or shutil.which("ghidraRun")),
    }
    if kind == "elf":
        result["elf"] = _parse_elf(path, head)
    elif kind == "android-ota-payload":
        result["ota_payload"] = _parse_ota_payload(head)
    else:
        result["embedded_signatures"] = _scan_signatures(path)

    return result


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Inspect ELF (.so) libraries and Android firmware binaries.")
    parser.add_argument("target", help="Path to binary, .so library, or firmware file")
    parser.add_argument("--json", action="store_true", help="Output structured JSON")
    args = parser.parse_args(argv)

    res = inspect_binary(Path(args.target))
    if args.json:
        print(json.dumps(res, ensure_ascii=False, indent=2))
    else:
        if not res.get("ok"):
            print("ERROR:", res.get("error"))
            return 1
        print(f"File: {res['file']} ({res['size_bytes']:,} bytes) | Kind: {res['kind']}")
        print(f"SHA256: {res['sha256']}")
        if res["file_command"]:
            print(f"file(1): {res['file_command']}")
        if "elf" in res:
            e = res["elf"]
            print(f"ELF: {e['bits']}-bit {e['machine']} | {e['type']} | PIE={e['pie']} NX={e['nx']} RELRO={e['relro']} Canary={e['stack_canary']}")
            if e["needed_libs"]:
                print("DT_NEEDED:", ", ".join(e["needed_libs"][:12]))
            if e["jni_exports"]:
                print("JNI exports:", ", ".join(e["jni_exports"][:12]))
        if "ota_payload" in res:
            o = res["ota_payload"]
            print(f"OTA Payload v{o['file_format_version']} | manifest={o['manifest_size_bytes']:,} bytes | {o['extract_hint']}")
        if "embedded_signatures" in res:
            print(f"Embedded signatures ({len(res['embedded_signatures'])}):")
            for s in res["embedded_signatures"][:15]:
                print(f"  {s['offset_hex']:<10} {s['signature']}")
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
