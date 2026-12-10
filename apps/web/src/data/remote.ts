// Modo conectado: carrega os dados da empresa pela API e os converte para o mesmo formato
// que as telas já usam. O servidor é a fonte da verdade; o navegador só guarda a sessão.
import type { DemoState, ID, Machine, MovementType, Refueling, StockMovement } from "@/domain/types";
import { ApiError, type Api } from "./api";

/** Quantos movimentos por tanque o navegador carrega. O saldo continua exato: o restante vira "saldo anterior". */
const MOVEMENTS_PER_TANK = 500;
const LIMIT = 1000;

export interface Me { id: string; email: string; name: string; companies: { id: string; name: string; role: string; permissions?: string[] }[] }

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = Record<string, any>;

/** Algumas listas exigem permissões que nem todo papel tem: sem permissão, a lista vem vazia. */
async function optional<T>(p: Promise<T>, empty: T): Promise<T> {
  try { return await p; } catch (e) { if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return empty; throw e; }
}

export const AUDIT_LABEL: Record<string, string> = {
  "refueling.created": "Abastecimento registrado",
  "refueling.created_over_balance": "Abastecimento liberado acima do saldo",
  "refueling.reversed": "Estorno de abastecimento",
  "purchase.created": "Compra registrada",
  "purchase.received": "Recebimento confirmado",
  "purchase.cancelled": "Compra cancelada",
  "stock.transferred": "Transferência entre tanques",
  "inventory.recorded": "Inventário registrado",
  "inventory.adjusted": "Inventário com ajuste",
  "farm.settings_changed": "Regra de saldo insuficiente alterada",
  "farm.created": "Propriedade cadastrada",
  "farm.updated": "Propriedade alterada",
  "member.invited": "Usuário convidado",
  "member.updated": "Acesso de usuário alterado",
};
const ENTITY_LABEL: Record<string, string> = {
  machine: "Máquina", tank: "Tanque", pump: "Bomba", product: "Produto", operator: "Operador", supplier: "Fornecedor", activity: "Atividade",
};
export function auditLabel(action: string) {
  if (AUDIT_LABEL[action]) return AUDIT_LABEL[action];
  const [entity, verb] = action.split(".");
  const what = ENTITY_LABEL[entity] ?? entity;
  return `${what} ${({ created: "cadastrado(a)", updated: "alterado(a)", deactivated: "inativado(a)", reactivated: "reativado(a)" } as Record<string, string>)[verb] ?? verb}`;
}

