import type { DemoState, ID, StockMovement, MovementType } from "./types";

/** Saldo derivado do livro de movimentações (nunca armazenado). */
export function tankBalance(movements: StockMovement[], tankId: ID, until?: string): number {
  let sum = 0;
  for (const m of movements) {
    if (m.tankId !== tankId) continue;
    if (until && m.at > until) continue;
    sum += m.liters;
  }
  return round1(sum);
}

export function balancesByTank(state: DemoState): Record<ID, number> {
  const out: Record<ID, number> = {};
  for (const t of state.tanks) out[t.id] = 0;
  for (const m of state.movements) out[m.tankId] = (out[m.tankId] ?? 0) + m.liters;
  for (const k of Object.keys(out)) out[k] = round1(out[k]);
  return out;
}

/** Extrato de um tanque com saldo após cada movimento, do mais recente ao mais antigo. */
export function statement(movements: StockMovement[], tankId: ID) {
  const ms = movements.filter((m) => m.tankId === tankId).sort((a, b) => a.at.localeCompare(b.at));
  let run = 0;
  const rows = ms.map((m) => {
    run += m.liters;
    return { ...m, balanceAfter: round1(run) };
  });
  return rows.reverse();
}

export const movementLabel: Record<MovementType, string> = {
  entrada_recebimento: "Entrada por recebimento",
  saida_abastecimento: "Saída por abastecimento",
  transferencia_saida: "Transferência (saída)",
  transferencia_entrada: "Transferência (entrada)",
  ajuste_positivo: "Ajuste positivo",
  ajuste_negativo: "Ajuste negativo",
  estorno: "Estorno",
  saldo_anterior: "Saldo anterior (histórico resumido)",
};

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

/** Custo médio ponderado por litro das entradas de um conjunto de recebimentos. */
export function weightedAvgPrice(receipts: { receivedLiters: number; unitPrice: number }[]): number | null {
  const liters = receipts.reduce((s, r) => s + r.receivedLiters, 0);
  if (!liters) return null;
  return receipts.reduce((s, r) => s + r.receivedLiters * r.unitPrice, 0) / liters;
}
