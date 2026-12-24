// Comandos do protótipo. Cada comando valida, grava o registro e a
// movimentação juntos (equivalente à transação da Fase 4) e registra auditoria.
import { defaultFarmSettings, type DemoState, type FarmSettings, type ID, type Machine, type Device, type InventoryCount } from "@/domain/types";
import { tankBalance, round1 } from "@/domain/stock";
import { lastMeter } from "@/domain/consumption";

export class ValidationError extends Error {
  constructor(public fields: Record<string, string>) { super(Object.values(fields)[0]); }
}

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();

function audit(s: DemoState, action: string, entity: string, entityId: ID, detail?: string): DemoState["audit"] {
  return [...s.audit, { id: uid("au"), at: now(), byId: s.currentUserId, action, entity, entityId, detail }];
}

export interface RefuelInput {
  machineId: ID; operatorId: ID; pumpId: ID; liters: number | null; meter: number | null;
  fullTank: boolean; activityId?: ID; notes?: string; meterJustification?: string;
  /** Obrigatória quando a quantidade passa do saldo e a fazenda libera com justificativa. */
  balanceJustification?: string;
}

export const farmSettings = (s: DemoState, farmId: ID): FarmSettings => s.farmSettings?.[farmId] ?? defaultFarmSettings;

export function validateRefuel(s: DemoState, i: RefuelInput) {
  const e: Record<string, string> = {};
  const m = s.machines.find((x) => x.id === i.machineId);
  const pump = s.pumps.find((x) => x.id === i.pumpId);
  if (!m) e.machineId = "Selecione a máquina.";
  if (!i.operatorId) e.operatorId = "Selecione o operador.";
  if (!pump) e.pumpId = "Selecione a bomba.";
  if (i.liters == null || isNaN(i.liters)) e.liters = "Informe a quantidade em litros.";
  else if (i.liters <= 0) e.liters = "A quantidade deve ser maior que zero.";
  const warnings: string[] = [];
  let overBalance: { balance: number; tankName: string } | null = null;
  if (m && pump) {
    const tank = s.tanks.find((t) => t.id === pump.tankId)!;
    if (tank.productId !== m.productId) {
      const pn = (id: ID) => s.products.find((p) => p.id === id)?.name;
      e.pumpId = `Esta bomba tem ${pn(tank.productId)}, mas a máquina usa ${pn(m.productId)}.`;
    }
    const bal = tankBalance(s.movements, tank.id);
    if (i.liters && i.liters > bal) {
      if (farmSettings(s, tank.farmId).insufficientBalance === "bloquear") {
        e.liters = `Saldo insuficiente no ${tank.name}: ${fmtL(bal)} disponíveis. A liberação pode ser ativada nas regras de estoque da fazenda.`;
      } else {
        overBalance = { balance: bal, tankName: tank.name };
        if ((i.balanceJustification?.trim().length ?? 0) < 10) e.balanceJustification = "Quantidade acima do saldo calculado: descreva o motivo (mín. 10 caracteres).";
      }
    }
    if (i.liters && i.liters > m.tankCapacity * 1.05) e.liters = `Acima da capacidade do tanque da máquina (${fmtL(m.tankCapacity)}).`;
  }
  if (m && m.meterType !== "nenhum") {
    const last = lastMeter(m, s.refuelings);
    const unit = m.meterType === "hodometro" ? "km" : "h";
    if (i.meter == null || isNaN(i.meter)) e.meter = `Informe a leitura do ${m.meterType === "hodometro" ? "hodômetro" : "horímetro"}.`;
    else if (i.meter < last && !i.meterJustification?.trim()) e.meter = `Leitura menor que a última (${last.toLocaleString("pt-BR")} ${unit}). Corrija ou informe uma justificativa.`;
    else if (i.meter - last > (m.meterType === "hodometro" ? 3000 : 200)) warnings.push(`Salto grande desde a última leitura (+${round1(i.meter - last).toLocaleString("pt-BR")} ${unit}). Confira antes de confirmar.`);
  }
  if (overBalance) warnings.push(`Acima do saldo calculado do ${overBalance.tankName} (${fmtL(overBalance.balance)}). O saldo ficará negativo até um recebimento ou inventário.`);
  return { errors: e, warnings, overBalance };
}

