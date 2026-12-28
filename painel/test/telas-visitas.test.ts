// Visitas do Google Analytics na tela Analytics, no Chrome instalado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

const l = (nome: string, visitas: number, compras: number, valor?: number) => ({ nome, visitas, compras, ...(valor !== undefined && { valor }) });
const VISITAS = {
  estado: "ok", agora: 3, anterior: { de: "2026-11-01", ate: "2026-11-20" }, semPedido: 2,
  geral: { visitas: 32882, visitantes: 23000, compras: 111, vistas: 82000, segundos: 76 }, antes: { visitas: 30000, visitantes: 21000, compras: 90, vistas: 70000, segundos: 40 },
  etapas: { sacola: 995, pagamento: 204, compra: 111 }, dias: [{ dia: "2026-12-01", visitas: 12882 }, { dia: "2026-12-02", visitas: 20000 }],
  canais: [l("Paid Social", 20000, 11, 109990), l("Organic Search", 12882, 100, 789366)],
  origens: [l("ig", 20000, 11, 109990), l("<img src=x onerror=alert(1)>", 3, 0, 0), l("constructor", 2, 0, 0)],
  campanhas: [l("natal-com-um-nome-de-campanha-muito-comprido-e-sem-espaco-nenhum", 900, 4, 39960)],
  paginas: [{ nome: "/", vezes: 19000, visitantes: 14000 }, { nome: "/produtos/camisa-oversized-ciclope-colecao-avengers-heroi-anime-geek/", vezes: 5800, visitantes: 958 }],
  entradas: [l("/", 9000, 20), l("(not set)", 40, 0)], buscas: [{ nome: "goku", vezes: 12 }],
  aparelhos: [l("mobile", 30000, 80), l("desktop", 2882, 31)], retorno: [l("new", 28000, 50), l("returning", 4882, 61)],
  estados: [l("State of Sao Paulo", 12000, 40), l("Federal District", 900, 3), l("Lisbon", 5, 0)], cidades: [l("Sao Paulo", 7000, 25)],
  horas: Array.from({ length: 24 }, (_, h) => (h === 20 ? 4000 : h * 60)),
};

async function abrir(t: any, resposta: object | null, { largura = 360, tela = "analytics" } = {}) {
  const previa = await abrirPrevia(0);
  t.after(() => previa.fechar());
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  const pedidas: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  if (resposta) await p.route("**/api/visitas**", (r: any) => { pedidas.push(r.request().url()); return r.fulfill({ json: resposta }); });
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  await p.goto(`${previa.endereco}/#${tela}?de=2026-12-01&ate=2026-12-20`);
  await p.locator("main h1").first().waitFor();
  return { p, pedidas, cartao: (nome: string) => p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) }) };
}
const texto = async (l: any) => (await l.innerText()).replace(/\s+/g, " ");

for (const largura of [360, 1280]) test(`Analytics mostra os números, as origens e as páginas em ${largura} pixels`, async (t) => {
  const { p, cartao } = await abrir(t, VISITAS, { largura });
  await cartao("Da visita à compra").waitFor();
  assert.match(await texto(cartao("Visitas")), /32\.882 \+10% antes: 30\.000/);
  assert.match(await texto(cartao("Tempo de uso por visita")), /1 min 16 s/);
  assert.match(await texto(cartao("No site agora")), /3$/);
  assert.match(await texto(cartao("Da visita à compra")), /Visitaram o site 32\.882 · 100,0% Puseram na sacola 995 · 3,0% Foram para o pagamento 204 · 0,6% Compraram 111 · 0,3%/);
  const caminhos = cartao("De onde vêm as visitas");
  assert.match(await texto(caminhos), /Anúncio em rede social.*20\.000.*R\$ 1\.099,90.*Busca \(Google e outros\)/);
  assert.match(await texto(caminhos), /2 compras do Analytics ficaram sem valor/);
  await caminhos.getByText("Ver por site ou rede").click();
  await caminhos.getByText("<img src=x").waitFor();
  assert.equal(await caminhos.getByText("constructor", { exact: true }).count(), 1);
  assert.match(await texto(cartao("Páginas mais vistas")), /Página inicial/);
  assert.match(await texto(cartao("Estados")), /São Paulo.*Distrito Federal.*Lisbon/);
  assert.match(await texto(cartao("Aparelho")), /Celular 30\.000 · 80 compras/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
  if (process.env.FOTO) await p.screenshot({ path: `${process.env.FOTO}/analytics-${largura}.png`, fullPage: true });
});

test("voltar à tela usa a resposta já lida", async (t) => {
  const { p, cartao, pedidas } = await abrir(t, VISITAS);
  await cartao("Da visita à compra").waitFor();
  await p.evaluate(() => { location.hash = "#ajustes"; });
  await p.getByRole("heading", { level: 1, name: "Ajustes" }).waitFor();
  await p.evaluate(() => { location.hash = "#analytics?de=2026-12-01&ate=2026-12-20"; });
  await cartao("Da visita à compra").waitFor();
  assert.equal(pedidas.length, 1);
});

test("se o Analytics falha, a tela diz isso", async (t) => {
  const { cartao } = await abrir(t, { estado: "falhou", erro: "analytics 403" });
  await cartao("Visitas do site").getByText("não respondeu agora").waitFor();
});

test("período sem visita não vira erro", async (t) => {
  const { cartao } = await abrir(t, { estado: "ok", geral: { visitas: 0 } });
  await cartao("Visitas do site").getByText("não tem visita neste período").waitFor();
});

test("sem a chave, a tela diz o que falta; Vendas só aponta para o Analytics", async (t) => {
  const { cartao } = await abrir(t, null);
  await cartao("Ainda sem dado").getByText("Precisa ligar o Google Analytics").waitFor();
  const vendas = await abrir(t, VISITAS, { tela: "vendas" });
  assert.match(await vendas.cartao("Visitas do site").getByRole("link").getAttribute("href"), /^#analytics\?de=2026-12-01&ate=2026-12-20$/);
  assert.deepEqual(vendas.pedidas, []);
});
