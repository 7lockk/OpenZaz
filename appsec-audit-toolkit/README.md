# AppSec Defensive Audit Toolkit (OpenZaz × OpenCode)

Módulo defensivo de auditoria de segurança integrado diretamente à IA do OpenCode dentro do OpenZaz.

- **Skill:** `appsec-defensive-audit` (`SKILL.md`)
- **Agente:** `appsec-auditor` (`agents/appsec-auditor.md`)
- **Scripts executáveis (`scripts/`):**
  - `code_audit.py` — auditoria estática OWASP Top 10 e segredos em código-fonte
  - `dep_audit.py` — auditoria de manifests e higiene de lockfiles
  - `api_headers_audit.py` — checagem somente-leitura de headers HTTP, cookies e CORS
  - `generate_audit_report.py` — gerador de relatório técnico de remediação em Markdown

## Ativação no OpenZaz

Abra **Mais → AppSec Audit** e toque em **Ativar no OpenCode**. Depois peça revisões direto no **Chat** normal do OpenCode.
