# Fideliz

Cartão fidelidade digital: o cliente junta selos nas lojas favoritas e troca por prêmios; a empresa cria recompensas, eventos e conecta o sistema de vendas para dar selos automaticamente a cada pagamento.

- **App:** PWA (instala no Android e no iOS pela tela inicial, sem loja e ocupando poucos MB).
- **Backend:** Node.js + TypeScript + Fastify.
- **Banco:** MongoDB (NoSQL).

## Estrutura

```
backend/    API (auth, selos, recompensas, eventos, integrações, LGPD)
frontend/   PWA React (área do cliente e área da empresa)
docs/       banco-de-dados · api-integracao · seguranca · ideias
branding/   propostas de logo
.claude/agents/  agentes especialistas (backend, banco, frontend UI/UX)
```

## Rodando localmente

Pré-requisitos: Node.js 22+ e um MongoDB em replica set (passo a passo em [docs/banco-de-dados.md](docs/banco-de-dados.md)).

```powershell
# 1. API
cd backend
copy .env.example .env
npm install
npm run secrets      # cole a saída no .env e preencha MONGO_URI
npm run dev          # http://127.0.0.1:3333
npm run seed         # opcional: empresa e cliente de demonstração

# 2. App (outro terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173
```

Para testar no celular na mesma rede Wi-Fi: `npm run dev -- --host` no frontend e abra o endereço mostrado. (Câmera e instalação do PWA exigem HTTPS fora do `localhost`.)

## Documentação
- [Banco de dados e instalação do MongoDB](docs/banco-de-dados.md)
- [API de integração com PDV/pagamento](docs/api-integracao.md)
- [Segurança e privacidade](docs/seguranca.md)
- [Ideias e roadmap](docs/ideias.md)
