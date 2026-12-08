<div align="center">

<img src="ui/assets/openzaz.svg" width="88" alt="OpenZaz" />

# OpenZaz

**by Zaz**

Simple mobile web panel for running **OpenCode** on Android via **Termux**.

</div>

### Features

- **Native Mobile Chat:** Connects directly to local OpenCode with model selector, thinking level (`Default`, `Mínimo`, `Baixo`, `Médio`, `Alto`, `Máximo`), `Build/Plan` mode, streaming, sessions drawer, and image uploads (`+`).
- **Túnel & Rede:** Infinite Termux Route64 IPv6 (256 lanes), built-in free proxy pool tested against `opencode.ai`, custom proxy, and local OpenAI Gateway (`:4199`).
- **Market & Agents:** Offline skills, MCPs, repos, and 64 `AGENTS.md` presets with automatic backups.
- **First-Run Guide:** Built-in 3-step guide shown automatically on first launch (reopen anytime via `?`).
- **Optional Wireless ADB (`adb pair`):** Off by default — enable under **Mais → ADB Pair** only if you want Termux / OpenCode to control your whole phone.

### Install (Android + Termux)

```bash
pkg install -y git
git clone https://github.com/7lockk/OpenZaz.git
cd OpenZaz
bash install.sh
openzaz
```

`install.sh` automatically installs Python, curl, and OpenCode ARM64 if missing, then opens OpenZaz at `http://127.0.0.1:4190`.

### Optional: Wireless ADB (`adb pair`)

1. Open **Mais → ADB Pair** and toggle on **Controle do Celular (ADB)**.
2. Tap **Instalar ADB (`android-tools`)** if not installed yet.
3. On Android 11+, enable **Developer Options → Wireless Debugging** (with Wi-Fi on) and open **Settings** + your browser in **Split Screen**.
4. Tap **Pair device with pairing code**, enter the pairing port + 6-digit code in OpenZaz, and tap **Parear**.
5. Enter the main Wireless Debugging port and tap **Conectar**.

### CLI Flags

```bash
openzaz --port 4190
openzaz --lan
openzaz --no-open
```
