// Banco de teste real (agrofuel_test): aplica migrations, semeia e sobe a API em memória.
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { config } from "dotenv";
import { createPrisma, type Tx } from "@agrofuel/db";
import { seed } from "@agrofuel/db/dist/seed.js";
import { createApp } from "../src/bootstrap.js";
import type { AppConfig } from "../src/config.js";

config({ path: new URL("../../../.env", import.meta.url).pathname });
const toTest = (url: string) => url.replace(/\/agrofuel(\?|$)/, "/agrofuel_test$1");
export const OWNER_URL = toTest(process.env.DATABASE_URL_OWNER!);
export const APP_URL = toTest(process.env.DATABASE_URL!);

export async function setupDb() {
  execFileSync("npx", ["prisma", "migrate", "deploy"], { cwd: new URL("../../../packages/db", import.meta.url).pathname, env: { ...process.env, DATABASE_URL_OWNER: OWNER_URL }, stdio: "pipe" });
  await seed(OWNER_URL);
}

export async function startApp(extra: Partial<AppConfig> = {}) {
  const cfg: AppConfig = { databaseUrl: APP_URL, port: 0, webOrigin: "http://localhost:3000", auth: { hsSecret: "segredo-de-teste-com-pelo-menos-32-caracteres", devLogin: true }, ...extra };
  const app = await createApp(cfg);
  await app.init();
  return app;
}

/** Conexão direta como agrofuel_app, para testar o RLS sem passar pela API. */
export function appDb() { return createPrisma(APP_URL); }
export type { Tx };
