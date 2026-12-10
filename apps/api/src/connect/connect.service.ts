import { Injectable } from "@nestjs/common";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { HttpException } from "@nestjs/common";
import type { Tx } from "@agrofuel/db";
import { PrismaService } from "../common/prisma.service.js";
import { RefuelingService } from "../refuelings/refueling.service.js";
import type { Tenant } from "../tenancy/tenant.js";
import type { NormalizedRefuelingEvent } from "./adapters.js";

export interface DeviceContext { deviceId: string; companyId: string; farmId: string }

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
export function newDeviceKey() {
  const key = `afd_${randomBytes(24).toString("base64url")}`;
  return { key, keyHash: hashKey(key), keyPrefix: key.slice(0, 12) };
}

/** Sem resposta do equipamento por mais que isso, o painel avisa "sem comunicação". */
export const SILENCE_HOURS = 24;

const errorText = (e: unknown) => {
  if (e instanceof HttpException) {
    const r = e.getResponse() as { message?: string; fields?: Record<string, string> };
    const fields = r.fields ? Object.values(r.fields).filter((v) => v !== r.message) : [];
    return [r.message, ...fields].filter(Boolean).join(" · ");
  }
  return "Erro inesperado ao processar";
};

@Injectable()
export class ConnectService {
  constructor(private prisma: PrismaService, private refuelings: RefuelingService) {}

  /** Confere X-Device-Id e X-Device-Key. Mesma resposta para dispositivo inexistente e chave errada. */
  async authenticate(deviceId: string | undefined, key: string | undefined): Promise<DeviceContext | "inactive" | null> {
    if (!deviceId || !key || !/^[0-9a-f-]{36}$/i.test(deviceId)) return null;
    const rows = await this.prisma.client.$queryRaw<{ company_id: string; farm_id: string; key_hash: string; active: boolean }[]>`
      SELECT * FROM device_credentials(${deviceId}::uuid)`;
    const r = rows[0];
    if (!r) return null;
    const a = Buffer.from(r.key_hash, "hex"), b = Buffer.from(hashKey(key), "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    if (!r.active) return "inactive";
    return { deviceId, companyId: r.company_id, farmId: r.farm_id };
  }

  /** O dispositivo age como "usuário" do sistema só na sua fazenda; o autor fica registrado como o dispositivo. */
  deviceTenant(d: DeviceContext): Tenant {
    return { userId: d.deviceId, companyId: d.companyId, membershipId: "", role: "operador", farmIds: [d.farmId] };
  }

  /**
   * Tenta transformar o evento em abastecimento automático.
   * Falta máquina ou operador: aguarda complemento (fluxo semiautomático). Regra violada: rejeitado com motivo.
   */
  async process(eventId: string, actor: Tenant, complement?: { machineId: string; operatorId: string; meter?: number | null; fullTank?: boolean; meterJustification?: string; balanceJustification?: string }) {
    const ctx = { userId: actor.userId, companyId: actor.companyId };
    const ev = await this.prisma.tenant(ctx, (tx) => tx.deviceEvent.findUnique({ where: { id: eventId }, include: { device: true } }));
    if (!ev) return null;
    const n = (ev.normalized ?? null) as NormalizedRefuelingEvent | null;
    const fail = (status: "rejeitado" | "aguardando_complemento", reason: string) =>
      this.prisma.tenant(ctx, (tx) => tx.deviceEvent.update({ where: { id: ev.id }, data: { status, reason, attempts: { increment: 1 }, handledById: complement ? actor.userId : undefined } }));
    if (!n) return fail("rejeitado", ev.reason ?? "Evento sem dados utilizáveis");
    const pumpId = n.pumpId ?? ev.device.pumpId;
    if (!pumpId) return fail("rejeitado", "Dispositivo sem bomba vinculada e evento sem bomba");

    let machineId = complement?.machineId;
    let operatorId = complement?.operatorId ?? n.operatorId;
    if (!machineId) {
      if (!n.machineCode) return fail("aguardando_complemento", "Evento sem identificação da máquina: complete na tela de Automação");
      const m = await this.prisma.tenant(ctx, (tx) => tx.machine.findUnique({ where: { companyId_code: { companyId: actor.companyId, code: n.machineCode!.toUpperCase() } } }));
      if (!m) return fail("aguardando_complemento", `Máquina com código ${n.machineCode} não encontrada: complete na tela de Automação`);
      if (m.meterType !== "nenhum" && n.meter == null) return fail("aguardando_complemento", `Evento sem leitura do ${m.meterType === "hodometro" ? "hodômetro" : "horímetro"} da ${m.code}: complete na tela de Automação`);
      machineId = m.id;
    }
    if (!operatorId) return fail("aguardando_complemento", "Evento sem operador: complete na tela de Automação");

    try {
      return await this.prisma.tenant(ctx, async (tx: Tx) => {
        const r = await this.refuelings.register(tx, actor, {
          machineId, operatorId: operatorId!, pumpId, liters: Math.round(n.liters * 100) / 100,
          meter: complement ? complement.meter ?? null : n.meter ?? null,
          fullTank: complement?.fullTank ?? n.fullTank ?? false,
          occurredAt: new Date(n.occurredAt), capturedOffline: false,
          notes: `Evento ${ev.externalId} do dispositivo ${ev.device.name}`,
          meterJustification: complement?.meterJustification, balanceJustification: complement?.balanceJustification,
        }, { key: `evt-${ev.id}`, source: complement ? "semiautomatico" : "automatico" });
        return tx.deviceEvent.update({
          where: { id: ev.id },
          data: { status: "processado", reason: null, refuelingId: r.id, processedAt: new Date(), attempts: { increment: 1 }, handledById: complement ? actor.userId : null },
        });
      });
    } catch (e) {
      if (!(e instanceof HttpException)) throw e;
      return fail("rejeitado", errorText(e));
    }
  }
}
