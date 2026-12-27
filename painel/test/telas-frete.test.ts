// A tela Frete e os tamanhos por tipo, no Chrome instalado.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

/** Paraná: R$ 20,00 pagos pela loja. São Paulo: R$ 30,00 pagos pelo cliente. Os outros, sem frete. */
const FRETES = "update pedidos set frete_cliente = 0, frete_loja = 0; update pedidos set frete_loja = 2000 where id = '1'; update pedidos set frete_loja = 3000, frete_cliente = 3000 where id = '2';";
async function abrir(t: any, tela: string, { largura = 1280, sql = FRETES } = {}) {
  const previa = await abrirPrevia(0);
  // Antes de tudo: se o preparo falhar, o servidor aberto prenderia o teste para sempre
  t.after(() => previa.fechar());
  previa.teste.banco.db.exec(sql);
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  await p.goto(`${previa.endereco}/#${tela}`);
  await p.locator("main h1").first().waitFor();
  const cartao = (nome: string) => p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) });
  const texto = async (l: any) => (await l.innerText()).replace(/\s+/g, " ");
  return { p, cartao, texto };
}
const DEZEMBRO = "de=2026-12-01&ate=2026-12-20";

test("a tela Frete compara o total com o que a loja pagou, por região e por estado", async (t) => {
  const { p, cartao, texto } = await abrir(t, `frete?${DEZEMBRO}`);
  assert.match(await texto(cartao("Frete total")), /R\$ 50,00/);
  assert.match(await texto(cartao("A loja pagou")), /R\$ 20,00 40,0% do frete total/);
  assert.match(await texto(cartao("O cliente pagou")), /R\$ 30,00/);
  assert.match(await texto(cartao("Por região")), /Sudeste R\$ 30,00 .*Sul R\$ 20,00/);
  assert.match(await texto(cartao("Todos os estados").locator("tbody tr", { hasText: "Paraná" })), /R\$ 20,00 R\$ 0,00 R\$ 20,00/);
  assert.equal(await p.locator(".nav-lateral [aria-current]").innerText(), "Frete");
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".rolagem")].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.getAttribute("aria-label"))), [], "tabela cortada");
});

test("o mapa mostra os 27 estados, e escolher um deles pelo teclado mostra os números", async (t) => {
  const { p, texto } = await abrir(t, `frete?${DEZEMBRO}`, { largura: 360 });
  assert.equal(await p.locator(".estado").count(), 27);
  assert.match(await texto(p.locator(".detalhe")), /^São Paulo/);
  await p.getByRole("button", { name: /^Paraná/ }).focus();
  assert.match(await texto(p.locator(".detalhe")), /^Paraná .*Loja pagou R\$ 20,00/);
  await p.getByRole("button", { name: /^Acre/ }).click();
  assert.match(await texto(p.locator(".detalhe")), /Nenhum pedido/);
  await p.getByRole("link", { name: "Loja pagou" }).click();
  await p.getByRole("button", { name: "São Paulo: R$ 0,00" }).waitFor();
  assert.match(await texto(p.locator(".detalhe")), /^Paraná/);
  const linha = p.locator("tr", { hasText: "Paraná" });
  assert.equal(await linha.isVisible(), false);
  await p.getByText(/^Ver a tabela \(\d+ estados\)$/).click();
  await linha.waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});

test("a planilha do frete traz região e estado, e soma o total", async (t) => {
  const { p } = await abrir(t, `frete?${DEZEMBRO}`);
  const [arquivo] = await Promise.all([p.waitForEvent("download"), p.getByRole("button", { name: "Baixar planilha" }).click()]);
  const planilha = await readFile(await arquivo.path(), "utf8");
  assert.match(planilha, /\r\nSul;Paraná;\d+;[^\r]*;20,00;0,00;20,00;/);
  assert.match(planilha, /\r\nTotal;;\d+;[^\r]*;50,00;30,00;20,00;/);
});

test("Visão geral e Financeiro contam só o frete que a loja pagou, e a conta continua fechando", async (t) => {
  // O pedido 2 tem R$ 20,00 do cliente e R$ 18,00 de custo: aqui o custo passa a R$ 25,00, e o lucro cai R$ 7,00
  const { p, cartao, texto } = await abrir(t, `financeiro?${DEZEMBRO}`, { sql: "update pedidos set frete_loja = 2500, lucro = lucro - 700 where id = '2'; update pedidos set frete_loja = 0, lucro = lucro + 1800 where frete_loja = 1800" });
  const linha = (nome: string) => p.locator(".demonstrativo tr", { has: p.getByRole("rowheader", { name: nome, exact: true }) });
  assert.match(await texto(linha("Frete pago pela loja")), /-R\$ 5,00/);
  assert.equal(await linha("Frete pago pelo cliente").count(), 0);
  assert.match(await texto(cartao("Frete total e frete que a loja pagou")), /Frete total R\$ 25,00 Cliente pagou R\$ 20,00 Loja pagou R\$ 5,00/);
  const centavos = (s: string) => Number(s.replace(/[^\d-]/g, ""));
  const valores: [string, string][] = await p.locator(".demonstrativo tbody tr").evaluateAll((trs: any[]) => trs.map((tr) => [tr.children[0].innerText, tr.children[1].innerText]));
  const fim = valores.findIndex(([nome]) => nome.startsWith("Lucro dos pedidos"));
  assert.equal(valores.slice(0, fim).reduce((s, [, v]) => s + centavos(v), 0), centavos(valores[fim][1]));
  await p.goto(p.url().replace("financeiro", "geral"));
  assert.match(await texto(cartao("Para onde foi cada venda")), /Frete da loja R\$ 5,00/);
});

