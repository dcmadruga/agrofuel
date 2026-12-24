// Fase 4: estoque, abastecimentos, permissões, idempotência e integridade.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { SEED } from "@agrofuel/db/dist/seed.js";
import { createPrisma } from "@agrofuel/db";
import { appDb, OWNER_URL, setupDb, startApp } from "./setup.js";

let app: INestApplication;
const http = () => request(app.getHttpServer());
const { companies: C, farms: F, tanks: T, pumps: P, machines: M, operators: O, products: PR, suppliers: S, activities: A } = SEED;
const tokens: Record<string, string> = {};
async function as(email: string, company: string = C.horizonte) {
  if (!tokens[email]) tokens[email] = (await http().post("/api/v1/dev/token").send({ email }).expect(200)).body.accessToken;
  return { authorization: `Bearer ${tokens[email]}`, "x-company-id": company };
}
const MARINA = SEED.users.marina.email, PAULO = SEED.users.paulo.email, ANA = SEED.users.ana.email, CARLOS = SEED.users.carlos.email;
const api = (p: string) => `/api/v1${p}`;

async function balance(tankId: string, email: string = MARINA, company: string = C.horizonte) {
  const r = await http().get(api("/stock/balances")).set(await as(email, company)).expect(200);
  return r.body.find((x: { tankId: string }) => x.tankId === tankId).balance as number;
}
async function lastMeter(machineId: string) {
  return (await http().get(api(`/machines/${machineId}`)).set(await as(MARINA)).expect(200)).body.lastMeter as number;
}
/** Envia um abastecimento e confere o status esperado. */
async function refuel(body: Record<string, unknown>, status: number, email: string = MARINA, headers: Record<string, string> = {}) {
  const h = { ...(await as(email)), ...headers };
  const r = await http().post(api("/refuelings")).set(h).send({ operatorId: O.joao, ...body });
  if (status) expect(r.status, JSON.stringify(r.body)).toBe(status);
  return r;
}

beforeAll(async () => { await setupDb(); app = await startApp(); });
afterAll(async () => { await app?.close(); });

describe("cadastros", () => {
  it("admin cadastra máquina; código repetido é recusado com 409", async () => {
    const body = { farmId: F.santaClara, code: "pv1", name: "Pulverizador 4730", type: "pulverizador", productId: PR.s10, meterType: "horimetro", tankCapacity: 400, initialMeter: 1200 };
    const r = await http().post(api("/machines")).set(await as(MARINA)).send(body).expect(201);
    expect(r.body).toMatchObject({ code: "PV1", tankCapacity: 400, lastMeter: 1200 });
    const dup = await http().post(api("/machines")).set(await as(MARINA)).send(body).expect(409);
    expect(dup.body.fields).toHaveProperty("code");
  });
  it("responsável pelo combustível não cadastra máquina (403)", async () => {
    await http().post(api("/machines")).set(await as(PAULO)).send({}).expect(403);
  });
  it("operadora restrita à Boa Vista só vê máquinas e tanques de lá", async () => {
    const ms = (await http().get(api("/machines")).set(await as(ANA)).expect(200)).body;
    expect(ms.map((m: { code: string }) => m.code)).toEqual(["T02"]);
    const ts = (await http().get(api("/tanks")).set(await as(ANA)).expect(200)).body;
    expect(ts.map((t: { id: string }) => t.id)).toEqual([T.boaVista]);
    await http().get(api(`/tanks/${T.sede}`)).set(await as(ANA)).expect(404);
  });
  it("não aceita produto de outra empresa nem bomba ligada a tanque de outra fazenda", async () => {
    const a = await http().post(api("/tanks")).set(await as(MARINA)).send({ farmId: F.santaClara, productId: PR.vizinhaS10, name: "Intruso", capacity: 1000 }).expect(400);
    expect(a.body.fields.productId).toMatch(/não encontrado/);
    const b = await http().post(api("/pumps")).set(await as(MARINA)).send({ farmId: F.santaClara, tankId: T.boaVista, name: "Bomba errada" }).expect(400);
    expect(b.body.fields.tankId).toMatch(/outra fazenda/);
  });
  it("capacidade do tanque não pode ficar abaixo do saldo", async () => {
    const r = await http().patch(api(`/tanks/${T.sede}`)).set(await as(MARINA)).send({ capacity: 9000 }).expect(400);
    expect(r.body.fields.capacity).toMatch(/saldo atual/);
  });
});

