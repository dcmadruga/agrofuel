// Configuração de produção: autenticação obrigatória pelo Supabase e web servido pela própria API.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { loadConfig } from "../src/config.js";
import { startApp } from "./setup.js";

describe("configuração de produção", () => {
  const base = { DATABASE_URL: "postgresql://x@localhost/db", NODE_ENV: "production" };
  it("exige o JWKS do Supabase", () => {
    expect(() => loadConfig({ ...base, AUTH_JWT_SECRET: "x".repeat(40) })).toThrow(/SUPABASE_JWKS_URL/);
  });
  it("nunca liga o login de desenvolvimento", () => {
    const cfg = loadConfig({ ...base, SUPABASE_JWKS_URL: "https://exemplo.supabase.co/auth/v1/.well-known/jwks.json", AUTH_DEV_LOGIN: "true" });
    expect(cfg.auth.devLogin).toBe(false);
  });
  it("lê a pasta do web", () => {
    expect(loadConfig({ ...base, SUPABASE_JWKS_URL: "https://e.supabase.co/x", WEB_DIST: "/app/web" }).webDist).toBe("/app/web");
  });
});

describe("web servido pela API", () => {
  let app: INestApplication;
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), "web-"));
    writeFileSync(join(dir, "index.html"), "<!doctype html><title>AgroFuel</title>");
    mkdirSync(join(dir, "_next/static/chunks"), { recursive: true });
    writeFileSync(join(dir, "_next/static/chunks/a1b2.js"), "console.log(1)");
    app = await startApp({ webDist: dir });
  });
  afterAll(async () => { await app.close(); });
  it("raiz entrega o index.html sem cache longo e com cabeçalhos de segurança", async () => {
    const r = await request(app.getHttpServer()).get("/").expect(200);
    expect(r.text).toContain("AgroFuel");
    expect(r.headers["cache-control"]).toBe("no-cache");
    expect(r.headers["x-frame-options"]).toBe("DENY");
  });
  it("arquivos com hash ficam em cache longo", async () => {
    const r = await request(app.getHttpServer()).get("/_next/static/chunks/a1b2.js").expect(200);
    expect(r.headers["cache-control"]).toContain("immutable");
  });
  it("a API continua no mesmo endereço", async () => {
    await request(app.getHttpServer()).get("/api/v1/health").expect(200, { status: "ok" });
  });
});
