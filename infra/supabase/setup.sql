-- AgroFuel no Supabase: rode no SQL Editor do projeto, antes do primeiro deploy.
-- Troque as duas senhas abaixo por senhas fortes e diferentes (não use as de exemplo).
-- Elas vão para as variáveis do Render (DATABASE_URL_OWNER e DATABASE_URL), nunca para o repositório.
-- Pode rodar de novo sem erro: papéis que já existem só têm a senha atualizada.

DO $$
BEGIN
  -- Dono das tabelas: aplica as migrations.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agrofuel_owner') THEN
    CREATE ROLE agrofuel_owner LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
  -- Papel da API: sem BYPASSRLS, então o isolamento por empresa vale mesmo se a API errar.
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agrofuel_app') THEN
    CREATE ROLE agrofuel_app LOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

ALTER ROLE agrofuel_owner WITH LOGIN PASSWORD 'TROQUE-senha-do-dono';
ALTER ROLE agrofuel_app WITH LOGIN PASSWORD 'TROQUE-senha-da-api';

GRANT USAGE, CREATE ON SCHEMA public TO agrofuel_owner;
GRANT USAGE ON SCHEMA public TO agrofuel_app;

-- Os papéis anon e authenticated do Supabase não recebem nada nas tabelas do AgroFuel:
-- as permissões padrão do Supabase valem só para objetos criados pelo usuário postgres,
-- e aqui quem cria as tabelas é o agrofuel_owner.

-- Conferência depois do primeiro deploy (deve voltar zero linhas):
-- SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
--  WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated');