test("Produtos mostra a porcentagem de cada tamanho por tipo de peça", async (t) => {
  const { p, cartao, texto } = await abrir(t, `produtos?${DEZEMBRO}`, { largura: 360, sql: `
    delete from itens; insert into itens (pedido_id, linha, peca_id, variacao, quantidade, valor) values
    ('1', 1, '11', 'G / Preto', 3, 100), ('2', 2, '11', 'M / Preto', 1, 100), ('3', 3, '22', 'Scorpion,G1', 1, 100), ('4', 4, '22', null, 1, 100)` });
  const tamanhos = cartao("Tamanhos por tipo de peça");
  assert.match(await texto(tamanhos), /Tradicional G é o que mais sai, com 75%. Depois, M, com 25%/);
  assert.deepEqual((await tamanhos.locator("tbody tr").allInnerTexts()).map((l: string) => l.replace(/\s+/g, " ")), ["M 25% 1 0% 0 20% 1", "G 75% 3 0% 0 60% 3", "G1 0% 0 100% 1 20% 1"]);
  assert.match(await texto(tamanhos), /Fora desta conta: 1 peça sem tamanho/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});

test("moletom e short ganham coluna própria nos tamanhos, e os cinco tipos cabem no celular", async (t) => {
  const { p, cartao, texto } = await abrir(t, `produtos?${DEZEMBRO}`, { largura: 360, sql: `
    insert into pecas (id, nome, tipo, atualizado_em) values ('s', 'Camiseta Samurai - Vega', 'samurai', '2026-12-01'), ('m', 'MOLETOM CANGURU - GAMBIT', 'moletom', '2026-12-01'), ('b', 'Short Performance - BATMAN', 'short', '2026-12-01');
    delete from itens; insert into itens (pedido_id, linha, peca_id, variacao, quantidade, valor) values
    ('1', 1, '11', 'G', 1, 100), ('1', 2, 's', 'G', 1, 100), ('2', 1, 'm', 'GG', 2, 100), ('3', 1, 'b', 'M', 1, 100), ('4', 1, '22', 'G1', 1, 100)` });
  const tamanhos = cartao("Tamanhos por tipo de peça");
  assert.match(await texto(tamanhos), /Moletom GG é o que mais sai, com 100% Short M é o que mais sai, com 100%/);
  assert.doesNotMatch(await texto(tamanhos), /Fora desta conta/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
  const nomes = await tamanhos.locator("thead th").evaluateAll((ths: any[]) => ths.map((th) => th.scrollWidth <= th.clientWidth));
  assert.deepEqual(nomes, Array(6).fill(true), "nome de coluna por cima do outro");
  if (process.env.FOTO) await tamanhos.screenshot({ path: process.env.FOTO });
});

test("quando o cliente paga mais que o envio, a tela mostra a sobra sem virar custo", async (t) => {
  // O pedido 2 tem R$ 20,00 do cliente e passa a custar R$ 16,00
  const sql = "update pedidos set frete_loja = 0, frete_cliente = 0; update pedidos set frete_cliente = 2000, frete_loja = 1600 where id = '2'";
  const { p, cartao, texto } = await abrir(t, `frete?${DEZEMBRO}`, { sql });
  assert.match(await texto(cartao("A loja pagou")), /sobrou R\$ 4,00/);
  assert.match(await texto(cartao("Quem pagou o frete")), /Cliente pagou R\$ 20,00 Sobrou do frete R\$ 4,00/);
  assert.match(await texto(cartao("Por região")), /· sobrou R\$ 4,00 ·/);
  await p.goto(p.url().replace("frete", "financeiro"));
  const linha = p.locator(".demonstrativo tr", { has: p.getByRole("rowheader", { name: "Frete pago pela loja", exact: true }) });
  assert.match(await texto(linha), /R\$ 4,00 .*–? ?-\d+,\d%$/);
  assert.match(await texto(cartao("Frete total e frete que a loja pagou")), /Frete total R\$ 16,00 Cliente pagou R\$ 20,00 Sobrou do frete R\$ 4,00/);
});
