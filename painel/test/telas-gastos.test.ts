// A tela Gastos e o lucro final nas outras telas, no Chrome instalado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

/** Começa sem nenhum gasto, para o teste mandar nos números. */
async function abrir(t: any, tela: string, { largura = 360, sql = "" } = {}) {
  const previa = await abrirPrevia(0);
  // Antes de tudo: se o preparo falhar, o servidor aberto prenderia o teste para sempre
  t.after(() => previa.fechar());
  previa.teste.banco.db.exec(`delete from gastos_fixos; delete from anuncios; ${sql}`);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(8000);
  await p.clock.setFixedTime(new Date("2026-12-20T15:00:00Z"));
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  const ir = async (hash: string, titulo: string) => {
    await p.goto(`${previa.endereco}/#${hash}`);
    await p.locator("main h1", { hasText: titulo }).first().waitFor({ timeout: 5000 });
  };
  await p.goto(`${previa.endereco}/#${tela}`);
  await p.locator("main h1").first().waitFor({ timeout: 5000 });
  return { p, ir, teste: previa.teste };
}
const GASTOS = `
  insert into gastos_fixos (nome, valor, vale_desde, criado_por, criado_em) values ('Plano <img src=x>', 3100, '2026-12', 'teste', '2026-12-01');
  insert into anuncios (plataforma, de, ate, valor, criado_por, criado_em) values ('meta', '2026-12-01', '2026-12-20', 1500, 'teste', '2026-12-20');`;

test("a tela Gastos cabe em 360 pixels e grava só com o teclado", async (t) => {
  const { p, teste } = await abrir(t, "gastos?mes=2026-12");
  const semSobra = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  assert.ok(await semSobra(), "desliza de lado sem dados");
  assert.match(await p.locator("main").innerText(), /já estão na conta/);
  const cartao = p.locator(".cartao", { has: p.getByRole("heading", { name: "Gastos fixos" }) });
  await cartao.getByLabel("Nome").focus();
  await p.keyboard.type("Plano da loja");
  await p.keyboard.press("Tab");
  await p.keyboard.type("cem");
  await p.keyboard.press("Enter");
  await p.locator('[name=valor][aria-invalid="true"]:focus').waitFor();
  await p.keyboard.press("Control+A");
  await p.keyboard.type("164,00");
  await p.keyboard.press("Enter");
  await p.getByRole("region", { name: "Gastos fixos" }).getByText("R$ 164,00").first().waitFor();
  assert.deepEqual(teste.banco.todos("select nome, valor, vale_desde from gastos_fixos"), [{ nome: "Plano da loja", valor: 16400, vale_desde: "2026-12" }]);
  assert.ok(await semSobra(), "desliza de lado com dados");
  assert.equal(await p.locator(".nav-lateral [aria-current]").innerText(), "Financeiro");
});

test("anúncio entra, some ao apagar e volta ao desfazer", async (t) => {
  const { p } = await abrir(t, "gastos?mes=2026-12");
  const cartao = p.locator(".cartao", { has: p.getByRole("heading", { name: "Anúncios" }) });
  await cartao.getByLabel("De", { exact: true }).fill("01/12/2026");
  await cartao.getByLabel("Até", { exact: true }).fill("20/12/2026");
  await cartao.getByLabel("Valor").fill("500");
  await cartao.getByRole("button", { name: "Gravar anúncio" }).click();
  const lista = p.getByRole("region", { name: "Anúncios" });
  await lista.getByText("01/12 a 20/12").waitFor();
  await lista.getByRole("button", { name: "Apagar" }).click();
  await p.getByText("Nenhum anúncio lançado em dezembro.").waitFor();
  await p.getByRole("button", { name: "Desfazer" }).click();
  await lista.getByText("01/12 a 20/12").waitFor();
});

