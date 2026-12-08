---
name: android-reverse-engineering
description: Especialista em engenharia reversa e análise de segurança Android no Termux/Linux. Use automaticamente quando o usuário pedir para analisar APK, inspecionar AndroidManifest/permissões/componentes, examinar libs nativas (.so/ELF), consultar dispositivos/processos via ADB, checar Frida/JADX/Apktool/Ghidra, analisar firmware/payload.bin, auditar tráfego de rede ou gerar relatório técnico de segurança Android.
---

# Android Reverse Engineering (OpenZaz Toolkit)

Skill especializada integrada ao OpenCode para análise estática, diagnóstico ADB, inspeção nativa/firmware e auditoria defensiva de aplicativos Android em ambiente Termux ARM64 ou Linux.

## Regra Zero — Realidade do Ambiente

1. **Nunca simule resultados** e **nunca assuma que uma ferramenta está instalada**.
2. Sempre valide primeiro com `scripts/detect_tools.py --json` (ou checando o binário real) o que está instalado vs o que exige instalação no Termux, PC/Linux ou root.
3. **Escopo autorizado:** instrumentação dinâmica (Frida, proxy MITM, captura de tráfego, root/Magisk) deve ser usada apenas em aplicativos próprios ou ambientes explicitamente autorizados.
4. **Segurança operacional:** nunca execute ações destrutivas (`adb uninstall`, escrita em `/system`, flash, alteração permanente de configurações) sem confirmação explícita do usuário.

## Matriz de Decisão Automática

Escolha a ferramenta automaticamente conforme o pedido do usuário:

| Pedido do usuário | Primeira ação executável | Ferramentas extras se instaladas | Referência |
|---|---|---|---|
| "Verifique minhas ferramentas / tenho Frida / JADX?" | `python3 scripts/detect_tools.py` | — | [android-environment.md](references/android-environment.md) |
| "Analise este APK / permissões / segurança" | `python3 scripts/apk_inspect.py <app.apk>` | `aapt2`, `jadx`, `apktool`, `androguard` | [apk-analysis.md](references/apk-analysis.md) |
| "Examine código Java / Kotlin" | `jadx -d <out> <app.apk>` (se instalado) ou fallback estrutural com `apk_inspect.py` | `jadx`, `apktool` | [apk-analysis.md](references/apk-analysis.md) |
| "Examine bibliotecas nativas (.so)" | `python3 scripts/binary_inspect.py <lib.so>` | `readelf`, `llvm-readelf`, `llvm-objdump`, `nm`, `strings`, `ghidra` (PC) | [native-firmware.md](references/native-firmware.md) |
| "Verifique dispositivos / processos / pacotes ADB" | `python3 scripts/adb_device_info.py [--packages] [--processes]` | `adb`, `perfetto` (via `adb shell`), `scrcpy` (PC) | [instrumentation-adb.md](references/instrumentation-adb.md) |
| "Use Frida / diagnóstico dinâmico" | Checar `detect_tools.py --tool frida` + `adb_device_info.py` | `frida`, `frida-ps`, `lldb` | [instrumentation-adb.md](references/instrumentation-adb.md) |
| "Analise tráfego de rede / PCAP" | Checar `tshark`, `mitmdump`, `scapy`, `tcpdump` via `detect_tools.py` | `tshark`, `scapy`, `mitmproxy`, `tcpdump` | [network-analysis.md](references/network-analysis.md) |
| "Analise este firmware / payload.bin" | `python3 scripts/binary_inspect.py <firmware>` | `payload-dumper-go`, `binwalk`, `strings` | [native-firmware.md](references/native-firmware.md) |
| "Gere um relatório técnico" | `python3 scripts/apk_inspect.py <app.apk> --json > /tmp/apk.json` → `python3 scripts/generate_report.py --apk-json /tmp/apk.json --out report.md` | — | [apk-analysis.md](references/apk-analysis.md) |

> **Caminhos dos scripts:** os scripts vivem na subpasta `scripts/` ao lado deste `SKILL.md` (normalmente `~/.config/opencode/skills/android-reverse-engineering/scripts/` ou `<repo-openzaz>/android-re-toolkit/scripts/`).

## Fluxo Padrão de Análise Completa de APK

1. Rode `python3 scripts/detect_tools.py --json` para saber exatamente o que está disponível no dispositivo.
2. Rode `python3 scripts/apk_inspect.py <caminho.apk> --json` para extrair:
   - Pacote, versão, `minSdk`/`targetSdk`, flags (`debuggable`, `allowBackup`, `usesCleartextTraffic`, `networkSecurityConfig`).
   - Permissões (com classificação de permissões perigosas/sensíveis).
   - Componentes exportados (`activity`, `service`, `receiver`, `provider`) e deep links.
   - Bibliotecas nativas (`lib/<abi>/*.so`), arquiteturas e análise de segurança ELF (`PIE`, `NX`, `RELRO`, `Stack Canary`) usando `readelf`/`llvm-readelf`.
   - Assinatura (`META-INF/*.RSA`/`apksigner`), arquivos DEX, assets e indicadores estáticos (URLs HTTP em texto claro, chaves/tokens suspeitos em recursos/DEX).
3. Se `jadx` estiver instalado e o usuário pedir inspeção de código Java/Kotlin, descompile para uma pasta temporária e analise apenas as classes relevantes (entrypoints, rede, crypto, storage, WebView).
4. Se houver `.so` de interesse, rode `python3 scripts/binary_inspect.py <lib.so>` para headers ELF, símbolos exportados/importados e strings relevantes.
5. Para relatório final, rode `python3 scripts/generate_report.py` e revise os achados distinguindo **confirmado estaticamente** de **hipótese que requer validação dinâmica**.

## Referências Modulares

Leia somente a referência necessária para a tarefa atual:
- [references/apk-analysis.md](references/apk-analysis.md) — JADX, Apktool, Androguard, MobSF
- [references/instrumentation-adb.md](references/instrumentation-adb.md) — ADB, Frida, scrcpy, Perfetto, LLVM/LLDB
- [references/network-analysis.md](references/network-analysis.md) — Wireshark/tshark, mitmproxy, Scapy, tcpdump
- [references/native-firmware.md](references/native-firmware.md) — Ghidra, Binwalk, payload-dumper-go, ELF/binutils
- [references/android-environment.md](references/android-environment.md) — Android SDK/NDK, Termux, Magisk e matriz de limitações no Android/Termux
