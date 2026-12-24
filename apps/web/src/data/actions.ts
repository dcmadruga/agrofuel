// Ações das telas. O protótipo (demonstração) aplica os comandos em memória;
// o modo conectado chama a API e recarrega os dados. As telas não sabem qual é qual.
import type { DemoState, ID, InsufficientBalancePolicy, InventoryCount, Machine, Device } from "@/domain/types";
import {
  addRefuel, reverseRefuel, addReceipt, addTransfer, addInventory, setFarmSettings, farmSettings, addMachine, setMachineActive, addDevice,
  validateRefuel, ValidationError, type RefuelInput, type ReceiptInput,
} from "./commands";
import { isNetworkError, toFormError, type Api } from "./api";

/** Guarda um abastecimento na fila do aparelho (modo conectado sem internet). */
export type Enqueue = (payload: Record<string, unknown>, key: string, summary: { machine: string; liters: number; pump: string }) => Promise<void>;

export interface RefuelResult { id: ID; queued?: boolean }

export interface Actions {
  /** No modo conectado sem internet, o abastecimento vai para a fila do aparelho (`queued: true`). */
  addRefuel(i: RefuelInput): Promise<RefuelResult>;
  reverseRefuel(id: ID, reason: string): Promise<void>;
  addReceipt(i: ReceiptInput & { supplierId?: ID }): Promise<void>;
  addTransfer(i: { fromTankId: ID; toTankId: ID; liters: number | null; reason?: string }): Promise<void>;
  addInventory(i: { tankId: ID; measured: number | null; method: InventoryCount["method"]; adjust: boolean; reason?: string }): Promise<void>;
  setFarmPolicies(draft: Record<ID, InsufficientBalancePolicy>): Promise<void>;
  addMachine(i: Partial<Machine>): Promise<ID>;
  setMachineActive(id: ID, active: boolean): Promise<void>;
  addDevice(i: Partial<Device>): Promise<void>;
}

type Run = <T = void>(fn: (s: DemoState) => DemoState | [DemoState, T]) => T | undefined;

export function demoActions(run: Run): Actions {
  return {
    addRefuel: async (i) => ({ id: run((s) => addRefuel(s, i)) as ID }),
    reverseRefuel: async (id, reason) => { run((s) => reverseRefuel(s, id, reason)); },
    addReceipt: async (i) => { run((s) => addReceipt(s, i)); },
    addTransfer: async (i) => { run((s) => addTransfer(s, i)); },
    addInventory: async (i) => { run((s) => addInventory(s, i)); },
    setFarmPolicies: async (draft) => {
      run((s) => Object.entries(draft).reduce((acc, [farmId, p]) => setFarmSettings(acc, farmId, { ...farmSettings(acc, farmId), insufficientBalance: p }), s));
    },
    addMachine: async (i) => run((s) => addMachine(s, i)) as ID,
    setMachineActive: async (id, active) => { run((s) => setMachineActive(s, id, active)); },
    addDevice: async (i) => { run((s) => addDevice(s, i)); },
  };
}

