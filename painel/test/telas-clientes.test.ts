// Clientes, cupons e estados na tela Vendas, no Chrome instalado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

async function abrir(t: any, tela: string, { largura = 360, sql = "" } = {}) {
  const previa = await abrirPrevia(0);
  // Antes de tudo: se o preparo falhar, o servidor aberto prenderia o teste para sempre
  t.after(() => previa.fechar());
  if (sql) previa.teste.banco.db.exec(sql);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  await p.goto(`${previa.endereco}/#${tela}`);
  await p.locator("main h1").first().waitFor();
  const cartao = (nome: string) => p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) });
  return { p, cartao };
}
const DEZEMBRO = "de=2026-12-01&ate=2026-12-20";

test("Vendas mostra clientes, cupons e estados com pedidos, vendas e lucro", async (t) => {
  const { p, cartao } = await abrir(t, `vendas?${DEZEMBRO}`, { largura: 1280 });
  const linha = async (nome: string, chave: string) => (await cartao(nome).locator("tbody tr", { hasText: chave }).innerText()).replace(/\s+/g, " ");
  assert.match(await linha("Clientes", "Cliente novo"), /R\$/);
  assert.match(await linha("Clientes", "Voltou a comprar"), /^Voltou a comprar 1 /);
  assert.match(await linha("Cupons", "GEEK10"), /^GEEK10 \(1 pedido fora do lucro\) 2 .*R\$ 20,00/);
  assert.match(await linha("Cupons", "Sem cupom"), /R\$/);
  assert.match(await linha("Estados", "Paraná"), /R\$/);
  assert.match(await linha("Estados", "Sem estado"), /R\$/);
  assert.match(await cartao("Estados").innerText(), /fora do lucro/);
  assert.doesNotMatch(await p.locator("main").innerText(), /Cupons, estado e cliente/);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".rolagem")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.getAttribute("aria-label"))), [], "tabela cortada");
});

test("os cartões cabem em 360 pixels, e o código do cupom não vira página", async (t) => {
  const { p, cartao } = await abrir(t, `vendas?${DEZEMBRO}`, { sql: "update pedidos set cupom = '<IMG SRC=X ONERROR=ALERT(1)>MUITOCOMPRIDOSEMESPACONENHUMAQUI' where cupom is not null" });
  await cartao("Cupons").getByText("<IMG SRC=X").waitFor();
  assert.equal(await p.locator("main img").count(), 0);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});

test("com o histórico pela metade, o cartão Clientes avisa", async (t) => {
  const { cartao } = await abrir(t, `vendas?${DEZEMBRO}`, { sql: "update tarefas set cursor = '3' where fonte = 'nuvemshop-clientes'" });
  await cartao("Clientes").getByText("ainda estão sendo preparados").waitFor();
  assert.equal(await cartao("Clientes").locator("table").count(), 0);
  assert.equal(await cartao("Cupons").locator("table").count(), 1);
});

test("em outro canal, a tela diz que esses dados só existem para o site", async (t) => {
  const { p, cartao } = await abrir(t, `vendas?${DEZEMBRO}&canal=shopee`, { sql: "insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, receita, frete_cliente, atualizado_em) values ('shopee:1', 'shopee', '1', 'pago', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, 0, '2026-12-05')" });
  await p.getByText("só existem para os pedidos do site").waitFor();
  assert.equal(await cartao("Cupons").count(), 0);
});