describe("compras e recebimentos", () => {
  let purchaseId = "";
  it("compra registrada não mexe no estoque", async () => {
    const before = await balance(T.sede);
    const r = await http().post(api("/purchases")).set(await as(PAULO)).send({ farmId: F.santaClara, supplierId: S.cerrado, productId: PR.s10, document: "NF-e 555", purchasedLiters: 2000, unitPrice: 6.3 }).expect(201);
    purchaseId = r.body.id;
    expect(r.body).toMatchObject({ status: "pendente", totalAmount: 12600 });
    expect(await balance(T.sede)).toBe(before);
  });
  it("divergência sem justificativa é recusada; tanque cheio demais também", async () => {
    const a = await http().post(api(`/purchases/${purchaseId}/receive`)).set(await as(PAULO)).send({ tankId: T.sede, receivedLiters: 1990 }).expect(400);
    expect(a.body.fields).toHaveProperty("divergenceReason");
    const b = await http().post(api(`/purchases/${purchaseId}/receive`)).set(await as(PAULO)).send({ tankId: T.comboio, receivedLiters: 5000, divergenceReason: "Teste de capacidade do comboio" }).expect(400);
    expect(b.body.fields.receivedLiters).toMatch(/capacidade/);
  });
  it("recebimento confirmado gera a entrada; receber de novo dá 409", async () => {
    const before = await balance(T.sede);
    const r = await http().post(api(`/purchases/${purchaseId}/receive`)).set(await as(PAULO)).send({ tankId: T.sede, receivedLiters: 1990, divergenceReason: "Diferença de temperatura na descarga" }).expect(201);
    expect(r.body.balanceAfter).toBe(before + 1990);
    expect(await balance(T.sede)).toBe(before + 1990);
    await http().post(api(`/purchases/${purchaseId}/receive`)).set(await as(PAULO)).send({ tankId: T.sede, receivedLiters: 10 }).expect(409);
  });
  it("compra já recebida: registra e dá entrada numa transação só; se o recebimento falha, a compra não fica", async () => {
    const before = await balance(T.boaVista);
    const body = { farmId: F.boaVista, supplierId: S.rioVerde, productId: PR.s10, document: "NF-e 777", purchasedLiters: 500, unitPrice: 6.2 };
    const bad = await http().post(api("/purchases")).set(await as(PAULO)).send({ ...body, receive: { tankId: T.boaVista, receivedLiters: 99999, divergenceReason: "Teste de capacidade estourada" } }).expect(400);
    expect(bad.body.fields.receivedLiters).toMatch(/capacidade/);
    const list = (await http().get(api(`/purchases?farmId=${F.boaVista}`)).set(await as(PAULO)).expect(200)).body;
    expect(list.some((p: { document: string }) => p.document === "NF-e 777")).toBe(false);
    const r = await http().post(api("/purchases")).set(await as(PAULO)).send({ ...body, receive: { tankId: T.boaVista, receivedLiters: 500 } }).expect(201);
    expect(r.body).toMatchObject({ status: "recebida", receipt: { receivedLiters: 500 } });
    expect(await balance(T.boaVista)).toBe(before + 500);
  });
  it("operador não registra compra nem recebimento (403)", async () => {
    await http().post(api("/purchases")).set(await as(ANA)).send({}).expect(403);
    await http().post(api(`/purchases/${purchaseId}/receive`)).set(await as(ANA)).send({}).expect(403);
  });
});

