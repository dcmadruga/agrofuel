import { chromium } from "playwright-core";
const BASE = process.env.BASE ?? "http://localhost:4500/sub/path/index.html";
const CHROME = process.env.CHROME ?? "/usr/bin/google-chrome";
const SHOTS = process.env.SHOTS ?? "shots";
import { mkdirSync } from "node:fs"; mkdirSync(SHOTS, { recursive: true });
const b = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`);

try { for (const [label, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 375, height: 812 }]]) {
  const ctx = await b.newContext({ viewport: vp, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: label === "mobile", hasTouch: label === "mobile" });
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  p.on("response", (r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()));
  await p.goto(BASE); await p.waitForSelector("text=Saldo em estoque", { timeout: 8000 });
  for (const r of ["painel", "abastecimento", "estoque", "maquinas", "maquina-m-t01", "consumo", "automacao"]) {
    await p.evaluate((h) => (location.hash = h), r); await p.waitForTimeout(350);
    const overflow = await p.evaluate((w) => document.documentElement.scrollWidth - w, vp.width);
    ok(`${label} ${r} sem rolagem horizontal`, overflow <= 1, `(+${overflow}px)`);
    await p.screenshot({ path: `${SHOTS}/${label}-${r}.png`, fullPage: true });
  }
  if (label === "desktop") {
    // Abastecimento: validação
    await p.evaluate(() => (location.hash = "abastecimento")); await p.waitForTimeout(300);
    await p.click("form button[type=submit]");
    ok("validação mostra erros", await p.isVisible("text=Selecione a máquina."));
    // preencher
    await p.click("button[role=radio]:has-text('T01')");
    await p.selectOption("#op", { index: 1 });
    await p.fill("#lt", "999999");
    await p.fill("#mt", "1");
    await p.click("form button[type=submit]");
    ok("bloqueia acima do saldo/capacidade", (await p.locator("[role=alert]").allTextContents()).join("|").match(/capacidade|Saldo/) != null);
    ok("pede justificativa de leitura menor", await p.isVisible("text=Justificativa da leitura menor"));
    const last = await p.locator("#mt").getAttribute("placeholder");
    const lastN = Number(last.replace(/\./g, "").replace(",", "."));
    await p.fill("#lt", "120,5"); await p.fill("#mt", String(lastN + 9).replace(".", ","));
    await p.click("form button[type=submit]");
    await p.waitForSelector("text=Confirmar abastecimento");
    await p.click("[role=dialog] button:has-text('Confirmar')");
    ok("abastecimento registrado", await p.isVisible("text=Abastecimento registrado"));
    await p.screenshot({ path: `${SHOTS}/desktop-comprovante.png` });
    // histórico + estorno
    await p.click("text=Ver histórico"); await p.waitForTimeout(200);
    await p.locator("tbody tr").first().click();
    await p.click("[role=dialog] button:has-text('Estornar')");
    ok("estorno exige motivo", await p.isVisible("text=pelo menos 10 caracteres"));
    await p.fill("#rs", "Quantidade digitada errada no teste");
    await p.click("[role=dialog] button:has-text('Estornar')");
    ok("estorno registrado", await p.isVisible("[role=dialog] >> text=Estornado em"));
    await p.keyboard.press("Escape");
    // estoque: recebimento com divergência
    await p.evaluate(() => (location.hash = "estoque")); await p.waitForTimeout(300);
    await p.click("button:has-text('Recebimento')");
    await p.selectOption("#rt", "t-bv"); await p.fill("#rf", "Fornecedor Teste"); await p.fill("#rd", "NF 1");
    await p.fill("#rp", "6,05"); await p.fill("#rc", "1000"); await p.fill("#rr", "990");
    await p.click("text=Confirmar recebimento");
    ok("divergência exige justificativa", await p.isVisible("text=informe a justificativa"));
    await p.fill("#rj", "Diferença medida na régua");
    await p.click("text=Confirmar recebimento");
    ok("recebimento confirmado", await p.isVisible("text=Recebimento confirmado"));
    // transferência inválida e válida
    await p.click("button:has-text('Transferência')");
    await p.selectOption("#tf", "t-sede"); await p.selectOption("#tt", "t-bv"); await p.fill("#tl", "100");
    await p.click("text=Registrar transferência");
    ok("transferência inválida bloqueada", (await p.locator("[role=dialog] [role=alert]").allTextContents()).join("").length > 0);
    await p.selectOption("#tt", "t-comboio"); await p.fill("#tl", "10");
    await p.click("text=Registrar transferência");
    await p.waitForTimeout(200); ok("transferência registrada", !(await p.isVisible("[role=dialog]")), JSON.stringify(await p.locator("[role=dialog] [role=alert]").allTextContents().catch(()=>[])));
    // inventário com ajuste
    await p.click("button:has-text('Inventário')");
    await p.selectOption("#it", "t-comboio"); await p.fill("#im", "100");
    await p.check("text=Gerar ajuste de estoque");
    await p.click("text=Registrar inventário");
    ok("ajuste exige motivo", await p.isVisible("text=descreva o motivo"));
    await p.fill("#ir", "Teste automatizado de inventário");
    await p.click("text=Registrar inventário");
    ok("inventário com ajuste", await p.isVisible("text=Inventário e ajuste registrados"));
    // extrato com saldo após
    await p.selectOption("#et", "t-comboio"); await p.waitForTimeout(200);
    const comboioCard = await p.locator("text=Comboio").first().locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]").locator("p.tnum").first().textContent();
    const firstAfter = await p.locator("tbody tr").first().locator("td").last().textContent();
    ok("saldo após = saldo do tanque", comboioCard.replace(/\D/g, "").startsWith(firstAfter.split(",")[0].replace(/\D/g, "")), `${comboioCard} vs ${firstAfter}`);
    // regra de saldo insuficiente: bloqueado por padrão, liberado com justificativa após configurar
    const comboioBal = Number((await p.locator("text=Comboio").first().locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]").locator("p.tnum").first().textContent()).replace(/\D/g, ""));
    await p.click("button:has-text('Transferência')");
    await p.selectOption("#tf", "t-comboio"); await p.selectOption("#tt", "t-sede"); await p.fill("#tl", String(comboioBal - 20));
    await p.click("text=Registrar transferência"); await p.waitForTimeout(200);
    await p.evaluate(() => (location.hash = "abastecimento")); await p.waitForTimeout(300);
    await p.click("button[role=radio]:has-text('T01')"); await p.selectOption("#op", { index: 1 }); await p.selectOption("#pump", "b-2");
    await p.fill("#lt", "100");
    { const ph = await p.locator("#mt").getAttribute("placeholder"); await p.fill("#mt", String(Number(ph.replace(/\./g, "").replace(",", ".")) + 3).replace(".", ",")); }
    await p.click("form button[type=submit]");
    ok("sem saldo: bloqueado por padrão", await p.isVisible("text=A liberação pode ser ativada"));
    await p.evaluate(() => (location.hash = "estoque")); await p.waitForTimeout(300);
    await p.click("button:has-text('Regras')");
    await p.check("input[name=pol-f-sc][value=liberar_com_justificativa]");
    await p.click("text=Salvar regras");
    ok("regra salva", await p.isVisible("text=Regras de estoque salvas"));
    await p.evaluate(() => (location.hash = "abastecimento")); await p.waitForTimeout(300);
    await p.click("button[role=radio]:has-text('T01')"); await p.selectOption("#op", { index: 1 }); await p.selectOption("#pump", "b-2");
    await p.fill("#lt", "100");
    { const ph = await p.locator("#mt").getAttribute("placeholder"); await p.fill("#mt", String(Number(ph.replace(/\./g, "").replace(",", ".")) + 3).replace(".", ",")); }
    await p.click("form button[type=submit]");
    ok("liberado exige justificativa", await p.isVisible("text=descreva o motivo"));
    await p.fill("#bj", "Recebimento de hoje ainda não lançado");
    await p.click("form button[type=submit]"); await p.waitForSelector("text=Confirmar abastecimento");
    await p.screenshot({ path: `${SHOTS}/desktop-sem-saldo-revisao.png` });
    await p.click("[role=dialog] button:has-text('Confirmar')");
    ok("abastecimento acima do saldo registrado", await p.isVisible("text=Abastecimento registrado"));
    await p.evaluate(() => (location.hash = "painel")); await p.waitForTimeout(300);
    ok("alerta de saldo negativo", await p.isVisible("text=Saldo negativo: Comboio"));
    // máquina nova
    await p.evaluate(() => (location.hash = "maquinas")); await p.waitForTimeout(300);
    await p.click("text=Nova máquina"); await p.click("text=Salvar máquina");
    ok("cadastro valida obrigatórios", await p.isVisible("text=Informe o código interno."));
    await p.fill("#nc", "T01"); await p.fill("#nn", "Teste"); await p.selectOption("#nt", "trator"); await p.selectOption("#nf", "f-sc"); await p.selectOption("#np", "p-s10"); await p.fill("#nk", "200"); await p.selectOption("#nme", "horimetro"); await p.fill("#ni", "100");
    await p.click("text=Salvar máquina");
    ok("código duplicado bloqueado", await p.isVisible("text=Já existe uma máquina"));
    await p.fill("#nc", "T09"); await p.click("text=Salvar máquina"); await p.waitForTimeout(300);
    ok("abre detalhe da máquina nova", (await p.evaluate(() => location.hash)).startsWith("#maquina-"));
    // filtro consumo
    await p.evaluate(() => (location.hash = "consumo")); await p.waitForTimeout(300);
    await p.selectOption("#cm", "m-t01"); await p.waitForTimeout(200);
    ok("gráfico de evolução", await p.isVisible("text=Evolução por ciclo"));
    await p.screenshot({ path: `${SHOTS}/desktop-consumo-t01.png`, fullPage: true });
    // farm filter
    await p.click("header [role=radio][title^=\"Sítio Boa Vista\"]:visible"); await p.waitForTimeout(200);
    ok("filtro de propriedade", !(await p.isVisible("text=T01 · Trator 6155J")));
    await p.click("header [role=radio]:has-text(\"GRUPO\"):visible"); ok("bloco selecionado", (await p.getAttribute("header [role=radio]:has-text(\"GRUPO\"):visible", "aria-checked")) === "true");
    // automação: cadastro
    await p.evaluate(() => (location.hash = "automacao")); await p.waitForTimeout(300);
    await p.click("header >> text=Demonstração").catch(()=>{});
    await p.keyboard.press("Escape");
    await p.click("main >> button:has-text('Cadastrar dispositivo')"); await p.click("text=Salvar cadastro");
    ok("dispositivo valida", await p.isVisible("text=Informe um nome"));
    await p.fill("#dn", "Medidor teste"); await p.selectOption("#dk", "medidor"); await p.selectOption("#df", "f-sc"); await p.click("text=Salvar cadastro");
    ok("dispositivo cadastrado", await p.isVisible("text=Medidor teste"));
    // persistência após reload
    await p.reload(); await p.waitForSelector("text=Saldo em estoque", { timeout: 8000 }).catch(() => {});
    await p.evaluate(() => (location.hash = "automacao")); await p.waitForTimeout(400);
    ok("persistência no navegador", await p.isVisible("text=Medidor teste"));
    // cenários
    await p.click("header >> text=Demonstração"); await p.click("[role=dialog] >> text=Conta vazia"); await p.waitForTimeout(900);
    await p.evaluate(() => (location.hash = "painel")); await p.waitForTimeout(200);
    ok("estado vazio", await p.isVisible("text=Nenhum tanque ou máquina cadastrado"));
    await p.screenshot({ path: `${SHOTS}/desktop-vazio.png` });
    await p.click("header >> text=Demonstração"); await p.click("[role=dialog] >> text=Erro de carga"); await p.waitForTimeout(100);
    ok("estado de carregamento", await p.isVisible("[aria-busy=true]"));
    await p.waitForTimeout(900);
    ok("estado de erro", await p.isVisible("text=Não foi possível carregar"));
    await p.screenshot({ path: `${SHOTS}/desktop-erro.png` });
    await p.click("text=Tentar novamente"); await p.waitForTimeout(900);
    await p.click("header >> text=Demonstração"); await p.click("[role=dialog] >> text=Restaurar dados"); await p.waitForTimeout(900);
    ok("restaurar dados", !(await p.isVisible("text=Medidor teste")));
  } else {
    // mobile: abastecer pelo botão central
    await p.evaluate(() => (location.hash = "painel")); await p.waitForTimeout(300);
    await p.click("a[href=\"#abastecimento\"]:visible"); await p.waitForTimeout(300);
    await p.click("button[role=radio]:has-text('T02')"); await p.selectOption("#op", { index: 1 });
    await p.fill("#lt", "80");
    const last = await p.locator("#mt").getAttribute("placeholder");
    await p.fill("#mt", String(Number(last.replace(/\./g, "").replace(",", ".")) + 5).replace(".", ","));
    await p.screenshot({ path: `${SHOTS}/mobile-form.png` });
    await p.click("form button[type=submit]"); await p.waitForSelector("[role=dialog]");
    await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/mobile-revisao.png` });
    await p.click("[role=dialog] button:has-text('Confirmar')");
    ok("mobile abastecimento", await p.isVisible("text=Abastecimento registrado"));
    await p.click("nav button:has-text(\"Mais\")"); await p.waitForTimeout(200);
    await p.screenshot({ path: `${SHOTS}/mobile-mais.png` });
    await p.click("[role=dialog] >> text=Consumo"); await p.waitForTimeout(300);
    ok("mobile menu Mais → Consumo", (await p.evaluate(() => location.hash)) === "#consumo");
  }
  ok(`${label} sem erros de console`, errs.length === 0, JSON.stringify(errs.slice(0, 3)));
  await ctx.close();
}
} catch (e) { results.push("ERRO " + e.message.split("\n").filter(l=>l.includes("locator")||l.includes("intercept")).slice(0,4).join(" | ")); }
await b.close();
console.log(results.join("\n"));
