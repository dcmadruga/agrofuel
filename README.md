# AgroFuel

Plataforma SaaS multiempresa de gestão de combustível e abastecimento agrícola.

**Fase atual:** Fase 5 — offline e AgroFuel Connect: o web vira app instalável que registra abastecimentos
sem internet e sincroniza sem duplicar; a API recebe eventos de equipamentos por adaptador (por enquanto só o
genérico de referência, testado com simulador). Nenhum fabricante real foi validado e o Connect não envia
comandos a bombas.

O web (`apps/web`) tem dois modos:
- **demonstração** (padrão): dados fictícios no navegador, publicado como página para avaliação;
- **conectado**: com `NEXT_PUBLIC_API_URL` definido, pede login, escolhe a empresa e usa a API.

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
npm run dev:web               # demonstração em http://localhost:3000
```

Web conectado à API (em outro terminal, com a API rodando):

```bash
echo "NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1" > apps/web/.env.local
npm run dev:web               # http://localhost:3000: tela de login com as contas fictícias do seed
```

Contas fictícias do seed: `marina@horizonte.demo` (administradora), `paulo@horizonte.demo` (responsável pelo
combustível), `ana@horizonte.demo` (operadora, só Sítio Boa Vista) e `carlos@vizinha.demo` (outra empresa).

Sem Docker: rode `infra/postgres/init.sql` como superusuário no seu Postgres.

Login de desenvolvimento (só com `AUTH_DEV_LOGIN=true`, nunca em produção):

```bash
curl -X POST localhost:4000/api/v1/dev/token -H 'content-type: application/json' -d '{"email":"marina@horizonte.demo"}'
curl localhost:4000/api/v1/me -H "authorization: Bearer <token>"
curl localhost:4000/api/v1/farms -H "authorization: Bearer <token>" -H "x-company-id: <id da empresa em /me>"
```

## Produção

Supabase (banco e login) e Render (API e web num só serviço), nos planos gratuitos. Passo a passo em
[docs/deploy.md](docs/deploy.md). Com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` definidos,
o web troca o login de desenvolvimento pelo login com e-mail e senha do Supabase.

## Simulador de equipamento (Fase 5)

Com a API rodando e o seed recém-rodado, o script abaixo imita um medidor de bomba usando o dispositivo
**fictício** do seed. Não há equipamento real envolvido.

```bash
node scripts/simulate-device.mjs --preparar   # --preparar transfere 1000 L da Sede para o comboio (vazio no seed)
node scripts/simulate-device.mjs normal duplicado queda-de-rede sem-maquina invalido chave-errada
```

Os eventos aparecem na tela de Automação do web conectado, onde dá para completar e reprocessar.

## Testes

```bash
npm test     # domínio, API (com Postgres real, banco agrofuel_test) e protótipo
npm run e2e -w agrofuel-web       # demonstração no navegador (Chrome; web exportada em :4500)
npm run e2e:api -w agrofuel-web   # modo conectado (API em :4000 com WEB_ORIGIN=http://localhost:4600,
                                  # seed recém-rodado, web exportada com NEXT_PUBLIC_API_URL servida em :4600)
```

## Estrutura

```
apps/api/            NestJS: auth, tenancy, empresas, fazendas, membros, auditoria, cadastros, compras,
                     estoque, abastecimentos e relatórios
apps/web/            Next.js: telas (modo demonstração ou conectado à API)
packages/domain/     papéis, permissões, esquemas Zod e cálculo de consumo, compartilhados
packages/db/         schema Prisma, migrations (incl. Row Level Security), seed
infra/postgres/      criação dos papéis do banco
docs/                arquitetura, API e status
```

## Documentos

- [docs/deploy.md](docs/deploy.md): como colocar no ar
- [docs/arquitetura.md](docs/arquitetura.md): decisões de arquitetura
- [docs/api.md](docs/api.md): endpoints da API v1
- [docs/status.md](docs/status.md): concluído, pendente e riscos
