import { Controller, Get, Query } from "@nestjs/common";
import { PrismaService } from "../common/prisma.service.js";
import { CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";

@Controller("audit-logs")
export class AuditController {
  constructor(private prisma: PrismaService) {}
  @Get()
  @Requires("audit.read")
  list(@CurrentTenant() t: Tenant, @Query("entity") entity?: string, @Query("limit") limit = "50") {
    const take = Math.min(Math.max(Number(limit) || 50, 1), 200);
    return this.prisma.tenant(t, (tx) => tx.auditLog.findMany({
      where: {
        ...(entity ? { entity } : {}),
        // usuário restrito a fazendas vê só o que é da empresa toda ou das suas fazendas
        ...(t.farmIds ? { OR: [{ farmId: null }, { farmId: { in: t.farmIds } }] } : {}),
      },
      orderBy: { createdAt: "desc" }, take,
    }));
  }
}
