import { BadRequestException, type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { can, type Permission } from "@agrofuel/domain";
import { PrismaService } from "../common/prisma.service.js";
import { REQUIRES, type TenantRequest } from "./tenant.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolve empresa, papel e fazendas do usuário a partir do vínculo. Roda depois do AuthGuard. */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private reflector: Reflector, private prisma: PrismaService) {}
  async canActivate(ctx: ExecutionContext) {
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRES, [ctx.getHandler(), ctx.getClass()]);
    if (!permission) return true;
    const req = ctx.switchToHttp().getRequest<TenantRequest>();
    const companyId = req.header("x-company-id");
    if (!companyId || !UUID.test(companyId)) throw new BadRequestException({ code: "company_required", message: "Informe a empresa no cabeçalho X-Company-Id" });
    const m = await this.prisma.tenant({ userId: req.user.id, companyId }, (tx) =>
      tx.membership.findFirst({ where: { companyId, userId: req.user.id, active: true }, include: { farms: true } }));
    // Mesma resposta para "empresa não existe" e "sem vínculo": não revela empresas alheias.
    if (!m) throw new ForbiddenException({ code: "no_access", message: "Sem acesso a esta empresa" });
    if (!can(m.role, permission)) throw new ForbiddenException({ code: "forbidden", message: "Seu papel não permite esta ação" });
    req.tenant = { userId: req.user.id, companyId, membershipId: m.id, role: m.role, farmIds: m.allFarms ? null : m.farms.map((f) => f.farmId) };
    return true;
  }
}
