# Colocar o AgroFuel no ar (plano gratuito)

Arquitetura de produção, sem custo e sem cartão:

- **Supabase** (plano Free), região **East US (North Virginia)**: banco PostgreSQL e login (Supabase Auth).
- **Render** (plano Free), região **Virginia**: um único serviço com a API e as telas do web no mesmo endereço,
  montado pelo `Dockerfile`. A configuração está em `render.yaml`.

Banco e servidor ficam na mesma região para as consultas serem rápidas; o Render gratuito não tem região no Brasil.

## Limites do plano gratuito

- **Render:** o serviço dorme depois de 15 minutos sem acesso; o próximo acesso leva cerca de 1 minuto para acordar.
  No celular, o app abre pela cópia local e abastecimentos feitos nesse meio tempo ficam na fila do aparelho.
  Equipamentos do Connect podem ter o primeiro envio recusado por tempo esgotado; o reenvio com o mesmo
  `eventId` é seguro. São 750 horas grátis por mês (suficiente para um serviço).
- **Supabase:** o projeto pausa depois de 7 dias sem nenhum uso (volta pelo painel, com os dados). Sem backup diário.
  Para operação real com dados importantes, o plano Pro resolve as duas coisas.

## 1. Supabase

1. Crie o projeto na região **East US (North Virginia)**. Guarde a senha do banco.
2. Em **SQL Editor**, rode `infra/supabase/setup.sql` trocando as duas senhas de exemplo por senhas fortes.
   Isso cria o papel dono das tabelas e o papel da API (sem permissão para ignorar o isolamento por empresa).
3. Em **Authentication → URL Configuration**, ponha o endereço do app (ex.: `https://agrofuel.onrender.com`)
   em *Site URL* e em *Redirect URLs*.
4. Em **Authentication → Sign In / Providers → Email**, deixe e-mail e senha ligados, com confirmação de e-mail.
5. Depois de criar a sua conta e a sua empresa no app, desligue **Allow new users to sign up** se não quiser
   que qualquer pessoa crie conta.

Valores usados no Render (nenhum vai para o repositório):

| Variável | Onde achar no Supabase | É segredo? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (`https://<ref>.supabase.co`) | não |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | chave `anon` / publishable | não, é pública por definição |
| `SUPABASE_JWKS_URL` | `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json` | não |
| `SUPABASE_JWT_ISSUER` | `https://<ref>.supabase.co/auth/v1` | não |
| `DATABASE_URL_OWNER` | Connect → Session pooler, usuário `agrofuel_owner.<ref>` e a senha do dono | **sim** |
| `DATABASE_URL` | o mesmo endereço, usuário `agrofuel_app.<ref>` e a senha da API | **sim** |

Use o **Session pooler** (porta 5432): a conexão direta do Supabase é só IPv6, que o Render não usa.
O projeto precisa usar chaves JWT assimétricas (padrão nos projetos novos) para a API conferir o login pelo JWKS.

## 2. Render

1. Entre em render.com com a conta do GitHub e autorize o acesso ao repositório `agrofuel`.
2. **New → Blueprint**, escolha o repositório. O Render lê o `render.yaml` e pede as variáveis da tabela acima,
   mais `WEB_ORIGIN` (o endereço do app, ex.: `https://agrofuel.onrender.com`).
3. Confirme. A cada merge na `main`, o Render monta e publica de novo. Ao iniciar, o container aplica as migrations
   pendentes com o papel dono (`infra/start.sh`); se falharem, a versão anterior continua no ar.

Se o endereço final for diferente de `agrofuel.onrender.com`, ajuste `WEB_ORIGIN` e as URLs do passo 1.3.

## 3. Conferência

- `https://<app>.onrender.com/api/v1/health` responde `{"status":"ok"}`.
- `POST /api/v1/dev/token` responde 404 (o login de desenvolvimento nunca liga em produção).
- Criar conta, confirmar o e-mail, entrar e criar a empresa: você vira administrador.
- No SQL Editor, a consulta comentada no fim de `infra/supabase/setup.sql` volta sem linhas.

## Depois

- Domínio próprio (ex.: `app.agrofuel.com.br`): configurável no Render, inclusive no plano gratuito.
- Plano pago quando houver operação real: Render Starter (sem dormir) e Supabase Pro (backup diário, sem pausa).
  O `Dockerfile` também roda em outros serviços (ex.: Fly.io em São Paulo) sem mudança no código.