export function addRefuel(s: DemoState, i: RefuelInput): [DemoState, ID] {
  const { errors } = validateRefuel(s, i);
  if (Object.keys(errors).length) throw new ValidationError(errors);
  const m = s.machines.find((x) => x.id === i.machineId)!;
  const pump = s.pumps.find((x) => x.id === i.pumpId)!;
  const id = uid("ab"); const mid = uid("mv"); const at = now();
  const liters = round1(i.liters!);
  const balanceBefore = tankBalance(s.movements, pump.tankId);
  const override = liters > balanceBefore ? { balanceBefore, justification: i.balanceJustification!.trim() } : undefined;
  return [{
    ...s,
    refuelings: [...s.refuelings, {
      id, farmId: m.farmId, machineId: m.id, operatorId: i.operatorId, tankId: pump.tankId, pumpId: pump.id, productId: m.productId,
      liters, meter: m.meterType === "nenhum" ? null : i.meter, fullTank: i.fullTank, activityId: i.activityId || undefined,
      at, source: "manual", notes: i.notes?.trim() || undefined, meterJustification: i.meterJustification?.trim() || undefined,
      movementId: mid, status: "confirmado", balanceOverride: override,
    }],
    movements: [...s.movements, { id: mid, farmId: m.farmId, tankId: pump.tankId, type: "saida_abastecimento", liters: -liters, at, byId: i.operatorId, ref: { kind: "abastecimento", id } }],
    audit: override
      ? audit(s, "Abastecimento liberado acima do saldo", "abastecimento", id, `${m.code} · ${fmtL(liters)} com saldo de ${fmtL(balanceBefore)} · ${override.justification}`)
      : audit(s, "Abastecimento registrado", "abastecimento", id, `${m.code} · ${fmtL(liters)}`),
  }, id];
}

export function setFarmSettings(s: DemoState, farmId: ID, settings: FarmSettings): DemoState {
  const before = farmSettings(s, farmId);
  if (before.insufficientBalance === settings.insufficientBalance) return s;
  const label = (p: FarmSettings["insufficientBalance"]) => (p === "bloquear" ? "bloquear" : "liberar com justificativa");
  return {
    ...s,
    farmSettings: { ...s.farmSettings, [farmId]: settings },
    audit: audit(s, "Regra de saldo insuficiente alterada", "propriedade", farmId, `${label(before.insufficientBalance)} → ${label(settings.insufficientBalance)}`),
  };
}

export function reverseRefuel(s: DemoState, refuelId: ID, reason: string): DemoState {
  const r = s.refuelings.find((x) => x.id === refuelId);
  if (!r || r.status !== "confirmado") throw new ValidationError({ reason: "Este abastecimento já foi estornado." });
  if (reason.trim().length < 10) throw new ValidationError({ reason: "Descreva o motivo com pelo menos 10 caracteres." });
  const mid = uid("mv"); const at = now();
  return {
    ...s,
    refuelings: s.refuelings.map((x) => x.id === refuelId ? { ...x, status: "estornado", reversal: { at, byId: s.currentUserId, reason: reason.trim(), movementId: mid } } : x),
    movements: [...s.movements, { id: mid, farmId: r.farmId, tankId: r.tankId, type: "estorno", liters: r.liters, at, byId: s.currentUserId, reason: reason.trim(), ref: { kind: "estorno", id: r.id }, reversesId: r.movementId }],
    audit: audit(s, "Estorno de abastecimento", "abastecimento", r.id, reason.trim()),
  };
}

export interface ReceiptInput { tankId: ID; supplier: string; document: string; purchasedLiters: number | null; receivedLiters: number | null; unitPrice: number | null; divergenceReason?: string }

