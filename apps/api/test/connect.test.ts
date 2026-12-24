// Fase 5: AgroFuel Connect (eventos de equipamento) e fila offline. Usa o adaptador genérico de referência.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { SEED } from "@agrofuel/db/dist/seed.js";
import { setupDb, startApp } from "./setup.js";

let app: INestApplication;
const http = () => request(app.getHttpServer());
const { companies: C, farms: F, tanks: T, pumps: P, machines: M, operators: O, devices: D } = SEED;
const api = (p: string) => `/api/v1${p}`;
const tokens: Record<string, string> = {};
async function as(email: string, company: string = C.horizonte) {
  if (!tokens[email]) tokens[email] = (await http().post(api("/dev/token")).send({ email }).expect(200)).body.accessToken;
  return { authorization: `Bearer ${tokens[email]}`, "x-company-id": company };
}
const MARINA = SEED.users.marina.email, PAULO = SEED.users.paulo.email, ANA = SEED.users.ana.email, CARLOS = SEED.users.carlos.email;
const dev = { "x-device-id": D.comboio.id, "x-device-key": D.comboio.key };
const send = (body: unknown, headers: Record<string, string> = dev) => http().post(api("/integrations/events")).set(headers).send(body as object);
let n = 0;
const event = (extra: Record<string, unknown> = {}) => ({ eventId: `ev-${Date.now()}-${++n}`, type: "abastecimento", occurredAt: new Date(Date.now() - 60_000).toISOString(), liters: 50, ...extra });
async function balance(tankId: string) {
  const r = await http().get(api("/stock/balances")).set(await as(MARINA)).expect(200);
  return r.body.find((x: { tankId: string }) => x.tankId === tankId).balance as number;
}

beforeAll(async () => {
  await setupDb(); app = await startApp();
  // comboio começa vazio: 1.000 L para os testes
  await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.sede, toTankId: T.comboio, liters: 1000 }).expect(201);
});
afterAll(async () => { await app?.close(); });

describe("autenticação do dispositivo", () => {
  it("chave errada e dispositivo inexistente: 401 com a mesma resposta", async () => {
    const a = await send(event(), { "x-device-id": D.comboio.id, "x-device-key": "afd_errada" }).expect(401);
    const b = await send(event(), { "x-device-id": "0193a000-0000-7000-8000-00000000dead", "x-device-key": D.comboio.key }).expect(401);
    expect(a.body).toEqual(b.body);
    await send(event(), {}).expect(401);
  });
  it("login de pessoa não substitui a chave do dispositivo", async () => {
    await http().post(api("/integrations/events")).set(await as(MARINA)).send(event()).expect(401);
  });
});

