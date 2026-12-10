import { describe, it, expect } from "vitest";
import {
  can, ROLES, consumptionIntervals, summarizeConsumption, weightedAveragePrice,
  createRefuelingSchema, createInventorySchema, createMachineSchema, createTankSchema, type FillRecord,
} from "./index.js";

const f = (id: string, day: number, liters: number, meter: number | null, fullTank: boolean, status: FillRecord["status"] = "confirmado"): FillRecord =>
  ({ id, occurredAt: new Date(Date.UTC(2026, 10, day)), liters, meter, fullTank, status });

describe("permissões da operação", () => {
  it("operador abastece, mas não estorna nem ajusta", () => {
    expect(can("operador", "refueling.create")).toBe(true);
    expect(can("operador", "refueling.reverse")).toBe(false);
    expect(can("operador", "stock.adjust")).toBe(false);
  });
  it("responsável recebe e mede, mas ajuste exige gestor ou admin", () => {
    expect(can("responsavel", "stock.receive")).toBe(true);
    expect(can("responsavel", "stock.inventory")).toBe(true);
    expect(can("responsavel", "stock.adjust")).toBe(false);
    expect(ROLES.filter((r) => can(r, "stock.adjust"))).toEqual(["admin", "gestor"]);
  });
  it("técnico não movimenta estoque", () => {
    for (const p of ["stock.receive", "stock.transfer", "refueling.create"] as const) expect(can("tecnico", p)).toBe(false);
  });
});

describe("consumo por ciclo de tanque cheio", () => {
  it("parciais entram no ciclo, mas não o fecham", () => {
    const iv = consumptionIntervals("horimetro", [f("a", 1, 300, 1000, true), f("b", 2, 80, 1006, false), f("c", 3, 120, 1020, true)]);
    expect(iv).toHaveLength(1);
    expect(iv[0]).toMatchObject({ startId: "a", endId: "c", liters: 200, meterDelta: 20, rate: 10 });
  });
  it("estornados e sem leitura ficam de fora", () => {
    const iv = consumptionIntervals("horimetro", [f("a", 1, 300, 1000, true), f("x", 2, 999, 1010, true, "estornado"), f("c", 3, 150, 1015, true)]);
    expect(iv[0].liters).toBe(150);
  });
  it("sem ciclo fechado o indicador não é calculado", () => {
    const s = summarizeConsumption("horimetro", consumptionIntervals("horimetro", [f("a", 1, 300, 1000, true)]));
    expect(s.rate).toBeNull();
    expect(s.reason).toMatch(/ciclo/);
    expect(summarizeConsumption("nenhum", []).reason).toMatch(/sem medidor/);
  });
  it("custo médio ponderado", () => {
    expect(weightedAveragePrice([{ liters: 1000, unitPrice: 6 }, { liters: 3000, unitPrice: 6.4 }])).toBeCloseTo(6.3);
    expect(weightedAveragePrice([])).toBeNull();
  });
});

describe("esquemas da operação", () => {
  const base = { machineId: crypto.randomUUID(), operatorId: crypto.randomUUID(), pumpId: crypto.randomUUID() };
  it("litros positivos com até 2 casas", () => {
    expect(createRefuelingSchema.safeParse({ ...base, liters: 0 }).success).toBe(false);
    expect(createRefuelingSchema.safeParse({ ...base, liters: 10.555 }).success).toBe(false);
    expect(createRefuelingSchema.safeParse({ ...base, liters: 10.55 }).success).toBe(true);
  });
  it("data no futuro é recusada", () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect(createRefuelingSchema.safeParse({ ...base, liters: 10, occurredAt: tomorrow }).success).toBe(false);
  });
  it("ajuste de inventário exige motivo", () => {
    expect(createInventorySchema.safeParse({ tankId: base.pumpId, method: "regua", measured: 10, adjust: true }).success).toBe(false);
    expect(createInventorySchema.safeParse({ tankId: base.pumpId, method: "regua", measured: 10, adjust: true, reason: "Régua conferida duas vezes" }).success).toBe(true);
  });
  it("máquina com medidor exige leitura inicial; tanque com mínimo acima da capacidade é recusado", () => {
    const m = { farmId: base.pumpId, code: "t01", name: "Trator", type: "trator", productId: base.pumpId, meterType: "horimetro", tankCapacity: 300 };
    expect(createMachineSchema.safeParse(m).success).toBe(false);
    expect(createMachineSchema.parse({ ...m, initialMeter: 100 }).code).toBe("T01");
    expect(createTankSchema.safeParse({ farmId: base.pumpId, productId: base.pumpId, name: "Sede", capacity: 100, minLevel: 200 }).success).toBe(false);
  });
});