export async function loadRemote(api: Api, me: Me): Promise<DemoState> {
  const [company, farms, products, operators, activities, tanks, pumps, machines, suppliers, refuelings, purchases, transfers, inventories, audit, members, balances] = await Promise.all([
    api.get<Raw>("/companies/current"),
    api.get<Raw[]>("/farms"),
    api.get<Raw[]>("/products"),
    api.get<Raw[]>("/operators"),
    api.get<Raw[]>("/activities"),
    api.get<Raw[]>("/tanks"),
    api.get<Raw[]>("/pumps"),
    api.get<Raw[]>("/machines"),
    api.get<Raw[]>("/suppliers"),
    api.get<Raw[]>(`/refuelings?limit=${LIMIT}`),
    optional(api.get<Raw[]>(`/purchases?limit=${LIMIT}`), []),
    optional(api.get<Raw[]>(`/stock/transfers?limit=${LIMIT}`), []),
    optional(api.get<Raw[]>(`/stock/inventories?limit=${LIMIT}`), []),
    optional(api.get<Raw[]>("/audit-logs?limit=200"), []),
    optional(api.get<Raw[]>("/members"), []),
    api.get<Raw[]>("/stock/balances"),
  ]);
  const farmIds = farms.map((f) => f.id as string);

  // Extrato por tanque (quem não pode ver extratos recebe só o saldo, como "saldo anterior").
  const movements: StockMovement[] = [];
  const statements = await Promise.all(tanks.map((t) => optional(api.get<Raw[]>(`/stock/movements?tankId=${t.id}&limit=${MOVEMENTS_PER_TANK}`), null)));
  tanks.forEach((t, i) => {
    const rows = statements[i];
    const current = Number(t.balance ?? balances.find((b) => b.tankId === t.id)?.balance ?? 0);
    let opening = current;
    let openingAt = new Date(0).toISOString();
    if (rows) {
      for (const m of rows) {
        movements.push({
          id: m.id, farmId: t.farmId, tankId: t.id, type: m.type as MovementType, liters: Number(m.liters), at: m.occurredAt,
          byId: m.actor?.id, reason: m.reason ?? undefined, ref: { kind: m.ref.kind, id: m.ref.id }, reversesId: m.reversesId ?? undefined,
        });
      }
      const oldest = rows[rows.length - 1];
      opening = oldest ? round2(Number(oldest.balanceAfter) - Number(oldest.liters)) : current;
      if (oldest) openingAt = new Date(new Date(oldest.occurredAt).getTime() - 1).toISOString();
    }
    if (Math.abs(opening) >= 0.005) {
      movements.push({ id: `saldo-${t.id}`, farmId: t.farmId, tankId: t.id, type: "saldo_anterior", liters: opening, at: openingAt, byId: "", ref: { kind: "historico", id: t.id } });
    }
  });

  const userNames: Record<ID, string> = { [me.id]: me.name };
  for (const m of members) userNames[m.user.id] = m.user.name;

  return {
    version: 0,
    company: { id: company.id, name: company.name },
    farms: farms.map((f) => ({ id: f.id, companyId: f.companyId, name: f.name, city: f.city ?? "", tag: f.tag, code: f.code })),
    farmSettings: Object.fromEntries(farms.map((f) => [f.id, { insufficientBalance: f.insufficientBalancePolicy }])),
    products: products.map((p) => ({ id: p.id, name: p.name, unit: "L" as const })),
    operators: operators.filter((o) => o.active).map((o) => ({ id: o.id, name: o.name, role: "operador" as const, farmIds: o.farmId ? [o.farmId] : farmIds })),
    activities: activities.filter((a) => a.active).map((a) => ({ id: a.id, name: a.name })),
    suppliers: suppliers.map((s) => ({ id: s.id, name: s.name, active: s.active })),
    tanks: tanks.filter((t) => t.active).map((t) => ({ id: t.id, farmId: t.farmId, name: t.name, productId: t.productId, capacity: Number(t.capacity), minLevel: Number(t.minLevel), location: t.location ?? "" })),
    pumps: pumps.filter((p) => p.active).map((p) => ({ id: p.id, farmId: p.farmId, tankId: p.tankId, name: p.name, measurement: p.measurement })),
    machines: machines.map((m): Machine => ({
      id: m.id, farmId: m.farmId, code: m.code, name: m.name, type: m.type, brand: m.brand ?? "", model: m.model ?? "", year: m.year ?? 0,
      productId: m.productId, meterType: m.meterType, tankCapacity: Number(m.tankCapacity), active: m.active, notes: m.notes ?? undefined,
      initialMeter: Number(m.initialMeter), createdAt: m.createdAt,
    })),
    movements,
    refuelings: refuelings.map((r): Refueling => ({
      id: r.id, farmId: r.farmId, machineId: r.machineId, operatorId: r.operatorId, tankId: r.tankId, pumpId: r.pumpId, productId: r.productId,
      liters: Number(r.liters), meter: r.meter == null ? null : Number(r.meter), fullTank: r.fullTank, activityId: r.activityId ?? undefined,
      at: r.occurredAt, source: r.source, notes: r.notes ?? undefined, meterJustification: r.meterJustification ?? undefined,
      movementId: r.movementId, status: r.status,
      balanceOverride: r.balanceJustification ? { balanceBefore: Number(r.balanceBefore), justification: r.balanceJustification } : undefined,
      reversal: r.status === "estornado" ? { at: r.reversedAt, byId: r.reversedById, reason: r.reversalReason, movementId: r.reversalMovementId } : undefined,
    })),
    receipts: purchases.filter((p) => p.receipt).map((p) => ({
      id: p.receipt.id, farmId: p.farmId, tankId: p.receipt.tankId, supplier: p.supplier?.name ?? "", document: p.document,
      purchasedLiters: Number(p.purchasedLiters), receivedLiters: Number(p.receipt.receivedLiters), unitPrice: Number(p.unitPrice),
      divergenceReason: p.receipt.divergenceReason ?? undefined, at: p.receipt.receivedAt, byId: p.receipt.createdById, movementId: p.receipt.movementId,
    })),
    transfers: transfers.map((x) => ({ id: x.id, farmId: x.farmId, fromTankId: x.fromTankId, toTankId: x.toTankId, liters: Number(x.liters), at: x.occurredAt, byId: x.createdById, reason: x.reason ?? undefined })),
    inventories: inventories.map((x) => ({
      id: x.id, farmId: x.farmId, tankId: x.tankId, at: x.occurredAt, byId: x.createdById, method: x.method,
      measured: Number(x.measured), calculated: Number(x.calculated), adjustmentMovementId: x.adjustmentMovementId ?? undefined, reason: x.reason ?? undefined,
    })),
    devices: [],
    audit: audit.map((a) => ({ id: a.id, at: a.createdAt, byId: a.actorUserId, action: auditLabel(a.action), entity: a.entity, entityId: a.entityId, detail: a.reason ?? undefined })),
    currentUserId: me.id,
    userNames,
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
