-- Fase 4: isolamento e integridade das tabelas de operação.
-- Mesmo modelo da fundação: RLS por company_id para o papel agrofuel_app, e
-- triggers que tornam imutáveis o livro de estoque e os registros que o originam.

-- Cadastros: leitura, inclusão e alteração (inativar em vez de apagar).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fuel_products','activities','suppliers','operators','tanks','pumps','machines','fuel_purchases','refuelings'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO agrofuel_app', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id())', t || '_tenant', t);
  END LOOP;
  -- Registros somente inserção.
  FOREACH t IN ARRAY ARRAY['machine_meter_readings','fuel_receipts','stock_movements','transfers','inventory_counts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO agrofuel_app', t);
    EXECUTE format('CREATE POLICY %I ON %I USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id())', t || '_tenant', t);
  END LOOP;
END $$;

CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '% é somente inserção', TG_TABLE_NAME; END $$;

CREATE TRIGGER stock_movements_immutable BEFORE UPDATE OR DELETE ON stock_movements FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER fuel_receipts_immutable BEFORE UPDATE OR DELETE ON fuel_receipts FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER transfers_immutable BEFORE UPDATE OR DELETE ON transfers FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER inventory_counts_immutable BEFORE UPDATE OR DELETE ON inventory_counts FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER machine_meter_readings_immutable BEFORE UPDATE OR DELETE ON machine_meter_readings FOR EACH ROW EXECUTE FUNCTION reject_change();

-- Abastecimento: a única alteração possível é confirmado -> estornado, preenchendo os dados do estorno.
CREATE FUNCTION refuelings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'refuelings não pode ser apagado'; END IF;
  IF OLD.status <> 'confirmado' OR NEW.status <> 'estornado'
     OR NEW.reversed_at IS NULL OR NEW.reversed_by_id IS NULL OR NEW.reversal_reason IS NULL OR NEW.reversal_movement_id IS NULL
     OR (to_jsonb(NEW) - ARRAY['status','reversed_at','reversed_by_id','reversal_reason','reversal_movement_id'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','reversed_at','reversed_by_id','reversal_reason','reversal_movement_id']) THEN
    RAISE EXCEPTION 'refuelings: só é permitido estornar um abastecimento confirmado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER refuelings_guard BEFORE UPDATE OR DELETE ON refuelings FOR EACH ROW EXECUTE FUNCTION refuelings_guard();

-- Compra: só muda de status (pendente -> recebida | cancelada).
CREATE FUNCTION fuel_purchases_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'fuel_purchases não pode ser apagado'; END IF;
  IF OLD.status <> 'pendente' OR NEW.status = 'pendente'
     OR (to_jsonb(NEW) - ARRAY['status','cancel_reason']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','cancel_reason']) THEN
    RAISE EXCEPTION 'fuel_purchases: só é permitido receber ou cancelar uma compra pendente';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fuel_purchases_guard BEFORE UPDATE OR DELETE ON fuel_purchases FOR EACH ROW EXECUTE FUNCTION fuel_purchases_guard();

-- Sinal da quantidade conforme o tipo de movimento.
ALTER TABLE stock_movements ADD CONSTRAINT stock_movements_sign CHECK (
  liters <> 0 AND CASE type
    WHEN 'entrada_recebimento' THEN liters > 0
    WHEN 'transferencia_entrada' THEN liters > 0
    WHEN 'ajuste_positivo' THEN liters > 0
    WHEN 'saida_abastecimento' THEN liters < 0
    WHEN 'transferencia_saida' THEN liters < 0
    WHEN 'ajuste_negativo' THEN liters < 0
    ELSE true END
);
ALTER TABLE refuelings ADD CONSTRAINT refuelings_liters_positive CHECK (liters > 0);
ALTER TABLE fuel_purchases ADD CONSTRAINT fuel_purchases_positive CHECK (purchased_liters > 0 AND unit_price > 0);
ALTER TABLE fuel_receipts ADD CONSTRAINT fuel_receipts_positive CHECK (received_liters > 0);
ALTER TABLE transfers ADD CONSTRAINT transfers_positive CHECK (liters > 0 AND from_tank_id <> to_tank_id);
ALTER TABLE tanks ADD CONSTRAINT tanks_capacity CHECK (capacity > 0 AND min_level >= 0 AND min_level <= capacity);
ALTER TABLE machines ADD CONSTRAINT machines_tank_capacity CHECK (tank_capacity > 0 AND initial_meter >= 0);
ALTER TABLE inventory_counts ADD CONSTRAINT inventory_counts_measured CHECK (measured >= 0);