describe("evento completo vira abastecimento automático", () => {
  let first: { eventId: string; refuelingId: string; body: Record<string, unknown> };
  it("grava abastecimento com origem automática e baixa o tanque", async () => {
    const before = await balance(T.comboio);
    const body = event({ machineCode: "cm1", operatorId: O.joao, meter: 182500, liters: 80, fullTank: true });
    const r = await send(body).expect(201);
    expect(r.body).toMatchObject({ status: "processado", duplicate: false });
    first = { eventId: r.body.eventId, refuelingId: r.body.refuelingId, body };
    const ref = (await http().get(api(`/refuelings/${r.body.refuelingId}`)).set(await as(MARINA)).expect(200)).body;
    expect(ref).toMatchObject({ source: "automatico", liters: 80, meter: 182500, pumpId: P.comboio });
    expect(await balance(T.comboio)).toBe(before - 80);
  });
  it("reenvio do mesmo evento: 200, mesmo resultado, nenhuma saída nova", async () => {
    const before = await balance(T.comboio);
    const r = await send(first.body).expect(200);
    expect(r.headers["idempotent-replay"]).toBe("true");
    expect(r.body).toMatchObject({ eventId: first.eventId, refuelingId: first.refuelingId, duplicate: true });
    expect(await balance(T.comboio)).toBe(before);
  });
  it("10 envios simultâneos do mesmo evento geram um único abastecimento", async () => {
    const before = await balance(T.comboio);
    const body = event({ machineCode: "CM1", operatorId: O.joao, meter: 182600, liters: 10 });
    const rs = await Promise.all(Array.from({ length: 10 }, () => send(body)));
    expect(rs.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    // Quem chega enquanto o primeiro ainda processa recebe status "recebido" sem id: nunca um segundo abastecimento.
    const ids = rs.map((r) => r.body.refuelingId).filter(Boolean);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(1);
    expect(rs.filter((r) => !r.body.duplicate)).toHaveLength(1);
    expect(await balance(T.comboio)).toBe(before - 10);
  });
  it("dispositivo registra a última comunicação", async () => {
    const ds = (await http().get(api("/integrations/devices")).set(await as(MARINA)).expect(200)).body;
    const d = ds.find((x: { id: string }) => x.id === D.comboio.id);
    expect(d.communication).toBe("ok");
    expect(d).not.toHaveProperty("keyHash");
  });
});

describe("eventos incompletos, inválidos e recusados ficam guardados para diagnóstico", () => {
  it("sem máquina: aguarda complemento; responsável completa e vira semiautomático", async () => {
    const r = await send(event({ liters: 30 })).expect(201);
    expect(r.body.status).toBe("aguardando_complemento");
    expect(r.body.refuelingId).toBeNull();
    const c = await http().post(api(`/integrations/events/${r.body.eventId}/complete`)).set(await as(PAULO)).send({ machineId: M.t01, operatorId: O.joao, meter: 2200 }).expect(201);
    expect(c.body.status).toBe("processado");
    const ref = (await http().get(api(`/refuelings/${c.body.refuelingId}`)).set(await as(MARINA)).expect(200)).body;
    expect(ref).toMatchObject({ source: "semiautomatico", liters: 30 });
    await http().post(api(`/integrations/events/${r.body.eventId}/complete`)).set(await as(PAULO)).send({ machineId: M.t01, operatorId: O.joao, meter: 2201 }).expect(409);
  });
  it("máquina com medidor sem leitura no evento também aguarda complemento", async () => {
    const r = await send(event({ machineCode: "CM1", operatorId: O.joao })).expect(201);
    expect(r.body.status).toBe("aguardando_complemento");
    expect(r.body.reason).toMatch(/hodômetro/);
  });
  it("conteúdo inválido é guardado como rejeitado e não pode ser reprocessado", async () => {
    const r = await send(event({ liters: -5 })).expect(201);
    expect(r.body.status).toBe("rejeitado");
    expect(r.body.reason).toMatch(/Dados inválidos/);
    await http().post(api(`/integrations/events/${r.body.eventId}/reprocess`)).set(await as(MARINA)).expect(409);
    const evs = (await http().get(api("/integrations/events?status=rejeitado")).set(await as(MARINA)).expect(200)).body;
    expect(evs.find((e: { id: string }) => e.id === r.body.eventId).raw.liters).toBe(-5);
  });
  it("sem eventId: recusado com 400 (sem chave não há como evitar duplicidade)", async () => {
    const r = await send({ type: "abastecimento", liters: 10 }).expect(400);
    expect(r.body.fields).toHaveProperty("eventId");
  });
  it("saldo insuficiente com regra 'bloquear': rejeitado; depois de abastecer o comboio, reprocessa", async () => {
    const left = await balance(T.comboio);
    if (left > 100) await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.comboio, toTankId: T.sede, liters: left - 100 }).expect(201);
    const r = await send(event({ machineCode: "C01", operatorId: O.joao, meter: 5400, liters: 300 })).expect(201);
    expect(r.body.status).toBe("rejeitado");
    expect(r.body.reason).toMatch(/Saldo insuficiente/);
    await http().post(api("/stock/transfers")).set(await as(MARINA)).send({ fromTankId: T.sede, toTankId: T.comboio, liters: 2000 }).expect(201);
    const again = await http().post(api(`/integrations/events/${r.body.eventId}/reprocess`)).set(await as(MARINA)).expect(201);
    expect(again.body.status).toBe("processado");
  });
  it("máquina inexistente: aguarda complemento com o código no motivo", async () => {
    const r = await send(event({ machineCode: "ZZ9", operatorId: O.joao, meter: 1 })).expect(201);
    expect(r.body).toMatchObject({ status: "aguardando_complemento" });
    expect(r.body.reason).toMatch(/ZZ9/);
  });
});

