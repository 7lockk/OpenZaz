# Android Reverse Engineering Toolkit (OpenZaz × OpenCode)

Módulo modular de engenharia reversa e análise de segurança Android integrado diretamente ao **OpenCode** dentro do **OpenZaz**.

## Estrutura

```text
android-re-toolkit/
├── SKILL.md                          # Skill `android-reverse-engineering`
├── agents/
│   └── android-reverse-engineer.md   # Agente `android-reverse-engineer` (OpenCode)
├── config/
│   ├── opencode-agent.json           # Definição OpenCode v2.4.5
│   ├── routing-instructions.md       # Regras de delegação automática para a IA principal
│   └── tools-catalog.json            # Catálogo oficial de 20 projetos e matriz Termux/PC/Root
├── references/
│   ├── apk-analysis.md               # JADX, Apktool, Androguard, MobSF
│   ├── instrumentation-adb.md        # Frida, ADB, scrcpy, Perfetto, LLVM/LLDB
│   ├── network-analysis.md           # Wireshark/tshark, mitmproxy, Scapy, tcpdump
│   ├── native-firmware.md            # Ghidra, Binwalk, payload-dumper-go
│   └── android-environment.md        # Android SDK/NDK, Termux, Magisk
└── scripts/
    ├── detect_tools.py               # Detector real de ferramentas, versões e limitações
    ├── apk_inspect.py                # Inspetor estático real de APKs
    ├── adb_device_info.py            # Diagnóstico real de dispositivos via ADB
    ├── binary_inspect.py             # Inspetor ELF (.so) e cabeçalhos de firmware
    └── generate_report.py            # Gerador de relatórios técnicos em Markdown
```

## Ativação no OpenZaz

1. Abra **Mais → Android RE** no painel OpenZaz.
2. Se o ADB ainda não estiver conectado, o OpenZaz abre automaticamente o fluxo de **ADB Pair** (`adb pair` + `adb connect`).
3. Com o ADB conectado, toque em **Ativar no OpenCode** — o OpenZaz instala a Skill, registra o Agente `android-reverse-engineer` e conecta as regras de roteamento automático no `opencode.json`.

## Uso via CLI (scripts diretos)

```bash
python3 android-re-toolkit/scripts/detect_tools.py
python3 android-re-toolkit/scripts/apk_inspect.py /caminho/app.apk
python3 android-re-toolkit/scripts/adb_device_info.py --packages
python3 android-re-toolkit/scripts/binary_inspect.py /caminho/libnative.so
python3 android-re-toolkit/scripts/generate_report.py --apk-json /tmp/apk.json --out report.md
```
