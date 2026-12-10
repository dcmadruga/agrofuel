import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { toCents, round2, type CreateRefuelingInput } from "@agrofuel/domain";
import type { Tx } from "@agrofuel/db";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, type Tenant } from "../tenancy/tenant.js";
import { conflict, invalid } from "../common/http.js";
import { fmtL, StockService } from "../operation/stock.service.js";
import { meterAt } from "../operation/queries.js";

type RecordSource = "manual" | "semiautomatico" | "automatico";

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

/**
 * Registro de abastecimento, usado pela tela (manual e fila offline) e pelo Connect (eventos de equipamento).
 * Mesmas regras para todas as origens: saldo pela política da fazenda, leitura, combustível, capacidade.
 */
@Injectable()
export class RefuelingService {
  constructor(private audit: AuditService, private stock: StockService) {}

  async register(tx: Tx, t: Tenant, b: CreateRefuelingInput, opts: { key?: string; source?: RecordSource } = {}) {
    const { key, source = "manual" } = opts;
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
      // Compara com a leitura válida mais recente até a hora do abastecimento (vale para retroativos e offline).
      const last = (await meterAt(tx, m.id, b.occurredAt ?? new Date())) ?? Number(m.initialMeter);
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
      activityId: b.activityId, liters: b.liters, meter, fullTank: b.fullTank, occurredAt: at, source, notes: b.notes,
      meterJustification: meter !== null && b.meterJustification ? b.meterJustification : null,
      balanceBefore: tank.balance, balanceJustification: overBalance ? b.balanceJustification : null,
      idempotencyKey: key ?? null, movementId: mv.id, createdById: t.userId, capturedOffline: b.capturedOffline,
    }, include });
    if (meter !== null) {
      await tx.machineMeterReading.create({ data: { companyId: t.companyId, machineId: m.id, value: meter, readAt: at, source, refuelingId: id, justification: r.meterJustification, createdById: t.userId } });
    }
    await this.audit.record(tx, t, {
      action: overBalance ? "refueling.created_over_balance" : "refueling.created", entity: "refueling", entityId: id, farmId: pump.farmId,
      source: source === "manual" ? "api" : "connect",
      after: { machine: m.code, liters: b.liters, meter, tank: tank.name, balanceBefore: tank.balance, capturedOffline: b.capturedOffline }, reason: overBalance ? b.balanceJustification : r.meterJustification ?? undefined,
    });
    return { ...r, balanceAfter: round2(tank.balance - b.liters), warnings };
  }

}