describe("abastecimento", () => {
  it("grava abastecimento, saída do tanque, leitura e auditoria juntos", async () => {
    const before = await balance(T.sede);
    const r = await refuel({ machineId: M.t01, pumpId: P.sede, liters: 300, meter: 2150, fullTank: true, activityId: A.plantio }, 201);
    expect(r.body).toMatchObject({ status: "confirmado", liters: 300, balanceBefore: before, balanceAfter: before - 300 });
    expect(await balance(T.sede)).toBe(before - 300);
    expect(await lastMeter(M.t01)).toBe(2150);
    const audit = (await http().get(api("/audit-logs?entity=refueling")).set(await as(MARINA)).expect(200)).body;
    expect(audit.some((a: { action: string; entityId: string }) => a.action === "refueling.created" && a.entityId === r.body.id)).toBe(true);
  });
  it("leitura menor que a última exige justificativa", async () => {
    const r = await refuel({ machineId: M.t01, pumpId: P.sede, liters: 50, meter: 2100 }, 400);
    expect(r.body.fields.meter).toMatch(/menor que a última/);
  });
  it("máquina com medidor exige leitura; combustível precisa bater; capacidade da máquina é respeitada", async () => {
    expect((await refuel({ machineId: M.t01, pumpId: P.sede, liters: 50 }, 400)).body.fields).toHaveProperty("meter");
    expect((await refuel({ machineId: M.t01, pumpId: P.sede, liters: 900, meter: 2160 }, 400)).body.fields.liters).toMatch(/capacidade/);
  });
  it("operadora da Boa Vista não abastece com bomba da Santa Clara", async () => {
    const r = await refuel({ machineId: M.t02, pumpId: P.sede, liters: 10, meter: 8830, operatorId: O.maria }, 400, ANA);
    expect(r.body.fields.pumpId).toMatch(/não encontrada/);
  });
  it("operador cadastrado em outra fazenda é recusado", async () => {
    const r = await refuel({ machineId: M.t02, pumpId: P.boaVista, liters: 10, meter: 8830, operatorId: O.joao }, 400);
    expect(r.body.fields.operatorId).toMatch(/não atua/);
  });

  describe("saldo insuficiente", () => {
    it("com a regra 'bloquear', recusa com 409 e mostra o saldo", async () => {
      await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.sede, toTankId: T.comboio, liters: 100 }).expect(201);
      const r = await refuel({ machineId: M.cm1, pumpId: P.comboio, liters: 150, meter: 182500 }, 409);
      expect(r.body.code).toBe("insufficient_balance");
      expect(await balance(T.comboio)).toBe(100);
    });
    it("com 'liberar com justificativa', exige o motivo e deixa o saldo negativo", async () => {
      await http().patch(api(`/farms/${F.santaClara}`)).set(await as(MARINA)).send({ insufficientBalancePolicy: "liberar_com_justificativa" }).expect(200);
      const a = await refuel({ machineId: M.cm1, pumpId: P.comboio, liters: 150, meter: 182500 }, 400);
      expect(a.body.fields).toHaveProperty("balanceJustification");
      const b = await refuel({ machineId: M.cm1, pumpId: P.comboio, liters: 150, meter: 182500, balanceJustification: "Comboio abastecido no posto e não lançado" }, 201);
      expect(b.body.balanceJustification).toMatch(/Comboio/);
      expect(b.body.warnings.join()).toMatch(/negativo/);
      expect(await balance(T.comboio)).toBe(-50);
      const audit = (await http().get(api("/audit-logs?entity=refueling")).set(await as(MARINA)).expect(200)).body;
      expect(audit.find((x: { entityId: string }) => x.entityId === b.body.id).action).toBe("refueling.created_over_balance");
      await http().patch(api(`/farms/${F.santaClara}`)).set(await as(MARINA)).send({ insufficientBalancePolicy: "bloquear" }).expect(200);
    });
  });

  it("Idempotency-Key: reenvio devolve o mesmo registro sem nova saída", async () => {
    const before = await balance(T.boaVista);
    const h = { "idempotency-key": "teste-idem-0001" };
    const body = { machineId: M.t02, pumpId: P.boaVista, liters: 40, meter: 8830, operatorId: O.maria };
    const a = await refuel(body, 201, ANA, h);
    const b = await refuel(body, 200, ANA, h);
    expect(b.headers["idempotent-replay"]).toBe("true");
    expect(b.body.id).toBe(a.body.id);
    expect(await balance(T.boaVista)).toBe(before - 40);
  });

  it("concorrência: pedidos simultâneos nunca passam do saldo com a regra 'bloquear'", async () => {
    // Boa Vista: deixa exatamente 300 L e dispara 5 pedidos de 100 L ao mesmo tempo.
    const now = await balance(T.boaVista);
    await http().post(api("/stock/inventories")).set(await as(MARINA)).send({ tankId: T.boaVista, method: "regua", measured: 300, adjust: true, reason: "Preparar teste de concorrência" }).expect(201);
    expect(await balance(T.boaVista)).toBe(300);
    expect(now).not.toBe(300);
    const start = await lastMeter(M.t02);
    const results = await Promise.all([1, 2, 3, 4, 5].map(async (i) =>
      (await refuel({ machineId: M.t02, pumpId: P.boaVista, liters: 100, meter: start + i, meterJustification: "Pedidos simultâneos de teste", operatorId: O.maria }, 0)).status));
    expect(results.filter((s) => s === 201)).toHaveLength(3);
    expect(results.filter((s) => s === 409)).toHaveLength(2);
    expect(await balance(T.boaVista)).toBe(0);
  });
});

