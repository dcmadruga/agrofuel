import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomUUID } from "node:crypto";
import {
  createRefuelingSchema, listQuerySchema, reverseRefuelingSchema, toCents, round2,
  type CreateRefuelingInput, type ListQuery, type ReverseRefuelingInput,
} from "@agrofuel/domain";
import type { Tx } from "@agrofuel/db";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { conflict, invalid, notFound } from "../common/http.js";
import { farmFilter } from "../operation/scope.js";
import { fmtL, StockService } from "../operation/stock.service.js";
import { lastMeters } from "../operation/queries.js";
import { sendCsv } from "../common/csv.js";
import { plain } from "../common/decimal.interceptor.js";

const include = {
  machine: { select: { code: true, name: true, meterType: true } },
  operator: { select: { name: true } },
  tank: { select: { name: true } },
  pump: { select: { name: true } },
  product: { select: { name: true } },
  activity: { select: { name: true } },
} as const;

/** Salto de leitura que pede conferência (não bloqueia). */
const BIG_JUMP = { horimetro: 200, hodometro: 3000 } as const;

const isIdempotencyConflict = (e: unknown) => {
  const x = e as { code?: string; message?: string; meta?: { target?: unknown } };
  return (x?.code === "P2002" || /Unique constraint/i.test(x?.message ?? "")) && JSON.stringify(x?.meta ?? x?.message ?? "").includes("idempotency");
};

@Controller("refuelings")
export class RefuelingsController {
  constructor(private prisma: PrismaService, private audit: AuditService, private stock: StockService) {}

