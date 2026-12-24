import { Controller, Get } from "@nestjs/common";
import { permissionsOf } from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { CurrentUser } from "../tenancy/tenant.js";
import type { AuthUser } from "../auth/auth.service.js";

@Controller("me")
export class MeController {
  constructor(private prisma: PrismaService) {}
  /** Usuário logado e as empresas a que tem acesso (para escolher o X-Company-Id). */
  @Get()
  async me(@CurrentUser() user: AuthUser) {
    const memberships = await this.prisma.tenant({ userId: user.id }, (tx) =>
      tx.membership.findMany({ where: { userId: user.id, active: true }, include: { company: { select: { id: true, name: true } } }, orderBy: { createdAt: "asc" } }));
    return {
      user: { id: user.id, email: user.email, name: user.name },
      companies: memberships.map((m) => ({ id: m.company.id, name: m.company.name, role: m.role, allFarms: m.allFarms, permissions: permissionsOf(m.role) })),
    };
  }
}
