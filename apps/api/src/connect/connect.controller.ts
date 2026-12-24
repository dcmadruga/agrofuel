import { Body, Controller, ForbiddenException, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Res, UnauthorizedException } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import {
  completeEventSchema, createDeviceSchema, updateDeviceSchema,
  type CompleteEventInput, type CreateDeviceInput, type UpdateDeviceInput,
} from "@agrofuel/domain";
import type { Tx } from "@agrofuel/db";
import { Public } from "../auth/auth.guard.js";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { conflict, invalid, notFound } from "../common/http.js";
import { farmFilter } from "../operation/scope.js";
import { ADAPTERS } from "./adapters.js";
import { ConnectService, newDeviceKey, SILENCE_HOURS, type DeviceContext } from "./connect.service.js";

const isUnique = (e: unknown) => {
  const x = e as { code?: string; message?: string };
  return x?.code === "P2002" || /Unique constraint/i.test(x?.message ?? "");
};
const eventsQuery = z.object({
  status: z.enum(["recebido", "processado", "aguardando_complemento", "rejeitado"]).optional(),
  deviceId: z.string().uuid().optional(),
  farmId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

/** Visão pública do dispositivo: nunca inclui o hash da chave. */
function view<T extends { keyHash: string; lastSeenAt: Date | null }>(d: T) {
  const { keyHash: _omit, ...rest } = d;
  void _omit;
  const silentFor = d.lastSeenAt ? (Date.now() - d.lastSeenAt.getTime()) / 3_600_000 : null;
  return { ...rest, communication: silentFor === null ? "nunca" : silentFor > SILENCE_HOURS ? "sem_comunicacao" : "ok" };
}

@Controller("integrations")
export class ConnectController {
  constructor(private prisma: PrismaService, private audit: AuditService, private connect: ConnectService) {}

  // ── Rotas dos equipamentos (autenticadas pela chave do dispositivo, não por login) ──

  private async device(id?: string, key?: string): Promise<DeviceContext> {
    const d = await this.connect.authenticate(id, key);
    if (d === "inactive") throw new ForbiddenException({ code: "device_inactive", message: "Dispositivo inativo" });
    if (!d) throw new UnauthorizedException({ code: "device_unauthenticated", message: "Dispositivo não reconhecido" });
    return d;
  }

  /**
   * Recebe um evento. Todo evento com identificação fica guardado (inclusive inválido) para diagnóstico.
   * Reenvio do mesmo eventId responde 200 com o resultado original e não gera outro abastecimento.
   */
  @Public()
  @Post("events")
  async receive(@Headers("x-device-id") id: string | undefined, @Headers("x-device-key") key: string | undefined, @Body() raw: unknown, @Res({ passthrough: true }) res: Response) {
    const d = await this.device(id, key);
    const actor = this.connect.deviceTenant(d);
    const ctx = { userId: d.deviceId, companyId: d.companyId };
    const dev = await this.prisma.tenant(ctx, (tx) => tx.automationDevice.update({ where: { id: d.deviceId }, data: { lastSeenAt: new Date() } }));
    const adapter = ADAPTERS[dev.adapter];
    const parsed = adapter ? adapter.parse(raw) : { ok: false as const, externalId: null, type: "desconhecido", reason: `Adaptador ${dev.adapter} não instalado` };
    if (!parsed.externalId) throw invalid({ eventId: "Evento sem eventId: não é possível evitar duplicidade, então não foi aceito" });
    const existing = () => this.prisma.tenant(ctx, (tx) => tx.deviceEvent.findUnique({ where: { deviceId_externalId: { deviceId: d.deviceId, externalId: parsed.externalId! } } }));
    const dup = await existing();
    if (dup) { res.status(200).setHeader("idempotent-replay", "true"); return this.reply(dup, true); }
    let ev;
    try {
      ev = await this.prisma.tenant(ctx, (tx) => tx.deviceEvent.create({ data: {
        companyId: d.companyId, farmId: d.farmId, deviceId: d.deviceId, externalId: parsed.externalId!, adapter: dev.adapter, type: parsed.type,
        raw: (raw ?? {}) as object, normalized: parsed.ok ? (parsed.normalized as object) : undefined, occurredAt: parsed.ok ? parsed.occurredAt : null,
        status: parsed.ok ? "recebido" : "rejeitado", reason: parsed.ok ? null : parsed.reason,
      } }));
    } catch (e) {
      if (!isUnique(e)) throw e;
      res.status(200).setHeader("idempotent-replay", "true");
      return this.reply((await existing())!, true);
    }
    const done = parsed.ok ? await this.connect.process(ev.id, actor) : ev;
    return this.reply(done ?? ev, false);
  }

  /** Sinal de vida do equipamento, sem evento. */
  @Public()
  @Post("heartbeat")
  async heartbeat(@Headers("x-device-id") id: string | undefined, @Headers("x-device-key") key: string | undefined) {
    const d = await this.device(id, key);
    await this.prisma.tenant({ userId: d.deviceId, companyId: d.companyId }, (tx) => tx.automationDevice.update({ where: { id: d.deviceId }, data: { lastSeenAt: new Date() } }));
    return { status: "ok", serverTime: new Date().toISOString() };
  }

  private reply(ev: { id: string; status: string; reason: string | null; refuelingId: string | null }, duplicate: boolean) {
    return { eventId: ev.id, status: ev.status, reason: ev.reason, refuelingId: ev.refuelingId, duplicate };
  }

  // ── Rotas das pessoas (login + empresa) ──

  @Get("adapters")
  @Requires("device.read")
  adapters() {
    return Object.values(ADAPTERS).map((a) => ({ id: a.id, description: a.description }));
  }

  @Get("devices")
  @Requires("device.read")
  async devices(@CurrentTenant() t: Tenant, @Query("farmId") farmId?: string) {
    const rows = await this.prisma.tenant(t, (tx) => tx.automationDevice.findMany({ where: farmFilter(t, farmId || undefined), orderBy: { name: "asc" } }));
    return rows.map(view);
  }

  /** Cria o dispositivo e devolve a chave UMA vez. Depois disso só existe o hash. */
  @Post("devices")
  @Requires("device.manage")
  createDevice(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createDeviceSchema)) b: CreateDeviceInput) {
    if (!canSeeFarm(t, b.farmId)) throw invalid({ farmId: "Fazenda não encontrada" });
    return this.prisma.tenant(t, async (tx) => {
      await this.checkLinks(tx, b.farmId, b.pumpId, b.tankId);
      const k = newDeviceKey();
      const d = await tx.automationDevice.create({ data: { ...b, companyId: t.companyId, keyHash: k.keyHash, keyPrefix: k.keyPrefix, createdById: t.userId } });
      await this.audit.record(tx, t, { action: "device.created", entity: "device", entityId: d.id, farmId: d.farmId, after: view(d) });
      return { ...view(d), key: k.key };
    });
  }

  @Patch("devices/:id")
  @Requires("device.manage")
  updateDevice(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(updateDeviceSchema)) b: UpdateDeviceInput) {
    return this.prisma.tenant(t, async (tx) => {
      const before = await this.loadDevice(tx, t, id);
      await this.checkLinks(tx, before.farmId, b.pumpId ?? undefined, b.tankId ?? undefined);
      const d = await tx.automationDevice.update({ where: { id }, data: b });
      const action = Object.keys(b).length === 1 && "active" in b ? (b.active ? "device.reactivated" : "device.deactivated") : "device.updated";
      await this.audit.record(tx, t, { action, entity: "device", entityId: id, farmId: d.farmId, before: Object.fromEntries(Object.keys(b).map((k) => [k, (before as Record<string, unknown>)[k]])), after: b });
      return view(d);
    });
  }

  /** Nova chave: a anterior para de funcionar na hora. */
  @Post("devices/:id/rotate-key")
  @Requires("device.manage")
  rotateKey(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string) {
    return this.prisma.tenant(t, async (tx) => {
      await this.loadDevice(tx, t, id);
      const k = newDeviceKey();
      const d = await tx.automationDevice.update({ where: { id }, data: { keyHash: k.keyHash, keyPrefix: k.keyPrefix } });
      await this.audit.record(tx, t, { action: "device.key_rotated", entity: "device", entityId: id, farmId: d.farmId });
      return { ...view(d), key: k.key };
    });
  }

  @Get("events")
  @Requires("device.read")
  events(@CurrentTenant() t: Tenant, @Query(new ZodPipe(eventsQuery)) q: z.infer<typeof eventsQuery>) {
    return this.prisma.tenant(t, (tx) => tx.deviceEvent.findMany({
      where: { ...farmFilter(t, q.farmId), ...(q.status ? { status: q.status } : {}), ...(q.deviceId ? { deviceId: q.deviceId } : {}) },
      include: { device: { select: { name: true } } }, orderBy: { receivedAt: "desc" }, take: q.limit,
    }));
  }

  /** Fluxo semiautomático: a pessoa informa máquina, operador e leitura que o equipamento não mandou. */
  @Post("events/:id/complete")
  @Requires("event.handle")
  async complete(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(completeEventSchema)) b: CompleteEventInput) {
    await this.openEvent(t, id);
    const r = await this.connect.process(id, t, b);
    await this.prisma.tenant(t, (tx) => this.audit.record(tx, t, { action: r?.status === "processado" ? "device_event.completed" : "device_event.complete_failed", entity: "device_event", entityId: id, farmId: r?.farmId, reason: r?.reason ?? undefined }));
    if (r?.status !== "processado") throw invalid({ _: r?.reason ?? "Não foi possível completar" }, "event_rejected");
    return r;
  }

  /** Tenta de novo o processamento automático (ex.: depois de um recebimento ou de mudar a regra de saldo). */
  @Post("events/:id/reprocess")
  @Requires("event.handle")
  async reprocess(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string) {
    const ev = await this.openEvent(t, id);
    const r = await this.connect.process(id, this.connect.deviceTenant({ deviceId: ev.deviceId, companyId: t.companyId, farmId: ev.farmId }));
    await this.prisma.tenant(t, (tx) => this.audit.record(tx, t, { action: "device_event.reprocessed", entity: "device_event", entityId: id, farmId: ev.farmId, after: { status: r?.status }, reason: r?.reason ?? undefined }));
    return r;
  }

  private async openEvent(t: Tenant, id: string) {
    const ev = await this.prisma.tenant(t, (tx) => tx.deviceEvent.findUnique({ where: { id } }));
    if (!ev || !canSeeFarm(t, ev.farmId)) throw notFound("Evento");
    if (ev.status === "processado") throw conflict("already_processed", "Este evento já gerou um abastecimento");
    if (!ev.normalized) throw conflict("unusable_event", "O conteúdo deste evento é inválido; não é possível gerar abastecimento a partir dele");
    return ev;
  }

  private async loadDevice(tx: Tx, t: Tenant, id: string) {
    const d = await tx.automationDevice.findUnique({ where: { id } });
    if (!d || !canSeeFarm(t, d.farmId)) throw notFound("Dispositivo");
    return d;
  }

  private async checkLinks(tx: Tx, farmId: string, pumpId?: string, tankId?: string) {
    if (pumpId) { const p = await tx.pump.findUnique({ where: { id: pumpId } }); if (!p || p.farmId !== farmId) throw invalid({ pumpId: "Bomba não encontrada nesta fazenda" }); }
    if (tankId) { const k = await tx.tank.findUnique({ where: { id: tankId } }); if (!k || k.farmId !== farmId) throw invalid({ tankId: "Tanque não encontrado nesta fazenda" }); }
  }
}