const clean = <T extends Record<string, unknown>>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")) as Partial<T>;
const newKey = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function remoteActions(api: Api, state: () => DemoState, reload: () => Promise<void>, enqueue: Enqueue): Actions {
  const call = async <T>(fn: () => Promise<T>, rename?: Record<string, string>): Promise<T> => {
    let out: T;
    try { out = await fn(); } catch (e) { toFormError(e, rename); }
    await reload();
    return out;
  };
  return {
    async addRefuel(i) {
      // Mesmas conferências do formulário, para resposta imediata; o servidor confere de novo.
      const { errors } = validateRefuel(state(), i);
      if (Object.keys(errors).length) throw new ValidationError(errors);
      const body = clean({
        machineId: i.machineId, operatorId: i.operatorId, pumpId: i.pumpId, liters: i.liters, meter: i.meter, fullTank: i.fullTank,
        activityId: i.activityId, notes: i.notes?.trim(), meterJustification: i.meterJustification?.trim(), balanceJustification: i.balanceJustification?.trim(),
      });
      const key = newKey();
      const s = state();
      const summary = {
        machine: s.machines.find((m) => m.id === i.machineId)?.code ?? "",
        liters: i.liters ?? 0,
        pump: s.pumps.find((p) => p.id === i.pumpId)?.name ?? "",
      };
      const offlineBody = { ...body, occurredAt: new Date().toISOString(), capturedOffline: true };
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        await enqueue(offlineBody, key, summary);
        return { id: key, queued: true };
      }
      try {
        const r = await api.post<{ id: ID }>("/refuelings", body, { "idempotency-key": key });
        await reload().catch(() => undefined);
        return { id: r.id };
      } catch (e) {
        // Caiu a conexão no meio do envio: guarda com a mesma chave. Se o servidor tiver gravado, o reenvio não duplica.
        if (isNetworkError(e)) { await enqueue(offlineBody, key, summary); return { id: key, queued: true }; }
        toFormError(e);
      }
    },
    async reverseRefuel(id, reason) {
      if (reason.trim().length < 10) throw new ValidationError({ reason: "Descreva o motivo com pelo menos 10 caracteres." });
      await call(() => api.post(`/refuelings/${id}/reverse`, { reason: reason.trim() }));
    },
    async addReceipt(i) {
      const s = state();
      const tank = s.tanks.find((t) => t.id === i.tankId);
      const e: Record<string, string> = {};
      if (!tank) e.tankId = "Selecione o tanque de destino.";
      if (!i.supplierId) e.supplier = "Selecione o fornecedor.";
      if (!i.document.trim()) e.document = "Informe o documento (ex.: número da NF-e).";
      if (!i.purchasedLiters || i.purchasedLiters <= 0) e.purchasedLiters = "Informe os litros comprados.";
      if (!i.receivedLiters || i.receivedLiters <= 0) e.receivedLiters = "Informe os litros recebidos.";
      if (!i.unitPrice || i.unitPrice <= 0) e.unitPrice = "Informe o preço por litro.";
      if (Object.keys(e).length) throw new ValidationError(e);
      await call(() => api.post("/purchases", {
        farmId: tank!.farmId, supplierId: i.supplierId, productId: tank!.productId, document: i.document.trim(),
        purchasedLiters: i.purchasedLiters, unitPrice: i.unitPrice,
        receive: clean({ tankId: tank!.id, receivedLiters: i.receivedLiters, divergenceReason: i.divergenceReason?.trim() }),
      }), { supplierId: "supplier" });
    },
    addTransfer: (i) => call(() => api.post("/stock/transfers", clean({ fromTankId: i.fromTankId, toTankId: i.toTankId, liters: i.liters, reason: i.reason?.trim() }))).then(() => undefined),
    addInventory: (i) => (i.adjust && (i.reason?.trim().length ?? 0) < 10
      ? Promise.reject(new ValidationError({ reason: "Para gerar ajuste, descreva o motivo (mín. 10 caracteres)." }))
      : call(() => api.post("/stock/inventories", clean({ tankId: i.tankId, measured: i.measured, method: i.method, adjust: i.adjust, reason: i.reason?.trim() }))).then(() => undefined)),
    async setFarmPolicies(draft) {
      const changed = Object.entries(draft).filter(([farmId, p]) => farmSettings(state(), farmId).insufficientBalance !== p);
      await call(async () => { for (const [farmId, p] of changed) await api.patch(`/farms/${farmId}`, { insufficientBalancePolicy: p }); });
    },
    async addMachine(i) {
      const r = await call(() => api.post<{ id: ID }>("/machines", clean({
        farmId: i.farmId, code: i.code, name: i.name, type: i.type, brand: i.brand, model: i.model, year: i.year, productId: i.productId,
        meterType: i.meterType, tankCapacity: i.tankCapacity, initialMeter: i.meterType === "nenhum" ? undefined : i.initialMeter, notes: i.notes,
      })));
      return r.id;
    },
    setMachineActive: (id, active) => call(() => api.patch(`/machines/${id}`, { active })).then(() => undefined),
    async addDevice() {
      throw new ValidationError({ name: "No modo conectado, cadastre dispositivos pela tela de Automação." });
    },
  };
}
