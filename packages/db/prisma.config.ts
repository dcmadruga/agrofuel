// Migrations rodam com o papel DONO do banco (DATABASE_URL_OWNER).
// A API usa DATABASE_URL, um papel sem BYPASSRLS.
import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: "../../.env" });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL_OWNER ?? "" },
});
