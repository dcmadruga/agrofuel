# Colocar o AgroFuel no ar

Arquitetura de produção:

- **Supabase**, região South America (São Paulo): banco PostgreSQL e login (Supabase Auth).
- **Fly.io**, região `gru` (São Paulo): um único serviço com a API e as telas do web no mesmo endereço.
  O `Dockerfile` monta os dois; o `fly.toml` aplica as migrations antes de cada versão nova.

Os dispositivos do Connect mandam eventos a qualquer hora, por isso o `fly.toml` mantém uma máquina sempre ligada.

## 1. Supabase (Diego)

1. Crie o projeto com a região **South America (São Paulo)**. Guarde a senha do banco com você.
2. Em **SQL Editor**, rode `infra/supabase/setup.sql` trocando as duas senhas de exemplo por senhas fortes.
   Isso cria o papel dono das tabelas e o papel da API (sem permissão para ignorar o isolamento por empresa).
3. Em **Authentication → URL Configuration**, ponha em *Site URL* o endereço do app (ex.: `https://agrofuel.fly.dev`)
   e o mesmo em *Redirect URLs*.
4. Em **Authentication → Sign In / Providers → Email**, deixe e-mail e senha ligados e a confirmação de e-mail ligada.
5. Depois de criar a sua conta e a sua empresa no app, desligue **Allow new users to sign up** se não quiser
   que qualquer pessoa crie conta. Novos usuários passam a entrar por convite (**Authentication → Users → Invite**).

Valores que serão usados (nenhum deles vai para o repositório):

| Onde achar no Supabase | Para quê | É segredo? |
| --- | --- | --- |
| Project URL (`https://<ref>.supabase.co`) | web e API | não |
| Chave `anon` / publishable | web (login) | não, é pública por definição |
| Connect → Session pooler, com usuário `agrofuel_owner.<ref>` | migrations | **sim** |
| O mesmo endereço, com usuário `agrofuel_app.<ref>` | API | **sim** |

## 2. Fly.io

Com a CLI do Fly instalada e logada (`fly auth login`), na raiz do repositório:

```bash
fly launch --no-deploy --copy-config --name agrofuel --region gru   # se o nome estiver ocupado, escolha outro e ajuste o fly.toml
fly secrets set \
  DATABASE_URL_OWNER='postgresql://agrofuel_owner.<ref>:<senha do dono>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres' \
  DATABASE_URL='postgresql://agrofuel_app.<ref>:<senha da api>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres' \
  SUPABASE_JWKS_URL='https://<ref>.supabase.co/auth/v1/.well-known/jwks.json' \
  SUPABASE_JWT_ISSUER='https://<ref>.supabase.co/auth/v1' \
  WEB_ORIGIN='https://agrofuel.fly.dev'
```

O endereço do pooler acima é um exemplo: copie o exato do painel (Connect → Session pooler).

Preencha `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` em `fly.toml` (valores públicos) e rode:

```bash
fly deploy
```

O deploy aplica as migrations (`release_command`). Se elas falharem, a versão anterior continua no ar.

O projeto precisa usar chaves JWT assimétricas (padrão nos projetos novos do Supabase) para a API conferir o login pelo JWKS.

## 3. Conferência

- `https://agrofuel.fly.dev/api/v1/health` responde `{"status":"ok"}`.
- `POST /api/v1/dev/token` responde 404 (o login de desenvolvimento nunca liga em produção).
- Criar conta, confirmar o e-mail, entrar e criar a empresa: você vira administrador.
- No SQL Editor, a consulta comentada no fim de `infra/supabase/setup.sql` volta sem linhas.

## Ainda não feito

- Domínio próprio (ex.: `app.agrofuel.com.br`): `fly certs add` e um registro DNS.
- Deploy automático a cada merge na `main` (precisa de um token do Fly nos segredos do GitHub).
- Backup: o plano gratuito do Supabase guarda poucos dias; para produção, o plano Pro com backup diário.
