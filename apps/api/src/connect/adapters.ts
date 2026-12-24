// Adaptadores do AgroFuel Connect: cada fabricante/modelo converte o seu formato para o formato normalizado.
// Só existe o adaptador genérico de referência até um equipamento piloto ser escolhido e validado.
import { genericDeviceEventSchema } from "@agrofuel/domain";

export interface NormalizedRefuelingEvent {
  liters: number;
  occurredAt: string;
  pumpId?: string;
  machineCode?: string;
  operatorId?: string;
  meter?: number;
  fullTank?: boolean;
  totalizer?: number;
}

export type ParseResult =
  | { ok: true; externalId: string; type: string; occurredAt: Date; normalized: NormalizedRefuelingEvent }
  | { ok: false; externalId: string | null; type: string; reason: string };

export interface DeviceAdapter {
  id: string;
  description: string;
  parse(raw: unknown): ParseResult;
}

const generic: DeviceAdapter = {
  id: "generico-http-v1",
  description: "Referência AgroFuel: JSON por HTTP com chave por dispositivo. Não corresponde a nenhum fabricante.",
  parse(raw) {
    const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const externalId = typeof obj.eventId === "string" && obj.eventId.trim() ? obj.eventId.trim().slice(0, 120) : null;
    const type = typeof obj.type === "string" ? obj.type.slice(0, 40) : "desconhecido";
    const r = genericDeviceEventSchema.safeParse(raw);
    if (!r.success) {
      return { ok: false, externalId, type, reason: "Dados inválidos: " + r.error.issues.map((i) => `${i.path.join(".") || "evento"}: ${i.message}`).join("; ") };
    }
    const { eventId, type: t, occurredAt, ...rest } = r.data;
    const at = new Date(occurredAt);
    if (at.getTime() > Date.now() + 5 * 60_000) return { ok: false, externalId: eventId, type: t, reason: "Data do evento no futuro: confira o relógio do equipamento" };
    return { ok: true, externalId: eventId, type: t, occurredAt: at, normalized: { ...rest, occurredAt } };
  },
};

export const ADAPTERS: Record<string, DeviceAdapter> = { [generic.id]: generic };
