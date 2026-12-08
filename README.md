<div align="center">

<img src="ui/assets/openzaz.svg" width="88" alt="OpenZaz" />

# OpenZaz

**by Zaz**

Simple mobile web interface for running **OpenCode** on Android via **Termux**.

</div>

### What it does

- Clean mobile chat connected directly to your local OpenCode instance (`opencode service`)
- Switch models, reasoning / thinking level (`Default`, `Mínimo`, `Baixo`, `Médio`, `Alto`, `Máximo`), and mode (`Build` / `Plan`)
- Upload images from your gallery or camera directly in chat
- Built-in first-time setup guide inside the app
- Optional **Wireless ADB (`adb pair`)** panel if you want OpenCode / Termux to control your whole phone (disabled by default — enable only if you want)
- Optional free proxy pool and Termux Wake-Lock

### Install (Android + Termux)

Open **Termux** (recommended from F-Droid) and run:

```bash
pkg install -y git
git clone https://github.com/7lockk/OpenZaz.git
cd OpenZaz
bash install.sh
openzaz
```

`install.sh` automatically installs Python, curl, and OpenCode ARM64 if missing, then opens OpenZaz in your phone browser (`http://127.0.0.1:4190`).

### First-Time Use

1. On first launch, OpenZaz shows a short 3-step guide explaining the interface (reopen anytime via `?`).
2. Pick your model and thinking level at the top, type a message or tap `+` to attach an image.
3. Tap the menu icon (`☰`) to switch or delete conversations, or tap `✎` for a new chat.

### Optional: Control Your Whole Phone via ADB (`adb pair`)

Only enable this if you want ADB control on your device (Android 11+):

1. Open the gear icon (`⚙`) in OpenZaz and turn on **Controle do Celular (ADB)**.
2. Tap **Instalar ADB (`android-tools`)** if not installed yet.
3. On Android, enable **Developer Options → Wireless Debugging** (Wi-Fi must be on).
4. Open **Settings** and your browser in **Split Screen**, tap **Pair device with pairing code**, enter the pairing port + 6-digit code in OpenZaz and tap **Parear**.
5. Enter the main Wireless Debugging port and tap **Conectar**.

### CLI Flags

```bash
openzaz --port 4190
openzaz --lan
openzaz --no-open
```
