import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Tx } from "@agrofuel/db";
import { toCents } from "@agrofuel/domain";
import type { Tenant } from "../tenancy/tenant.js";
import { notFound } from "../common/http.js";

type MovementType = "entrada_recebimento" | "saida_abastecimento" | "transferencia_saida" | "transferencia_entrada" | "ajuste_positivo" | "ajuste_negativo" | "estorno";

export interface LockedTank {
  id: string; farmId: string; productId: string; name: string; active: boolean;
  capacity: number; minLevel: number; balance: number;
}

/**
 * Operações no livro de estoque. Toda escrita trava a linha do tanque (SELECT ... FOR UPDATE)
 * antes de ler o saldo, então duas operações simultâneas no mesmo tanque acontecem uma depois da outra.
 */
@Injectable()
export class StockService {
  /** Trava os tanques em ordem de id (evita deadlock) e devolve cada um com o saldo atual. */
  async lockTanks(tx: Tx, ids: string[]): Promise<Map<string, LockedTank>> {
    const sorted = [...new Set(ids)].sort();
    const out = new Map<string, LockedTank>();
    for (const id of sorted) {
      const rows = await tx.$queryRaw<{ id: string; farm_id: string; product_id: string; name: string; active: boolean; capacity: string; min_level: string }[]>`
        SELECT id, farm_id, product_id, name, active, capacity, min_level FROM tanks WHERE id = ${id}::uuid FOR UPDATE`;
      const r = rows[0];
      if (!r) continue;
      out.set(id, { id: r.id, farmId: r.farm_id, productId: r.product_id, name: r.name, active: r.active, capacity: Number(r.capacity), minLevel: Number(r.min_level), balance: await this.balance(tx, id) });
    }
    return out;
  }

  async lockTank(tx: Tx, id: string) {
    const t = (await this.lockTanks(tx, [id])).get(id);
    if (!t) throw notFound("Tanque");
    return t;
  }

  /** Saldo = soma do livro. Nunca é uma coluna editável. */
  async balance(tx: Tx, tankId: string): Promise<number> {
    const [r] = await tx.$queryRaw<{ s: string | null }[]>`SELECT COALESCE(SUM(liters), 0)::text AS s FROM stock_movements WHERE tank_id = ${tankId}::uuid`;
    return Number(r.s);
  }

  move(tx: Tx, t: Tenant, m: { id?: string; farmId: string; tankId: string; type: MovementType; liters: number; occurredAt: Date; refKind: string; refId: string; reason?: string | null; reversesId?: string; linkedId?: string }) {
    return tx.stockMovement.create({ data: {
      id: m.id ?? randomUUID(), companyId: t.companyId, farmId: m.farmId, tankId: m.tankId, type: m.type,
      liters: toCents(m.liters) / 100, occurredAt: m.occurredAt, actorUserId: t.userId, refKind: m.refKind, refId: m.refId,
      reason: m.reason ?? null, reversesId: m.reversesId, linkedId: m.linkedId,
    } });
  }
}

export const fmtL = (n: number) => `${n.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} L`;
