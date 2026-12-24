import { createParamDecorator, type ExecutionContext, SetMetadata } from "@nestjs/common";
import type { Permission, Role } from "@agrofuel/domain";
import type { AuthedRequest } from "../auth/auth.guard.js";

export interface Tenant {
  userId: string;
  companyId: string;
  membershipId: string;
  role: Role;
  /** null = todas as fazendas da empresa. */
  farmIds: string[] | null;
}

export type TenantRequest = AuthedRequest & { tenant?: Tenant };

export const REQUIRES = "agrofuel:requires";
/** Rota de empresa: exige cabeçalho X-Company-Id com vínculo ativo e a permissão indicada. */
export const Requires = (permission: Permission) => SetMetadata(REQUIRES, permission);

export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  const t = ctx.switchToHttp().getRequest<TenantRequest>().tenant;
  if (!t) throw new Error("Rota sem @Requires usando @CurrentTenant");
  return t;
});

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().user);

export const canSeeFarm = (t: Tenant, farmId: string) => t.farmIds === null || t.farmIds.includes(farmId);
