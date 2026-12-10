# Fase 1 — Arquitetura (resumo)

Documento completo: "AgroFuel — Fase 1: Descoberta e arquitetura" (Claude Doc do projeto).

## Pilha

| Camada | Escolha |
| --- | --- |
| Frontend | Next.js (App Router) + React + TypeScript + Tailwind CSS |
| Backend | NestJS, mônolito modular (um módulo por domínio) |
| Banco | PostgreSQL + Row Level Security como segunda barreira multiempresa |
| ORM | Prisma (migrations versionadas) |
| Autenticação | Supabase Auth, autorização no backend |
| Filas | pg-boss no início; Redis só se necessário |
| Validação | Zod compartilhado entre web e API |
| Offline (Fase 5) | Service worker + IndexedDB + fila idempotente |
| Integração (Fase 5) | Módulo Connect com adaptador por fabricante |

## Regras que valem desde já

1. Abastecimento e movimentação de estoque são gravados juntos (transação).
2. `stock_movements` só recebe inserções; correção é estorno vinculado.
3. Todo acesso passa por contexto de empresa + fazenda resolvido no backend.
4. Eventos externos e sincronização offline usam chave de idempotência.
5. Registro de dados e comando físico de bomba ficam separados; o segundo não existe sem análise de risco.

## Fundação (Fase 3)

- Monorepo npm workspaces: `apps/api`, `apps/web`, `packages/domain`, `packages/db`.
- NestJS 12 (ESM). Guardas globais: `AuthGuard` (JWT) e `TenantGuard` (empresa + papel + permissão).
- Autenticação: produção valida o JWT do Supabase pelo JWKS (`SUPABASE_JWKS_URL`); desenvolvimento usa HS256 local
  e `POST /dev/token`. No primeiro login o `sub` é ligado ao usuário convidado com o mesmo e-mail.
- Isolamento em duas camadas:
  1. API: `X-Company-Id` validado contra o vínculo; usuário com fazendas restritas só vê essas fazendas.
  2. Banco: a API conecta como `agrofuel_app` (sem BYPASSRLS) e cada requisição roda numa transação com
     `app.user_id` e `app.company_id`. Políticas de RLS em companies, memberships, farms, membership_farms e audit_logs.
- Auditoria gravada na mesma transação da alteração; `audit_logs` só aceita INSERT (permissão e trigger).
- Prisma 7.10 (estável; a 8 ainda é RC) com adaptador `pg`.
- Fora do RLS: `users` (identidade global); a API só expõe usuários através dos vínculos da empresa.

## Protótipo (Fase 2)

- Exportação estática com rotas por hash (`#painel`, `#estoque`...), para ser publicado como página.
  Na Fase 3 a configuração `output: "export"` sai e a aplicação volta ao modo servidor.
- `src/data/store.tsx` expõe o mesmo contrato que o cliente da API terá; as telas não mudam.
- Consumo calculado por ciclo de tanque cheio (`src/domain/consumption.ts`).

## Conflitos PRD × briefing

- Tela de Automação: o PRD fala em "automação demonstrativa"; o briefing proíbe simular conexão.
  Adotado: dispositivos só cadastrados, estado "não implementada", e um painel rotulado "Exemplo ilustrativo".
- Ordem das fases: segue o briefing (6 fases).
- Telas fora das seis prioritárias aparecem no menu como "em breve", desabilitadas.
