<div align="center">

<img src="ui/assets/openzaz.svg" width="88" alt="OpenZaz" />

# OpenZaz

**by Zaz**


</div>

### 0. Requisito — Baixe o Termux Oficial

Se ainda não tiver o Termux instalado, baixe o APK oficial direto das Releases do GitHub (**não use a versão antiga da Play Store**):

- **Termux GitHub Releases:** https://github.com/termux/termux-app/releases *(escolha o arquivo `termux-app_..._arm64-v8a.apk` ou `universal.apk`)*

### 1. Instalar e abrir (Android + Termux)

```bash
pkg install -y git
git clone https://github.com/7lockk/OpenZaz.git
cd OpenZaz
bash install.sh
openzaz
```

O `install.sh` instala Python, curl e o OpenCode ARM64 automaticamente se faltarem, e abre o painel em `http://127.0.0.1:4190`.

### 2. O que cada aba faz

- 💬 **Chat:** conversa direto com o OpenCode local com seletor de modelo, nível de pensamento (`Default`, `Mínimo`, `Baixo`, `Médio`, `Alto`, `Máximo`), modo `Build/Plan`, streaming ao vivo, histórico de conversas e envio de imagens (`+`).
- 📡 **Rede:** modo direto, pool de proxies grátis testados contra `opencode.ai` (com cooldown de proxies queimados), proxy HTTP/SOCKS5 próprio, Gateway OpenAI local (`:4199`) com streaming + detecção de limite `403`/`429` e **LimitGuard** com rotação automática e retomada da sessão.
- 📦 **Market:** instalação de skills, servidores MCP, repositórios offline e aba **Locais** para importar, ativar/desativar e gerenciar suas próprias pastas `SKILL.md` no OpenCode.
- ☰ **Mais:** 64 presets de `AGENTS.md` com backup automático, configurações, **AppSec Audit** (auditoria defensiva OWASP no OpenCode) e **Android Reverse Engineering** (liberado após parear via ADB).
- ❓ **Guia rápido:** aparece automaticamente na primeira abertura (e pode ser reaberto a qualquer momento no botão `?`).

### 3. Opcional: Controle do celular via ADB Pair (`adb pair`)

Vem desligado por padrão — ative só se quiser que o Termux / OpenCode controle o celular inteiro:

1. Abra **Mais → ADB Pair** e ligue **Controle do Celular (ADB)**.
2. Toque em **Instalar ADB (`android-tools`)** se ainda não tiver instalado.
3. No Android 11+, ative **Opções do desenvolvedor → Depuração por Wi-Fi** (com Wi-Fi ligado) e abra **Configurações** + navegador em **Tela Dividida**.
4. Toque em **Parear dispositivo com código**, digite a porta de pareamento + código de 6 dígitos no OpenZaz e toque em **Parear**.
5. Digite a porta principal da Depuração por Wi-Fi e toque em **Conectar**.

### 4. Android Reverse Engineering (integrado no OpenCode)

Adiciona à própria IA do OpenCode a skill `android-reverse-engineering`, o agente `android-reverse-engineer` e scripts reais em `android-re-toolkit/` para analisar apps Android direto do chat:

- **O que a IA consegue fazer:** inspecionar APKs (manifest, permissões, componentes exportados e flags de segurança), examinar bibliotecas nativas (`.so`/ELF), analisar cabeçalhos de firmware (`payload.bin`), consultar dispositivos/pacotes/processos via ADB, verificar quais ferramentas estão instaladas no Termux (diferenciando o que exige PC/Linux ou root) e gerar relatórios técnicos em Markdown.
- **Como liberar:** toque em **Mais → Android Reverse Engineering**. Se o ADB ainda não estiver conectado, o OpenZaz abre o **ADB Pair** automaticamente; depois de parear e conectar, toque em **Ativar no OpenCode**.
- **Como usar:** volte para o **Chat** normal do OpenCode e peça direto (ex.: *"Analise este APK"*, *"Verifique meus dispositivos conectados"*, *"Verifique quais ferramentas de RE tenho instaladas"* ou *"Gere um relatório técnico deste app"*).

### 5. AppSec Audit e Skills Locais (no OpenCode)

- **AppSec Defensive Audit (`Mais → AppSec Audit`):** ativa a skill `appsec-defensive-audit` + agente `appsec-auditor` com scripts reais (`code_audit.py`, `dep_audit.py`, `api_headers_audit.py`, `generate_audit_report.py`) para revisão OWASP Top 10, segredos, dependências e headers HTTP direto no Chat do OpenCode.
- **Skills Locais (`Market → Locais`):** permite importar qualquer pasta local com `SKILL.md` (ou criar uma nova colando Markdown), além de ativar, desativar ou remover skills instaladas no OpenCode em 1 toque.

### Flags do CLI

```bash
openzaz --port 4190
openzaz --lan
openzaz --no-open
```
