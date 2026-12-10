// Dados de desenvolvimento (FICTÍCIOS). Roda com o papel dono do banco.
// Duas empresas para que o isolamento possa ser visto e testado.
import { config } from "dotenv";
import { createPrisma } from "./index.js";

config({ path: new URL("../../../.env", import.meta.url).pathname });

export const SEED = {
  companies: {
    horizonte: "0193a000-0000-7000-8000-000000000001",
    vizinha: "0193a000-0000-7000-8000-000000000002",
  },
  farms: {
    santaClara: "0193a000-0000-7000-8000-000000000101",
    boaVista: "0193a000-0000-7000-8000-000000000102",
    vizinha: "0193a000-0000-7000-8000-000000000201",
  },
  users: {
    marina: { id: "0193a000-0000-7000-8000-000000001001", email: "marina@horizonte.demo", name: "Marina Costa" },
    paulo: { id: "0193a000-0000-7000-8000-000000001002", email: "paulo@horizonte.demo", name: "Paulo Henrique" },
    ana: { id: "0193a000-0000-7000-8000-000000001003", email: "ana@horizonte.demo", name: "Ana Lúcia Prado" },
    carlos: { id: "0193a000-0000-7000-8000-000000002001", email: "carlos@vizinha.demo", name: "Carlos Mendes" },
  },
} as const;

export async function seed(url = process.env.DATABASE_URL_OWNER!) {
  const db = createPrisma(url);
  const { companies: c, farms: f, users: u } = SEED;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("TRUNCATE membership_farms, memberships, farms, users, companies RESTART IDENTITY CASCADE");
    // audit_logs não aceita DELETE (trigger); em desenvolvimento, desliga o trigger só para limpar.
    await tx.$executeRawUnsafe("ALTER TABLE audit_logs DISABLE TRIGGER audit_logs_no_update");
    await tx.$executeRawUnsafe("DELETE FROM audit_logs");
    await tx.$executeRawUnsafe("ALTER TABLE audit_logs ENABLE TRIGGER audit_logs_no_update");
    await tx.company.createMany({ data: [
      { id: c.horizonte, name: "Agropecuária Horizonte (demonstração)" },
      { id: c.vizinha, name: "Agro Vizinha (demonstração)" },
    ] });
    await tx.farm.createMany({ data: [
      { id: f.santaClara, companyId: c.horizonte, name: "Fazenda Santa Clara", tag: "FAZ", code: "STA CLARA", city: "Rio Verde", state: "GO" },
      { id: f.boaVista, companyId: c.horizonte, name: "Sítio Boa Vista", tag: "SÍTIO", code: "BOA VISTA", city: "Montividiu", state: "GO" },
      { id: f.vizinha, companyId: c.vizinha, name: "Fazenda Vizinha", tag: "FAZ", code: "VIZINHA", city: "Jataí", state: "GO" },
    ] });
    await tx.user.createMany({ data: Object.values(u) });
    const ms = await Promise.all([
      tx.membership.create({ data: { companyId: c.horizonte, userId: u.marina.id, role: "admin" } }),
      tx.membership.create({ data: { companyId: c.horizonte, userId: u.paulo.id, role: "responsavel" } }),
      tx.membership.create({ data: { companyId: c.horizonte, userId: u.ana.id, role: "operador", allFarms: false } }),
      tx.membership.create({ data: { companyId: c.vizinha, userId: u.carlos.id, role: "admin" } }),
    ]);
    await tx.membershipFarm.create({ data: { membershipId: ms[2].id, farmId: f.boaVista, companyId: c.horizonte } });
  });
  await db.$disconnect();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed().then(() => console.log("seed concluído"));
}
