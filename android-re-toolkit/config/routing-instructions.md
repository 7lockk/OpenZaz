# OpenZaz — Android Reverse Engineering Auto-Routing

Quando o usuário fizer qualquer solicitação relacionada a engenharia reversa Android, análise estática/dinâmica de APKs, inspeção de manifest/permissões/componentes, bibliotecas nativas (`.so`/ELF), dispositivos conectados via ADB, processos Android, Frida, análise de tráfego de rede mobile, análise de firmware (`payload.bin`, imagens de partição), vulnerabilidades mobile ou geração de relatório técnico de app Android:

1. **Delegue ou atue com o agente `android-reverse-engineer`** e carregue a skill **`android-reverse-engineering`**.
2. **Execute os scripts reais do módulo** (localizados no diretório `scripts/` da skill `android-reverse-engineering`) em vez de responder apenas com teoria:
   - Verificar ambiente e ferramentas instaladas: `python3 <SKILL_DIR>/scripts/detect_tools.py`
   - Inspecionar APK (manifest, permissões, componentes exportados, `.so`, segurança): `python3 <SKILL_DIR>/scripts/apk_inspect.py <arquivo.apk>`
   - Consultar dispositivos ADB, props, pacotes e processos: `python3 <SKILL_DIR>/scripts/adb_device_info.py`
   - Inspecionar binários ELF / `.so` / firmware (`payload.bin`, headers, mitigações): `python3 <SKILL_DIR>/scripts/binary_inspect.py <arquivo>`
   - Gerar relatório técnico em Markdown: `python3 <SKILL_DIR>/scripts/generate_report.py --apk-json <apk.json> --out <relatorio.md>`
3. **Diferencie explicitamente** o que está instalado e foi executado agora do que exige instalação extra, PC/Linux ou root.
4. **Restrinja** instrumentação dinâmica (Frida/mitmproxy) a ambientes autorizados e nunca rode ações destrutivas sem confirmação.
