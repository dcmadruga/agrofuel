import { describe, it, expect } from "vitest";
import { buildDemoState } from "@/data/seed";
import { statement, tankBalance, balancesByTank } from "@/domain/stock";
import { machineIntervals, summarize } from "@/domain/consumption";
import { addRefuel, reverseRefuel, addTransfer, addInventory, addReceipt, setFarmSettings, ValidationError } from "@/data/commands";
import type { Machine, Refueling } from "@/domain/types";

describe("dados de demonstração", () => {
  it("nenhum tanque fica negativo ou acima da capacidade em nenhum momento (40 datas)", () => {
    for (let k = 0; k < 40; k++) {
      const s = buildDemoState(new Date(2026, 0, 1 + k * 9));
      for (const t of s.tanks) {
        for (const m of statement(s.movements, t.id)) {
          expect(m.balanceAfter).toBeGreaterThanOrEqual(-0.01);
          expect(m.balanceAfter).toBeLessThanOrEqual(t.capacity + 0.01);
        }
      }
    }
  });
  it("todo abastecimento tem movimentação de saída com o mesmo volume", () => {
    const s = buildDemoState(new Date(2026, 11, 10));
    for (const r of s.refuelings) {
      const mv = s.movements.find((m) => m.id === r.movementId)!;
      expect(mv.type).toBe("saida_abastecimento");
      expect(mv.liters).toBe(-r.liters);
    }
  });
});

describe("livro de movimentações", () => {
  const s = buildDemoState(new Date(2026, 11, 10));
  const machine = s.machines.find((m) => m.id === "m-t01")!;
  const input = { machineId: machine.id, operatorId: "u-op1", pumpId: "b-1", liters: 100, meter: 999999, fullTank: true };

  it("abastecimento reduz o saldo e o estorno devolve, preservando o original", () => {
    const before = tankBalance(s.movements, "t-sede");
    const [s1, id] = addRefuel(s, input);
    expect(tankBalance(s1.movements, "t-sede")).toBeCloseTo(before - 100, 1);
    const s2 = reverseRefuel(s1, id, "Quantidade digitada errada");
    expect(tankBalance(s2.movements, "t-sede")).toBeCloseTo(before, 1);
    expect(s2.refuelings.find((r) => r.id === id)?.status).toBe("estornado");
    expect(s2.movements.length).toBe(s.movements.length + 2);
  });
  it("bloqueia abastecimento acima do saldo", () => {
    expect(() => addRefuel(s, { ...input, pumpId: "b-2", liters: 300, meter: 999999 })).not.toThrow();
    const bal = tankBalance(s.movements, "t-sede");
    const big = { ...s, machines: s.machines.map((m) => (m.id === machine.id ? { ...m, tankCapacity: 1e9 } : m)) };
    expect(() => addRefuel(big, { ...input, liters: bal + 1 })).toThrow(ValidationError);
  });
  it("regra da fazenda libera abastecimento acima do saldo só com justificativa, e registra auditoria", () => {
    const bal = tankBalance(s.movements, "t-sede");
    const big = { ...s, machines: s.machines.map((m) => (m.id === machine.id ? { ...m, tankCapacity: 1e9 } : m)) };
    const over = { ...input, liters: bal + 50 };
    const liberado = setFarmSettings(big, "f-sc", { insufficientBalance: "liberar_com_justificativa" });
    expect(liberado.audit.at(-1)?.action).toBe("Regra de saldo insuficiente alterada");
    expect(() => addRefuel(liberado, over)).toThrow(/descreva o motivo/);
    const [s1, id] = addRefuel(liberado, { ...over, balanceJustification: "Recebimento de hoje ainda não lançado" });
    expect(tankBalance(s1.movements, "t-sede")).toBeCloseTo(-50, 1);
    expect(s1.refuelings.find((r) => r.id === id)?.balanceOverride?.balanceBefore).toBeCloseTo(bal, 1);
    expect(s1.audit.at(-1)?.action).toBe("Abastecimento liberado acima do saldo");
    // a regra é por fazenda: o Sítio Boa Vista continua bloqueando
    expect(liberado.farmSettings["f-bv"].insufficientBalance).toBe("bloquear");
  });
  it("exige justificativa para leitura menor que a anterior", () => {
    expect(() => addRefuel(s, { ...input, meter: 1 })).toThrow(/Leitura menor/);
    expect(() => addRefuel(s, { ...input, meter: 1, meterJustification: "Horímetro trocado" })).not.toThrow();
  });
  it("transferência gera saída e entrada vinculadas e mantém o total", () => {
    const total = Object.values(balancesByTank(s)).reduce((a, b) => a + b, 0);
    const s1 = addTransfer(s, { fromTankId: "t-sede", toTankId: "t-comboio", liters: 10 });
    const [a, b] = s1.movements.slice(-2);
    expect(a.linkedId).toBe(b.id);
    expect(Object.values(balancesByTank(s1)).reduce((x, y) => x + y, 0)).toBeCloseTo(total, 1);
  });
  it("inventário com ajuste leva o saldo calculado ao medido", () => {
    const s1 = addInventory(s, { tankId: "t-sede", measured: 1234, method: "regua", adjust: true, reason: "Conferência na régua" });
    expect(tankBalance(s1.movements, "t-sede")).toBeCloseTo(1234, 1);
  });
  it("recebimento com divergência exige justificativa", () => {
    const base = { tankId: "t-bv", supplier: "X", document: "NF 1", purchasedLiters: 100, receivedLiters: 98, unitPrice: 6 };
    expect(() => addReceipt(s, base)).toThrow(/justificativa/);
    expect(tankBalance(addReceipt(s, { ...base, divergenceReason: "Régua" }).movements, "t-bv")).toBeCloseTo(tankBalance(s.movements, "t-bv") + 98, 1);
  });
});

describe("consumo por ciclo de tanque cheio", () => {
  const m = { id: "m", meterType: "horimetro" } as Machine;
  const r = (at: string, liters: number, meter: number, fullTank: boolean, status: Refueling["status"] = "confirmado") =>
    ({ id: at, machineId: "m", at, liters, meter, fullTank, status }) as Refueling;

  it("soma parciais dentro do ciclo e divide pelas horas", () => {
    const iv = machineIntervals(m, [r("1", 300, 100, true), r("2", 50, 105, false), r("3", 150, 120, true)]);
    expect(iv).toHaveLength(1);
    expect(iv[0].liters).toBe(200);
    expect(iv[0].rate).toBe(10);
  });
  it("ignora estornados e informa quando não há ciclo fechado", () => {
    const iv = machineIntervals(m, [r("1", 300, 100, true), r("2", 150, 120, true, "estornado")]);
    expect(iv).toHaveLength(0);
    expect(summarize(m, iv).rate).toBeNull();
  });
});
