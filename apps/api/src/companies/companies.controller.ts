import { Body, Controller, Get, Post } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createCompanySchema, type CreateCompanyInput } from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { CurrentTenant, CurrentUser, Requires, type Tenant } from "../tenancy/tenant.js";
import type { AuthUser } from "../auth/auth.service.js";

@Controller("companies")
export class CompaniesController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** Empresas acessíveis ao usuário. */
  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.prisma.tenant({ userId: user.id }, (tx) => tx.company.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, document: true, createdAt: true } }));
  }

  /** Cria uma empresa; quem cria vira administrador dela. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body(new ZodPipe(createCompanySchema)) body: CreateCompanyInput) {
    const id = randomUUID();
    const ctx = { userId: user.id, companyId: id };
    return this.prisma.tenant(ctx, async (tx) => {
      const company = await tx.company.create({ data: { id, name: body.name, document: body.document } });
      const m = await tx.membership.create({ data: { companyId: id, userId: user.id, role: "admin" } });
      await this.audit.record(tx, ctx, { action: "company.created", entity: "company", entityId: id, after: company });
      await this.audit.record(tx, ctx, { action: "member.added", entity: "membership", entityId: m.id, after: { userId: user.id, role: "admin" } });
      return company;
    });
  }

  /** Empresa do contexto atual. */
  @Get("current")
  @Requires("company.read")
  current(@CurrentTenant() t: Tenant) {
    return this.prisma.tenant(t, (tx) => tx.company.findUniqueOrThrow({ where: { id: t.companyId } }));
  }
}
