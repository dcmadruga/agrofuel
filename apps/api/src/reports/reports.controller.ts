import { Controller, Get, Query } from "@nestjs/common";
import { z } from "zod";
import { consumptionIntervals, rateUnit, round2, summarizeConsumption, weightedAveragePrice } from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";
import { farmFilter } from "../operation/scope.js";
import { balances } from "../operation/queries.js";
import { SILENCE_HOURS } from "../connect/connect.service.js";

const periodQuery = z.object({
  farmId: z.string().uuid().optional(),
  from: z.iso.datetime({ offset: true }).transform((s) => new Date(s)).optional(),
  to: z.iso.datetime({ offset: true }).transform((s) => new Date(s)).optional(),
});
type Period = z.infer<typeof periodQuery>;
const DAY = 86_400_000;

@Controller("reports")
export class ReportsController {
  constructor(private prisma: PrismaService) {}

  /**
   * Consumo por máquina pelo ciclo de tanque cheio, com custo pelo custo médio ponderado das entradas.
   * Conta os ciclos que terminam no período. Sem ciclo fechado, o indicador volta como não calculável.
   */
  @Get("consumption")
  @Requires("report.read")
  consumption(@CurrentTenant() t: Tenant, @Query(new ZodPipe(periodQuery)) q: Period) {
    const to = q.to ?? new Date();
    const from = q.from ?? new Date(to.getTime() - 30 * DAY);
    return this.prisma.tenant(t, async (tx) => {
      const machines = await tx.machine.findMany({ where: { ...farmFilter(t, q.farmId) }, orderBy: { code: "asc" } });
      const fills = await tx.refueling.findMany({
        where: { machineId: { in: machines.map((m) => m.id) }, occurredAt: { lte: to } },
        select: { id: true, machineId: true, occurredAt: true, liters: true, meter: true, fullTank: true, status: true, activityId: true },
        orderBy: { occurredAt: "asc" },
      });
      const receipts = await tx.fuelReceipt.findMany({ where: { ...farmFilter(t, q.farmId), receivedAt: { lte: to } }, include: { purchase: { select: { unitPrice: true, productId: true } } } });
      const priceByProduct = new Map<string, number | null>();
      const price = (productId: string) => {
        if (!priceByProduct.has(productId)) {
          priceByProduct.set(productId, weightedAveragePrice(receipts.filter((r) => r.purchase.productId === productId).map((r) => ({ liters: Number(r.receivedLiters), unitPrice: Number(r.purchase.unitPrice) }))));
        }
        return priceByProduct.get(productId)!;
      };
      const rows = machines.map((m) => {
        const mine = fills.filter((f) => f.machineId === m.id).map((f) => ({ ...f, liters: Number(f.liters), meter: f.meter == null ? null : Number(f.meter) }));
        const intervals = consumptionIntervals(m.meterType, mine).filter((i) => i.end >= from.toISOString());
        const summary = summarizeConsumption(m.meterType, intervals);
        const refueled = mine.filter((f) => f.status === "confirmado" && f.occurredAt >= from).reduce((s, f) => s + f.liters, 0);
        const ppl = price(m.productId);
        return {
          machineId: m.id, code: m.code, name: m.name, farmId: m.farmId, meterType: m.meterType, unit: rateUnit(m.meterType),
          refueledLiters: round2(refueled), ...summary,
          costPerLiter: ppl === null ? null : round2(ppl),
          costPerUnit: ppl === null || summary.rate === null ? null : round2(ppl * summary.rate),
          intervalsDetail: intervals,
        };
      });
      return { from, to, method: "ciclo_tanque_cheio", costMethod: "custo_medio_ponderado", machines: rows };
    });
  }

