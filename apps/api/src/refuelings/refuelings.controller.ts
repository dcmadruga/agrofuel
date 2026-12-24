import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import {
  createRefuelingSchema, listQuerySchema, reverseRefuelingSchema,
  type CreateRefuelingInput, type ListQuery, type ReverseRefuelingInput,
} from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { conflict, invalid, notFound } from "../common/http.js";
import { farmFilter } from "../operation/scope.js";
import { StockService } from "../operation/stock.service.js";
import { RefuelingService } from "./refueling.service.js";
import { sendCsv } from "../common/csv.js";
import { plain } from "../common/decimal.interceptor.js";

export const refuelingInclude = {
  machine: { select: { code: true, name: true, meterType: true } },
  operator: { select: { name: true } },
  tank: { select: { name: true } },
  pump: { select: { name: true } },
  product: { select: { name: true } },
  activity: { select: { name: true } },
} as const;


const isIdempotencyConflict = (e: unknown) => {
  const x = e as { code?: string; message?: string; meta?: { target?: unknown } };
  return (x?.code === "P2002" || /Unique constraint/i.test(x?.message ?? "")) && JSON.stringify(x?.meta ?? x?.message ?? "").includes("idempotency");
};

@Controller("refuelings")
export class RefuelingsController {
  constructor(private prisma: PrismaService, private audit: AuditService, private stock: StockService, private refuelings: RefuelingService) {}

  @Get()
  @Requires("farm.read")
  async list(@CurrentTenant() t: Tenant, @Query(new ZodPipe(listQuerySchema)) q: ListQuery, @Res({ passthrough: true }) res: Response) {
    const rows = await this.prisma.tenant(t, (tx) => tx.refueling.findMany({
      where: {
        ...farmFilter(t, q.farmId),
        ...(q.machineId ? { machineId: q.machineId } : {}), ...(q.operatorId ? { operatorId: q.operatorId } : {}), ...(q.tankId ? { tankId: q.tankId } : {}),
        occurredAt: { gte: q.from, lte: q.to },
      },
      include: refuelingInclude, orderBy: { occurredAt: "desc" }, take: q.limit,
    }));
    if (q.format !== "csv") return rows;
    const p = plain(rows) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    sendCsv(res, "abastecimentos.csv", p, [
      ["Data", (r) => r.occurredAt], ["Máquina", (r) => `${r.machine.code} ${r.machine.name}`], ["Operador", (r) => r.operator.name],
      ["Tanque", (r) => r.tank.name], ["Bomba", (r) => r.pump.name], ["Produto", (r) => r.product.name], ["Litros", (r) => r.liters],
      ["Leitura", (r) => r.meter], ["Tanque cheio", (r) => (r.fullTank ? "sim" : "não")], ["Atividade", (r) => r.activity?.name],
      ["Origem", (r) => r.source], ["Situação", (r) => r.status], ["Justificativa de saldo", (r) => r.balanceJustification],
      ["Motivo do estorno", (r) => r.reversalReason],
    ]);
  }

  @Get(":id")
  @Requires("farm.read")
  async get(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string) {
    const r = await this.prisma.tenant(t, (tx) => tx.refueling.findUnique({ where: { id }, include: refuelingInclude }));
    if (!r || !canSeeFarm(t, r.farmId)) throw notFound("Abastecimento");
    return r;
  }

  /**
   * Registra o abastecimento e a saída do tanque na mesma transação.
   * Envie `Idempotency-Key` para que um reenvio (rede ruim no campo) não duplique o registro.
   */
  @Post()
  @Requires("refueling.create")
  async create(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createRefuelingSchema)) b: CreateRefuelingInput, @Headers("idempotency-key") key: string | undefined, @Res({ passthrough: true }) res: Response) {
    if (key !== undefined && !/^[\w-]{8,100}$/.test(key)) throw invalid({ idempotencyKey: "Idempotency-Key deve ter de 8 a 100 letras, números, _ ou -" });
    const replay = async () => {
      if (!key) return null;
      const r = await this.prisma.tenant(t, (tx) => tx.refueling.findUnique({ where: { companyId_idempotencyKey: { companyId: t.companyId, idempotencyKey: key } }, include: refuelingInclude }));
      if (r) res.status(200).setHeader("idempotent-replay", "true");
      return r;
    };
    const previous = await replay();
    if (previous) return previous;
    try {
      const out = await this.prisma.tenant(t, (tx) => this.refuelings.register(tx, t, b, { key }));
      return out;
    } catch (e) {
      if (isIdempotencyConflict(e)) return replay();
      throw e;
    }
  }

  /** Estorno: devolve os litros ao tanque com uma movimentação nova. O original fica preservado. */
  @Post(":id/reverse")
  @Requires("refueling.reverse")
  reverse(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(reverseRefuelingSchema)) b: ReverseRefuelingInput) {
    return this.prisma.tenant(t, async (tx) => {
      await tx.$queryRaw`SELECT id FROM refuelings WHERE id = ${id}::uuid FOR UPDATE`;
      const r = await tx.refueling.findUnique({ where: { id } });
      if (!r || !canSeeFarm(t, r.farmId)) throw notFound("Abastecimento");
      if (r.status !== "confirmado") throw conflict("already_reversed", "Este abastecimento já foi estornado");
      await this.stock.lockTank(tx, r.tankId);
      const at = new Date();
      const mv = await this.stock.move(tx, t, { farmId: r.farmId, tankId: r.tankId, type: "estorno", liters: Number(r.liters), occurredAt: at, refKind: "estorno", refId: r.id, reversesId: r.movementId, reason: b.reason });
      const after = await tx.refueling.update({ where: { id }, data: { status: "estornado", reversedAt: at, reversedById: t.userId, reversalReason: b.reason, reversalMovementId: mv.id }, include: refuelingInclude });
      await this.audit.record(tx, t, { action: "refueling.reversed", entity: "refueling", entityId: id, farmId: r.farmId, before: { status: "confirmado" }, after: { status: "estornado", movementId: mv.id }, reason: b.reason });
      return after;
    });
  }
}