test("se apagar falhar, a tela diz o erro e o botão volta a funcionar", async (t) => {
  const { p, teste } = await abrir(t, "gastos?mes=2026-12", { sql: GASTOS });
  let falhar = true;
  await p.route("**/api/gastos/anuncios/*", (r: any) => (falhar ? r.fulfill({ status: 500, json: { mensagem: "Algo falhou aqui. Tente de novo." } }) : r.fallback()));
  const apagar = p.getByRole("button", { name: /^Apagar Meta/ });
  for (let vez = 0; vez < 2; vez++) {
    await apagar.click();
    await p.getByRole("alert").getByText("Algo falhou aqui.").waitFor();
    assert.equal(await p.getByRole("alert").count(), 1);
  }
  falhar = false;
  await apagar.click();
  await p.getByText("Nenhum anúncio lançado em dezembro.").waitFor();
  assert.ok(teste.banco.um("select apagado_em from anuncios").apagado_em);
});

test("trocar o mês mostra os gastos dele, e Trocar valor preenche o formulário", async (t) => {
  const { p } = await abrir(t, "gastos?mes=2026-12", { largura: 1280, sql: GASTOS });
  await p.getByRole("button", { name: "Trocar valor" }).click();
  assert.equal(await p.getByLabel("Nome").inputValue(), "Plano <img src=x>");
  await p.locator(".cabecalho").getByRole("combobox", { name: "Mês" }).selectOption("2026-11");
  await p.getByText("Nenhum gasto fixo em novembro.").waitFor();
  assert.ok(p.url().includes("mes=2026-11"));
});

test("sem gastos, as telas mostram o lucro dos pedidos e levam ao cadastro", async (t) => {
  const { p, ir } = await abrir(t, "geral", { largura: 1280 });
  await p.getByRole("heading", { name: "Lucro dos pedidos" }).waitFor();
  assert.equal(await p.getByText("Lucro final", { exact: true }).count(), 0);
  await ir("financeiro", "Financeiro");
  assert.equal(await p.locator("table").getByText("Lucro final").count(), 0);
  await p.getByRole("link", { name: "Cadastrar gastos" }).click();
  await p.locator("main h1", { hasText: "Gastos" }).waitFor();
});

test("com gastos, o lucro final é igual na Visão geral, no Financeiro e na planilha", async (t) => {
  const { p, ir, teste } = await abrir(t, "geral", { largura: 1280, sql: GASTOS });
  const { atual } = (await teste.pedir("/api/resumo")).dados;
  // 20 de 31 dias do plano são R$ 20,00
  assert.equal(atual.lucroFinal, atual.lucro - 2000 - 1500);
  const [reais, centavos] = [Math.floor(Math.abs(atual.lucroFinal) / 100), String(Math.abs(atual.lucroFinal) % 100).padStart(2, "0")];
  const texto = `${atual.lucroFinal < 0 ? "-" : ""}R$ ${reais},${centavos}`;
  const cartao = p.locator(".kpi-cartao", { has: p.getByRole("heading", { name: "Lucro final" }) });
  assert.equal((await cartao.locator(".destaque").innerText()).replace(/\s/g, " "), texto);
  // Novembro não tem gasto: nada de comparação inventada
  assert.equal(await cartao.locator(".variacao").count(), 0);
  await ir("financeiro", "Financeiro");
  assert.ok((await p.locator("tfoot").first().innerText()).replace(/\s/g, " ").includes(texto));
  await p.locator("tbody tr", { hasText: "Gastos fixos" }).getByText("20 de 31 dias").waitFor();
  await p.getByRole("heading", { name: "Lucro final por mês" }).waitFor();
  const [arquivo] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Baixar planilha" }).click()]);
  const { readFile } = await import("node:fs/promises");
  const planilha = await readFile(await arquivo.path(), "utf8");
  assert.ok(planilha.includes(`\r\nAnúncios;-15,00;`) && planilha.includes(`\r\nGastos fixos;-20,00;`));
  assert.ok(planilha.includes(`\r\nLucro final;${atual.lucroFinal < 0 ? "-" : ""}${reais},${centavos};`), planilha);
});

test("sem anúncio, a linha diz que nenhum foi lançado; com canal, só o lucro dos pedidos", async (t) => {
  const { p, ir } = await abrir(t, "financeiro", { largura: 1280, sql: `${GASTOS} delete from anuncios;` });
  await p.locator("tbody tr", { hasText: "Anúncios" }).getByText("nenhum lançado").waitFor();
  await ir("geral?canal=site", "Visão geral");
  await p.getByText("são da loja inteira").waitFor();
  assert.equal(await p.getByRole("heading", { name: "Lucro final" }).count(), 0);
});
