// E2E do modo conectado: web (NEXT_PUBLIC_API_URL) + API + banco de desenvolvimento semeado.
// Uso: API em :4000 com AUTH_DEV_LOGIN=true e WEB_ORIGIN=http://localhost:4600; web exportada servida em :4600.
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
const BASE = process.env.BASE ?? "http://localhost:4600/index.html";
const API = process.env.API ?? "http://localhost:4000/api/v1";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS ?? "shots-api";
const TIMEOUT = 10000;
mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);
const H = "0193a000-0000-7000-8000-000000000001";
const SEDE = "0193a000-0000-7000-8000-000000000401";

async function apiBalance(email, tankId) {
  const t = (await (await fetch(`${API}/dev/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })).json()).accessToken;
  const r = await (await fetch(`${API}/stock/balances`, { headers: { authorization: `Bearer ${t}`, "x-company-id": H } })).json();
  return r.find((x) => x.tankId === tankId)?.balance;
}


const tokens = {};
async function apiAs(email, method, path, body) {
  tokens[email] ??= (await (await fetch(`${API}/dev/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) })).json()).accessToken;
  const r = await fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${tokens[email]}`, "x-company-id": H, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.headers.get("content-type")?.includes("json") ? r.json() : null;
}
const T01 = "0193a000-0000-7000-8000-000000000501", COMBOIO = "0193a000-0000-7000-8000-000000000402";
const SIM_DEVICE = { "x-device-id": "0193a000-0000-7000-8000-000000000601", "x-device-key": "afd_dev_comboio_ficticio_000000000001", "content-type": "application/json" };

async function session(label, vp) {
  const ctx = await b.newContext({ viewport: vp, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: label === "mobile", hasTouch: label === "mobile" });
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("console", (m) => m.type() === "error" && !/status of 4\d\d/.test(m.text()) && errs.push(m.text()));
  return { ctx, p, errs };
}
const login = async (p, email) => {
  await p.goto(BASE); await p.waitForSelector("text=Contas fictícias", { timeout: 10000 });
  await p.click(`button:has-text('${email}')`);
  await p.waitForSelector("text=Saldo em estoque", { timeout: 10000 });
};
const logout = async (p) => { await p.click("aside button:has-text('Sair')"); await p.waitForSelector("text=Contas fictícias"); };

try {
  const { p, errs, ctx } = await session("desktop", { width: 1440, height: 900 });
  await login(p, "marina@horizonte.demo");
  ok("entra como administradora e vê a empresa", await p.isVisible("aside >> text=Agropecuária Horizonte (demonstração)"));
  ok("sem faixa de dados fictícios do protótipo", !(await p.isVisible("text=Protótipo com dados de demonstração")));
  ok("menu tem Cadastros", await p.isVisible("aside >> text=Cadastros"));
  await p.screenshot({ path: `${SHOTS}/painel.png`, fullPage: true });

  // Abastecimento real
  const before = await apiBalance("marina@horizonte.demo", SEDE);
  await p.evaluate(() => (location.hash = "abastecimento")); await p.waitForTimeout(300);
  await p.click("button[role=radio]:has-text('T01')");
  await p.selectOption("#op", { label: "João Batista" });
  ok("sugere a bomba do tanque com saldo", (await p.locator("#pump option:checked").textContent()).includes("Tanque Sede"));
  await p.fill("#lt", "100"); await p.fill("#mt", "2150");
  await p.click("form button[type=submit]");
  await p.waitForSelector("text=Confirmar abastecimento");
  await p.click("[role=dialog] button:has-text('Confirmar')");
  await p.waitForSelector("text=Abastecimento registrado", { timeout: 8000 });
  ok("abastecimento gravado na API e saldo reduzido", (await apiBalance("marina@horizonte.demo", SEDE)) === before - 100, `(${before} → ${await apiBalance("marina@horizonte.demo", SEDE)})`);
  await p.screenshot({ path: `${SHOTS}/comprovante.png` });

  // Estorno pelo histórico
  await p.click("text=Ver histórico"); await p.waitForTimeout(300);
  await p.locator("tbody tr").first().click();
  await p.click("[role=dialog] button:has-text('Estornar')");
  ok("estorno exige motivo", await p.isVisible("text=pelo menos 10 caracteres"));
  await p.fill("#rs", "Teste de estorno no modo conectado");
  await p.click("[role=dialog] button:has-text('Estornar')");
  await p.waitForSelector("[role=dialog] >> text=Estornado em", { timeout: 8000 });
  ok("estorno gravado e saldo devolvido", (await apiBalance("marina@horizonte.demo", SEDE)) === before);
  ok("mostra quem estornou", await p.isVisible("[role=dialog] >> text=por Marina Costa"));
  await p.keyboard.press("Escape");

  // Recebimento com fornecedor cadastrado
  await p.evaluate(() => (location.hash = "estoque")); await p.waitForTimeout(400);
  await p.click("button:has-text('Recebimento')");
  await p.selectOption("#rt", SEDE);
  await p.selectOption("#rf", { label: "Distribuidora Cerrado (fictícia)" });
  await p.fill("#rd", "NF-e 4242"); await p.fill("#rp", "6,20"); await p.fill("#rc", "1000"); await p.fill("#rr", "1000");
  await p.click("text=Confirmar recebimento");
  await p.waitForSelector("text=Recebimento confirmado", { timeout: 8000 });
  await p.screenshot({ path: `${SHOTS}/apos-recebimento.png`, fullPage: true });
  ok("recebimento gera entrada na API", (await apiBalance("marina@horizonte.demo", SEDE)) === before + 1000, `(${await apiBalance("marina@horizonte.demo", SEDE)})`);
  ok("extrato mostra a entrada com o fornecedor", await p.isVisible("td >> text=Distribuidora Cerrado (fictícia) · NF-e 4242"));

  // Inventário com ajuste
  await p.click("button:has-text('Inventário')");
  await p.selectOption("#it", SEDE);
  await p.fill("#im", String(before + 1000 - 25));
  ok("administradora vê a opção de ajuste", await p.isVisible("text=Gerar ajuste de estoque"));
  await p.check("input[type=checkbox]");
  await p.fill("#ir", "Régua conferida no teste");
  await p.click("text=Registrar inventário");
  await p.waitForSelector("text=Inventário e ajuste registrados", { timeout: 8000 });
  ok("ajuste aplicado", (await apiBalance("marina@horizonte.demo", SEDE)) === before + 975);
  await p.screenshot({ path: `${SHOTS}/estoque.png`, fullPage: true });

  // Cadastros
  await p.evaluate(() => (location.hash = "cadastros")); await p.waitForTimeout(500);
  await p.click("[role=tab]:has-text('Produtos')");
  await p.click("button:has-text('Novo produto')");
  await p.fill("#c-name", "Arla 32");
  await p.click("[role=dialog] button:has-text('Salvar')");
  await p.waitForSelector("td >> text=Arla 32", { timeout: 8000 });
  ok("cadastra produto", true);
  await p.click("button:has-text('Novo produto')");
  await p.fill("#c-name", "Arla 32");
  await p.click("[role=dialog] button:has-text('Salvar')");
  await p.waitForTimeout(500);
  ok("nome repetido é recusado", await p.isVisible("[role=dialog] >> text=Já está em uso"));
  await p.keyboard.press("Escape");
  await p.screenshot({ path: `${SHOTS}/cadastros.png`, fullPage: true });

  // Operadora restrita
  await logout(p);
  await login(p, "ana@horizonte.demo");
  const tiles = [...new Set(await p.locator("[role=radiogroup][aria-label=Propriedade] [role=radio]").allTextContents())];
  ok("operadora vê só a fazenda dela", tiles.length === 2 && tiles.some((t) => t.includes("BOA VISTA")) && !tiles.some((t) => t.includes("STA CLARA")), JSON.stringify(tiles));
  await p.evaluate(() => (location.hash = "estoque")); await p.waitForTimeout(400);
  ok("operadora não vê botões de recebimento, transferência e inventário", !(await p.isVisible("button:has-text('Recebimento')")) && !(await p.isVisible("button:has-text('Inventário')")));
  await p.evaluate(() => (location.hash = "cadastros")); await p.waitForTimeout(500);
  ok("operadora não cadastra", !(await p.isVisible("button:has-text('Novo tanque')")) && await p.isVisible("text=Somente administrador e gestor"));
  await p.evaluate(() => (location.hash = "abastecimento")); await p.waitForTimeout(300);
  ok("operadora pode abastecer", await p.isVisible("button[role=radio]:has-text('T02')"));
  await p.click("text=Histórico"); await p.waitForTimeout(300);
  if (await p.locator("tbody tr").count()) {
    await p.locator("tbody tr").first().click();
    ok("operadora não vê o botão de estorno", !(await p.isVisible("[role=dialog] button:has-text('Estornar')")));
    await p.keyboard.press("Escape");
  }

  // Responsável: mede, mas não ajusta
  await logout(p);
  await login(p, "paulo@horizonte.demo");
  await p.evaluate(() => (location.hash = "estoque")); await p.waitForTimeout(400);
  await p.click("button:has-text('Inventário')");
  ok("responsável não vê a opção de ajuste", !(await p.isVisible("text=Gerar ajuste de estoque")) && await p.isVisible("text=feito por gestor ou administrador"));
  await p.keyboard.press("Escape");
  ok("desktop sem erros de console", errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await ctx.close();

  // Offline: registra sem internet, sincroniza uma vez ao voltar; recusado pelo servidor fica visível
  {
    const o = await session("offline", { width: 1280, height: 860 });
    await login(o.p, "marina@horizonte.demo");
    await o.p.evaluate(() => (location.hash = "abastecimento")); await o.p.waitForTimeout(400);
    const b0 = await apiBalance("marina@horizonte.demo", SEDE);
    await o.ctx.setOffline(true);
    const queueOne = async (liters, meter) => {
      await o.p.click("button[role=radio]:has-text('T01')");
      await o.p.selectOption("#op", { label: "João Batista" });
      await o.p.fill("#lt", String(liters)); await o.p.fill("#mt", String(meter));
      await o.p.click("form button[type=submit]");
      await o.p.waitForSelector("text=Confirmar abastecimento");
      await o.p.click("[role=dialog] button:has-text('Confirmar')");
      await o.p.waitForSelector("text=Guardado neste aparelho", { timeout: 8000 });
    };
    await queueOne(50, 2170);
    ok("offline: abastecimento guardado no aparelho", await o.p.isVisible("text=1 na fila"));
    ok("offline: nada chegou ao servidor ainda", (await apiBalance("marina@horizonte.demo", SEDE)) === b0);
    await o.p.screenshot({ path: `${SHOTS}/offline-fila.png`, fullPage: true });
    await o.ctx.setOffline(false);
    await o.p.waitForSelector("text=1 na fila", { state: "detached", timeout: 15000 });
    ok("ao voltar a internet, sincroniza uma única vez", (await apiBalance("marina@horizonte.demo", SEDE)) === b0 - 50, `(${b0} → ${await apiBalance("marina@horizonte.demo", SEDE)})`);
    await o.p.evaluate(() => window.dispatchEvent(new Event("online"))); await o.p.waitForTimeout(1500);
    ok("reenvio não duplica", (await apiBalance("marina@horizonte.demo", SEDE)) === b0 - 50);

    // Recusa: a máquina é desativada enquanto o registro espera na fila
    await o.p.evaluate(() => (location.hash = "abastecimento")); await o.p.waitForTimeout(300);
    await o.p.click("button:has-text('Novo abastecimento')").catch(() => {});
    await o.ctx.setOffline(true);
    await queueOne(20, 2180);
    await apiAs("marina@horizonte.demo", "PATCH", `/machines/${T01}`, { active: false });
    await o.ctx.setOffline(false);
    await o.p.waitForSelector("text=Recusado pelo servidor", { timeout: 15000 }).catch(() => {});
    ok("registro recusado fica na fila com o motivo", await o.p.isVisible("text=Recusado pelo servidor"));
    ok("recusado não altera o estoque", (await apiBalance("marina@horizonte.demo", SEDE)) === b0 - 50);
    await o.p.screenshot({ path: `${SHOTS}/offline-recusado.png`, fullPage: true });
    await apiAs("marina@horizonte.demo", "PATCH", `/machines/${T01}`, { active: true });
    ok("offline sem erros de console", o.errs.length === 0, JSON.stringify(o.errs.slice(0, 3)));
    await o.ctx.close();
  }

  // Automação: dispositivos, chave mostrada uma vez, evento incompleto completado na tela
  {
    const a = await session("automacao", { width: 1280, height: 900 });
    await apiAs("marina@horizonte.demo", "POST", "/stock/transfers", { fromTankId: SEDE, toTankId: COMBOIO, liters: 500 });
    const ev = await (await fetch(`${API}/integrations/events`, { method: "POST", headers: SIM_DEVICE, body: JSON.stringify({ eventId: `e2e-${Date.now()}`, type: "abastecimento", occurredAt: new Date(Date.now() - 60000).toISOString(), liters: 30 }) })).json();
    ok("simulador: evento sem máquina aguarda complemento", ev.status === "aguardando_complemento");
    await login(a.p, "marina@horizonte.demo");
    ok("painel avisa evento pendente", await a.p.waitForSelector("text=evento(s) de equipamento pendente(s)", { timeout: 6000 }).then(() => true).catch(() => false));
    await a.p.evaluate(() => (location.hash = "automacao")); await a.p.waitForSelector("text=Nenhum fabricante validado ainda");
    await a.p.waitForSelector("text=Medidor do comboio (fictício)");
    ok("lista o dispositivo do seed com status de comunicação", await a.p.isVisible("text=comunicando"));
    await a.p.click("button:has-text('Cadastrar dispositivo')");
    await a.p.fill("#cdn", "Medidor teste e2e");
    await a.p.selectOption("#cdk", "medidor");
    await a.p.selectOption("#cdf", { label: "Sítio Boa Vista" });
    await a.p.click("button:has-text('Cadastrar e gerar chave')");
    await a.p.waitForSelector("text=Esta chave aparece só agora");
    ok("chave do novo dispositivo aparece uma vez", (await a.p.inputValue("#kkey")).startsWith("afd_"));
    await a.p.screenshot({ path: `${SHOTS}/automacao-chave.png` });
    await a.p.click("button:has-text('Já guardei a chave')");
    ok("novo dispositivo listado como nunca comunicou", await a.p.waitForSelector("text=Medidor teste e2e").then(() => a.p.isVisible("text=nunca comunicou")));
    await a.p.locator("button:has-text('Completar')").first().click();
    await a.p.selectOption("#ceM", { label: "C01 · Colheitadeira S550" });
    await a.p.selectOption("#ceO", { label: "João Batista" });
    await a.p.fill("#ceR", "5330");
    await a.p.click("button:has-text('Registrar abastecimento')");
    ok("evento completado vira abastecimento", await a.p.waitForSelector("text=Evento completado", { timeout: 8000 }).then(() => true).catch(() => false));
    const refs = await apiAs("marina@horizonte.demo", "GET", "/refuelings?limit=5");
    const list = Array.isArray(refs) ? refs : refs?.items ?? [];
    ok("abastecimento semiautomático gravado", list.some((r) => r.source === "semiautomatico" && Number(r.liters) === 30));
    await a.p.screenshot({ path: `${SHOTS}/automacao.png`, fullPage: true });
    ok("automação sem erros de console", a.errs.length === 0, JSON.stringify(a.errs.slice(0, 3)));
    await a.ctx.close();
  }

  // Compras pendentes, usuários e relatórios
  {
    const c = await session("compras", { width: 1280, height: 900 });
    await login(c.p, "marina@horizonte.demo");
    await c.p.evaluate(() => (location.hash = "compras")); await c.p.waitForSelector("text=Registre a compra quando ela é feita");
    const s0 = await apiBalance("marina@horizonte.demo", SEDE);
    const novaCompra = async (doc, liters) => {
      await c.p.click("button:has-text('Registrar compra')");
      await c.p.selectOption("#pf", { label: "Fazenda Santa Clara" });
      await c.p.selectOption("#ps", { label: "Distribuidora Cerrado (fictícia)" });
      await c.p.selectOption("#pp", { label: "Diesel S10" });
      await c.p.fill("#pd", doc); await c.p.fill("#pl", liters); await c.p.fill("#pu", "6,10");
      await c.p.click("[role=dialog] button:has-text('Registrar compra')");
      await c.p.waitForSelector(`text=documento ${doc}`, { timeout: 8000 });
    };
    await novaCompra("NF-E2E-1", "2000");
    ok("compra registrada fica aguardando entrega", await c.p.isVisible("text=aguardando entrega >> nth=0"));
    ok("compra pendente não muda o estoque", (await apiBalance("marina@horizonte.demo", SEDE)) === s0);
    await c.p.locator("div", { hasText: "documento NF-E2E-1" }).locator("button:has-text('Receber')").last().click();
    await c.p.selectOption("#rt", SEDE);
    ok("recebimento já vem com os litros comprados", (await c.p.inputValue("#rl")).startsWith("2.000"));
    await c.p.click("button:has-text('Confirmar recebimento')");
    await c.p.waitForSelector("text=entraram no estoque", { timeout: 8000 });
    ok("recebimento soma no tanque", (await apiBalance("marina@horizonte.demo", SEDE)) === s0 + 2000, `(${s0} → ${await apiBalance("marina@horizonte.demo", SEDE)})`);
    await novaCompra("NF-E2E-2", "500");
    await c.p.locator("div", { hasText: "documento NF-E2E-2" }).locator("button:has-text('Cancelar compra')").last().click();
    await c.p.fill("#cr", "Pedido duplicado no fornecedor");
    await c.p.click("[role=dialog] button:has-text('Cancelar compra')");
    await c.p.waitForSelector("text=Compra cancelada", { timeout: 8000 });
    await c.p.waitForSelector("[role=dialog]", { state: "detached" }).catch(() => {});
    await c.p.click("[aria-label='Filtrar compras'] button:has-text('Todas')");
    ok("compra cancelada fica no histórico com o motivo", await c.p.waitForSelector("text=Cancelada: Pedido duplicado", { timeout: 5000 }).then(() => true).catch(() => false));
    await c.p.screenshot({ path: `${SHOTS}/compras.png`, fullPage: true });

    // Usuários
    await c.p.evaluate(() => (location.hash = "usuarios")); await c.p.waitForSelector("text=paulo@horizonte.demo");
    await c.p.click("button:has-text('Convidar')");
    await c.p.fill("#mn", "Pessoa Teste"); await c.p.fill("#me", "teste.e2e@horizonte.demo");
    await c.p.selectOption("#mr", "operador"); await c.p.selectOption("#ms", "algumas");
    await c.p.check("label:has-text('Sítio Boa Vista') input");
    await c.p.click("[role=dialog] button:has-text('Convidar')");
    await c.p.waitForSelector("text=teste.e2e@horizonte.demo", { timeout: 8000 });
    const row = c.p.locator("tr", { hasText: "teste.e2e@horizonte.demo" });
    ok("convite aparece com papel e propriedade", (await row.textContent()).includes("Sítio Boa Vista"));
    await row.locator("button:has-text('Alterar')").click();
    await c.p.click("button:has-text('Desativar acesso')");
    await c.p.click("button:has-text('Confirmar desativação')");
    ok("acesso desativado", await c.p.waitForSelector("tr:has-text('teste.e2e@horizonte.demo') >> text=desativado", { timeout: 8000 }).then(() => true).catch(() => false));
    await c.p.locator("tr", { hasText: "(você)" }).locator("button:has-text('Alterar')").click();
    ok("não pode mudar o próprio papel", await c.p.isDisabled("#mr"));
    await c.p.keyboard.press("Escape");
    await c.p.screenshot({ path: `${SHOTS}/usuarios.png`, fullPage: true });

    // Relatórios
    await c.p.evaluate(() => (location.hash = "relatorios")); await c.p.waitForSelector("text=Exportação em CSV");
    const [dl] = await Promise.all([c.p.waitForEvent("download"), c.p.getByRole("button", { name: "Baixar CSV" }).nth(1).click()]);
    const csv = await (await import("node:fs/promises")).readFile(await dl.path(), "utf8");
    ok("relatório de compras baixa em CSV com os dados", dl.suggestedFilename().startsWith("compras-") && csv.includes("NF-E2E-1"));
    ok("extrato pede o tanque antes", await c.p.isVisible("text=Escolha o tanque."));
    ok("compras, usuários e relatórios sem erros de console", c.errs.length === 0, JSON.stringify(c.errs.slice(0, 3)));

    // Operadora não vê as telas de gestão
    await logout(c.p);
    await login(c.p, "ana@horizonte.demo");
    ok("operadora não vê Usuários, Compras nem Relatórios no menu", !(await c.p.isVisible("aside >> text=Usuários")) && !(await c.p.isVisible("aside >> text=Compras")) && !(await c.p.isVisible("aside >> text=Relatórios")));
    await c.ctx.close();
  }

  // Celular
  const m = await session("mobile", { width: 375, height: 812 });
  await login(m.p, "marina@horizonte.demo");
  for (const r of ["painel", "abastecimento", "estoque", "maquinas", "consumo", "automacao", "compras", "relatorios", "usuarios", "cadastros"]) {
    await m.p.evaluate((h) => (location.hash = h), r); await m.p.waitForTimeout(500);
    const overflow = await m.p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(`celular ${r} sem rolagem horizontal`, overflow <= 1, `(+${overflow}px)`);
    await m.p.screenshot({ path: `${SHOTS}/mobile-${r}.png`, fullPage: true });
  }
  await m.p.click("nav button:has-text('Mais')");
  ok("celular: Mais tem Cadastros e Sair", await m.p.isVisible("[role=dialog] >> text=Cadastros") && await m.p.isVisible("[role=dialog] button:has-text('Sair')"));
  ok("celular sem erros de console", m.errs.length === 0, JSON.stringify(m.errs.slice(0, 3)));
} catch (e) {
  results.push(`FAIL exceção: ${e.message.split("\n")[0]}`);
  for (const ctx of b.contexts()) for (const pg of ctx.pages()) await pg.screenshot({ path: `${SHOTS}/falha.png`, fullPage: true }).catch(() => {});
} finally {
  await b.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FAIL"))) process.exitCode = 1;
}
