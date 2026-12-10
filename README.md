# AgroFuel

Plataforma SaaS multiempresa de gestão de combustível e abastecimento agrícola.

**Fase atual:** Fase 2 — protótipo navegável (sem backend; dados de demonstração fictícios).

## Executar o protótipo localmente

Requisitos: Node.js 22+ e npm.

```bash
cd apps/web
npm install
npm run dev          # desenvolvimento em http://localhost:3000
```

Versão estática, igual à publicada:

```bash
npm run build:demo   # gera apps/web/out
npm start            # serve em http://localhost:4500
```

Testes:

```bash
npm test             # testes unitários (saldo, estorno, transferência, inventário, consumo)
npm run e2e          # fluxos no navegador, celular e desktop (precisa de npm start rodando e do Chrome)
```

## Estrutura

```
apps/web/            Next.js + React + TypeScript + Tailwind (protótipo; PWA depois)
  src/app/           entrada da aplicação
  src/components/    design system e layout (menu lateral / barra inferior)
  src/screens/       Painel, Abastecimento, Estoque, Máquinas, Consumo, Automação
  src/data/          repositório demo em memória + localStorage (vira cliente da API na Fase 3)
  src/domain/        tipos e cálculos puros (vira packages/domain)
docs/                decisões de arquitetura e status
```

`apps/api` (NestJS) e `packages/{domain,db}` entram na Fase 3, conforme [docs/arquitetura.md](docs/arquitetura.md).

## Documentos

- [docs/arquitetura.md](docs/arquitetura.md): resumo da Fase 1 (arquitetura, conflitos, decisões em aberto)
- [docs/status.md](docs/status.md): o que está concluído, pendente e riscos