  /** Números do painel: saldos, abastecimentos de hoje e do período, recebido, maiores volumes e alertas. */
  @Get("dashboard")
  @Requires("report.read")
  dashboard(@CurrentTenant() t: Tenant, @Query(new ZodPipe(periodQuery)) q: Period) {
    const to = q.to ?? new Date();
    const from = q.from ?? new Date(to.getTime() - 30 * DAY);
    const today = new Date(to); today.setHours(0, 0, 0, 0);
    const scope = farmFilter(t, q.farmId);
    return this.prisma.tenant(t, async (tx) => {
      const tanks = await tx.tank.findMany({ where: { ...scope, active: true }, orderBy: { name: "asc" } });
      const b = await balances(tx, tanks.map((x) => x.id));
      const silentBefore = new Date(Date.now() - SILENCE_HOURS * 3_600_000);
      const [period, day, received, top, overBalance, silentDevices, waitingEvents] = await Promise.all([
        tx.refueling.aggregate({ where: { ...scope, status: "confirmado", occurredAt: { gte: from, lte: to } }, _sum: { liters: true }, _count: true }),
        tx.refueling.aggregate({ where: { ...scope, status: "confirmado", occurredAt: { gte: today, lte: to } }, _sum: { liters: true }, _count: true }),
        tx.fuelReceipt.aggregate({ where: { ...scope, receivedAt: { gte: from, lte: to } }, _sum: { receivedLiters: true }, _count: true }),
        tx.refueling.groupBy({ by: ["machineId"], where: { ...scope, status: "confirmado", occurredAt: { gte: from, lte: to } }, _sum: { liters: true }, orderBy: { _sum: { liters: "desc" } }, take: 5 }),
        tx.refueling.count({ where: { ...scope, status: "confirmado", balanceJustification: { not: null }, occurredAt: { gte: from, lte: to } } }),
        tx.automationDevice.findMany({ where: { ...scope, active: true, OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: silentBefore } }] }, select: { id: true, name: true, lastSeenAt: true } }),
        tx.deviceEvent.count({ where: { ...scope, status: { in: ["aguardando_complemento", "rejeitado"] } } }),
      ]);
      const names = new Map((await tx.machine.findMany({ where: { id: { in: top.map((x) => x.machineId) } }, select: { id: true, code: true, name: true } })).map((m) => [m.id, m]));
      const tankRows = tanks.map((x) => ({ tankId: x.id, farmId: x.farmId, name: x.name, capacity: Number(x.capacity), minLevel: Number(x.minLevel), balance: b.get(x.id) ?? 0 }));
      const alerts = [
        ...tankRows.filter((x) => x.balance < 0).map((x) => ({ kind: "saldo_negativo", tankId: x.tankId, message: `${x.name} com saldo negativo: faça um recebimento ou inventário` })),
        ...tankRows.filter((x) => x.balance >= 0 && x.balance < x.minLevel).map((x) => ({ kind: "abaixo_do_minimo", tankId: x.tankId, message: `${x.name} abaixo do nível mínimo` })),
        ...(overBalance ? [{ kind: "acima_do_saldo", message: `${overBalance} abastecimento(s) liberado(s) acima do saldo no período` }] : []),
        ...silentDevices.map((d) => ({ kind: "dispositivo_sem_comunicacao", deviceId: d.id, message: d.lastSeenAt ? `${d.name} sem comunicação há mais de ${SILENCE_HOURS} h` : `${d.name} nunca se comunicou` })),
        ...(waitingEvents ? [{ kind: "eventos_pendentes", message: `${waitingEvents} evento(s) de equipamento aguardando complemento ou rejeitado(s)` }] : []),
      ];
      return {
        from, to,
        stock: { total: round2(tankRows.reduce((s, x) => s + x.balance, 0)), tanks: tankRows },
        refuelings: { today: { count: day._count, liters: Number(day._sum.liters ?? 0) }, period: { count: period._count, liters: Number(period._sum.liters ?? 0) } },
        received: { count: received._count, liters: Number(received._sum.receivedLiters ?? 0) },
        topMachines: top.map((x) => ({ machineId: x.machineId, code: names.get(x.machineId)?.code, name: names.get(x.machineId)?.name, liters: Number(x._sum.liters ?? 0) })),
        alerts,
      };
    });
  }
}
