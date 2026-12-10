import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { SEED } from "@agrofuel/db/dist/seed.js";
import { appDb, setupDb, startApp } from "./setup.js";

let app: INestApplication;
const http = () => request(app.getHttpServer());
const C = SEED.companies, F = SEED.farms;
const tokens: Record<string, string> = {};
async function login(email: string) {
  if (!tokens[email]) tokens[email] = (await http().post("/api/v1/dev/token").send({ email }).expect(200)).body.accessToken;
  return tokens[email];
}
const as = async (email: string, company?: string) => {
  const t = await login(email);
  const h: Record<string, string> = { authorization: `Bearer ${t}` };
  if (company) h["x-company-id"] = company;
  return h;
};
const MARINA = SEED.users.marina.email, ANA = SEED.users.ana.email, PAULO = SEED.users.paulo.email, CARLOS = SEED.users.carlos.email;

beforeAll(async () => { await setupDb(); app = await startApp(); });
afterAll(async () => { await app?.close(); });

describe("autenticação", () => {
  it("sem token: 401", async () => {
    const r = await http().get("/api/v1/me").expect(401);
    expect(r.body.code).toBe("unauthenticated");
  });
  it("token adulterado: 401", async () => {
    const t = await login(MARINA);
    await http().get("/api/v1/me").set("authorization", `Bearer ${t.slice(0, -3)}abc`).expect(401);
  });
  it("/me lista só as empresas do usuário", async () => {
    const r = await http().get("/api/v1/me").set(await as(MARINA)).expect(200);
    expect(r.body.companies.map((c: { id: string }) => c.id)).toEqual([C.horizonte]);
  });
});

describe("isolamento entre empresas (API)", () => {
  it("rota de empresa sem X-Company-Id: 400", async () => {
    await http().get("/api/v1/farms").set(await as(MARINA)).expect(400);
  });
  it("usuário da empresa A pedindo a empresa B: 403, sem revelar se B existe", async () => {
    const a = await http().get("/api/v1/farms").set(await as(MARINA, C.vizinha)).expect(403);
    const b = await http().get("/api/v1/farms").set(await as(MARINA, "0193a000-0000-7000-8000-00000000dead")).expect(403);
    expect(a.body).toEqual(b.body);
  });
  it("lista de fazendas traz só as da empresa do contexto", async () => {
    const r = await http().get("/api/v1/farms").set(await as(MARINA, C.horizonte)).expect(200);
    const ids = r.body.map((f: { id: string }) => f.id).sort();
    expect(ids).toEqual([F.boaVista, F.santaClara].sort());
  });
  it("ler ou alterar fazenda de outra empresa pelo id: 404", async () => {
    await http().get(`/api/v1/farms/${F.vizinha}`).set(await as(MARINA, C.horizonte)).expect(404);
    await http().patch(`/api/v1/farms/${F.vizinha}`).set(await as(MARINA, C.horizonte)).send({ name: "Invadida" }).expect(404);
    const r = await http().get(`/api/v1/farms/${F.vizinha}`).set(await as(CARLOS, C.vizinha)).expect(200);
    expect(r.body.name).toBe("Fazenda Vizinha");
  });
  it("convidar membro apontando fazenda de outra empresa: 400", async () => {
    const r = await http().post("/api/v1/members").set(await as(MARINA, C.horizonte))
      .send({ email: "x@ex.com", name: "Xavier", role: "operador", farmIds: [F.vizinha] }).expect(400);
    expect(JSON.stringify(r.body.fields)).toContain("farmIds");
  });
  it("membros e auditoria de outra empresa não aparecem", async () => {
    const m = await http().get("/api/v1/members").set(await as(CARLOS, C.vizinha)).expect(200);
    expect(m.body.map((x: { user: { email: string } }) => x.user.email)).toEqual([CARLOS]);
    const a = await http().get("/api/v1/audit-logs").set(await as(CARLOS, C.vizinha)).expect(200);
    expect(a.body.every((x: { companyId: string }) => x.companyId === C.vizinha)).toBe(true);
  });
});

