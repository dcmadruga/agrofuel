# AgroFuel

Plataforma SaaS multiempresa de gestão de combustível e abastecimento agrícola.

**Fase atual:** Fase 3 — fundação técnica (API, banco, autenticação, empresas, fazendas, membros, permissões).
O protótipo da Fase 2 continua em `apps/web` com dados de demonstração; ele passa a usar a API na Fase 4.

## Requisitos

Node.js 22.12+, npm 10+ e PostgreSQL 16 (ou Docker).

## Primeira execução

```bash
cp .env.example .env
docker compose up -d          # Postgres com os papéis agrofuel_owner e agrofuel_app
npm install
npm run build -w @agrofuel/domain -w @agrofuel/db -w @agrofuel/api
npm run db:migrate            # aplica as migrations
npm run db:seed               # duas empresas fictícias para desenvolvimento
npm run dev:api               # http://localhost:4000/api/v1
npm run dev:web               # protótipo em http://localhost:3000
```

Sem Docker: rode `infra/postgres/init.sql` como superusuário no seu Postgres.

Login de desenvolvimento (só com `AUTH_DEV_LOGIN=true`, nunca em produção):

```bash
curl -X POST localhost:4000/api/v1/dev/token -H 'content-type: application/json' -d '{"email":"marina@horizonte.demo"}'
curl localhost:4000/api/v1/me -H "authorization: Bearer <token>"
curl localhost:4000/api/v1/farms -H "authorization: Bearer <token>" -H "x-company-id: <id da empresa em /me>"
```

## Testes

```bash
npm test     # domínio, API (com Postgres real, banco agrofuel_test) e protótipo
npm run e2e -w agrofuel-web   # fluxos do protótipo no navegador (precisa do Chrome e de npm start -w agrofuel-web)
```

## Estrutura

```
apps/api/            NestJS: auth, tenancy (empresa + papel + fazendas), me, companies, farms, members, audit-logs
apps/web/            Next.js: protótipo navegável (Fase 2)
packages/domain/     papéis, permissões e esquemas Zod compartilhados
packages/db/         schema Prisma, migrations (incl. Row Level Security), seed
infra/postgres/      criação dos papéis do banco
docs/                arquitetura, API e status
```

## Documentos

- [docs/arquitetura.md](docs/arquitetura.md): decisões de arquitetura
- [docs/api.md](docs/api.md): endpoints da API v1
- [docs/status.md](docs/status.md): concluído, pendente e riscos
