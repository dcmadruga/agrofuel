-- Fase 5: AgroFuel Connect. Mesmo isolamento por empresa; eventos guardam o conteúdo original sem alteração.

ALTER TABLE automation_devices ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON automation_devices TO agrofuel_app;
CREATE POLICY automation_devices_tenant ON automation_devices USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

ALTER TABLE device_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON device_events TO agrofuel_app;
CREATE POLICY device_events_tenant ON device_events USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

-- Conteúdo recebido é prova: só o resultado do processamento pode mudar, e um evento processado não volta atrás.
CREATE FUNCTION device_events_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'device_events não pode ser apagado'; END IF;
  IF NEW.raw IS DISTINCT FROM OLD.raw OR NEW.external_id <> OLD.external_id OR NEW.device_id <> OLD.device_id
     OR NEW.company_id <> OLD.company_id OR NEW.received_at <> OLD.received_at THEN
    RAISE EXCEPTION 'device_events: o conteúdo recebido não pode ser alterado';
  END IF;
  IF OLD.status = 'processado' THEN RAISE EXCEPTION 'device_events: evento já processado'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER device_events_guard BEFORE UPDATE OR DELETE ON device_events FOR EACH ROW EXECUTE FUNCTION device_events_guard();

-- Autenticação do dispositivo: antes de saber a empresa não há contexto de RLS, então esta função
-- (dona da tabela) devolve só o necessário para conferir a chave. Não lista nada, não altera nada.
CREATE FUNCTION device_credentials(p_device_id uuid)
RETURNS TABLE (company_id uuid, farm_id uuid, key_hash text, active boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT d.company_id, d.farm_id, d.key_hash, d.active FROM automation_devices d WHERE d.id = p_device_id $$;
REVOKE ALL ON FUNCTION device_credentials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION device_credentials(uuid) TO agrofuel_app;

ALTER TABLE device_events ADD CONSTRAINT device_events_external_id CHECK (length(external_id) BETWEEN 1 AND 120);
