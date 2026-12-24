import { BadRequestException, Body, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { inviteMemberSchema, updateMemberSchema, type InviteMemberInput, type UpdateMemberInput } from "@agrofuel/domain";
import type { Tx } from "@agrofuel/db";
import { PrismaService } from "../common/prisma.service.js";
import { ZodPipe } from "../common/zod.pipe.js";
import { AuditService } from "../audit/audit.service.js";
import { CurrentTenant, Requires, type Tenant } from "../tenancy/tenant.js";

const view = (m: { id: string; role: string; allFarms: boolean; active: boolean; user: { id: string; email: string; name: string }; farms: { farmId: string }[] }) =>
  ({ id: m.id, role: m.role, active: m.active, allFarms: m.allFarms, farmIds: m.allFarms ? null : m.farms.map((f) => f.farmId), user: m.user });

@Controller("members")
export class MembersController {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  @Get()
  @Requires("member.read")
  async list(@CurrentTenant() t: Tenant) {
    const ms = await this.prisma.tenant(t, (tx) => tx.membership.findMany({
      where: { companyId: t.companyId }, include: { user: { select: { id: true, email: true, name: true } }, farms: true }, orderBy: { createdAt: "asc" },
    }));
    return ms.map(view);
  }

  /** Convida por e-mail. O usuário passa a existir já; o login liga a identidade pelo e-mail. */
  @Post()
  @Requires("member.manage")
  invite(@CurrentTenant() t: Tenant, @Body(new ZodPipe(inviteMemberSchema)) body: InviteMemberInput) {
    return this.prisma.tenant(t, async (tx) => {
      await this.assertFarms(tx, body.farmIds);
      const user = await tx.user.upsert({ where: { email: body.email }, create: { email: body.email, name: body.name }, update: {} });
      const exists = await tx.membership.findFirst({ where: { companyId: t.companyId, userId: user.id } });
      if (exists) throw new BadRequestException({ code: "already_member", message: "Este e-mail já é membro da empresa" });
      const restricted = !!body.farmIds?.length;
      const m = await tx.membership.create({ data: { companyId: t.companyId, userId: user.id, role: body.role, allFarms: !restricted } });
      if (restricted) await tx.membershipFarm.createMany({ data: body.farmIds!.map((farmId) => ({ membershipId: m.id, farmId, companyId: t.companyId })) });
      await this.audit.record(tx, t, { action: "member.added", entity: "membership", entityId: m.id, after: { email: body.email, role: body.role, farmIds: body.farmIds ?? null } });
      return view(await tx.membership.findUniqueOrThrow({ where: { id: m.id }, include: { user: { select: { id: true, email: true, name: true } }, farms: true } }));
    });
  }

  @Patch(":id")
  @Requires("member.manage")
  update(@CurrentTenant() t: Tenant, @Param("id", ParseUUIDPipe) id: string, @Body(new ZodPipe(updateMemberSchema)) body: UpdateMemberInput) {
    return this.prisma.tenant(t, async (tx) => {
      const before = await tx.membership.findFirst({ where: { id, companyId: t.companyId }, include: { farms: true, user: { select: { id: true, email: true, name: true } } } });
      if (!before) throw new NotFoundException({ code: "not_found", message: "Membro não encontrado" });
      if (id === t.membershipId && (body.role && body.role !== "admin" || body.active === false)) {
        throw new ForbiddenException({ code: "self_lockout", message: "Você não pode rebaixar ou desativar o próprio acesso" });
      }
      if (body.farmIds !== undefined) {
        await this.assertFarms(tx, body.farmIds ?? undefined);
        await tx.membershipFarm.deleteMany({ where: { membershipId: id } });
        if (body.farmIds?.length) await tx.membershipFarm.createMany({ data: body.farmIds.map((farmId) => ({ membershipId: id, farmId, companyId: t.companyId })) });
      }
      const allFarms = body.farmIds === undefined ? undefined : !body.farmIds?.length;
      await tx.membership.update({ where: { id }, data: { role: body.role, active: body.active, allFarms } });
      const after = await tx.membership.findUniqueOrThrow({ where: { id }, include: { farms: true, user: { select: { id: true, email: true, name: true } } } });
      await this.audit.record(tx, t, { action: "member.updated", entity: "membership", entityId: id, before: view(before), after: view(after) });
      return view(after);
    });
  }

  /** Fazendas informadas precisam existir NESTA empresa (o RLS já esconde as de outras). */
  private async assertFarms(tx: Tx, farmIds?: string[]) {
    if (!farmIds?.length) return;
    const found = await tx.farm.count({ where: { id: { in: farmIds } } });
    if (found !== new Set(farmIds).size) throw new BadRequestException({ code: "validation_error", message: "Dados inválidos", fields: { farmIds: "Fazenda inexistente nesta empresa" } });
  }
}
