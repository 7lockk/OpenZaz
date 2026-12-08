<div align="center">

<img src="ui/assets/openzaz.svg" width="96" alt="OpenZaz" />

# OpenZaz

**by Zaz**

</div>

OpenZaz is a mobile web panel that runs inside Termux on Android to control OpenCode and Infinite Termux straight from your phone browser.

You can start/stop the Route64 IPv6 tunnel, swap IPv6 lanes, open OpenCode Web, check your real token usage, manage `AGENTS.md` presets, install skills/MCPs, and run a local failover gateway — all in one place without root.

### Install (Termux)

```bash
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
