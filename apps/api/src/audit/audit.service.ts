import { Injectable } from "@nestjs/common";
import type { Tx } from "@agrofuel/db";
import type { Tenant } from "../tenancy/tenant.js";

export interface AuditInput {
  action: string; entity: string; entityId: string; farmId?: string | null;
  before?: unknown; after?: unknown; reason?: string; source?: string;
}

const json = (v: unknown) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

@Injectable()
export class AuditService {
  /** Grava na mesma transação da alteração: ou as duas ficam, ou nenhuma. */
  record(tx: Tx, t: Pick<Tenant, "companyId" | "userId">, a: AuditInput) {
    return tx.auditLog.create({
      data: { companyId: t.companyId, actorUserId: t.userId, farmId: a.farmId ?? null, action: a.action, entity: a.entity, entityId: a.entityId, before: json(a.before), after: json(a.after), reason: a.reason, ...(a.source ? { source: a.source } : {}) },
    });
  }
}
