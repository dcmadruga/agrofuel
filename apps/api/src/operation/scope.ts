import { canSeeFarm, type Tenant } from "../tenancy/tenant.js";
import { notFound } from "../common/http.js";

/** Filtro de fazenda para consultas: respeita as fazendas do vínculo e o filtro pedido. */
export function farmFilter(t: Tenant, farmId?: string): { farmId?: string | { in: string[] } } {
  if (farmId) {
    if (!canSeeFarm(t, farmId)) throw notFound("Fazenda");
    return { farmId };
  }
  return t.farmIds ? { farmId: { in: t.farmIds } } : {};
}

/** Lista de fazendas visíveis para SQL bruto (null = todas da empresa). */
export function visibleFarmIds(t: Tenant, farmId?: string): string[] | null {
  if (farmId) {
    if (!canSeeFarm(t, farmId)) throw notFound("Fazenda");
    return [farmId];
  }
  return t.farmIds;
}

export const num = (v: unknown) => (v == null ? null : Number(v));
