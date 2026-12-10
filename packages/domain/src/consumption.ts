// Consumo por ciclo de tanque cheio (método documentado em docs/arquitetura.md).
// Um intervalo vai de um abastecimento "tanque cheio" até o próximo "tanque cheio".
// Litros = soma dos abastecimentos depois do primeiro até o segundo (inclusive).
// Horas/km = diferença de medidor entre os dois. Parciais entram, mas não fecham o ciclo.
// Abastecimento não é consumo: sem ciclo fechado, o indicador fica "não calculável".
import type { MeterType } from "./operation.js";

export interface FillRecord {
  id: string;
  occurredAt: string | Date;
  liters: number;
  meter: number | null;
  fullTank: boolean;
  status: "confirmado" | "estornado";
  activityId?: string | null;
}

export interface ConsumptionInterval {
  startId: string; endId: string;
  start: string; end: string;
  liters: number; meterDelta: number; rate: number;
  activityId?: string | null;
}

export interface ConsumptionSummary {
  intervals: number; liters: number; meterDelta: number;
  /** null = não calculável com confiabilidade (ver `reason`). */
  rate: number | null;
  reason?: string;
}

const iso = (d: string | Date) => (typeof d === "string" ? d : d.toISOString());

export function consumptionIntervals(meterType: MeterType, fills: FillRecord[]): ConsumptionInterval[] {
  if (meterType === "nenhum") return [];
  const valid = fills
    .filter((f) => f.status === "confirmado" && f.meter != null)
    .sort((a, b) => iso(a.occurredAt).localeCompare(iso(b.occurredAt)));
  const out: ConsumptionInterval[] = [];
  let open: FillRecord | null = null;
  let acc = 0;
  for (const f of valid) {
    if (!open) {
      if (f.fullTank) { open = f; acc = 0; }
      continue;
    }
    acc += f.liters;
    if (f.fullTank) {
      const delta = (f.meter as number) - (open.meter as number);
      if (delta > 0) {
        out.push({ startId: open.id, endId: f.id, start: iso(open.occurredAt), end: iso(f.occurredAt), liters: round2(acc), meterDelta: round2(delta), rate: acc / delta, activityId: f.activityId });
      }
      open = f; acc = 0;
    }
  }
  return out;
}

export function summarizeConsumption(meterType: MeterType, intervals: ConsumptionInterval[]): ConsumptionSummary {
  if (meterType === "nenhum") return { intervals: 0, liters: 0, meterDelta: 0, rate: null, reason: "Máquina sem medidor" };
  if (!intervals.length) return { intervals: 0, liters: 0, meterDelta: 0, rate: null, reason: "Nenhum ciclo de tanque cheio fechado no período" };
  const liters = intervals.reduce((s, i) => s + i.liters, 0);
  const meterDelta = intervals.reduce((s, i) => s + i.meterDelta, 0);
  return { intervals: intervals.length, liters: round2(liters), meterDelta: round2(meterDelta), rate: liters / meterDelta };
}

/** Custo médio ponderado por litro (método de custo adotado até decisão em contrário). */
export function weightedAveragePrice(entries: { liters: number; unitPrice: number }[]): number | null {
  const l = entries.reduce((s, e) => s + e.liters, 0);
  return l > 0 ? entries.reduce((s, e) => s + e.liters * e.unitPrice, 0) / l : null;
}

/** Quantidades em centésimos de litro, para comparar sem erro de ponto flutuante. */
export const toCents = (n: number) => Math.round(n * 100);
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const rateUnit = (m: MeterType) => (m === "hodometro" ? "L/km" : "L/h");
