import { Body, Controller, Get, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  can, createInventorySchema, createTransferSchema, listQuerySchema, round2, toCents,
  type CreateInventoryInput, type CreateTransferInput, type ListQuery,
} from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { forbidden, invalid, notFound } from "../common/http.js";
import { farmFilter } from "../operation/scope.js";
import { fmtL, StockService } from "../operation/stock.service.js";
import { balances } from "../operation/queries.js";
import { sendCsv } from "../common/csv.js";

/** Diferença de inventário acima disso (em % do saldo calculado) é sinalizada. Decisão provisória: 0,5%. */
export const INVENTORY_TOLERANCE_PCT = 0.5;

const statementQuery = listQuerySchema.extend({ tankId: z.string().uuid() });

@Controller("stock")
export class StockController {
  constructor(private prisma: PrismaService, private audit: AuditService, private stock: StockService) {}

  /** Saldo por tanque, com alertas de nível mínimo e saldo negativo. */
  @Get("balances")
  @Requires("farm.read")
  balances(@CurrentTenant() t: Tenant, @Query("farmId") farmId?: string) {
    return this.prisma.tenant(t, async (tx) => {
      const tanks = await tx.tank.findMany({ where: { ...farmFilter(t, farmId || undefined), active: true }, include: { product: { select: { name: true } } }, orderBy: { name: "asc" } });
      const b = await balances(tx, tanks.map((x) => x.id));
      return tanks.map((x) => {
        const balance = b.get(x.id) ?? 0;
        const capacity = Number(x.capacity), minLevel = Number(x.minLevel);
        return {
          tankId: x.id, farmId: x.farmId, name: x.name, product: x.product.name, capacity, minLevel, balance,
          free: round2(capacity - balance), percent: round2((balance / capacity) * 100),
          alert: balance < 0 ? "negativo" : balance < minLevel ? "abaixo_do_minimo" : null,
        };
      });
    });
  }

  /** Extrato do tanque: cada movimento com o saldo depois dele. Explica o saldo atual. */
  @Get("movements")
  @Requires("report.read")
  async movements(@CurrentTenant() t: Tenant, @Query(new ZodPipe(statementQuery)) q: ListQuery & { tankId: string }, @Res({ passthrough: true }) res: Response) {
    const rows = await this.prisma.tenant(t, async (tx) => {
      const tank = await tx.tank.findUnique({ where: { id: q.tankId } });
      if (!tank || !canSeeFarm(t, tank.farmId)) throw notFound("Tanque");
      const r = await tx.$queryRaw<Array<{ id: string; type: string; liters: string; occurred_at: Date; actor_user_id: string; actor_name: string | null; reason: string | null; ref_kind: string; ref_id: string; reverses_id: string | null; balance_after: string }>>`
        SELECT * FROM (
          SELECT m.id, m.type::text, m.liters::text, m.occurred_at, m.actor_user_id, u.name AS actor_name, m.reason, m.ref_kind, m.ref_id, m.reverses_id,
                 (SUM(m.liters) OVER (ORDER BY m.occurred_at, m.created_at, m.id))::text AS balance_after
          FROM stock_movements m LEFT JOIN users u ON u.id = m.actor_user_id
          WHERE m.tank_id = ${q.tankId}::uuid
        ) s
        WHERE (${q.from ?? null}::timestamptz IS NULL OR s.occurred_at >= ${q.from ?? null}::timestamptz)
          AND (${q.to ?? null}::timestamptz IS NULL OR s.occurred_at <= ${q.to ?? null}::timestamptz)
        ORDER BY s.occurred_at DESC, s.id DESC LIMIT ${q.limit}`;
      return r.map((m) => ({ id: m.id, type: m.type, liters: Number(m.liters), occurredAt: m.occurred_at, actor: { id: m.actor_user_id, name: m.actor_name }, reason: m.reason, ref: { kind: m.ref_kind, id: m.ref_id }, reversesId: m.reverses_id, balanceAfter: Number(m.balance_after) }));
    });
    if (q.format !== "csv") return rows;
    sendCsv(res, "extrato-tanque.csv", rows, [
      ["Data", (r) => r.occurredAt], ["Tipo", (r) => r.type], ["Litros", (r) => r.liters], ["Saldo depois", (r) => r.balanceAfter],
      ["Responsável", (r) => r.actor.name], ["Motivo", (r) => r.reason], ["Origem", (r) => r.ref.kind], ["Referência", (r) => r.ref.id],
    ]);
  }

  @Get("transfers")
  @Requires("report.read")
  transfers(@CurrentTenant() t: Tenant, @Query(new ZodPipe(listQuerySchema)) q: ListQuery) {
    return this.prisma.tenant(t, (tx) => tx.transfer.findMany({ where: { ...farmFilter(t, q.farmId), occurredAt: { gte: q.from, lte: q.to } }, orderBy: { occurredAt: "desc" }, take: q.limit }));
  }

