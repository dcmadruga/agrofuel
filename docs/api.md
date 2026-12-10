# API v1

Base: `/api/v1`. Autenticação: `Authorization: Bearer <JWT do Supabase Auth>`.
Rotas de empresa exigem `X-Company-Id` com vínculo ativo. Erros: `{ code, message, fields? }`.

| Método | Rota | Permissão | O que faz |
| --- | --- | --- | --- |
| GET | /health | pública | Saúde |
| POST | /dev/token | pública, só desenvolvimento | Token local para um e-mail cadastrado |
| GET | /me | autenticado | Usuário e empresas com papel e permissões |
| GET | /companies | autenticado | Empresas acessíveis |
| POST | /companies | autenticado | Cria empresa; criador vira admin |
| GET | /companies/current | company.read | Empresa do contexto |
| GET | /farms | farm.read | Fazendas visíveis ao usuário |
| GET | /farms/:id | farm.read | Detalhe (404 se de outra empresa ou fora do acesso) |
| POST | /farms | farm.manage | Cria fazenda |
| PATCH | /farms/:id | farm.manage, ou farm.settings só para `insufficientBalancePolicy` | Altera; `reason` vai para a auditoria |
| GET | /members | member.read | Membros da empresa |
| POST | /members | member.manage | Convida por e-mail, com papel e fazendas opcionais |
| PATCH | /members/:id | member.manage | Muda papel, fazendas ou desativa (não vale para o próprio admin) |
| GET | /audit-logs | audit.read | Trilha de auditoria, mais recentes primeiro |

### Operação (Fase 4)

Quantidades em litros com até 2 casas. Datas em ISO 8601 com fuso; não podem estar no futuro.
Listas aceitam `farmId`, `from`, `to`, `limit` e, onde indicado, `format=csv` (ponto e vírgula, vírgula decimal, abre no Excel).

| Método | Rota | Permissão | O que faz |
| --- | --- | --- | --- |
| GET, POST, PATCH | /products, /activities, /suppliers | farm.read para ler; catalog.manage para gravar | Cadastros da empresa. Não há exclusão: `PATCH {active:false}` inativa |
| GET, POST, PATCH | /operators | idem | Operadores (sem login). `farmId` nulo = todas as fazendas |
| GET, POST, PATCH | /tanks | idem | Tanques com `balance` calculado. Capacidade não pode ficar abaixo do saldo |
| GET, POST, PATCH | /pumps | idem | Bomba ligada a tanque da mesma fazenda |
| GET, POST, PATCH | /machines | idem | Máquinas com `lastMeter` (última leitura válida). Código único na empresa |
| GET | /purchases | report.read | Compras com recebimento; `format=csv` |
| POST | /purchases | purchase.manage (+ stock.receive se vier `receive`) | Registra compra (pendente). Com `receive`, confirma o recebimento na mesma transação |
| POST | /purchases/:id/receive | stock.receive | Recebimento físico: gera a entrada no tanque. Divergência exige justificativa; respeita a capacidade |
| POST | /purchases/:id/cancel | purchase.manage | Cancela compra pendente, com motivo |
| GET | /stock/balances | farm.read | Saldo por tanque, livre, % e alerta (negativo, abaixo do mínimo) |
| GET | /stock/movements?tankId= | report.read | Extrato do tanque com saldo após cada movimento; `format=csv` |
| GET, POST | /stock/transfers | report.read / stock.transfer | Transferência: saída e entrada vinculadas, mesma fazenda e mesmo produto |
| GET, POST | /stock/inventories | report.read / stock.inventory | Medição física; `adjust:true` gera ajuste com a diferença (exige stock.adjust e motivo) |
| GET | /refuelings | farm.read | Abastecimentos com filtros por máquina, operador, tanque e período; `format=csv` |
| GET | /refuelings/:id | farm.read | Detalhe |
| POST | /refuelings | refueling.create | Abastecimento + saída do tanque + leitura do medidor, numa transação. Aceita `Idempotency-Key` |
| POST | /refuelings/:id/reverse | refueling.reverse | Estorno com motivo: devolve os litros por movimento novo; o original fica |
| GET | /reports/consumption | report.read | Consumo por máquina (ciclo de tanque cheio) e custo pelo custo médio ponderado |
| GET | /reports/dashboard | report.read | Saldo, abastecimentos de hoje e do período, recebido, maiores volumes, alertas |

Regras do abastecimento:
- Bomba e tanque ativos, operador ativo e da fazenda da bomba (ou de todas), combustível do tanque igual ao da máquina,
  até 105% da capacidade do tanque da máquina.
- Máquina com medidor exige leitura; leitura menor que a última exige `meterJustification` (mín. 10 caracteres).
  Salto grande (200 h ou 3.000 km) volta como aviso, sem bloquear.
- Saldo insuficiente segue a regra da fazenda: `bloquear` responde 409 `insufficient_balance`;
  `liberar_com_justificativa` exige `balanceJustification` e grava o saldo anterior.
- `Idempotency-Key` (8 a 100 caracteres): reenvio com a mesma chave devolve o registro original com 200 e
  o cabeçalho `Idempotent-Replay: true`, sem nova saída de estoque.

## Papéis

| Papel | Permissões |
| --- | --- |
| admin | todas |
| gestor | company.read, farm.read, farm.settings, member.read, audit.read, catalog.manage, purchase.manage, stock.receive, stock.transfer, stock.inventory, stock.adjust, refueling.create, refueling.reverse, report.read |
| responsavel | company.read, farm.read, member.read, purchase.manage, stock.receive, stock.transfer, stock.inventory, refueling.create, report.read |
| operador | company.read, farm.read, refueling.create |
| tecnico | company.read, farm.read (dispositivos entram na Fase 5) |

Fonte única: `packages/domain/src/roles.ts`. O web esconde botões a partir das permissões de `/me`; a API confere sempre.