  @Get()
  @Requires("farm.read")
  async list(@CurrentTenant() t: Tenant, @Query(new ZodPipe(listQuerySchema)) q: ListQuery, @Res({ passthrough: true }) res: Response) {
    const rows = await this.prisma.tenant(t, (tx) => tx.refueling.findMany({
      where: {
        ...farmFilter(t, q.farmId),
        ...(q.machineId ? { machineId: q.machineId } : {}), ...(q.operatorId ? { operatorId: q.operatorId } : {}), ...(q.tankId ? { tankId: q.tankId } : {}),
        occurredAt: { gte: q.from, lte: q.to },
      },
      include, orderBy: { occurredAt: "desc" }, take: q.limit,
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
    const r = await this.prisma.tenant(t, (tx) => tx.refueling.findUnique({ where: { id }, include }));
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
      const r = await this.prisma.tenant(t, (tx) => tx.refueling.findUnique({ where: { companyId_idempotencyKey: { companyId: t.companyId, idempotencyKey: key } }, include }));
      if (r) res.status(200).setHeader("idempotent-replay", "true");
      return r;
    };
    const previous = await replay();
    if (previous) return previous;
    try {
      const out = await this.prisma.tenant(t, (tx) => this.register(tx, t, b, key));
      return out;
    } catch (e) {
      if (isIdempotencyConflict(e)) return replay();
      throw e;
    }
  }

  private async register(tx: Tx, t: Tenant, b: CreateRefuelingInput, key?: string) {
    const pump = await tx.pump.findUnique({ where: { id: b.pumpId } });
    if (!pump || !canSeeFarm(t, pump.farmId)) throw invalid({ pumpId: "Bomba não encontrada" });
    // trava máquina (sequência de leituras) e tanque (saldo)
    await tx.$queryRaw`SELECT id FROM machines WHERE id = ${b.machineId}::uuid FOR UPDATE`;
    const [machine, operator, activity, tank] = await Promise.all([
      tx.machine.findUnique({ where: { id: b.machineId } }),
      tx.operator.findUnique({ where: { id: b.operatorId } }),
      b.activityId ? tx.activity.findUnique({ where: { id: b.activityId } }) : null,
      this.stock.lockTank(tx, pump.tankId),
    ]);
    const farm = await tx.farm.findUnique({ where: { id: pump.farmId } });
    const e: Record<string, string> = {};
    // a máquina pode ser de outra fazenda da empresa (ela circula); a bomba define a fazenda do registro
    if (!machine) e.machineId = "Máquina não encontrada";
    else if (!machine.active) e.machineId = "Máquina inativa";
    if (!operator) e.operatorId = "Operador não encontrado";
    else if (!operator.active) e.operatorId = "Operador inativo";
    else if (operator.farmId && operator.farmId !== pump.farmId) e.operatorId = "Operador não atua nesta fazenda";
    if (b.activityId && !activity?.active) e.activityId = "Atividade não encontrada ou inativa";
    if (!pump.active) e.pumpId = "Bomba inativa";
    else if (!tank.active) e.pumpId = `O ${tank.name} está inativo`;
    if (!farm?.active) e.pumpId = "Fazenda inativa";
    if (Object.keys(e).length) throw invalid(e);
    const m = machine!;

    if (tank.productId !== m.productId) e.pumpId = "Esta bomba tem outro combustível, diferente do usado pela máquina";
    const cap = Number(m.tankCapacity);
    if (toCents(b.liters) > toCents(cap * 1.05)) e.liters = `Acima da capacidade do tanque da máquina (${fmtL(cap)})`;

    const warnings: string[] = [];
    let meter: number | null = null;
    if (m.meterType !== "nenhum") {
      const last = (await lastMeters(tx, [m.id])).get(m.id) ?? Number(m.initialMeter);
      const unit = m.meterType === "hodometro" ? "km" : "h";
      if (b.meter == null) e.meter = `Informe a leitura do ${m.meterType === "hodometro" ? "hodômetro" : "horímetro"}`;
      else if (b.meter < last && (b.meterJustification?.length ?? 0) < 10) e.meter = `Leitura menor que a última (${last.toLocaleString("pt-BR")} ${unit}). Corrija ou justifique (mín. 10 caracteres)`;
      else {
        meter = b.meter;
        if (b.meter - last > BIG_JUMP[m.meterType]) warnings.push(`Salto grande desde a última leitura (+${round2(b.meter - last).toLocaleString("pt-BR")} ${unit})`);
      }
    }

    // Política de saldo insuficiente da fazenda do tanque.
    let overBalance = false;
    if (!e.liters && toCents(b.liters) > toCents(tank.balance)) {
      if (farm!.insufficientBalancePolicy === "bloquear") {
        if (Object.keys(e).length) throw invalid(e);
        throw conflict("insufficient_balance", `Saldo insuficiente no ${tank.name}: ${fmtL(tank.balance)} disponíveis. A liberação pode ser ativada nas regras de estoque da fazenda.`, { liters: `Saldo disponível: ${fmtL(tank.balance)}` });
      }
      overBalance = true;
      if ((b.balanceJustification?.length ?? 0) < 10) e.balanceJustification = `Quantidade acima do saldo calculado (${fmtL(tank.balance)}): descreva o motivo (mín. 10 caracteres)`;
    }
    if (Object.keys(e).length) throw invalid(e);
    if (overBalance) warnings.push(`Saldo do ${tank.name} ficou negativo: confira com um recebimento ou inventário`);

    const id = randomUUID();
    const at = b.occurredAt ?? new Date();
    const mv = await this.stock.move(tx, t, { farmId: pump.farmId, tankId: tank.id, type: "saida_abastecimento", liters: -b.liters, occurredAt: at, refKind: "abastecimento", refId: id });
    const r = await tx.refueling.create({ data: {
      id, companyId: t.companyId, farmId: pump.farmId, machineId: m.id, operatorId: b.operatorId, tankId: tank.id, pumpId: pump.id, productId: m.productId,
      activityId: b.activityId, liters: b.liters, meter, fullTank: b.fullTank, occurredAt: at, source: "manual", notes: b.notes,
      meterJustification: meter !== null && b.meterJustification ? b.meterJustification : null,
      balanceBefore: tank.balance, balanceJustification: overBalance ? b.balanceJustification : null,
      idempotencyKey: key ?? null, movementId: mv.id, createdById: t.userId,
    }, include });
    if (meter !== null) {
      await tx.machineMeterReading.create({ data: { companyId: t.companyId, machineId: m.id, value: meter, readAt: at, source: "manual", refuelingId: id, justification: r.meterJustification, createdById: t.userId } });
    }
    await this.audit.record(tx, t, {
      action: overBalance ? "refueling.created_over_balance" : "refueling.created", entity: "refueling", entityId: id, farmId: pump.farmId,
      after: { machine: m.code, liters: b.liters, meter, tank: tank.name, balanceBefore: tank.balance }, reason: overBalance ? b.balanceJustification : r.meterJustification ?? undefined,
    });
    return { ...r, balanceAfter: round2(tank.balance - b.liters), warnings };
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
      const after = await tx.refueling.update({ where: { id }, data: { status: "estornado", reversedAt: at, reversedById: t.userId, reversalReason: b.reason, reversalMovementId: mv.id }, include });
      await this.audit.record(tx, t, { action: "refueling.reversed", entity: "refueling", entityId: id, farmId: r.farmId, before: { status: "confirmado" }, after: { status: "estornado", movementId: mv.id }, reason: b.reason });
      return after;
    });
  }
}
