# Auditoria Defensiva de APIs, JWT e OAuth/OIDC

## JWT (JSON Web Tokens)
- Fixe explicitamente a lista de algoritmos aceitos no verificador (`algorithms=["RS256"]` ou `["HS256"]`); rejeite `alg: "none"`.
- Nunca confie no header `kid`, `jku` ou `x5u` sem lista de permissão estrita.
- Sempre valide `exp`, `iss` e `aud`; use chaves simétricas de alta entropia (>= 256 bits) ou chaves assimétricas rotacionáveis.

## OAuth 2.0 / OIDC
- Exija `PKCE` (`code_challenge` com `S256`) em clientes públicos/mobile.
- Valide `redirect_uri` por correspondência exata (nunca por prefixo ou regex frouxo).
- Valide `state` e `nonce` vinculados à sessão do usuário para impedir CSRF e replay.

## REST / GraphQL APIs
- Aplique validação de schema (Zod/Pydantic), limites de tamanho de payload (`Content-Length`) e rate limiting em endpoints de login, OTP e redefinição de senha.
- Retorne erros genéricos em produção sem stack traces ou nomes de tabelas/colunas.
- Evite mass assignment: filtre explicitamente os campos permitidos antes de persistir objetos vindos do JSON do cliente.
