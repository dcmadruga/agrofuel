import type { ID, Machine, Refueling } from "./types";

/**
 * Método de consumo do protótipo: ciclo de tanque cheio.
 * Um intervalo vai de um abastecimento "tanque cheio" até o próximo "tanque cheio".
 * Litros consumidos = soma dos abastecimentos depois do primeiro até o segundo (inclusive).
 * Horas (ou km) = diferença de medidor entre os dois.
 * Abastecimentos parciais entram no intervalo, mas não o fecham.
 */
export interface ConsumptionInterval {
  machineId: ID;
  start: string;
  end: string;
  liters: number;
  meterDelta: number;
  rate: number; // L/h ou L/km
  activityId?: ID;
}

export function machineIntervals(machine: Machine, refuelings: Refueling[]): ConsumptionInterval[] {
  if (machine.meterType === "nenhum") return [];
  const fills = refuelings
    .filter((r) => r.machineId === machine.id && r.status === "confirmado" && r.meter != null)
    .sort((a, b) => a.at.localeCompare(b.at));
  const out: ConsumptionInterval[] = [];
  let open: Refueling | null = null;
  let acc = 0;
  for (const f of fills) {
    if (!open) {
      if (f.fullTank) { open = f; acc = 0; }
      continue;
    }
    acc += f.liters;
    if (f.fullTank) {
      const delta = (f.meter as number) - (open.meter as number);
      if (delta > 0) {
        out.push({ machineId: machine.id, start: open.at, end: f.at, liters: acc, meterDelta: delta, rate: acc / delta, activityId: f.activityId });
      }
      open = f; acc = 0;
    }
  }
  return out;
}

export interface ConsumptionSummary {
  machineId: ID;
  intervals: number;
  liters: number;
  meterDelta: number;
  rate: number | null; // null = não calculável com confiabilidade
  reason?: string;
}

export function summarize(machine: Machine, intervals: ConsumptionInterval[]): ConsumptionSummary {
  if (machine.meterType === "nenhum") return { machineId: machine.id, intervals: 0, liters: 0, meterDelta: 0, rate: null, reason: "Máquina sem medidor" };
  if (!intervals.length) return { machineId: machine.id, intervals: 0, liters: 0, meterDelta: 0, rate: null, reason: "Nenhum ciclo de tanque cheio fechado no período" };
  const liters = intervals.reduce((s, i) => s + i.liters, 0);
  const meterDelta = intervals.reduce((s, i) => s + i.meterDelta, 0);
  return { machineId: machine.id, intervals: intervals.length, liters, meterDelta, rate: liters / meterDelta };
}

export function lastMeter(machine: Machine, refuelings: Refueling[]): number {
  let best = machine.initialMeter;
  let bestAt = "";
  for (const r of refuelings) {
    if (r.machineId !== machine.id || r.status !== "confirmado" || r.meter == null) continue;
    if (r.at > bestAt) { bestAt = r.at; best = r.meter; }
  }
  return best;
}

export const rateUnit = (m: Machine) => (m.meterType === "hodometro" ? "L/km" : "L/h");
export const meterUnit = (m: Machine) => (m.meterType === "hodometro" ? "km" : m.meterType === "horimetro" ? "h" : "");
