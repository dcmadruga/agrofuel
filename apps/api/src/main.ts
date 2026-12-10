import { createApp } from "./bootstrap.js";
import { loadConfig } from "./config.js";

const cfg = loadConfig();
const app = await createApp(cfg);
await app.listen(cfg.port);
console.log(`AgroFuel API em http://localhost:${cfg.port}/api/v1${cfg.auth.devLogin ? " (login de desenvolvimento ativo)" : ""}`);
