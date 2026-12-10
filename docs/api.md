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

## Papéis

| Papel | Permissões |
| --- | --- |
| admin | todas |
| gestor | company.read, farm.read, farm.settings, member.read, audit.read |
| responsavel | company.read, farm.read, member.read |
| operador | company.read, farm.read |
| tecnico | company.read, farm.read |

As permissões de combustível (abastecer, receber, ajustar estoque) entram na Fase 4.
