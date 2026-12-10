-- Executado uma vez na criação do Postgres local (docker compose).
-- Dois papéis: o dono aplica migrations; a aplicação conecta sem poder ignorar RLS.
CREATE ROLE agrofuel_owner LOGIN PASSWORD 'agrofuel_owner_dev' CREATEDB;
CREATE ROLE agrofuel_app LOGIN PASSWORD 'agrofuel_app_dev' NOSUPERUSER NOBYPASSRLS;
CREATE DATABASE agrofuel OWNER agrofuel_owner;
CREATE DATABASE agrofuel_test OWNER agrofuel_owner;