export function addReceipt(s: DemoState, i: ReceiptInput): DemoState {
  const e: Record<string, string> = {};
  const t = s.tanks.find((x) => x.id === i.tankId);
  if (!t) e.tankId = "Selecione o tanque de destino.";
  if (!i.supplier.trim()) e.supplier = "Informe o fornecedor.";
  if (!i.document.trim()) e.document = "Informe o documento (ex.: número da NF-e).";
  if (!i.purchasedLiters || i.purchasedLiters <= 0) e.purchasedLiters = "Informe os litros comprados.";
  if (!i.receivedLiters || i.receivedLiters <= 0) e.receivedLiters = "Informe os litros recebidos.";
  if (!i.unitPrice || i.unitPrice <= 0) e.unitPrice = "Informe o preço por litro.";
  if (t && i.receivedLiters && tankBalance(s.movements, t.id) + i.receivedLiters > t.capacity)
    e.receivedLiters = `Ultrapassa a capacidade do ${t.name} (livre: ${fmtL(t.capacity - tankBalance(s.movements, t.id))}).`;
  if (i.purchasedLiters && i.receivedLiters && i.purchasedLiters !== i.receivedLiters && !i.divergenceReason?.trim())
    e.divergenceReason = "Comprado e recebido são diferentes: informe a justificativa.";
  if (Object.keys(e).length) throw new ValidationError(e);
  const id = uid("rc"); const mid = uid("mv"); const at = now();
  return {
    ...s,
    receipts: [...s.receipts, { id, farmId: t!.farmId, tankId: t!.id, supplier: i.supplier.trim(), document: i.document.trim(), purchasedLiters: i.purchasedLiters!, receivedLiters: i.receivedLiters!, unitPrice: i.unitPrice!, divergenceReason: i.divergenceReason?.trim() || undefined, at, byId: s.currentUserId, movementId: mid }],
    movements: [...s.movements, { id: mid, farmId: t!.farmId, tankId: t!.id, type: "entrada_recebimento", liters: i.receivedLiters!, at, byId: s.currentUserId, ref: { kind: "recebimento", id } }],
    audit: audit(s, "Recebimento confirmado", "recebimento", id, `${t!.name} · ${fmtL(i.receivedLiters!)}`),
  };
}

export function addTransfer(s: DemoState, i: { fromTankId: ID; toTankId: ID; liters: number | null; reason?: string }): DemoState {
  const e: Record<string, string> = {};
  const a = s.tanks.find((x) => x.id === i.fromTankId); const b = s.tanks.find((x) => x.id === i.toTankId);
  if (!a) e.fromTankId = "Selecione o tanque de origem.";
  if (!b) e.toTankId = "Selecione o tanque de destino.";
  if (a && b && a.id === b.id) e.toTankId = "Origem e destino precisam ser diferentes.";
  if (a && b && a.productId !== b.productId) e.toTankId = "Os tanques armazenam produtos diferentes.";
  if (a && b && a.farmId !== b.farmId) e.toTankId = "Transferência entre propriedades não está no escopo do protótipo.";
  if (!i.liters || i.liters <= 0) e.liters = "Informe a quantidade.";
  else if (a && i.liters > tankBalance(s.movements, a.id)) e.liters = `Saldo insuficiente na origem (${fmtL(tankBalance(s.movements, a.id))}).`;
  else if (b && i.liters + tankBalance(s.movements, b.id) > b.capacity) e.liters = `Ultrapassa a capacidade do destino (livre: ${fmtL(b.capacity - tankBalance(s.movements, b.id))}).`;
  if (Object.keys(e).length) throw new ValidationError(e);
  const id = uid("tr"); const m1 = uid("mv"); const m2 = uid("mv"); const at = now();
  return {
    ...s,
    transfers: [...s.transfers, { id, farmId: a!.farmId, fromTankId: a!.id, toTankId: b!.id, liters: i.liters!, at, byId: s.currentUserId, reason: i.reason?.trim() || undefined }],
    movements: [...s.movements,
      { id: m1, farmId: a!.farmId, tankId: a!.id, type: "transferencia_saida", liters: -i.liters!, at, byId: s.currentUserId, ref: { kind: "transferencia", id }, linkedId: m2, reason: i.reason?.trim() || undefined },
      { id: m2, farmId: b!.farmId, tankId: b!.id, type: "transferencia_entrada", liters: i.liters!, at, byId: s.currentUserId, ref: { kind: "transferencia", id }, linkedId: m1, reason: i.reason?.trim() || undefined }],
    audit: audit(s, "Transferência entre tanques", "transferencia", id, `${a!.name} → ${b!.name} · ${fmtL(i.liters!)}`),
  };
}

