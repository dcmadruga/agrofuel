import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException, SetMetadata } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AuthService, type AuthUser } from "./auth.service.js";

export const PUBLIC = "agrofuel:public";
export const Public = () => SetMetadata(PUBLIC, true);

export type AuthedRequest = Request & { user: AuthUser };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private auth: AuthService, private reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const [scheme, token] = (req.headers.authorization ?? "").split(" ");
    if (scheme?.toLowerCase() !== "bearer" || !token) throw new UnauthorizedException({ code: "unauthenticated", message: "Faça login para continuar" });
    req.user = await this.auth.resolveUser(await this.auth.verify(token));
    return true;
  }
}
