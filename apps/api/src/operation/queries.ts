import type { Tx } from "@agrofuel/db";

/** Última leitura válida por máquina (leitura de abastecimento estornado não vale). */
export async function lastMeters(tx: Tx, machineIds: string[]): Promise<Map<string, number>> {
  if (!machineIds.length) return new Map();
  const rows = await tx.$queryRaw<{ machine_id: string; value: string }[]>`
    SELECT DISTINCT ON (r.machine_id) r.machine_id, r.value::text AS value
    FROM machine_meter_readings r LEFT JOIN refuelings f ON f.id = r.refueling_id
    WHERE r.machine_id = ANY(${machineIds}::uuid[]) AND (f.id IS NULL OR f.status = 'confirmado')
    ORDER BY r.machine_id, r.read_at DESC, r.created_at DESC`;
  return new Map(rows.map((r) => [r.machine_id, Number(r.value)]));
}

export async function balances(tx: Tx, tankIds: string[]): Promise<Map<string, number>> {
  if (!tankIds.length) return new Map();
  const rows = await tx.$queryRaw<{ tank_id: string; s: string }[]>`
    SELECT tank_id, SUM(liters)::text AS s FROM stock_movements WHERE tank_id = ANY(${tankIds}::uuid[]) GROUP BY tank_id`;
  return new Map(rows.map((r) => [r.tank_id, Number(r.s)]));
}

/** Última leitura válida da máquina até um instante (para registros com data retroativa ou vindos do offline). */
export async function meterAt(tx: Tx, machineId: string, at: Date): Promise<number | null> {
  const rows = await tx.$queryRaw<{ value: string }[]>`
    SELECT r.value::text AS value
    FROM machine_meter_readings r LEFT JOIN refuelings f ON f.id = r.refueling_id
    WHERE r.machine_id = ${machineId}::uuid AND r.read_at <= ${at} AND (f.id IS NULL OR f.status = 'confirmado')
    ORDER BY r.read_at DESC, r.created_at DESC LIMIT 1`;
  return rows[0] ? Number(rows[0].value) : null;
}
