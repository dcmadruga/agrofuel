export interface AppConfig {
  databaseUrl: string;
  port: number;
  webOrigin: string;
  /** Pasta da exportação do web para servir no mesmo endereço da API (produção). */
  webDist?: string;
  auth: { jwksUrl?: string; issuer?: string; hsSecret?: string; devLogin: boolean };
}

export function loadConfig(env = process.env): AppConfig {
  const databaseUrl = env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL não definido");
  const production = env.NODE_ENV === "production";
  const devLogin = env.AUTH_DEV_LOGIN === "true" && !production;
  const cfg: AppConfig = {
    databaseUrl,
    port: Number(env.API_PORT ?? env.PORT ?? 4000),
    webOrigin: env.WEB_ORIGIN ?? "http://localhost:3000",
    webDist: env.WEB_DIST || undefined,
    auth: { jwksUrl: env.SUPABASE_JWKS_URL || undefined, issuer: env.SUPABASE_JWT_ISSUER || undefined, hsSecret: env.AUTH_JWT_SECRET || undefined, devLogin },
  };
  if (!cfg.auth.jwksUrl && !cfg.auth.hsSecret) throw new Error("Defina SUPABASE_JWKS_URL (produção) ou AUTH_JWT_SECRET (desenvolvimento)");
  if (production && !cfg.auth.jwksUrl) throw new Error("Em produção a autenticação precisa de SUPABASE_JWKS_URL");
  if (cfg.auth.hsSecret && cfg.auth.hsSecret.length < 32) throw new Error("AUTH_JWT_SECRET precisa de ao menos 32 caracteres");
  return cfg;
}

export const APP_CONFIG = Symbol("APP_CONFIG");
