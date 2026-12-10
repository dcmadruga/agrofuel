// Dados de desenvolvimento (FICTÍCIOS). Roda com o papel dono do banco.
// Duas empresas para que o isolamento possa ser visto e testado.
import { createHash } from "node:crypto";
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
  // Fase 4: operação (dados fictícios)
  products: { s10: id(301), s500: id(302), vizinhaS10: id(901) },
  activities: { preparo: id(311), plantio: id(312), pulverizacao: id(313), colheita: id(314), transporte: id(315) },
  suppliers: { cerrado: id(321), rioVerde: id(322), vizinha: id(906) },
  operators: { joao: id(331), maria: id(332), pedro: id(333), vizinha: id(905) },
  tanks: { sede: id(401), comboio: id(402), boaVista: id(403), vizinha: id(902) },
  pumps: { sede: id(411), comboio: id(412), boaVista: id(413), vizinha: id(903) },
  machines: { t01: id(501), c01: id(502), cm1: id(503), t02: id(504), vizinha: id(904) },
  // Fase 5: dispositivo FICTÍCIO de desenvolvimento. A chave abaixo só existe no banco de desenvolvimento.
  devices: { comboio: { id: id(601), key: "afd_dev_comboio_ficticio_000000000001" } },
} as const;

function id(n: number) {
  return `0193a000-0000-7000-8000-${n.toString().padStart(12, "0")}`;
}

export async function seed(url = process.env.DATABASE_URL_OWNER!) {
  const db = createPrisma(url);
  const { companies: c, farms: f, users: u } = SEED;
  await db.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("TRUNCATE device_events, automation_devices, inventory_counts, transfers, machine_meter_readings, refuelings, fuel_receipts, fuel_purchases, stock_movements, pumps, tanks, machines, operators, suppliers, activities, fuel_products, membership_farms, memberships, farms, users, companies RESTART IDENTITY CASCADE");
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
    await seedOperation(tx);
  });
  await db.$disconnect();
}

type SeedTx = Parameters<Parameters<ReturnType<typeof createPrisma>["$transaction"]>[0]>[0];

