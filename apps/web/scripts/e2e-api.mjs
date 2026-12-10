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

  // Celular
  const m = await session("mobile", { width: 375, height: 812 });
  await login(m.p, "marina@horizonte.demo");
  for (const r of ["painel", "abastecimento", "estoque", "maquinas", "consumo", "cadastros"]) {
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
