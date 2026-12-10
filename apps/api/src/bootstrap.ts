import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module.js";
import type { AppConfig } from "./config.js";

export async function createApp(cfg: AppConfig) {
  const app = await NestFactory.create(AppModule.forRoot(cfg), { logger: ["error", "warn"] });
  app.setGlobalPrefix("api/v1");
  app.enableCors({ origin: cfg.webOrigin, allowedHeaders: ["authorization", "content-type", "x-company-id", "idempotency-key", "x-device-id", "x-device-key"], exposedHeaders: ["idempotent-replay", "content-disposition"] });
  return app;
}
