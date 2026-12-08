# OWASP Top 10 — Revisão Estática de Código

Checklist defensivo para auditoria de repositórios Python, JavaScript/TypeScript, Go, Java/Kotlin e shell:

1. **A01 — Broken Access Control:** verifique se rotas privadas checam autenticação E autorização no servidor (IDOR / BOLA), evite confiança em parâmetros de cliente (`isAdmin`, `userId` sem verificar dono do recurso) e valide caminhos contra path traversal (`Path.resolve()` dentro do diretório raiz).
2. **A02 — Cryptographic Failures:** substitua `MD5`/`SHA1` em senhas/tokens por `argon2`/`scrypt`/`bcrypt` ou `SHA-256`+HMAC; use `secrets.token_urlsafe` em vez de `random`; nunca desabilite verificação TLS (`verify=False`, `rejectUnauthorized: false`) em produção.
3. **A03 — Injection:** use consultas parametrizadas em SQL (nunca f-strings/concatenação); em `subprocess`, passe lista de argumentos com `shell=False`; evite `eval`, `exec`, `pickle.loads` e `yaml.load` sem `SafeLoader` em entrada externa.
4. **A05 — Security Misconfiguration:** desative `DEBUG=True` em produção, restrinja CORS (`Access-Control-Allow-Origin: *` nunca junto com `Allow-Credentials: true`), defina headers (`CSP`, `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `HSTS`).
5. **A07 — Auth & Session Failures:** cookies de sessão com `HttpOnly`, `Secure` e `SameSite=Lax/Strict`; comparação em tempo constante (`hmac.compare_digest`) para segredos/tokens.
6. **A10 — SSRF:** valide esquema (`http`/`https`), bloqueie IPs privados/loopback/link-local (`169.254.169.254`, `127.0.0.0/8`, `::1`) quando o usuário informa URLs externas.
