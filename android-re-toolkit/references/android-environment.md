# Ambiente Android, Termux e Matriz de Limitações

Referência dos projetos base do ecossistema Android e do que roda nativamente no Termux vs o que exige PC/Linux ou Root.

## Projetos Oficiais de Referência
- **Android SDK / Platform & Build Tools:** https://github.com/android (`aapt`, `aapt2`, `apksigner`, `zipalign`)
- **Android NDK:** https://github.com/android/ndk (toolchain nativo C/C++, headers JNI, binutils/LLVM)
- **Termux:** https://github.com/termux/termux-app (baixe sempre pelas GitHub Releases oficiais, nunca Play Store)
- **Magisk:** https://github.com/topjohnwu/Magisk (gerenciamento de root em dispositivos de teste autorizados)

## Matriz de Compatibilidade no Termux ARM64

| Categoria | Funciona direto no Termux (sem root) | Funciona com instalação extra no Termux | Exige Root no Android | Exige PC / Linux |
|---|---|---|---|---|
| **Análise estática de APK** | `apk_inspect.py`, `aapt`, `aapt2`, `unzip`, `zipinfo`, `python3` | `androguard` (`pip`), `jadx` CLI + `apktool` (`openjdk-21`), `apksigner` | — | `jadx-gui`, **MobSF** (Docker) |
| **Binários & Firmware** | `binary_inspect.py`, `readelf`, `llvm-readelf`, `objdump`, `llvm-objdump`, `nm`, `strings`, `file` | `payload-dumper-go` (`go install`), `binwalk` (`cargo`/v2) | Acesso direto a `/dev/block/*` | **Ghidra** (GUI / headless pesado) |
| **ADB & Diagnóstico** | `adb` (`pkg install android-tools`), `adb_device_info.py`, `adb shell perfetto` | `lldb` (`pkg install lldb`) | `adb root`, leitura de `/data/data/<app>` de apps não-debuggable | **scrcpy** (SDL2 display) |
| **Instrumentação Dinâmica** | `Frida Gadget` em build debug próprio | `frida-tools` (`pip`, depende de wheel ARM64) | `frida-server` em processos de terceiros | — |
| **Análise de Rede** | Leitura offline de `.pcap` via `scapy` / `tshark` / `tcpdump -r` | `scapy` (`pip`), `tshark` & `tcpdump` (`root-repo`) | Captura ao vivo (`tcpdump -i any`), CA de sistema | **Wireshark GUI**, `mitmproxy` (recomendado em PC na LAN) |

## Como o OpenZaz + OpenCode deve reagir a limitações
1. Nunca falhar silenciosamente nem fingir saída de ferramenta ausente.
2. Informar exatamente **por que** não rodou (não instalado no Termux / sem ADB pareado / exige root / exige PC) e oferecer imediatamente a **melhor alternativa executável local** (ex.: usar `apk_inspect.py` + `aapt2` quando `jadx` não estiver instalado; usar `binary_inspect.py` + `llvm-objdump` quando Ghidra não estiver disponível).
