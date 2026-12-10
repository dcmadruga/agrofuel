# Status — Fase 2 (protótipo navegável)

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
