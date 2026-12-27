# Status

## Produção e telas de gestão (concluídas neste branch)

- Login de produção pelo Supabase Auth no web (entrar, criar conta, esqueci a senha, criar a primeira empresa).
- Deploy gratuito: Render (API e web num só serviço) + Supabase, ambos em Oregon (EUA). Passo a passo em `docs/deploy.md`.
- Telas do modo conectado:
  - **Usuários**: convidar por e-mail com papel e propriedades, alterar acesso, desativar e reativar
    (ninguém altera o próprio papel nem se desativa).
  - **Compras**: registrar a compra quando é feita, receber quando chega (litros já preenchidos, divergência com motivo)
    e cancelar com motivo. O estoque só muda no recebimento.
  - **Relatórios**: CSV de abastecimentos, compras e extrato de tanque por período e propriedade (até 1.000 linhas por arquivo).
- O menu mostra essas telas só para quem tem permissão.
- Testes: 59 verificações de ponta a ponta do modo conectado e 49 da demonstração.

Pendente: CSV com mais de 1.000 linhas (paginação), relatório em PDF, safras e talhões, convite que envia e-mail pelo Supabase.

## Fase 5 — offline e AgroFuel Connect (concluída neste branch)

- Offline (web conectado): app instalável (manifesto e service worker que guarda só os arquivos do app, nunca dados da API).
  Sem internet, o abastecimento vai para uma fila no aparelho (IndexedDB) com a chave de idempotência gerada na hora;
  ao voltar a conexão (ou a cada 30 s) a fila é enviada na ordem, sem duplicar. Recusado pelo servidor fica visível com
  o motivo, para corrigir ou descartar. Os dados da última sessão abrem sem internet, marcados como cópia local.
  Só abastecimento funciona offline; o resto pede conexão.
- Connect: cadastro de dispositivos com chave mostrada uma vez (hash no banco), troca de chave, desativação, recebimento
  de eventos idempotente por dispositivo, eventos inválidos guardados para diagnóstico, complemento manual (semiautomático),
  reprocessamento, alertas de dispositivo sem comunicação e de eventos pendentes, e auditoria de tudo.
- Adaptador: apenas o genérico de referência (`generico-http-v1`). **Nenhum fabricante validado.** Simulador em
  `scripts/simulate-device.mjs`, marcado como simulação.
- Segurança: o Connect só recebe dados. Não há rota que ligue, libere ou bloqueie bomba, e perder internet não
  libera nada remotamente. Comando físico fica fora do sistema até haver análise de risco própria.
- Testes: 72 de API e banco (17 novos do Connect, incluindo 10 envios simultâneos do mesmo evento), 16 de domínio,
  11 do web, 49 verificações e2e da demonstração e 44 do modo conectado (com offline e Automação).

Pendente:
- Escolher o equipamento piloto com documentação, escrever o adaptador dele e validar em ambiente controlado.
- Login de produção (Supabase Auth), hospedagem, backup.
- Fila offline para outras operações (recebimento, transferência): hoje exigem internet de propósito.

Riscos:
- Fila offline vive no navegador do aparelho: limpar os dados do site antes de sincronizar perde os registros.
  O app avisa ao sair com itens na fila.
- Abastecimento offline registrado em dois aparelhos para o mesmo fato vira dois registros (chaves diferentes).
- Relógio errado no aparelho ou no equipamento afeta a data do registro; datas no futuro são recusadas.
- Com a regra "bloquear", evento de equipamento sem saldo fica rejeitado até alguém reprocessar.

## Fase 4 — operação principal (concluída neste branch)

- Banco: produtos, atividades, fornecedores, operadores, tanques, bombas, máquinas, leituras de medidor, compras,
  recebimentos, livro de estoque, abastecimentos, transferências e inventários, com RLS, imutabilidade e chaves compostas.
- API: cadastros (sem exclusão, com inativação), compra e recebimento, saldos e extrato, transferência, inventário com
  ajuste autorizado, abastecimento com regra de saldo por fazenda, leitura com justificativa, `Idempotency-Key`, estorno,
  consumo por ciclo de tanque cheio com custo médio, painel e exportação CSV.
