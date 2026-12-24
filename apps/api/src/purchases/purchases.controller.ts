import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { randomUUID } from "node:crypto";
import {
  can, cancelPurchaseSchema, createPurchaseSchema, listQuerySchema, receivePurchaseSchema, toCents,
  type CancelPurchaseInput, type CreatePurchaseInput, type ListQuery, type ReceivePurchaseInput,
} from "@agrofuel/domain";
import type { Tx } from "@agrofuel/db";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { conflict, forbidden, invalid, notFound } from "../common/http.js";
import { farmFilter } from "../operation/scope.js";
import { fmtL, StockService } from "../operation/stock.service.js";
import { sendCsv } from "../common/csv.js";
import { plain } from "../common/decimal.interceptor.js";

@Controller("purchases")
export class PurchasesController {
  constructor(private prisma: PrismaService, private audit: AuditService, private stock: StockService) {}

  @Get()
  @Requires("report.read")
  async list(@CurrentTenant() t: Tenant, @Query(new ZodPipe(listQuerySchema)) q: ListQuery, @Res({ passthrough: true }) res: Response) {
    const rows = await this.prisma.tenant(t, (tx) => tx.fuelPurchase.findMany({
      where: { ...farmFilter(t, q.farmId), purchasedAt: { gte: q.from, lte: q.to } },
      include: { supplier: { select: { name: true } }, product: { select: { name: true } }, receipt: true },
      orderBy: { purchasedAt: "desc" }, take: q.limit,
    }));
    if (q.format !== "csv") return rows;
    const p = plain(rows) as Array<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
    sendCsv(res, "compras.csv", p, [
      ["Data da compra", (r) => r.purchasedAt], ["Fornecedor", (r) => r.supplier.name], ["Produto", (r) => r.product.name],
      ["Documento", (r) => r.document], ["Litros comprados", (r) => r.purchasedLiters], ["Preço por litro", (r) => r.unitPrice],
      ["Valor total", (r) => r.totalAmount], ["Situação", (r) => r.status], ["Litros recebidos", (r) => r.receipt?.receivedLiters],
      ["Data do recebimento", (r) => r.receipt?.receivedAt], ["Justificativa da divergência", (r) => r.receipt?.divergenceReason],
    ]);
  }