describe("estorno", () => {
  let id = "";
  it("operador não estorna (403)", async () => {
    const r = await refuel({ machineId: M.c01, pumpId: P.sede, liters: 500, meter: 5330, fullTank: true }, 201);
    id = r.body.id;
    await http().post(api(`/refuelings/${id}/reverse`)).set(await as(ANA)).send({ reason: "Lançado na máquina errada" }).expect(403);
  });
  it("estorno devolve os litros, preserva o original e invalida a leitura", async () => {
    const before = await balance(T.sede);
    expect(await lastMeter(M.c01)).toBe(5330);
    const r = await http().post(api(`/refuelings/${id}/reverse`)).set(await as(MARINA)).send({ reason: "Lançado na máquina errada" }).expect(201);
    expect(r.body).toMatchObject({ status: "estornado", liters: 500, reversalReason: "Lançado na máquina errada" });
    expect(await balance(T.sede)).toBe(before + 500);
    expect(await lastMeter(M.c01)).toBe(5310);
  });
  it("não estorna duas vezes; motivo curto é recusado", async () => {
    await http().post(api(`/refuelings/${id}/reverse`)).set(await as(MARINA)).send({ reason: "Lançado na máquina errada" }).expect(409);
    await http().post(api(`/refuelings/${id}/reverse`)).set(await as(MARINA)).send({ reason: "curto" }).expect(400);
  });
  it("extrato explica o saldo: o saldo depois do último movimento é o saldo atual", async () => {
    const r = await http().get(api(`/stock/movements?tankId=${T.sede}`)).set(await as(PAULO)).expect(200);
    expect(r.body[0].balanceAfter).toBe(await balance(T.sede));
    expect(r.body[0]).toMatchObject({ type: "estorno", liters: 500 });
    expect(r.body.map((m: { type: string }) => m.type)).toContain("entrada_recebimento");
  });
});