- Web: modo conectado com login de desenvolvimento, escolha de empresa, tela de Cadastros, todas as telas usando a API
  e botões que aparecem conforme o papel. O modo demonstração continua igual.
- Testes: 55 de API e banco (34 novos: estoque, permissões, concorrência, idempotência, isolamento e integridade no banco),
  16 de domínio, 11 do web, 49 verificações e2e da demonstração e 28 do modo conectado.

Decisões adotadas por padrão (podem mudar):
- Custo: média ponderada das entradas.
- Divergência de inventário sinalizada acima de 0,5%; divergência de recebimento sempre exige justificativa.
- Atividade opcional no abastecimento; safra e talhão ainda não entram.
- Permissões por papel conforme `docs/api.md` (ajuste de estoque e estorno: gestor e admin).
- Transferência só entre tanques da mesma fazenda.

Pendente:
- Login de produção (Supabase Auth), hospedagem e região dos dados, backup.
- Telas de usuários e acessos, compras pendentes (registrar antes de chegar), relatórios com exportação pela tela,
  safras e talhões, consumo por hectare.
- Paginação no servidor para empresas com histórico muito grande.

Riscos:
- Consumo depende de o operador marcar "tanque cheio" corretamente.
- Abastecimento com data retroativa era comparado com a última leitura conhecida (corrigido na Fase 5: compara com a leitura daquela data).

## Fase 3 — fundação técnica (concluída neste branch)

- API NestJS com autenticação (Supabase JWKS ou HS256 local), empresas, fazendas (com regra de saldo insuficiente),
  membros por convite com papel e fazendas, auditoria.
- PostgreSQL com migrations versionadas, Row Level Security e auditoria imutável.
- 20 testes de API e banco: autenticação, isolamento entre empresas (API e RLS), papéis, fazendas restritas,
  auditoria com antes/depois, convite e primeiro login. 5 testes de domínio. CI no GitHub Actions.

Pendente para produção: projeto Supabase (JWKS e issuer), hospedagem e região dos dados, backup.
Pendente de produto: tela de login e de configurações no web (entram com a Fase 4, quando o web passa a usar a API).

# Fase 2 — protótipo navegável

## Concluído

- Seis telas: Painel, Abastecimento (registro, revisão, comprovante, histórico, estorno), Estoque (saldo por tanque,
  livro de movimentações com saldo após, recebimento, transferência, inventário com ajuste), Máquinas (lista, filtros,
  cadastro, detalhe com leituras e histórico), Consumo (L/h e L/km por ciclo de tanque cheio, evolução, custo estimado),
  Automação (cadastro de dispositivos sem conexão, exemplo ilustrativo).
- Validações: saldo, capacidade, produto da bomba × máquina, leitura menor exige justificativa, divergência de recebimento
  exige justificativa, estorno e ajuste exigem motivo, código de máquina único.
- Regra por fazenda para saldo insuficiente (Estoque, Regras): bloquear ou liberar com justificativa;
  liberação registra o saldo anterior e o motivo, gera saldo negativo com alerta e entrada na auditoria.
- Estados: carregamento, vazio e erro (menu Demonstração), filtro por fazenda, layout celular e desktop.
- Testes: 11 unitários (domínio) e 48 verificações e2e em 375 px e 1440 px.

## Pendente (próximas fases)

- Fase 3: repositório monorepo completo, API NestJS, Postgres, autenticação, multiempresa, testes de isolamento.
- Telas Login, Compras, Operadores, Relatórios (com exportação CSV/PDF) e Configurações.
- Safras e talhões, consumo por hectare, PWA offline, integração com equipamentos.

## Decisões em aberto

- Padrão da regra de saldo insuficiente em fazendas novas (protótipo: bloquear), quem pode alterá-la (Fase 3), método de custo (protótipo usa média ponderada),
  tolerância de divergência (protótipo usa 0,5%), obrigatoriedade de atividade/safra/talhão.
- Fabricante do equipamento piloto, hospedagem e região dos dados, requisitos fiscais, planos comerciais.

## Riscos conhecidos

- Dados do protótipo ficam no navegador (localStorage); limpar o navegador restaura a demonstração.
- Indicador de consumo depende do operador marcar "tanque cheio" corretamente.