  /** Transferência: saída na origem e entrada no destino, vinculadas, na mesma transação. */
  @Post("transfers")
  @Requires("stock.transfer")
  transfer(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createTransferSchema)) b: CreateTransferInput) {
    return this.prisma.tenant(t, async (tx) => {
      const locked = await this.stock.lockTanks(tx, [b.fromTankId, b.toTankId]);
      const from = locked.get(b.fromTankId), to = locked.get(b.toTankId);
      const e: Record<string, string> = {};
      if (!from || !canSeeFarm(t, from.farmId)) e.fromTankId = "Tanque de origem não encontrado";
      if (!to || !canSeeFarm(t, to.farmId)) e.toTankId = "Tanque de destino não encontrado";
      if (from && to && !e.fromTankId && !e.toTankId) {
        if (!from.active) e.fromTankId = "Tanque de origem inativo";
        if (!to.active) e.toTankId = "Tanque de destino inativo";
        else if (from.farmId !== to.farmId) e.toTankId = "Transferência entre fazendas ainda não é suportada";
        else if (from.productId !== to.productId) e.toTankId = "Os tanques armazenam produtos diferentes";
        if (toCents(b.liters) > toCents(from.balance)) e.liters = `Saldo insuficiente na origem (${fmtL(from.balance)})`;
        else if (toCents(to.balance + b.liters) > toCents(to.capacity)) e.liters = `Ultrapassa a capacidade do destino (livre: ${fmtL(to.capacity - to.balance)})`;
      }
      if (Object.keys(e).length) throw invalid(e);
      const id = randomUUID(), outId = randomUUID(), inId = randomUUID();
      const at = b.occurredAt ?? new Date();
      await this.stock.move(tx, t, { id: outId, farmId: from!.farmId, tankId: from!.id, type: "transferencia_saida", liters: -b.liters, occurredAt: at, refKind: "transferencia", refId: id, linkedId: inId, reason: b.reason });
      await this.stock.move(tx, t, { id: inId, farmId: to!.farmId, tankId: to!.id, type: "transferencia_entrada", liters: b.liters, occurredAt: at, refKind: "transferencia", refId: id, linkedId: outId, reason: b.reason });
      const tr = await tx.transfer.create({ data: { id, companyId: t.companyId, farmId: from!.farmId, fromTankId: from!.id, toTankId: to!.id, liters: b.liters, occurredAt: at, reason: b.reason, outMovementId: outId, inMovementId: inId, createdById: t.userId } });
      await this.audit.record(tx, t, { action: "stock.transferred", entity: "transfer", entityId: id, farmId: from!.farmId, after: tr, reason: b.reason });
      return tr;
    });
  }

  @Get("inventories")
  @Requires("report.read")
  inventories(@CurrentTenant() t: Tenant, @Query(new ZodPipe(listQuerySchema)) q: ListQuery) {
    return this.prisma.tenant(t, (tx) => tx.inventoryCount.findMany({ where: { ...farmFilter(t, q.farmId), ...(q.tankId ? { tankId: q.tankId } : {}), occurredAt: { gte: q.from, lte: q.to } }, orderBy: { occurredAt: "desc" }, take: q.limit }));
  }

  /** Medição física. Com `adjust`, a diferença vira movimentação de ajuste (exige stock.adjust). */
  @Post("inventories")
  @Requires("stock.inventory")
  inventory(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createInventorySchema)) b: CreateInventoryInput) {
    if (b.adjust && !can(t.role, "stock.adjust")) throw forbidden();
    return this.prisma.tenant(t, async (tx) => {
      const tank = await this.stock.lockTank(tx, b.tankId);
      if (!canSeeFarm(t, tank.farmId)) throw notFound("Tanque");
      if (toCents(b.measured) > toCents(tank.capacity)) throw invalid({ measured: `Maior que a capacidade do tanque (${fmtL(tank.capacity)})` });
      const difference = round2(b.measured - tank.balance);
      const id = randomUUID();
      const at = b.occurredAt ?? new Date();
      let adjustmentMovementId: string | null = null;
      if (b.adjust && toCents(difference) !== 0) {
        const mv = await this.stock.move(tx, t, { farmId: tank.farmId, tankId: tank.id, type: difference > 0 ? "ajuste_positivo" : "ajuste_negativo", liters: difference, occurredAt: at, refKind: "inventario", refId: id, reason: b.reason });
        adjustmentMovementId = mv.id;
      }
      const inv = await tx.inventoryCount.create({ data: {
        id, companyId: t.companyId, farmId: tank.farmId, tankId: tank.id, method: b.method, measured: b.measured, calculated: tank.balance,
        difference, adjustmentMovementId, reason: b.reason, occurredAt: at, createdById: t.userId,
      } });
      const pct = tank.balance !== 0 ? round2((difference / Math.abs(tank.balance)) * 100) : null;
      await this.audit.record(tx, t, { action: adjustmentMovementId ? "inventory.adjusted" : "inventory.recorded", entity: "inventory", entityId: id, farmId: tank.farmId, after: { ...inv, differencePercent: pct }, reason: b.reason });
      return { ...inv, differencePercent: pct, outOfTolerance: pct === null ? toCents(difference) !== 0 : Math.abs(pct) > INVENTORY_TOLERANCE_PCT };
    });
  }
}
