# Instrumentação e Diagnóstico (ADB, Frida, scrcpy, Perfetto, LLVM/LLDB)

> **Escopo obrigatório:** execute instrumentação dinâmica apenas em dispositivos e aplicativos próprios ou formalmente autorizados.

## 1. ADB / Android Platform Tools
- **Repositório oficial:** https://github.com/android/platform-tools
- **Instalação no Termux:** `pkg install -y android-tools`
- **Pareamento local (Android 11+ sem PC):** ative *Depuração por Wi-Fi*, use tela dividida e rode `adb pair 127.0.0.1:<porta_pair> <codigo>` seguido de `adb connect 127.0.0.1:<porta_principal>` (automatizado em **Mais → ADB Pair** no OpenZaz).
- **Comandos de diagnóstico somente-leitura:**
  ```bash
  adb devices -l
  adb shell getprop ro.build.version.release
  adb shell pm list packages -3 -f
  adb shell pm path <com.exemplo.app>
  adb shell dumpsys package <com.exemplo.app>
  adb shell ps -A
  adb logcat -d -t 100
  ```
- **Script automatizado:** `python3 scripts/adb_device_info.py [--packages] [--processes] [--pkg <id>]`

## 2. Frida
- **Repositório oficial:** https://github.com/frida/frida
- **Função:** kit de instrumentação dinâmica para inspeção de chamadas em tempo de execução, diagnóstico de APIs e validação de controles de segurança em ambientes autorizados.
- **Requisitos e limitações:**
  - CLI (`frida-tools`) pode ser instalada via `pip install frida-tools` (requer wheels compatíveis ou build nativo no Termux).
  - Instrumentação no alvo exige `frida-server` rodando com **root** no dispositivo de teste **ou** `Frida Gadget` embutido em build de debug autorizado (sem root).
- **Comandos de verificação/diagnóstico:**
  ```bash
  frida --version
  frida-ps -U              # lista processos via USB/ADB
  frida-ps -Uai            # lista apps instalados
  ```

## 3. scrcpy
- **Repositório oficial:** https://github.com/Genymobile/scrcpy
- **Função:** espelhamento e controle de tela Android via ADB com baixa latência.
- **Limitação Termux:** exige computador Linux/macOS/Windows com SDL2 e display gráfico (não roda nativamente sem servidor X11/Wayland).

## 4. Perfetto
- **Repositório oficial:** https://github.com/google/perfetto
- **Função:** tracing de sistema, CPU, memória, binder e performance no Android 9+.
- **Compatibilidade Termux/Android:** o coletor `perfetto` já existe dentro do Android via `adb shell perfetto`; o arquivo `.perfetto-trace` gerado pode ser analisado no navegador em `https://ui.perfetto.dev` ou via `trace_processor_shell` (Linux/PC).
- **Exemplo seguro de captura curta via ADB:**
  ```bash
  adb shell perfetto -o /data/misc/perfetto-traces/trace.perfetto-trace -t 5s sched freq idle
  ```

## 5. LLVM / LLDB
- **Repositório oficial:** https://github.com/llvm/llvm-project
- **Instalação no Termux:** `pkg install -y lldb llvm binutils`
- **Uso no Termux:**
  - `llvm-readelf`, `llvm-objdump`, `llvm-nm` funcionam 100% nativamente no Termux ARM64 para inspeção de `.so` e binários ELF.
  - `lldb` depura binários locais no Termux; depuração remota de processos de outros apps Android exige app `debuggable=true` (via `run-as`) ou `lldb-server` com root.
