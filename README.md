<div align="center">

<img src="ui/assets/openzaz.svg" width="96" alt="OpenZaz" />

# OpenZaz

**by Zaz**

</div>

OpenZaz is a mobile web panel for Termux on Android that sets up and controls OpenCode and Infinite Termux from your phone browser.

`install.sh` installs Python, curl, and OpenCode ARM64 automatically if missing. Tapping **Abrir OpenCode** handles `opencode pair` automatically and opens the authenticated session in your browser.

### Install (Termux)

```bash
pkg install -y git
git clone https://github.com/7lockk/OpenZaz.git
cd OpenZaz
bash install.sh
openzaz
```

### Flags

```bash
openzaz --port 4190
openzaz --lan
openzaz --no-open
```