/** Cadastros da operação e um estoque inicial por recebimento (com movimentação, como na vida real). */
async function seedOperation(tx: SeedTx) {
  const { companies: c, farms: f, users: u, products: p, activities: a, suppliers: s, operators: o, tanks: t, pumps: b, machines: m } = SEED;
  const H = c.horizonte, V = c.vizinha;
  await tx.fuelProduct.createMany({ data: [
    { id: p.s10, companyId: H, name: "Diesel S10" },
    { id: p.s500, companyId: H, name: "Diesel S500" },
    { id: p.vizinhaS10, companyId: V, name: "Diesel S10" },
  ] });
  await tx.activity.createMany({ data: [
    { id: a.preparo, companyId: H, name: "Preparo de solo" },
    { id: a.plantio, companyId: H, name: "Plantio" },
    { id: a.pulverizacao, companyId: H, name: "Pulverização" },
    { id: a.colheita, companyId: H, name: "Colheita" },
    { id: a.transporte, companyId: H, name: "Transporte" },
  ] });
  await tx.supplier.createMany({ data: [
    { id: s.cerrado, companyId: H, name: "Distribuidora Cerrado (fictícia)" },
    { id: s.rioVerde, companyId: H, name: "Posto Rio Verde (fictício)" },
    { id: s.vizinha, companyId: V, name: "Distribuidora Sul (fictícia)" },
  ] });
  await tx.operator.createMany({ data: [
    { id: o.joao, companyId: H, farmId: f.santaClara, name: "João Batista" },
    { id: o.maria, companyId: H, farmId: f.boaVista, name: "Maria Aparecida" },
    { id: o.pedro, companyId: H, farmId: null, name: "Pedro Alves" },
    { id: o.vizinha, companyId: V, farmId: f.vizinha, name: "Rogério Lima" },
  ] });
  await tx.tank.createMany({ data: [
    { id: t.sede, companyId: H, farmId: f.santaClara, productId: p.s10, name: "Tanque Sede", location: "Pátio da sede", capacity: 15000, minLevel: 2000 },
    { id: t.comboio, companyId: H, farmId: f.santaClara, productId: p.s10, name: "Comboio", location: "Caminhão comboio", capacity: 4000, minLevel: 500 },
    { id: t.boaVista, companyId: H, farmId: f.boaVista, productId: p.s10, name: "Tanque Boa Vista", location: "Galpão", capacity: 6000, minLevel: 800 },
    { id: t.vizinha, companyId: V, farmId: f.vizinha, productId: p.vizinhaS10, name: "Tanque Principal", capacity: 10000, minLevel: 1000 },
  ] });
  await tx.pump.createMany({ data: [
    { id: b.sede, companyId: H, farmId: f.santaClara, tankId: t.sede, name: "Bomba Sede" },
    { id: b.comboio, companyId: H, farmId: f.santaClara, tankId: t.comboio, name: "Bico do comboio" },
    { id: b.boaVista, companyId: H, farmId: f.boaVista, tankId: t.boaVista, name: "Bomba Boa Vista" },
    { id: b.vizinha, companyId: V, farmId: f.vizinha, tankId: t.vizinha, name: "Bomba 1" },
  ] });
  await tx.machine.createMany({ data: [
    { id: m.t01, companyId: H, farmId: f.santaClara, code: "T01", name: "Trator 7230J", type: "trator", brand: "John Deere", model: "7230J", year: 2019, productId: p.s10, meterType: "horimetro", tankCapacity: 380, initialMeter: 2140 },
    { id: m.c01, companyId: H, farmId: f.santaClara, code: "C01", name: "Colheitadeira S550", type: "colheitadeira", brand: "John Deere", model: "S550", year: 2017, productId: p.s10, meterType: "horimetro", tankCapacity: 900, initialMeter: 5310 },
    { id: m.cm1, companyId: H, farmId: f.santaClara, code: "CM1", name: "Caminhão Atego", type: "caminhao", brand: "Mercedes-Benz", model: "Atego 2426", year: 2015, productId: p.s10, meterType: "hodometro", tankCapacity: 300, initialMeter: 182400 },
    { id: m.t02, companyId: H, farmId: f.boaVista, code: "T02", name: "Trator MF 4292", type: "trator", brand: "Massey Ferguson", model: "4292", year: 2014, productId: p.s10, meterType: "horimetro", tankCapacity: 150, initialMeter: 8820 },
    { id: m.vizinha, companyId: V, farmId: f.vizinha, code: "T01", name: "Trator Vizinha", type: "trator", productId: p.vizinhaS10, meterType: "horimetro", tankCapacity: 300, initialMeter: 100 },
  ] });
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  const stock = [
    { company: H, farm: f.santaClara, tank: t.sede, supplier: s.cerrado, product: p.s10, liters: 10000, price: 6.12, doc: "NF-e 1001 (fictícia)", actor: u.marina.id },
    { company: H, farm: f.boaVista, tank: t.boaVista, supplier: s.rioVerde, product: p.s10, liters: 4000, price: 6.25, doc: "NF-e 2001 (fictícia)", actor: u.marina.id },
    { company: V, farm: f.vizinha, tank: t.vizinha, supplier: s.vizinha, product: p.vizinhaS10, liters: 3000, price: 6.05, doc: "NF-e 9001 (fictícia)", actor: u.carlos.id },
  ];
  for (const e of stock) {
    const purchase = await tx.fuelPurchase.create({ data: {
      companyId: e.company, farmId: e.farm, supplierId: e.supplier, productId: e.product, document: e.doc,
      purchasedLiters: e.liters, unitPrice: e.price, totalAmount: Math.round(e.liters * e.price * 100) / 100, purchasedAt: day(3), createdById: e.actor,
    } });
    const receiptId = crypto.randomUUID();
    const mv = await tx.stockMovement.create({ data: {
      companyId: e.company, farmId: e.farm, tankId: e.tank, type: "entrada_recebimento", liters: e.liters, occurredAt: day(2),
      actorUserId: e.actor, refKind: "recebimento", refId: receiptId,
    } });
    await tx.fuelReceipt.create({ data: {
      id: receiptId, companyId: e.company, farmId: e.farm, purchaseId: purchase.id, tankId: e.tank, receivedLiters: e.liters,
      receivedAt: day(2), movementId: mv.id, createdById: e.actor,
    } });
    await tx.fuelPurchase.update({ where: { id: purchase.id }, data: { status: "recebida" } });
  }
  const dev = SEED.devices.comboio;
  await tx.automationDevice.create({ data: {
    id: dev.id, companyId: H, farmId: f.santaClara, name: "Medidor do comboio (fictício)", kind: "medidor",
    manufacturer: "Simulador AgroFuel", model: "Referência", protocol: "HTTP (adaptador genérico)", pumpId: b.comboio, tankId: t.comboio,
    keyHash: createHash("sha256").update(dev.key).digest("hex"), keyPrefix: dev.key.slice(0, 12), createdById: u.marina.id,
  } });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed().then(() => console.log("seed concluído"));
}