describe("transferência e inventário", () => {
  it("transferência gera saída e entrada vinculadas", async () => {
    const [a, b] = [await balance(T.sede), await balance(T.comboio)];
    const r = await http().post(api("/stock/transfers")).set(await as(PAULO)).send({ fromTankId: T.sede, toTankId: T.comboio, liters: 1000, reason: "Abastecer comboio" }).expect(201);
    expect(await balance(T.sede)).toBe(a - 1000);
    expect(await balance(T.comboio)).toBe(b + 1000);
    const st = (await http().get(api(`/stock/movements?tankId=${T.comboio}`)).set(await as(PAULO)).expect(200)).body;
    expect(st[0]).toMatchObject({ type: "transferencia_entrada", ref: { kind: "transferencia", id: r.body.id } });
  });
  it("transferência entre fazendas ou acima do saldo é recusada", async () => {
    await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.sede, toTankId: T.boaVista, liters: 10 }).expect(400);
    const r = await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.comboio, toTankId: T.sede, liters: 99999 }).expect(400);
    expect(r.body.fields.liters).toMatch(/Saldo insuficiente/);
  });
  it("responsável registra medição, mas ajuste exige gestor ou admin", async () => {
    const bal = await balance(T.sede);
    const r = await http().post(api("/stock/inventories")).set(await as(PAULO)).send({ tankId: T.sede, method: "regua", measured: bal - 40 }).expect(201);
    expect(r.body).toMatchObject({ difference: -40, adjustmentMovementId: null });
    expect(r.body.outOfTolerance).toBe(Math.abs(-40 / bal) * 100 > 0.5);
    expect(await balance(T.sede)).toBe(bal);
    await http().post(api("/stock/inventories")).set(await as(PAULO)).send({ tankId: T.sede, method: "regua", measured: bal - 40, adjust: true, reason: "Régua conferida duas vezes" }).expect(403);
    const adj = await http().post(api("/stock/inventories")).set(await as(MARINA)).send({ tankId: T.sede, method: "regua", measured: bal - 40, adjust: true, reason: "Régua conferida duas vezes" }).expect(201);
    expect(adj.body.adjustmentMovementId).toBeTruthy();
    expect(await balance(T.sede)).toBe(bal - 40);
  });
});

describe("relatórios", () => {
  it("consumo por ciclo de tanque cheio, com custo médio", async () => {
    await refuel({ machineId: M.t01, pumpId: P.sede, liters: 120, meter: 2160, fullTank: false }, 201);
    await refuel({ machineId: M.t01, pumpId: P.sede, liters: 180, meter: 2175, fullTank: true }, 201);
    const r = await http().get(api(`/reports/consumption?farmId=${F.santaClara}`)).set(await as(PAULO)).expect(200);
    const t01 = r.body.machines.find((m: { code: string }) => m.code === "T01");
    expect(t01).toMatchObject({ intervals: 1, liters: 300, meterDelta: 25, rate: 12, unit: "L/h" });
    expect(t01.costPerLiter).toBeGreaterThan(6);
    const c01 = r.body.machines.find((m: { code: string }) => m.code === "C01");
    expect(c01.rate).toBeNull();
    expect(c01.reason).toMatch(/ciclo/);
  });
  it("painel traz saldo, abastecimentos e alertas", async () => {
    const r = await http().get(api("/reports/dashboard")).set(await as(MARINA)).expect(200);
    expect(r.body.refuelings.period.count).toBeGreaterThan(0);
    expect(r.body.alerts.some((a: { kind: string }) => a.kind === "acima_do_saldo")).toBe(true);
    expect(r.body.alerts.some((a: { kind: string; tankId?: string }) => a.kind === "abaixo_do_minimo" && a.tankId === T.boaVista)).toBe(true);
  });
  it("exporta abastecimentos em CSV para Excel", async () => {
    const r = await http().get(api("/refuelings?format=csv")).set(await as(MARINA)).expect(200);
    expect(r.headers["content-type"]).toMatch(/text\/csv/);
    expect(r.text.split("\r\n")[0]).toMatch(/^﻿Data;Máquina;Operador/);
  });
  it("operador não acessa relatórios (403)", async () => {
    await http().get(api("/reports/consumption")).set(await as(ANA)).expect(403);
  });
});