describe("papéis e fazendas", () => {
  it("operador restrito vê só a fazenda dele", async () => {
    const r = await http().get("/api/v1/farms").set(await as(ANA, C.horizonte)).expect(200);
    expect(r.body.map((f: { id: string }) => f.id)).toEqual([F.boaVista]);
    await http().get(`/api/v1/farms/${F.santaClara}`).set(await as(ANA, C.horizonte)).expect(404);
  });
  it("operador não cria fazenda nem convida membro: 403", async () => {
    await http().post("/api/v1/farms").set(await as(ANA, C.horizonte)).send({ name: "Nova", tag: "FAZ", code: "NOVA" }).expect(403);
    await http().post("/api/v1/members").set(await as(ANA, C.horizonte)).send({ email: "y@ex.com", name: "Y", role: "admin" }).expect(403);
  });
  it("responsável não altera a regra de saldo; admin altera e fica na auditoria com antes/depois", async () => {
    await http().patch(`/api/v1/farms/${F.santaClara}`).set(await as(PAULO, C.horizonte)).send({ insufficientBalancePolicy: "liberar_com_justificativa" }).expect(403);
    const r = await http().patch(`/api/v1/farms/${F.santaClara}`).set(await as(MARINA, C.horizonte))
      .send({ insufficientBalancePolicy: "liberar_com_justificativa", reason: "Entregas atrasam a nota" }).expect(200);
    expect(r.body.insufficientBalancePolicy).toBe("liberar_com_justificativa");
    const a = await http().get("/api/v1/audit-logs?entity=farm").set(await as(MARINA, C.horizonte)).expect(200);
    expect(a.body[0]).toMatchObject({ action: "farm.settings_changed", before: { insufficientBalancePolicy: "bloquear" }, after: { insufficientBalancePolicy: "liberar_com_justificativa" }, reason: "Entregas atrasam a nota" });
  });
  it("admin não consegue rebaixar o próprio acesso", async () => {
    const me = (await http().get("/api/v1/members").set(await as(MARINA, C.horizonte))).body.find((m: { user: { email: string } }) => m.user.email === MARINA);
    await http().patch(`/api/v1/members/${me.id}`).set(await as(MARINA, C.horizonte)).send({ role: "operador" }).expect(403);
  });
  it("convite + primeiro login liga a identidade e dá acesso só à empresa que convidou", async () => {
    await http().post("/api/v1/members").set(await as(MARINA, C.horizonte)).send({ email: "novo@horizonte.demo", name: "Novo", role: "gestor" }).expect(201);
    const r = await http().get("/api/v1/me").set(await as("novo@horizonte.demo")).expect(200);
    expect(r.body.companies).toHaveLength(1);
    expect(r.body.companies[0]).toMatchObject({ id: C.horizonte, role: "gestor" });
  });
  it("criar empresa torna o criador admin dela, isolada das demais", async () => {
    const c = await http().post("/api/v1/companies").set(await as(CARLOS)).send({ name: "Carlos Agro 2" }).expect(201);
    const f = await http().get("/api/v1/farms").set(await as(CARLOS, c.body.id)).expect(200);
    expect(f.body).toEqual([]);
    await http().get("/api/v1/farms").set(await as(MARINA, c.body.id)).expect(403);
  });
  it("validação devolve campos com erro", async () => {
    const r = await http().post("/api/v1/farms").set(await as(MARINA, C.horizonte)).send({ name: "" }).expect(400);
    expect(Object.keys(r.body.fields)).toEqual(expect.arrayContaining(["name", "tag", "code"]));
  });
});

describe("Row Level Security (banco, sem passar pela API)", () => {
  const db = appDb();
  afterAll(() => db.$disconnect());
  const inTx = <T,>(company: string | null, fn: (tx: Parameters<Parameters<typeof db.$transaction>[0]>[0]) => Promise<T>) =>
    db.$transaction(async (tx) => {
      if (company) await tx.$queryRaw`SELECT set_config('app.company_id', ${company}, true)`;
      return fn(tx);
    });

  it("sem contexto, o papel da aplicação não vê nenhuma fazenda", async () => {
    expect(await inTx(null, (tx) => tx.farm.count())).toBe(0);
  });
  it("com contexto da empresa A, nem um filtro explícito alcança a empresa B", async () => {
    expect(await inTx(C.horizonte, (tx) => tx.farm.count({ where: { companyId: C.vizinha } }))).toBe(0);
    expect(await inTx(C.horizonte, (tx) => tx.farm.count())).toBeGreaterThan(0);
  });
  it("inserir linha de outra empresa é recusado", async () => {
    await expect(inTx(C.horizonte, (tx) => tx.farm.create({ data: { companyId: C.vizinha, name: "X", tag: "X", code: "X" } }))).rejects.toThrow();
  });
  it("auditoria não pode ser alterada nem apagada", async () => {
    await expect(inTx(C.horizonte, (tx) => tx.$executeRaw`UPDATE audit_logs SET action = 'x'`)).rejects.toThrow();
    await expect(inTx(C.horizonte, (tx) => tx.$executeRaw`DELETE FROM audit_logs`)).rejects.toThrow();
  });
});
