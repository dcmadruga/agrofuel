import { Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { can, createFarmSchema, updateFarmSchema, type CreateFarmInput, type UpdateFarmInput } from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { canSeeFarm, CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";

@Controller("farms")
export class FarmsController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @Requires("farm.read")
  list(@CurrentTenant() t: Tenant) {
    return this.prisma.tenant(t, (tx) => tx.farm.findMany({ where: t.farmIds ? { id: { in: t.farmIds } } : {}, orderBy: { name: "asc" } }));
  }

  @Get(":id")
  @Requires("farm.read")
  async get(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string) {
    const farm = canSeeFarm(t, id) ? await this.prisma.tenant(t, (tx) => tx.farm.findUnique({ where: { id } })) : null;
    if (!farm) throw new NotFoundException({ code: "not_found", message: "Fazenda não encontrada" });
    return farm;
  }

  @Post()
  @Requires("farm.manage")
  create(@CurrentTenant() t: Tenant, @Body(new ZodPipe(createFarmSchema)) body: CreateFarmInput) {
    return this.prisma.tenant(t, async (tx) => {
      const farm = await tx.farm.create({ data: { ...body, companyId: t.companyId } });
      await this.audit.record(tx, t, { action: "farm.created", entity: "farm", entityId: farm.id, farmId: farm.id, after: farm });
      return farm;
    });
  }

  /** Dados cadastrais exigem farm.manage; a regra de saldo insuficiente pode ser mudada com farm.settings. */
  @Patch(":id")
  @Requires("farm.read")
  update(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(updateFarmSchema)) body: UpdateFarmInput) {
    const { reason, ...changes } = body;
    const onlySettings = Object.keys(changes).every((k) => k === "insufficientBalancePolicy");
    if (!can(t.role, onlySettings ? "farm.settings" : "farm.manage")) throw new ForbiddenException({ code: "forbidden", message: "Seu papel não permite esta ação" });
    if (!canSeeFarm(t, id)) throw new NotFoundException({ code: "not_found", message: "Fazenda não encontrada" });
    return this.prisma.tenant(t, async (tx) => {
      const before = await tx.farm.findUnique({ where: { id } });
      if (!before) throw new NotFoundException({ code: "not_found", message: "Fazenda não encontrada" });
      const after = await tx.farm.update({ where: { id }, data: changes });
      const changed = Object.fromEntries(Object.keys(changes).map((k) => [k, (before as Record<string, unknown>)[k]]));
      await this.audit.record(tx, t, { action: onlySettings ? "farm.settings_changed" : "farm.updated", entity: "farm", entityId: id, farmId: id, before: changed, after: changes, reason });
      return after;
    });
  }
}
