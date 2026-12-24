#!/usr/bin/env node
// SIMULADOR de dispositivo para o AgroFuel Connect (adaptador "generico-http-v1").
//
// Isto NÃO é um equipamento real. Ele imita um medidor de bomba mandando eventos de
// abastecimento pela API, para testar o caminho completo sem hardware: evento normal,
// reenvio duplicado, reenvio depois de queda de rede, evento incompleto, evento inválido
// e chave errada. Nenhum comando é enviado a bombas: o Connect só RECEBE dados.
//
// Uso (com a API rodando e o banco com o seed de desenvolvimento):
//   node scripts/simulate-device.mjs                 # todos os cenários
//   node scripts/simulate-device.mjs normal duplicado
//   node scripts/simulate-device.mjs --preparar      # antes, transfere 1000 L da Sede para o comboio (login de desenvolvimento)
//
// Variáveis: AGROFUEL_API (padrão http://localhost:4000/api/v1), DEVICE_ID e DEVICE_KEY
// (padrão: o dispositivo FICTÍCIO do seed, aceito só quando a API é local).

const API = (process.env.AGROFUEL_API ?? "http://localhost:4000/api/v1").replace(/\/$/, "");
const SEED_DEVICE = { id: "0193a000-0000-7000-8000-000000000601", key: "afd_dev_comboio_ficticio_000000000001" };
const SEED = {
  company: "0193a000-0000-7000-8000-000000000001",
  operator: "0193a000-0000-7000-8000-000000000331",
  tanks: { sede: "0193a000-0000-7000-8000-000000000401", comboio: "0193a000-0000-7000-8000-000000000402" },
  admin: "marina@horizonte.demo",
};
const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(API + "/");
const device = { id: process.env.DEVICE_ID ?? SEED_DEVICE.id, key: process.env.DEVICE_KEY ?? SEED_DEVICE.key };
if (!process.env.DEVICE_KEY && !local) {
  console.error("A chave fictícia do seed só pode ser usada com a API local. Informe DEVICE_ID e DEVICE_KEY.");
  process.exit(2);
}

const args = process.argv.slice(2);
const prepare = args.includes("--preparar");
const ALL = ["normal", "duplicado", "queda-de-rede", "sem-maquina", "invalido", "chave-errada"];
const chosen = args.filter((a) => !a.startsWith("--"));
for (const c of chosen) if (!ALL.includes(c)) { console.error(`Cenário desconhecido: ${c}. Opções: ${ALL.join(", ")}`); process.exit(2); }
const scenarios = chosen.length ? chosen : ALL;

const headers = (d = device) => ({ "content-type": "application/json", "x-device-id": d.id, "x-device-key": d.key });
const newId = (tag) => `sim-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const minutesAgo = (m) => new Date(Date.now() - m * 60_000).toISOString();

async function post(path, body, h = headers(), timeoutMs = 15_000) {
  const res = await fetch(API + path, { method: "POST", headers: h, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json };
}

// Login de desenvolvimento: só para ler o último hodômetro e, com --preparar, abastecer o comboio.
let token = null;
async function person() {
  if (token === null) {
    try {
      const r = await post("/dev/token", { email: SEED.admin }, { "content-type": "application/json" });
      token = r.status === 200 ? r.body.accessToken : "";
    } catch { token = ""; }
  }
  return token ? { authorization: `Bearer ${token}`, "x-company-id": SEED.company } : null;
}
async function get(path) {
  const h = await person();
  if (!h) return null;
  const r = await fetch(API + path, { headers: h });
  return r.ok ? r.json() : null;
}
async function cm1Meter() {
  const ms = await get("/machines");
  return ms?.find((m) => m.code === "CM1")?.lastMeter ?? null;
}

let failed = 0;
function report(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? "OK  " : "FALHOU"} ${name}`);
  if (detail) console.log("     " + JSON.stringify(detail));
}

