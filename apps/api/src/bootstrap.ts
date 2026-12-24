import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import express from "express";
import { AppModule } from "./app.module.js";
import type { AppConfig } from "./config.js";

export async function createApp(cfg: AppConfig) {
  const app = await NestFactory.create(AppModule.forRoot(cfg), { logger: ["error", "warn"] });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: cfg.webOrigin, allowedHeaders: ["authorization", "content-type", "x-company-id", "idempotency-key", "x-device-id", "x-device-key"], exposedHeaders: ["idempotent-replay", "content-disposition"] });
  if (cfg.webDist) serveWeb(app.getHttpAdapter().getInstance() as express.Express, cfg.webDist);
  return app;
}

/**
 * Serve o web exportado no mesmo endereço da API: um só serviço, sem CORS entre os dois.
 * Arquivos com hash em /_next/static ficam em cache longo; o resto (index.html, sw.js, manifesto) é sempre revalidado.
 */
function serveWeb(server: express.Express, dir: string) {
  server.use((req, res, next) => {
    if (!req.path.startsWith("/api/")) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader("X-Frame-Options", "DENY");
    }
    next();
  });
  server.use(express.static(dir, {
    index: "index.html",
    setHeaders(res, path) {
      res.setHeader("Cache-Control", path.includes("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache");
    },
  }));
}
