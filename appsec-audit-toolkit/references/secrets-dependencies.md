# Segredos, Credenciais e Higiene de Dependências

## Prevenção de Vazamento de Segredos
- Nunca versione `.env`, chaves privadas (`*.pem`, `*.key`), tokens de cloud (`AKIA...`, `ghp_...`, `sk-...`) ou credenciais de banco no repositório.
- Use variáveis de ambiente ou secret managers; se um segredo já foi commitado, rotacione a credencial imediatamente (apagar o arquivo em novo commit não invalida o histórico).

## Dependências e Supply Chain
- Mantenha lockfiles commitados (`package-lock.json`, `pnpm-lock.yaml`, `uv.lock`, `poetry.lock`, `go.sum`, `Cargo.lock`).
- Evite dependências sem versão fixada (`*`, `latest`) ou URLs mutáveis sem hash/pin.
- Rode auditorias nativas do ecossistema quando disponíveis (`npm audit`, `pip-audit`, `govulncheck`, `cargo audit`).
