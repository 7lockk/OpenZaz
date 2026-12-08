---
name: appsec-defensive-audit
description: Auditoria defensiva de segurança de aplicações (AppSec) integrada ao OpenCode. Use automaticamente quando o usuário pedir revisão OWASP Top 10, auditoria de código-fonte, revisão de segurança de API/JWT/OAuth, checagem de segredos ou dependências, análise de headers HTTP de segurança ou geração de relatório de remediação.
---

# AppSec Defensive Audit (OpenZaz Toolkit)

Skill defensiva integrada ao OpenCode para identificar vulnerabilidades em código-fonte, APIs, autenticação (JWT/OAuth), dependências e cabeçalhos HTTP, gerando correções práticas e relatórios técnicos.

## Regras Operacionais

1. **Estritamente defensivo e autorizado:** analise código-fonte local e endpoints próprios/autorizados. Nunca gere payloads ofensivos, scripts de exploração ativa ou exfiltração.
2. **Evidência real antes de afirmar:** execute os scripts reais em `scripts/` e cite arquivo, linha e trecho exato para cada achado.
3. **Remediação concreta:** cada vulnerabilidade confirmada deve trazer a correção exata recomendada no código ou configuração.

## Matriz de Decisão Automática

| Solicitação do usuário | Script executável | Referência |
|---|---|---|
| "Faça revisão de segurança / OWASP deste projeto" | `python3 scripts/code_audit.py <pasta_ou_arquivo> --json` | [owasp-code-review.md](references/owasp-code-review.md) |
| "Verifique segredos ou dependências" | `python3 scripts/code_audit.py <pasta>` + `python3 scripts/dep_audit.py <pasta>` | [secrets-dependencies.md](references/secrets-dependencies.md) |
| "Audite headers HTTP / CORS / TLS desta API" | `python3 scripts/api_headers_audit.py <url_autorizada> --json` | [api-auth-jwt-oauth.md](references/api-auth-jwt-oauth.md) |
| "Revise autenticação JWT / OAuth / permissões" | `python3 scripts/code_audit.py <pasta>` + leitura direcionada dos handlers de auth | [api-auth-jwt-oauth.md](references/api-auth-jwt-oauth.md) |
| "Gere relatório técnico de segurança" | `python3 scripts/generate_audit_report.py --code-json ... --dep-json ... --headers-json ... --out report.md` | [owasp-code-review.md](references/owasp-code-review.md) |

## Fluxo Padrão de Auditoria

1. Execute `code_audit.py` na pasta do projeto e filtre falsos positivos lendo o contexto real do arquivo.
2. Execute `dep_audit.py` para verificar lockfiles, versões soltas e superfícies de supply-chain.
3. Se o usuário fornecer uma URL própria/autorizada, execute `api_headers_audit.py` (somente leitura: `GET`/`HEAD` sem fuzzing).
4. Classifique achados por severidade (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`), proponha o patch defensivo e gere o relatório com `generate_audit_report.py` quando solicitado.
