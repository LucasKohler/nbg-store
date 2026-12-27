// Visitas do Google Analytics na tela Vendas, no Chrome instalado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

const VISITAS = {
  estado: "ok", visitas: 32882, visitasAntes: 30000, etapas: { sacola: 995, pagamento: 204, compra: 111 },
  canais: [{ nome: "Paid Social", visitas: 20000, compras: 11, valor: 109990 }, { nome: "Organic Search", visitas: 12882, compras: 100, valor: 789366 }],
  origens: [{ nome: "ig", visitas: 20000, compras: 11, valor: 109990 }, { nome: "<img src=x onerror=alert(1)>", visitas: 3, compras: 0, valor: 0 }, { nome: "constructor", visitas: 2, compras: 0, valor: 0 }],
  dias: [{ dia: "2026-12-01", visitas: 12882 }, { dia: "2026-12-02", visitas: 20000 }],
};

async function abrir(t: any, resposta: object | null, { largura = 360, canal = "" } = {}) {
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
  await p.goto(`${previa.endereco}/#vendas?de=2026-12-01&ate=2026-12-20${canal}`);
  await p.locator("main h1").first().waitFor();
  return { p, pedidas, cartao: (nome: string) => p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) }) };
}
const texto = async (l: any) => (await l.innerText()).replace(/\s+/g, " ");

for (const largura of [360, 1280]) test(`Vendas mostra visitas, etapas e origem em ${largura} pixels`, async (t) => {
  const { p, cartao } = await abrir(t, VISITAS, { largura });
  await cartao("Da visita à compra").waitFor();
  assert.match(await texto(cartao("Visitas do site")), /32\.882 \+10%/);
  assert.match(await texto(cartao("Da visita à compra")), /Visitaram o site 32\.882 · 100,0% Puseram na sacola 995 · 3,0% Foram para o pagamento 204 · 0,6% Compraram 111 · 0,3%/);
  const caminhos = cartao("De onde vêm as visitas");
  assert.match(await texto(caminhos), /Anúncio em rede social.*20\.000.*R\$ 1\.099,90.*Busca \(Google e outros\)/);
  await caminhos.getByText("Ver por site ou rede").click();
  await caminhos.getByText("<img src=x").waitFor();
  assert.equal(await caminhos.getByText("constructor", { exact: true }).count(), 1);
  assert.match(await texto(cartao("Da visita à compra")), /conta como outra visita/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});

test("se o Analytics falha, o resto da tela continua", async (t) => {
  const { cartao } = await abrir(t, { estado: "falhou", erro: "analytics 403" });
  await cartao("Visitas do site").getByText("não respondeu agora").waitFor();
  assert.match(await texto(cartao("Vendas por dia")), /R\$/);
});

test("sem a chave, a tela diz o que falta; em outro canal, nem pergunta", async (t) => {
  const { cartao } = await abrir(t, null);
  await cartao("Ainda sem dado").getByText("Precisa ligar o Google Analytics").waitFor();
  const outro = await abrir(t, VISITAS, { canal: "&canal=shopee" });
  assert.match(await texto(outro.cartao("Visitas do site")), /só existem para o site/);
  assert.deepEqual(outro.pedidas, []);
});
