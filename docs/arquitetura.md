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

## Operação (Fase 4)

- Saldo nunca é coluna: é `SUM(stock_movements.liters)` do tanque. Toda escrita de estoque trava a linha do tanque
  (`SELECT ... FOR UPDATE`) antes de ler o saldo, então pedidos simultâneos não passam do saldo (teste com 5 pedidos paralelos).
- Abastecimento grava, na mesma transação: movimento de saída, registro do abastecimento, leitura do medidor e auditoria.
- Imutabilidade no banco (vale até para quem acessa fora da API):
  - `stock_movements`, `fuel_receipts`, `transfers`, `inventory_counts`, `machine_meter_readings`: só INSERT (permissão e trigger);
  - `refuelings`: a única alteração aceita é confirmado → estornado, com os dados do estorno;
  - `fuel_purchases`: só muda de pendente para recebida ou cancelada;
  - `reverses_id` único: um movimento só pode ser estornado uma vez; sinal da quantidade conferido por CHECK conforme o tipo.
- Chaves estrangeiras compostas `(company_id, id)` e `(farm_id, id)`: uma bomba não aponta para tanque de outra fazenda,
  um tanque não usa produto de outra empresa, e assim por diante, mesmo se a API errar.
- Leitura de medidor de abastecimento estornado deixa de valer para a "última leitura".
- Consumo por ciclo de tanque cheio e custo médio ponderado ficam em `packages/domain` (usados pela API).
- Compra e recebimento são etapas separadas (a entrada só nasce no recebimento). A tela de recebimento usa
  `POST /purchases` com `receive`, que faz as duas coisas numa transação; se o recebimento falha, a compra não fica.

### Web conectado

- O mesmo app atende os dois modos. `src/data/actions.ts` define as ações das telas; na demonstração elas gravam em memória,
  no modo conectado chamam a API e recarregam os dados (`src/data/remote.ts`). O servidor é a fonte da verdade.
- O navegador carrega até 500 movimentos por tanque; o restante vira uma linha "saldo anterior", e o saldo continua exato.
  Paginação no servidor entra quando o volume pedir.
- Continua como exportação estática (hospedagem simples); a API libera a origem do web por CORS (`WEB_ORIGIN`).
- Login: nesta fase só o login de desenvolvimento. O login de produção (Supabase Auth) entra quando o projeto Supabase existir.

## Offline e Connect (Fase 5)

Offline no web conectado:
- `public/sw.js` guarda só os arquivos do app (`/_next/static/` primeiro do cache; páginas pela rede, com cópia de reserva).
  Respostas da API nunca passam pelo cache do service worker.
- `src/data/offline.ts` (IndexedDB): fila de abastecimentos e cópia da última sessão (por empresa e usuário).
- A chave de idempotência nasce no aparelho, antes do primeiro envio. Se a rede cai no meio, o item vai para a fila com a
  mesma chave; o servidor devolve o registro original se ele já tinha chegado. Por isso reenviar é sempre seguro.
- A validação local (leitura, saldo) usa a última cópia; a decisão final é do servidor, que compara a leitura com a da data do registro.

Connect:
- `automation_devices` e `device_events` com RLS por empresa. O evento original (`raw`) não pode ser alterado nem apagado
  (trigger); evento processado não muda mais. Unicidade `(device_id, external_id)` garante idempotência por aparelho.
- A chave do dispositivo é conferida por uma função SECURITY DEFINER que devolve só empresa, fazenda, hash e situação,
  porque a requisição do aparelho ainda não tem empresa definida para a RLS. Comparação em tempo constante.
- Adaptadores em `apps/api/src/connect/adapters.ts` convertem o formato do fabricante para um evento normalizado.
  Novo fabricante = novo adaptador + testes com eventos reais dele; o resto do fluxo não muda.
- O evento normalizado passa pelo mesmo `RefuelingService` do abastecimento manual (mesmas regras e auditoria),
  com origem `automatico` ou, quando uma pessoa completa, `semiautomatico`.
- Separação física: o Connect só recebe. Não existe rota de comando para bomba; esse tipo de função exige análise de
  risco, falha segura local no equipamento e decisão explícita antes de existir.

## Protótipo (Fase 2)

- Exportação estática com rotas por hash (`#painel`, `#estoque`...), para ser publicado como página.
- `src/data/store.tsx` expõe o mesmo contrato que o cliente da API terá; as telas não mudam.
- Consumo calculado por ciclo de tanque cheio (`src/domain/consumption.ts`).

## Conflitos PRD × briefing

- Tela de Automação: o PRD fala em "automação demonstrativa"; o briefing proíbe simular conexão.
  Adotado: dispositivos só cadastrados, estado "não implementada", e um painel rotulado "Exemplo ilustrativo".
- Ordem das fases: segue o briefing (6 fases).
- Telas fora das seis prioritárias aparecem no menu como "em breve", desabilitadas.
