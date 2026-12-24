-- AgroFuel no Supabase: rode UMA vez no SQL Editor do projeto, antes do primeiro deploy.
-- Troque as duas senhas abaixo por senhas fortes e diferentes (não use as de exemplo).
-- Elas vão para as variáveis do Render (DATABASE_URL_OWNER e DATABASE_URL), nunca para o repositório.

-- Dono das tabelas: aplica as migrations.
CREATE ROLE agrofuel_owner LOGIN PASSWORD 'TROQUE-senha-do-dono' NOSUPERUSER NOBYPASSRLS;
-- Papel da API: sem BYPASSRLS, então o isolamento por empresa vale mesmo se a API errar.
CREATE ROLE agrofuel_app LOGIN PASSWORD 'TROQUE-senha-da-api' NOSUPERUSER NOBYPASSRLS;

GRANT USAGE, CREATE ON SCHEMA public TO agrofuel_owner;
GRANT USAGE ON SCHEMA public TO agrofuel_app;

-- As tabelas são criadas pelo agrofuel_owner, então não herdam as permissões padrão que o Supabase dá
-- aos papéis anon e authenticated. Mesmo assim, garantimos que eles não recebam nada no futuro:
ALTER DEFAULT PRIVILEGES FOR ROLE agrofuel_owner IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE agrofuel_owner IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

-- Conferência depois do primeiro deploy (deve voltar zero linhas):
-- SELECT grantee, table_name, privilege_type FROM information_schema.role_table_grants
--  WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated');
