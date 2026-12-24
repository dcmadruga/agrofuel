-- Isolamento multiempresa no banco (segunda barreira, além das verificações da API).
-- A API conecta como agrofuel_app (sem BYPASSRLS) e, em cada requisição, define
-- app.user_id e app.company_id na transação. Sem esses valores nenhuma linha aparece.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'agrofuel_app') THEN
    CREATE ROLE agrofuel_app NOLOGIN NOBYPASSRLS;
  END IF;
END $$;

CREATE FUNCTION app_company_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.company_id', true), '')::uuid $$;
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

GRANT USAGE ON SCHEMA public TO agrofuel_app;
GRANT EXECUTE ON FUNCTION app_company_id(), app_user_id() TO agrofuel_app;

-- Identidades: globais (não pertencem a uma empresa). A API só as expõe via vínculos.
GRANT SELECT, INSERT, UPDATE ON users TO agrofuel_app;

-- Empresas: visíveis para quem tem vínculo ativo, ou a empresa do contexto atual.
ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON companies TO agrofuel_app;
CREATE POLICY companies_select ON companies FOR SELECT USING (
  id = app_company_id()
  OR id IN (SELECT m.company_id FROM memberships m WHERE m.user_id = app_user_id() AND m.active)
);
CREATE POLICY companies_insert ON companies FOR INSERT WITH CHECK (id = app_company_id());
CREATE POLICY companies_update ON companies FOR UPDATE USING (id = app_company_id()) WITH CHECK (id = app_company_id());

-- Vínculos: os da empresa do contexto, ou os do próprio usuário (para listar suas empresas).
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON memberships TO agrofuel_app;
CREATE POLICY memberships_select ON memberships FOR SELECT USING (company_id = app_company_id() OR user_id = app_user_id());
CREATE POLICY memberships_write ON memberships FOR INSERT WITH CHECK (company_id = app_company_id());
CREATE POLICY memberships_update ON memberships FOR UPDATE USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

-- Tabelas da empresa: só a empresa do contexto.
ALTER TABLE farms ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON farms TO agrofuel_app;
CREATE POLICY farms_tenant ON farms USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

ALTER TABLE membership_farms ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON membership_farms TO agrofuel_app;
CREATE POLICY membership_farms_tenant ON membership_farms USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
-- O vínculo e a fazenda precisam ser da mesma empresa da linha.
CREATE FUNCTION check_membership_farm_company() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM memberships WHERE id = NEW.membership_id AND company_id = NEW.company_id)
     OR NOT EXISTS (SELECT 1 FROM farms WHERE id = NEW.farm_id AND company_id = NEW.company_id) THEN
    RAISE EXCEPTION 'membership_farms: vínculo e fazenda devem ser da mesma empresa';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER membership_farms_company BEFORE INSERT OR UPDATE ON membership_farms
  FOR EACH ROW EXECUTE FUNCTION check_membership_farm_company();

-- Auditoria: só inserção e leitura, nunca alteração ou exclusão.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON audit_logs TO agrofuel_app;
CREATE POLICY audit_logs_tenant ON audit_logs USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_logs é somente inserção'; END $$;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