export function addInventory(s: DemoState, i: { tankId: ID; measured: number | null; method: InventoryCount["method"]; adjust: boolean; reason?: string }): DemoState {
  const e: Record<string, string> = {};
  const t = s.tanks.find((x) => x.id === i.tankId);
  if (!t) e.tankId = "Selecione o tanque.";
  if (i.measured == null || isNaN(i.measured) || i.measured < 0) e.measured = "Informe o volume medido.";
  else if (t && i.measured > t.capacity) e.measured = `Maior que a capacidade do tanque (${fmtL(t.capacity)}).`;
  if (i.adjust && (i.reason?.trim().length ?? 0) < 10) e.reason = "Para gerar ajuste, descreva o motivo (mín. 10 caracteres).";
  if (Object.keys(e).length) throw new ValidationError(e);
  const at = now();
  const calculated = tankBalance(s.movements, t!.id);
  const diff = round1(i.measured! - calculated);
  const inv: InventoryCount = { id: uid("in"), farmId: t!.farmId, tankId: t!.id, at, byId: s.currentUserId, method: i.method, measured: i.measured!, calculated };
  let movements = s.movements;
  if (i.adjust && diff !== 0) {
    const mid = uid("mv");
    inv.adjustmentMovementId = mid; inv.reason = i.reason!.trim();
    movements = [...movements, { id: mid, farmId: t!.farmId, tankId: t!.id, type: diff > 0 ? "ajuste_positivo" : "ajuste_negativo", liters: diff, at, byId: s.currentUserId, reason: inv.reason, ref: { kind: "inventario", id: inv.id } }];
  }
  return { ...s, inventories: [...s.inventories, inv], movements, audit: audit(s, inv.adjustmentMovementId ? "Inventário com ajuste" : "Inventário registrado", "inventario", inv.id, `${t!.name} · diferença ${fmtL(diff)}`) };
}

export type MachineInput = Omit<Machine, "id" | "createdAt" | "active"> & { active?: boolean };

export function addMachine(s: DemoState, i: Partial<MachineInput>): [DemoState, ID] {
  const e: Record<string, string> = {};
  if (!i.code?.trim()) e.code = "Informe o código interno.";
  else if (s.machines.some((m) => m.code.toLowerCase() === i.code!.trim().toLowerCase())) e.code = "Já existe uma máquina com este código.";
  if (!i.name?.trim()) e.name = "Informe a identificação.";
  if (!i.farmId) e.farmId = "Selecione a propriedade.";
  if (!i.type) e.type = "Selecione o tipo.";
  if (!i.productId) e.productId = "Selecione o combustível.";
  if (!i.meterType) e.meterType = "Selecione o tipo de medidor.";
  const yr = new Date().getFullYear();
  if (i.year && (i.year < 1960 || i.year > yr + 1)) e.year = `Ano entre 1960 e ${yr + 1}.`;
  if (!i.tankCapacity || i.tankCapacity <= 0) e.tankCapacity = "Informe a capacidade do tanque da máquina.";
  if (i.meterType && i.meterType !== "nenhum" && (i.initialMeter == null || isNaN(i.initialMeter) || i.initialMeter < 0)) e.initialMeter = "Informe a leitura atual do medidor.";
  if (Object.keys(e).length) throw new ValidationError(e);
  const id = uid("m");
  const m: Machine = {
    id, farmId: i.farmId!, code: i.code!.trim().toUpperCase(), name: i.name!.trim(), type: i.type!, brand: i.brand?.trim() || "", model: i.model?.trim() || "",
    year: i.year || yr, productId: i.productId!, meterType: i.meterType!, tankCapacity: i.tankCapacity!, active: true, notes: i.notes?.trim() || undefined,
    initialMeter: i.meterType === "nenhum" ? 0 : i.initialMeter!, createdAt: now(),
  };
  return [{ ...s, machines: [...s.machines, m], audit: audit(s, "Máquina cadastrada", "maquina", id, `${m.code} · ${m.name}`) }, id];
}

export function setMachineActive(s: DemoState, id: ID, active: boolean): DemoState {
  return { ...s, machines: s.machines.map((m) => (m.id === id ? { ...m, active } : m)), audit: audit(s, active ? "Máquina reativada" : "Máquina inativada", "maquina", id) };
}

export function addDevice(s: DemoState, i: Partial<Device>): DemoState {
  const e: Record<string, string> = {};
  if (!i.name?.trim()) e.name = "Informe um nome para o dispositivo.";
  if (!i.kind) e.kind = "Selecione o tipo.";
  if (!i.farmId) e.farmId = "Selecione a propriedade.";
  if (Object.keys(e).length) throw new ValidationError(e);
  const id = uid("d");
  return {
    ...s,
    devices: [...s.devices, { id, farmId: i.farmId!, name: i.name!.trim(), kind: i.kind!, pumpId: i.pumpId || undefined, tankId: i.tankId || undefined, manufacturer: i.manufacturer?.trim() || "A definir", model: i.model?.trim() || "A definir", serial: i.serial?.trim() || "—", protocol: i.protocol?.trim() || "A definir", createdAt: now() }],
    audit: audit(s, "Dispositivo cadastrado", "dispositivo", id, i.name),
  };
}

export const fmtL = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L`;
