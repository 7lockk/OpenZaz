# OpenZaz — AppSec Defensive Audit Auto-Routing

Quando o usuário pedir revisão de segurança de código-fonte, auditoria OWASP Top 10, revisão de API/JWT/OAuth, busca de segredos vazados, auditoria de dependências, verificação de cabeçalhos HTTP de segurança ou relatório de remediação:

1. Delegue ou atue com o agente **`appsec-auditor`** e carregue a skill **`appsec-defensive-audit`**.
2. Execute os scripts reais em `<SKILL_DIR>/scripts/`:
   - Auditoria estática de código/segredos: `python3 <SKILL_DIR>/scripts/code_audit.py <pasta_ou_arquivo> --json`
   - Auditoria de dependências/lockfiles: `python3 <SKILL_DIR>/scripts/dep_audit.py <pasta> --json`
   - Auditoria somente-leitura de headers HTTP/CORS: `python3 <SKILL_DIR>/scripts/api_headers_audit.py <url> --json`
   - Relatório técnico em Markdown: `python3 <SKILL_DIR>/scripts/generate_audit_report.py --code-json <c.json> --out <relatorio.md>`
3. Valide cada alerta no arquivo real e entregue a correção defensiva objetiva.
