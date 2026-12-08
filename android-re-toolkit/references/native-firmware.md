# Análise Nativa e Firmware (Ghidra, Binwalk, payload-dumper-go, Binutils/LLVM)

Referência para análise de bibliotecas nativas Android (`lib/<abi>/*.so`), binários ELF ARM64/ARMv7 e pacotes de firmware OTA (`payload.bin`, imagens `.img`).

## 1. Inspeção Nativa no Termux (Zero-Root, Imediata)
Ferramentas nativas do Termux (`llvm-readelf`, `llvm-objdump`, `readelf`, `objdump`, `nm`, `strings`, `file`) já permitem auditoria real de `.so` diretamente no celular:
- **Script do toolkit:** `python3 scripts/binary_inspect.py <arquivo.so|payload.bin|firmware.img>`
- **Comandos manuais equivalentes:**
  ```bash
  file libnative.so
  readelf -h -l -d libnative.so            # arquitetura, headers, NEEDED, RELRO/BIND_NOW
  readelf --dyn-syms libnative.so          # símbolos exportados/importados (JNI_OnLoad, Java_*)
  llvm-objdump -d --demangle libnative.so  # disassembly ARM64/ARM
  strings -n 6 libnative.so | grep -iE "http|jni|ssl|key"
  ```
- **Endurecimento ELF (hardening):**
  - **PIE:** tipo `ET_DYN` (ou `DYN`) — protege via ASLR.
  - **NX (No-Execute stack):** segmento `GNU_STACK` sem flag `E`/`X`.
  - **RELRO:** `GNU_RELRO` presente + `BIND_NOW` (`FLAGS`/`FLAGS_1`) = Full RELRO.
  - **Stack Canary:** símbolo `__stack_chk_fail` / `__stack_chk_guard` referenciado.

## 2. Ghidra
- **Repositório oficial:** https://github.com/NationalSecurityAgency/ghidra
- **Função:** plataforma completa de engenharia reversa e descompilação C/C++ para ARM64, ARM, x86, etc.
- **Limitação Termux:** **exige PC/Linux/macOS/Windows** com OpenJDK 21 e 4GB+ de RAM. Não rode Ghidra GUI no Termux; transfira o `.so` extraído para análise em desktop ou use `analyzeHeadless` em servidor Linux.
- **Comando headless (em host Linux/PC):**
  ```bash
  analyzeHeadless /tmp/ghidra_proj AuditProj -import libnative.so -postScript ExportSummary.py
  ```

## 3. Binwalk
- **Repositório oficial:** https://github.com/ReFirmLabs/binwalk
- **Função:** escaneamento de assinaturas mágicas, análise de entropia e extração de sistemas de arquivos embutidos (SquashFS, CPIO, gzip, LZMA, boot images) em blobs de firmware.
- **Compatibilidade Termux:** parcial (`cargo install binwalk` para v3 em Rust, ou `pip install binwalk` para v2 + extratores como `p7zip`, `squashfs-tools`).
- **Comandos úteis:**
  ```bash
  binwalk firmware.bin
  binwalk -e firmware.bin       # extrai blocos identificados em pasta separada
  ```

## 4. payload-dumper-go
- **Repositório oficial:** https://github.com/ssut/payload-dumper-go
- **Função:** extrai partições (`boot.img`, `vendor_boot.img`, `system.img`, `vendor.img`, `dtbo.img`) de pacotes Android OTA modernos (`payload.bin` com cabeçalho mágico `CrAU`).
- **Instalação no Termux (funciona nativamente em ARM64 com Go):**
  ```bash
  pkg install -y golang
  go install github.com/ssut/payload-dumper-go@latest
  ```
- **Comandos úteis:**
  ```bash
  payload-dumper-go -l payload.bin                      # lista partições sem extrair
  payload-dumper-go -p boot,vendor_boot -o ./out payload.bin
  ```