describe("isolamento da operação entre empresas", () => {
  it("empresa vizinha não vê nem usa tanques, bombas e máquinas da Horizonte", async () => {
    await http().get(api(`/tanks/${T.sede}`)).set(await as(CARLOS, C.vizinha)).expect(404);
    await http().get(api(`/stock/movements?tankId=${T.sede}`)).set(await as(CARLOS, C.vizinha)).expect(404);
    const r = await http().post(api("/refuelings")).set(await as(CARLOS, C.vizinha)).send({ machineId: M.vizinha, pumpId: P.sede, operatorId: O.vizinha, liters: 10, meter: 110 }).expect(400);
    expect(r.body.fields.pumpId).toMatch(/não encontrada/);
    const ts = (await http().get(api("/tanks")).set(await as(CARLOS, C.vizinha)).expect(200)).body;
    expect(ts.map((t: { id: string }) => t.id)).toEqual([T.vizinha]);
  });
  it("máquina de outra empresa não abastece na bomba da Vizinha", async () => {
    const r = await http().post(api("/refuelings")).set(await as(CARLOS, C.vizinha)).send({ machineId: M.t01, pumpId: P.vizinha, operatorId: O.vizinha, liters: 10, meter: 3000 }).expect(400);
    expect(r.body.fields.machineId).toMatch(/não encontrada/);
  });
});

describe("integridade no banco", () => {
  it("livro de estoque e abastecimentos não aceitam alteração nem exclusão, mesmo fora da API", async () => {
    const db = appDb();
    try {
      const ctx = (sql: string) => db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT set_config('app.user_id', '${SEED.users.marina.id}', true), set_config('app.company_id', '${C.horizonte}', true)`);
        return tx.$executeRawUnsafe(sql);
      });
      await expect(ctx("UPDATE stock_movements SET liters = 1 WHERE type = 'entrada_recebimento'")).rejects.toThrow(/permission denied|somente inserção/);
      await expect(ctx("DELETE FROM stock_movements")).rejects.toThrow();
      await expect(ctx("UPDATE refuelings SET liters = 1")).rejects.toThrow(/estornar/);
      await expect(ctx("DELETE FROM refuelings")).rejects.toThrow();
      await expect(ctx("UPDATE fuel_purchases SET unit_price = 1")).rejects.toThrow();
    } finally { await db.$disconnect(); }
  });
  it("chaves compostas impedem ligar registro a dado de outra empresa ou fazenda (mesmo como dono do banco)", async () => {
    const db = createPrisma(OWNER_URL);
    try {
      await expect(db.pump.create({ data: { companyId: C.horizonte, farmId: F.santaClara, tankId: T.vizinha, name: "x" } })).rejects.toThrow();
      await expect(db.pump.create({ data: { companyId: C.horizonte, farmId: F.santaClara, tankId: T.boaVista, name: "x" } })).rejects.toThrow();
      await expect(db.tank.create({ data: { companyId: C.horizonte, farmId: F.santaClara, productId: PR.vizinhaS10, name: "x", capacity: 10 } })).rejects.toThrow();
    } finally { await db.$disconnect(); }
  });
  it("sinal da movimentação precisa bater com o tipo", async () => {
    const db = createPrisma(OWNER_URL);
    try {
      await expect(db.stockMovement.create({ data: { companyId: C.horizonte, farmId: F.santaClara, tankId: T.sede, type: "saida_abastecimento", liters: 10, occurredAt: new Date(), actorUserId: SEED.users.marina.id, refKind: "teste", refId: crypto.randomUUID() } })).rejects.toThrow();
    } finally { await db.$disconnect(); }
  });
});
