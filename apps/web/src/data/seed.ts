// Gerador de dados de demonstração. Tudo aqui é FICTÍCIO.
// Simula 90 dias de operação de forma coerente: o estoque de cada tanque
// é sempre a soma das movimentações e nunca fica negativo.
import type {
  DemoState, Machine, Refueling, StockMovement, Receipt, Transfer, InventoryCount, ID,
} from "@/domain/types";
import { tankBalance } from "@/domain/stock";

export const DEMO_VERSION = 1;
const DAYS = 90;

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function emptyState(base: DemoState): DemoState {
  return {
    ...base, tanks: [], pumps: [], machines: [], movements: [], refuelings: [], receipts: [],
    transfers: [], inventories: [], devices: [], audit: [],
  };
}

export function buildDemoState(today = new Date()): DemoState {
  const rand = rng(20261209);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  let seq = 0;
  const id = (p: string) => `${p}-${(++seq).toString(36)}`;

  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - DAYS);
  const at = (day: number, hour: number, min = 0) =>
    new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, hour, min).toISOString();

  const company = { id: "co-1", name: "Agropecuária Horizonte (demonstração)" };
  const farms = [
    { id: "f-sc", companyId: company.id, name: "Fazenda Santa Clara", city: "Rio Verde – GO", tag: "FAZ", code: "STA CLARA" },
    { id: "f-bv", companyId: company.id, name: "Sítio Boa Vista", city: "Montividiu – GO", tag: "SÍTIO", code: "BOA VISTA" },
  ];
  const products = [
    { id: "p-s10", name: "Diesel S10", unit: "L" as const },
    { id: "p-s500", name: "Diesel S500", unit: "L" as const },
  ];
  const operators = [
    { id: "u-gestor", farmIds: ["f-sc", "f-bv"], name: "Marina Costa", role: "gestor" as const },
    { id: "u-resp", farmIds: ["f-sc"], name: "Paulo Henrique", role: "responsavel" as const },
    { id: "u-op1", farmIds: ["f-sc"], name: "João Batista", role: "operador" as const },
    { id: "u-op2", farmIds: ["f-sc"], name: "Edson Ferreira", role: "operador" as const },
    { id: "u-op3", farmIds: ["f-sc", "f-bv"], name: "Valdir Souza", role: "motorista" as const },
    { id: "u-op4", farmIds: ["f-bv"], name: "Ana Lúcia Prado", role: "operador" as const },
  ];
  const activities = [
    { id: "a-colheita", name: "Colheita" },
    { id: "a-preparo", name: "Preparo de solo" },
    { id: "a-plantio", name: "Plantio" },
    { id: "a-pulv", name: "Pulverização" },
    { id: "a-transp", name: "Transporte" },
  ];
  const tanks = [
    { id: "t-sede", farmId: "f-sc", name: "Tanque Sede", productId: "p-s10", capacity: 15000, minLevel: 3000, location: "Galpão de máquinas" },
    { id: "t-comboio", farmId: "f-sc", name: "Comboio", productId: "p-s10", capacity: 3000, minLevel: 600, location: "Móvel (campo)" },
    { id: "t-bv", farmId: "f-bv", name: "Tanque Principal", productId: "p-s500", capacity: 6000, minLevel: 1500, location: "Sede do sítio" },
  ];
  const pumps = [
    { id: "b-1", farmId: "f-sc", tankId: "t-sede", name: "Bomba 1", measurement: "manual" as const },
    { id: "b-2", farmId: "f-sc", tankId: "t-comboio", name: "Bomba Comboio", measurement: "manual" as const },
    { id: "b-3", farmId: "f-bv", tankId: "t-bv", name: "Bomba BV", measurement: "manual" as const },
  ];
  const created = at(0, 7);
  const machines: Machine[] = [
    { id: "m-t01", farmId: "f-sc", code: "T01", name: "Trator 6155J", type: "trator", brand: "John Deere", model: "6155J", year: 2021, productId: "p-s10", meterType: "horimetro", tankCapacity: 330, active: true, initialMeter: 3120, createdAt: created },
    { id: "m-t02", farmId: "f-sc", code: "T02", name: "Trator MF 7719", type: "trator", brand: "Massey Ferguson", model: "7719", year: 2019, productId: "p-s10", meterType: "horimetro", tankCapacity: 305, active: true, initialMeter: 5410, createdAt: created },
    { id: "m-c01", farmId: "f-sc", code: "C01", name: "Colheitadeira 7250", type: "colheitadeira", brand: "Case IH", model: "Axial-Flow 7250", year: 2020, productId: "p-s10", meterType: "horimetro", tankCapacity: 950, active: true, initialMeter: 2210, createdAt: created },
    { id: "m-p01", farmId: "f-sc", code: "P01", name: "Pulverizador Uniport", type: "pulverizador", brand: "Jacto", model: "Uniport 3030", year: 2022, productId: "p-s10", meterType: "horimetro", tankCapacity: 230, active: true, initialMeter: 1460, createdAt: created },
    { id: "m-cm01", farmId: "f-sc", code: "CM01", name: "Caminhão Constellation", type: "caminhao", brand: "Volkswagen", model: "Constellation 24.280", year: 2018, productId: "p-s10", meterType: "hodometro", tankCapacity: 400, active: true, initialMeter: 184300, createdAt: created },
    { id: "m-t03", farmId: "f-bv", code: "T03", name: "Trator Valtra A134", type: "trator", brand: "Valtra", model: "A134", year: 2016, productId: "p-s500", meterType: "horimetro", tankCapacity: 200, active: true, initialMeter: 7820, createdAt: created },
    { id: "m-g01", farmId: "f-bv", code: "G01", name: "Gerador da sede", type: "outro", brand: "Branco", model: "BD-8000", year: 2015, productId: "p-s500", meterType: "nenhum", tankCapacity: 25, active: true, initialMeter: 0, createdAt: created, notes: "Sem medidor: não entra nos indicadores de consumo." },
  ];
  const profile: Record<ID, { rate: number; work: [number, number]; ops: ID[]; pump: (d: number) => ID; acts: (d: number) => ID | null }> = {
    "m-t01": { rate: 17.5, work: [5, 10], ops: ["u-op1", "u-op2"], pump: () => (rand() < 0.6 ? "b-2" : "b-1"), acts: (d) => (d < 30 ? null : d < 60 ? (rand() < 0.5 ? "a-preparo" : "a-plantio") : "a-plantio") },
    "m-t02": { rate: 15.8, work: [4, 9], ops: ["u-op2", "u-op1"], pump: () => (rand() < 0.6 ? "b-2" : "b-1"), acts: (d) => (d < 30 ? "a-transp" : d < 60 ? "a-preparo" : rand() < 0.5 ? "a-plantio" : "a-pulv") },
    "m-c01": { rate: 31, work: [7, 12], ops: ["u-op1"], pump: () => "b-2", acts: (d) => (d < 32 ? "a-colheita" : null) },
    "m-p01": { rate: 13.6, work: [4, 9], ops: ["u-op2"], pump: () => "b-1", acts: (d) => (d < 40 ? null : "a-pulv") },
    "m-cm01": { rate: 0.38, work: [60, 260], ops: ["u-op3"], pump: () => "b-1", acts: () => "a-transp" },
    "m-t03": { rate: 10.9, work: [3, 8], ops: ["u-op4", "u-op3"], pump: () => "b-3", acts: (d) => (d < 45 ? "a-preparo" : "a-plantio") },
    "m-g01": { rate: 1.6, work: [3, 6], ops: ["u-op4"], pump: () => "b-3", acts: () => null },
  };

  const movements: StockMovement[] = [];
  const refuelings: Refueling[] = [];
  const receipts: Receipt[] = [];
  const transfers: Transfer[] = [];
  const inventories: InventoryCount[] = [];
  const bal = (tankId: ID) => tankBalance(movements, tankId);

  const suppliers = ["Distribuidora Cerrado Combustíveis", "Posto Rodovia BR-060", "Petro Sul Distribuidora"];
  const receive = (day: number, tankId: ID, liters: number, divergence = 0) => {
    const t = tanks.find((x) => x.id === tankId)!;
    const rid = id("rc");
    const mid = id("mv");
    const received = liters - divergence;
    const price = t.productId === "p-s10" ? between(5.92, 6.28) : between(5.71, 6.02);
    receipts.push({
      id: rid, farmId: t.farmId, tankId, supplier: pick(suppliers), document: `NF-e ${Math.floor(between(10000, 99999))}`,
      purchasedLiters: liters, receivedLiters: received, unitPrice: Math.round(price * 100) / 100,
      divergenceReason: divergence ? "Volume medido na régua abaixo do faturado; diferença reclamada ao fornecedor." : undefined,
      at: at(day, 10, Math.floor(between(0, 50))), byId: "u-resp", movementId: mid,
    });
    movements.push({ id: mid, farmId: t.farmId, tankId, type: "entrada_recebimento", liters: received, at: at(day, 10, 55), byId: "u-resp", ref: { kind: "recebimento", id: rid } });
  };
  const transfer = (day: number, from: ID, to: ID, liters: number, hour = 6) => {
    const tid = id("tr");
    const a = id("mv"); const b = id("mv");
    const ts = at(day, hour, 10);
    transfers.push({ id: tid, farmId: "f-sc", fromTankId: from, toTankId: to, liters, at: ts, byId: "u-resp", reason: "Reabastecimento do comboio" });
    movements.push({ id: a, farmId: "f-sc", tankId: from, type: "transferencia_saida", liters: -liters, at: ts, byId: "u-resp", ref: { kind: "transferencia", id: tid }, linkedId: b });
    movements.push({ id: b, farmId: "f-sc", tankId: to, type: "transferencia_entrada", liters, at: ts, byId: "u-resp", ref: { kind: "transferencia", id: tid }, linkedId: a });
  };

  // Estoque inicial
  receive(0, "t-sede", 12000);
  receive(0, "t-bv", 4500);
  transfer(0, "t-sede", "t-comboio", 2600, 11);

  const level: Record<ID, number> = {};
  const meter: Record<ID, number> = {};
  for (const m of machines) { level[m.id] = m.tankCapacity * between(0.55, 0.95); meter[m.id] = m.initialMeter; }
  // primeiro abastecimento de cada máquina é tanque cheio, para abrir ciclo
  const firstFill: Record<ID, boolean> = {};

  for (let d = 1; d <= DAYS; d++) {
    const dow = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d).getDay();
    // logística de estoque no início do dia
    if (bal("t-comboio") < 900) transfer(d, "t-sede", "t-comboio", Math.round((2900 - bal("t-comboio")) / 10) * 10);
    if (bal("t-sede") < 4200) receive(d, "t-sede", 10000, d > 40 && d < 50 ? 85 : 0);
    if (bal("t-bv") < 1300 && d < DAYS - 9) receive(d, "t-bv", 4000);

    for (const m of machines) {
      const p = profile[m.id];
      const act = p.acts(d - 1);
      const works = (act !== null || m.id === "m-g01") && dow !== 0 && rand() < (dow === 6 ? 0.45 : 0.85);
      if (works) {
        const amount = between(p.work[0], p.work[1]);
        level[m.id] -= amount * p.rate * between(0.92, 1.08);
        meter[m.id] += m.meterType === "nenhum" ? 0 : amount;
      }
      if (level[m.id] < m.tankCapacity * 0.32 || (!firstFill[m.id] && d === 1)) {
        const pumpId = p.pump(d);
        const pump = pumps.find((x) => x.id === pumpId)!;
        const missing = m.tankCapacity - Math.max(level[m.id], 0);
        const full = !firstFill[m.id] || rand() < 0.86;
        let liters = Math.round((full ? missing : missing * between(0.4, 0.7)) * 10) / 10;
        const avail = bal(pump.tankId) - 50;
        let fullTank = full;
        if (liters > avail) { liters = Math.max(Math.floor(avail), 0); fullTank = false; }
        if (liters < 5) continue;
        const rid = id("ab"); const mid = id("mv");
        const ts = at(d, rand() < 0.6 ? 6 : 17, Math.floor(between(0, 59)));
        const opId = pick(p.ops);
        refuelings.push({
          id: rid, farmId: m.farmId, machineId: m.id, operatorId: opId, tankId: pump.tankId, pumpId, productId: m.productId,
          liters, meter: m.meterType === "nenhum" ? null : Math.round(meter[m.id] * 10) / 10, fullTank,
          activityId: act ?? undefined, at: ts, source: "manual", movementId: mid, status: "confirmado",
        });
        movements.push({ id: mid, farmId: m.farmId, tankId: pump.tankId, type: "saida_abastecimento", liters: -liters, at: ts, byId: opId, ref: { kind: "abastecimento", id: rid } });
        level[m.id] += liters;
        firstFill[m.id] = true;
      }
    }

    // Inventário mensal por tanque
    if (d === 30 || d === 60 || d === DAYS - 2) {
      for (const t of tanks) {
        const ts = at(d, 18, 30);
        const calc = tankBalance(movements, t.id, ts);
        const isBad = d === DAYS - 2 && t.id === "t-sede";
        const diffPct = isBad ? -0.011 : between(-0.003, 0.002);
        const measured = Math.round(calc * (1 + diffPct));
        const inv: InventoryCount = { id: id("in"), farmId: t.farmId, tankId: t.id, at: ts, byId: "u-resp", method: "regua", measured, calculated: calc };
        if (d === 60 && t.id === "t-comboio") {
          const mid = id("mv");
          inv.adjustmentMovementId = mid;
          inv.reason = "Diferença confirmada na régua após conferência com o gestor.";
          movements.push({ id: mid, farmId: t.farmId, tankId: t.id, type: measured - calc >= 0 ? "ajuste_positivo" : "ajuste_negativo", liters: measured - calc, at: at(d, 18, 45), byId: "u-gestor", reason: inv.reason, ref: { kind: "inventario", id: inv.id } });
        }
        inventories.push(inv);
      }
    }
  }

  // Um abastecimento corrigido por estorno + novo lançamento (demonstra auditoria)
  // do Tanque Sede, que tem folga de capacidade para receber o estorno
  const target = refuelings.filter((r) => r.machineId === "m-t02" && r.tankId === "t-sede").at(-2);
  const audit: DemoState["audit"] = [];
  if (target) {
    const mid = id("mv");
    const ts = new Date(new Date(target.at).getTime() + 3 * 3600e3).toISOString();
    target.status = "estornado";
    target.reversal = { at: ts, byId: "u-gestor", reason: "Máquina lançada errada (era o T01). Corrigido em novo registro.", movementId: mid };
    movements.push({ id: mid, farmId: target.farmId, tankId: target.tankId, type: "estorno", liters: target.liters, at: ts, byId: "u-gestor", reason: target.reversal.reason, ref: { kind: "estorno", id: target.id }, reversesId: target.movementId });
    audit.push({ id: id("au"), at: ts, byId: "u-gestor", action: "Estorno de abastecimento", entity: "abastecimento", entityId: target.id, detail: target.reversal.reason });
  }

  return {
    version: DEMO_VERSION, company, farms, products, operators, activities, tanks, pumps, machines,
    movements, refuelings, receipts, transfers, inventories,
    devices: [
      { id: "d-1", farmId: "f-sc", name: "Medidor de vazão da Bomba 1", kind: "medidor", pumpId: "b-1", tankId: "t-sede", manufacturer: "A definir (equipamento piloto)", model: "A definir", serial: "—", protocol: "A definir", createdAt: at(DAYS - 5, 9) },
      { id: "d-2", farmId: "f-sc", name: "Sensor de nível do Tanque Sede", kind: "sensor_nivel", tankId: "t-sede", manufacturer: "A definir (equipamento piloto)", model: "A definir", serial: "—", protocol: "A definir", createdAt: at(DAYS - 5, 9, 20) },
    ],
    audit,
    farmSettings: { "f-sc": { insufficientBalance: "bloquear" }, "f-bv": { insufficientBalance: "bloquear" } },
    currentUserId: "u-gestor",
  };
}
