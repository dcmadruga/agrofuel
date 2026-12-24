import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload } from "jose";
import { APP_CONFIG, type AppConfig } from "../config.js";
import { PrismaService } from "../common/prisma.service.js";

export interface AuthUser { id: string; email: string; name: string }

@Injectable()
export class AuthService {
  private jwks?: ReturnType<typeof createRemoteJWKSet>;
  private secret?: Uint8Array;
  constructor(@Inject(APP_CONFIG) private cfg: AppConfig, private prisma: PrismaService) {
    if (cfg.auth.jwksUrl) this.jwks = createRemoteJWKSet(new URL(cfg.auth.jwksUrl));
    if (cfg.auth.hsSecret) this.secret = new TextEncoder().encode(cfg.auth.hsSecret);
  }

  async verify(token: string): Promise<JWTPayload> {
    try {
      if (this.jwks) return (await jwtVerify(token, this.jwks, { issuer: this.cfg.auth.issuer, audience: "authenticated" })).payload;
      return (await jwtVerify(token, this.secret!, { audience: "authenticated", algorithms: ["HS256"] })).payload;
    } catch {
      throw new UnauthorizedException({ code: "invalid_token", message: "Sessão inválida ou expirada" });
    }
  }

  /**
   * Resolve o usuário do token. Primeiro login: liga o `sub` ao usuário convidado com o mesmo e-mail,
   * ou cria a identidade. A tabela users é global (sem empresa), então dispensa contexto de tenant.
   */
  async resolveUser(payload: JWTPayload): Promise<AuthUser> {
    const sub = payload.sub;
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : undefined;
    if (!sub || !email) throw new UnauthorizedException({ code: "invalid_token", message: "Token sem sub ou e-mail" });
    const db = this.prisma.client;
    const bySub = await db.user.findUnique({ where: { authSubject: sub } });
    if (bySub) return bySub;
    const byEmail = await db.user.findUnique({ where: { email } });
    if (byEmail) {
      if (byEmail.authSubject && byEmail.authSubject !== sub) throw new UnauthorizedException({ code: "identity_conflict", message: "E-mail já ligado a outra identidade" });
      return db.user.update({ where: { id: byEmail.id }, data: { authSubject: sub } });
    }
    const meta = payload.user_metadata as { name?: string; full_name?: string } | undefined;
    return db.user.create({ data: { authSubject: sub, email, name: meta?.name ?? meta?.full_name ?? email.split("@")[0] } });
  }

  /** Somente desenvolvimento: emite token no formato do Supabase para um e-mail cadastrado. */
  async devToken(email: string) {
    if (!this.cfg.auth.devLogin || !this.secret) throw new UnauthorizedException({ code: "dev_login_disabled", message: "Login de desenvolvimento desativado" });
    const user = await this.prisma.client.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user) throw new UnauthorizedException({ code: "unknown_user", message: "Usuário não cadastrado" });
    const sub = user.authSubject ?? user.id;
    const token = await new SignJWT({ email: user.email, user_metadata: { name: user.name }, role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" }).setSubject(sub).setAudience("authenticated").setIssuedAt().setExpirationTime("8h").sign(this.secret);
    return { accessToken: token, tokenType: "bearer", expiresIn: 8 * 3600 };
  }
}