describe("gestão de dispositivos", () => {
  it("cria com chave mostrada uma vez; trocar a chave invalida a anterior; inativo é recusado", async () => {
    const c = await http().post(api("/integrations/devices")).set(await as(MARINA)).send({ farmId: F.boaVista, name: "Medidor Boa Vista", kind: "medidor", pumpId: P.boaVista }).expect(201);
    expect(c.body.key).toMatch(/^afd_/);
    const h = { "x-device-id": c.body.id, "x-device-key": c.body.key };
    await http().post(api("/integrations/heartbeat")).set(h).expect(201);
    const listed = (await http().get(api("/integrations/devices")).set(await as(MARINA)).expect(200)).body.find((d: { id: string }) => d.id === c.body.id);
    expect(listed.key).toBeUndefined();
    const rot = await http().post(api(`/integrations/devices/${c.body.id}/rotate-key`)).set(await as(MARINA)).expect(201);
    await http().post(api("/integrations/heartbeat")).set(h).expect(401);
    const h2 = { "x-device-id": c.body.id, "x-device-key": rot.body.key };
    await http().post(api("/integrations/heartbeat")).set(h2).expect(201);
    await http().patch(api(`/integrations/devices/${c.body.id}`)).set(await as(MARINA)).send({ active: false }).expect(200);
    await http().post(api("/integrations/heartbeat")).set(h2).expect(403);
  });
  it("bomba de outra fazenda não pode ser vinculada; operador não cadastra dispositivo", async () => {
    await http().post(api("/integrations/devices")).set(await as(MARINA)).send({ farmId: F.boaVista, name: "Errado", kind: "medidor", pumpId: P.sede }).expect(400);
    await http().post(api("/integrations/devices")).set(await as(ANA)).send({ farmId: F.boaVista, name: "X", kind: "medidor" }).expect(403);
  });
  it("dispositivo que nunca se comunicou aparece nos alertas do painel", async () => {
    await http().post(api("/integrations/devices")).set(await as(MARINA)).send({ farmId: F.santaClara, name: "Sensor novo", kind: "sensor_nivel", tankId: T.sede }).expect(201);
    const r = await http().get(api("/reports/dashboard")).set(await as(MARINA)).expect(200);
    expect(r.body.alerts.some((a: { kind: string; message: string }) => a.kind === "dispositivo_sem_comunicacao" && a.message.includes("Sensor novo"))).toBe(true);
    expect(r.body.alerts.some((a: { kind: string }) => a.kind === "eventos_pendentes")).toBe(true);
  });
  it("outra empresa não vê dispositivos nem eventos da Horizonte", async () => {
    expect((await http().get(api("/integrations/devices")).set(await as(CARLOS, C.vizinha)).expect(200)).body).toEqual([]);
    expect((await http().get(api("/integrations/events")).set(await as(CARLOS, C.vizinha)).expect(200)).body).toEqual([]);
    const evs = (await http().get(api("/integrations/events")).set(await as(MARINA)).expect(200)).body;
    await http().post(api(`/integrations/events/${evs[0].id}/reprocess`)).set(await as(CARLOS, C.vizinha)).expect(404);
  });
});

describe("fila offline", () => {
  it("registro feito sem internet, enviado depois de outro mais novo, é comparado com a leitura da sua hora", async () => {
    const h = await as(MARINA);
    const t02 = (await http().get(api(`/machines/${M.t02}`)).set(h).expect(200)).body.lastMeter as number;
    // online: leitura nova agora
    await http().post(api("/refuelings")).set(h).send({ machineId: M.t02, operatorId: O.maria, pumpId: P.boaVista, liters: 20, meter: t02 + 10 }).expect(201);
    // offline: aconteceu 1 h antes, com leitura menor, chega agora pela fila
    const offline = { machineId: M.t02, operatorId: O.maria, pumpId: P.boaVista, liters: 15, meter: t02 + 5, occurredAt: new Date(Date.now() - 3_600_000).toISOString(), capturedOffline: true };
    const r = await http().post(api("/refuelings")).set({ ...h, "idempotency-key": "fila-offline-0001" }).send(offline).expect(201);
    expect(r.body).toMatchObject({ capturedOffline: true, meter: t02 + 5 });
    // a fila reenvia (ex.: resposta perdida): não duplica
    const again = await http().post(api("/refuelings")).set({ ...h, "idempotency-key": "fila-offline-0001" }).send(offline).expect(200);
    expect(again.body.id).toBe(r.body.id);
    // a última leitura continua sendo a mais nova no tempo
    expect((await http().get(api(`/machines/${M.t02}`)).set(h).expect(200)).body.lastMeter).toBe(t02 + 10);
  });
});