  @Post()
  @Requires("purchase.manage")
  create(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createPurchaseSchema)) b: CreatePurchaseInput) {
    if (!canSeeFarm(t, b.farmId)) throw invalid({ farmId: "Fazenda não encontrada" });
    return this.prisma.tenant(t, async (tx) => {
      const [farm, supplier, product] = await Promise.all([
        tx.farm.findUnique({ where: { id: b.farmId } }), tx.supplier.findUnique({ where: { id: b.supplierId } }), tx.fuelProduct.findUnique({ where: { id: b.productId } }),
      ]);
      if (!farm?.active) throw invalid({ farmId: "Fazenda não encontrada" });
      if (!supplier?.active) throw invalid({ supplierId: "Fornecedor não encontrado ou inativo" });
      if (!product?.active) throw invalid({ productId: "Produto não encontrado ou inativo" });
      const { receive, ...data } = b;
      const p = await tx.fuelPurchase.create({ data: {
        companyId: t.companyId, farmId: data.farmId, supplierId: data.supplierId, productId: data.productId, document: data.document,
        purchasedLiters: data.purchasedLiters, unitPrice: data.unitPrice, totalAmount: Math.round(data.purchasedLiters * data.unitPrice * 100) / 100,
        purchasedAt: data.purchasedAt ?? new Date(), notes: data.notes, createdById: t.userId,
      } });
      await this.audit.record(tx, t, { action: "purchase.created", entity: "purchase", entityId: p.id, farmId: p.farmId, after: p });
      if (!receive) return p;
      if (!can(t.role, "stock.receive")) throw forbidden();
      const receipt = await this.doReceive(tx, t, p, receive);
      return { ...p, status: "recebida", receipt };
    });
  }

  /** Confirma o recebimento físico: só aqui o combustível entra no estoque. */
  @Post(":id/receive")
  @Requires("stock.receive")
  receive(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(receivePurchaseSchema)) b: ReceivePurchaseInput) {
    return this.prisma.tenant(t, async (tx) => this.doReceive(tx, t, await this.lockPurchase(tx, t, id), b));
  }

  private async doReceive(tx: Tx, t: Tenant, p: { id: string; farmId: string; productId: string; purchasedLiters: unknown }, b: ReceivePurchaseInput) {
    const tank = await this.stock.lockTank(tx, b.tankId);
    const e: Record<string, string> = {};
    if (tank.farmId !== p.farmId) e.tankId = "O tanque precisa ser da fazenda da compra";
    else if (!tank.active) e.tankId = "Tanque inativo";
    else if (tank.productId !== p.productId) e.tankId = "Este tanque armazena outro produto";
    else if (toCents(tank.balance + b.receivedLiters) > toCents(tank.capacity))
      e.receivedLiters = `Ultrapassa a capacidade do ${tank.name} (livre: ${fmtL(tank.capacity - tank.balance)}). Se o saldo estiver errado, faça um inventário antes.`;
    const purchased = Number(p.purchasedLiters);
    if (toCents(purchased) !== toCents(b.receivedLiters) && (b.divergenceReason?.length ?? 0) < 10)
      e.divergenceReason = `Comprado (${fmtL(purchased)}) e recebido (${fmtL(b.receivedLiters)}) são diferentes: justifique (mín. 10 caracteres)`;
    if (Object.keys(e).length) throw invalid(e);
    const receiptId = randomUUID();
    const at = b.receivedAt ?? new Date();
    const mv = await this.stock.move(tx, t, { farmId: p.farmId, tankId: tank.id, type: "entrada_recebimento", liters: b.receivedLiters, occurredAt: at, refKind: "recebimento", refId: receiptId });
    const receipt = await tx.fuelReceipt.create({ data: {
      id: receiptId, companyId: t.companyId, farmId: p.farmId, purchaseId: p.id, tankId: tank.id, receivedLiters: b.receivedLiters,
      divergenceReason: b.divergenceReason, receivedAt: at, movementId: mv.id, createdById: t.userId,
    } });
    await tx.fuelPurchase.update({ where: { id: p.id }, data: { status: "recebida" } });
    await this.audit.record(tx, t, { action: "purchase.received", entity: "purchase", entityId: p.id, farmId: p.farmId, after: receipt, reason: b.divergenceReason });
    return { ...receipt, balanceAfter: tank.balance + b.receivedLiters };
  }

  @Post(":id/cancel")
  @Requires("purchase.manage")
  cancel(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(cancelPurchaseSchema)) b: CancelPurchaseInput) {
    return this.prisma.tenant(t, async (tx) => {
      const p = await this.lockPurchase(tx, t, id);
      const after = await tx.fuelPurchase.update({ where: { id }, data: { status: "cancelada", cancelReason: b.reason } });
      await this.audit.record(tx, t, { action: "purchase.cancelled", entity: "purchase", entityId: id, farmId: p.farmId, before: { status: p.status }, after: { status: "cancelada" }, reason: b.reason });
      return after;
    });
  }

  private async lockPurchase(tx: Tx, t: Tenant, id: string) {
    await tx.$queryRaw`SELECT id FROM fuel_purchases WHERE id = ${id}::uuid FOR UPDATE`;
    const p = await tx.fuelPurchase.findUnique({ where: { id } });
    if (!p || !canSeeFarm(t, p.farmId)) throw notFound("Compra");
    if (p.status !== "pendente") throw conflict("purchase_not_pending", p.status === "recebida" ? "Esta compra já foi recebida" : "Esta compra foi cancelada");
    return p;
  }
}