const run = {
  async normal() {
    const meter = await cm1Meter();
    const r = await post("/integrations/events", { eventId: newId("normal"), type: "abastecimento", occurredAt: minutesAgo(1), liters: 40, machineCode: "CM1", operatorId: SEED.operator, meter: meter != null ? meter + 35 : undefined, totalizer: 123456.7 });
    report("evento normal vira abastecimento automático", r.status === 201 && r.body.status === "processado", r.body);
    if (r.body.status === "rejeitado") console.log("     Dica: o comboio começa vazio no seed. Rode com --preparar ou transfira diesel para ele.");
    if (meter == null) console.log("     Sem login de desenvolvimento não dá para ler o hodômetro: o evento fica aguardando complemento.");
  },
  async duplicado() {
    const meter = await cm1Meter();
    const body = { eventId: newId("dup"), type: "abastecimento", occurredAt: minutesAgo(1), liters: 15, machineCode: "CM1", operatorId: SEED.operator, meter: meter != null ? meter + 10 : undefined };
    const a = await post("/integrations/events", body);
    const b = await post("/integrations/events", body);
    report("mesmo evento enviado duas vezes gera um só registro", b.status === 200 && b.body.duplicate === true && b.body.refuelingId === a.body.refuelingId, { primeiro: a.body, segundo: b.body });
  },
  async "queda-de-rede"() {
    // O primeiro envio é cortado pelo próprio simulador antes da resposta (como uma queda de sinal).
    // O aparelho não sabe se chegou, então reenvia com o MESMO eventId.
    const meter = await cm1Meter();
    const body = { eventId: newId("rede"), type: "abastecimento", occurredAt: minutesAgo(2), liters: 12, machineCode: "CM1", operatorId: SEED.operator, meter: meter != null ? meter + 8 : undefined };
    let cut = false;
    try { await post("/integrations/events", body, headers(), 1); } catch { cut = true; }
    await new Promise((r) => setTimeout(r, 500));
    const again = await post("/integrations/events", body);
    report(`reenvio depois de ${cut ? "conexão cortada" : "envio"} não duplica`, [200, 201].includes(again.status) && !!again.body.eventId, again.body);
  },
  async "sem-maquina"() {
    const r = await post("/integrations/events", { eventId: newId("sem-maq"), type: "abastecimento", occurredAt: minutesAgo(1), liters: 25 });
    report("evento sem máquina aguarda complemento na tela de Automação", r.status === 201 && r.body.status === "aguardando_complemento", r.body);
  },
  async invalido() {
    const r = await post("/integrations/events", { eventId: newId("invalido"), type: "abastecimento", occurredAt: minutesAgo(1), liters: -5 });
    report("evento com litros negativos é guardado como rejeitado", r.status === 201 && r.body.status === "rejeitado", r.body);
  },
  async "chave-errada"() {
    const r = await post("/integrations/events", { eventId: newId("chave"), type: "abastecimento", occurredAt: minutesAgo(1), liters: 10 }, headers({ id: device.id, key: "afd_chave_errada" }));
    report("chave errada é recusada (401) e nada é gravado", r.status === 401, r.body);
  },
};

console.log("=== SIMULAÇÃO: dispositivo fictício, nenhum equipamento real envolvido ===");
console.log(`API: ${API}  dispositivo: ${device.id}\n`);
try {
  const hb = await post("/integrations/heartbeat", {});
  if (hb.status !== 201) { console.error("Heartbeat recusado:", hb.status, hb.body); process.exit(1); }
} catch (e) {
  console.error(`API não respondeu em ${API}. Ela está rodando? (${e.message})`);
  process.exit(1);
}
if (prepare) {
  const h = await person();
  if (!h) { console.error("--preparar precisa do login de desenvolvimento (AUTH_DEV_LOGIN=true)."); process.exit(1); }
  const r = await fetch(API + "/stock/transfers", { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ fromTankId: SEED.tanks.sede, toTankId: SEED.tanks.comboio, liters: 1000 }) });
  console.log(r.ok ? "Preparado: 1000 L transferidos da Sede para o comboio.\n" : `Não consegui transferir (${r.status}): ${await r.text()}\n`);
}
for (const s of scenarios) await run[s]();
console.log(`\n${scenarios.length - failed} de ${scenarios.length} cenários se comportaram como esperado. Veja os eventos na tela de Automação.`);
process.exit(failed ? 1 : 0);
