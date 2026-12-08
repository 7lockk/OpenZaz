# Análise de APK (JADX, Apktool, Androguard, MobSF)

Referência técnica para inspeção estática de pacotes Android (`.apk`, `.aab`, `.dex`).

## 1. JADX
- **Repositório oficial:** https://github.com/skylot/jadx
- **Função:** descompila bytecode DEX/APK para código Java/Kotlin legível, preservando recursos e `AndroidManifest.xml`.
- **Requisitos:** Java 11+ (OpenJDK 17/21). No Termux funciona apenas a CLI (`jadx`); `jadx-gui` exige PC/Linux com ambiente gráfico.
- **Comandos úteis (somente se `jadx` estiver instalado):**
  ```bash
  jadx --version
  jadx -d ./out_jadx --deobf app.apk
  jadx -d ./out_jadx --no-res --threads-count 2 app.apk
  ```
- **Dica mobile/Termux:** use `--threads-count 2` e `--no-res` para reduzir uso de RAM em APKs grandes.

## 2. Apktool
- **Repositório oficial:** https://github.com/iBotPeaches/Apktool
- **Função:** decodifica recursos binários (`resources.arsc`, XMLs binários) e desmonta DEX para Smali.
- **Requisitos:** Java 11+, `aapt`/`aapt2` (ambos disponíveis no Termux via `pkg install -y aapt aapt2`).
- **Comandos úteis:**
  ```bash
  apktool --version
  apktool d app.apk -o ./out_apktool          # decodifica recursos + smali
  apktool d --no-src app.apk -o ./out_res     # apenas manifest e recursos (muito mais rápido)
  ```

## 3. Androguard
- **Repositório oficial:** https://github.com/androguard/androguard
- **Função:** biblioteca Python e CLI para análise estática programática de APKs, grafos de chamadas, permissões, certificados e estruturas DEX/AXML.
- **Instalação no Termux:** `pip install androguard`
- **Comandos úteis:**
  ```bash
  androguard axml AndroidManifest.xml
  androguard analyze app.apk
  ```

## 4. MobSF (Mobile Security Framework)
- **Repositório oficial:** https://github.com/MobSF/Mobile-Security-Framework-MobSF
- **Função:** plataforma automatizada de análise estática/dinâmica (SAST/DAST) para Android/iOS com interface web e API REST.
- **Limitação Termux:** **não recomendado/incompatível direto no Termux** (exige Docker ou host Linux/macOS/Windows com stack pesado).
- **Uso recomendado em PC/servidor:**
  ```bash
  docker run -it --rm -p 8000:8000 opensecurity/mobile-security-framework-mobsf:latest
  ```

## 5. Checklist de Auditoria Estática (executado pelo `scripts/apk_inspect.py`)
1. **Manifest & SDK:** `package`, `versionCode`, `minSdkVersion`, `targetSdkVersion`.
2. **Flags críticas:** `android:debuggable="true"`, `android:allowBackup="true"`, `android:usesCleartextTraffic="true"`, presença de `networkSecurityConfig`.
3. **Superfície de ataque (IPC):** `activity`, `service`, `receiver`, `provider` com `android:exported="true"` sem `android:permission` protetora.
4. **Permissões perigosas:** câmera, microfone, localização, SMS, contatos, armazenamento amplo, `REQUEST_INSTALL_PACKAGES`, `SYSTEM_ALERT_WINDOW`, `BIND_ACCESSIBILITY_SERVICE`.
5. **Bibliotecas nativas (`lib/<abi>/*.so`):** arquiteturas suportadas e flags ELF (`PIE`, `NX`, `RELRO`, `Stack Canary`).
6. **Segredos e endpoints:** URLs `http://` em texto claro e padrões de credenciais em assets/resources.
