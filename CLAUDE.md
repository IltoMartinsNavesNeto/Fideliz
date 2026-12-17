# Fideliz

Cartão fidelidade digital (PWA). Monorepo simples:

- `backend/` — API Node.js + TypeScript + Fastify + MongoDB.
- `frontend/` — PWA React + TypeScript + Vite.
- `docs/` — banco de dados, integração, segurança e ideias.
- `branding/` — propostas de logo.

## Agentes do projeto (`.claude/agents/`)
- `backend-specialist` — API, regras de selos, autenticação, integrações, segurança.
- `database-architect` — coleções, índices, validações e consultas MongoDB.
- `frontend-uiux` — telas, UX, acessibilidade e PWA.

## Convenções
- camelCase para variáveis, funções, campos JSON e campos do banco; PascalCase para tipos e componentes.
- Dinheiro em centavos inteiros (`...Cents`).
- Textos para o usuário em português do Brasil.
- Cores só pelos tokens de `frontend/src/styles/theme.css`.

## Comandos
- Backend: `cd backend && npm run dev` · `npm run typecheck` · `npm run build` · `npm run seed`
- Frontend: `cd frontend && npm run dev` · `npm run build`
