// Buscas do Google (Search Console), com a rede falsa.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";
import type { Chamada } from "./apoio.ts";
import { preparar } from "./apoio.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]) as CryptoKeyPair;
const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
const CONTA = JSON.stringify({ client_email: "painel@exemplo.test", private_key: `-----BEGIN ${"PRIVATE"} KEY-----\n${der}\n-----END ${"PRIVATE"} KEY-----\n` });
const linha = (nome: string | null, clicks: number, impressions: number, position: number) => ({ ...(nome !== null && { keys: [nome] }), clicks, impressions, ctr: 0, position });
const SITES = [{ siteUrl: "sc-domain:outraloja.test", permissionLevel: "siteOwner" }, { siteUrl: "https://www.nbgstore.com.br/", permissionLevel: "siteFullUser" }, { siteUrl: "sc-domain:nbgstore.com.br", permissionLevel: "siteRestrictedUser" }];
const rede = (sites: object = { siteEntry: SITES }, vazio = false) => ({ url, corpo }: Chamada) => {
  if (url.hostname === "oauth2.googleapis.com") return { corpo: { access_token: "segredo-acesso" } };
  if (url.pathname === "/webmasters/v3/sites") return { corpo: sites };
  if (!url.pathname.endsWith("/searchAnalytics/query")) return { corpo: { rows: [] } };
  const linhas: Record<string, object[]> = { "": [linha(null, 30, 900, 8.24)], date: [linha("2026-12-16", 10, 300, 8), linha("2026-12-17", 20, 600, 8)], query: [linha("<b>camiseta goku</b>", 12, 200, 3.5)], page: [linha("https://loja.test/produtos/camiseta%20goku/", 9, 100, 4), linha("https://loja.test/", 3, 50, 1)] };
  return { corpo: vazio ? {} : { rows: linhas[corpo.dimensions.join()] } };
};
const DEZEMBRO = "/api/buscas?de=2026-12-01&ate=2026-12-31";

test("as buscas trazem total, buscas, páginas e o último dia fechado, só com leitura", async () => {
  const t = preparar({ analyticsConta: CONTA });
  t.rede = rede();
  const { dados } = await t.pedir(DEZEMBRO);
  assert.deepEqual([dados.estado, dados.total, dados.ate], ["ok", { cliques: 30, vezes: 900, posicao: 8.24 }, "2026-12-17"]);
  assert.deepEqual([dados.buscas[0].cliques, dados.paginas.length], [12, 2]);
  const chamadas = t.fora();
  const pedido = JSON.parse(Buffer.from(chamadas[0].corpo.assertion.split(".")[1], "base64url").toString());
  assert.equal(pedido.scope, "https://www.googleapis.com/auth/webmasters.readonly");
  const consultas = chamadas.filter((c) => c.url.pathname.endsWith("/query"));
  assert.ok(consultas.every((c) => c.url.pathname.includes("/sites/sc-domain%3Anbgstore.com.br/") && c.corpo.startDate === "2026-12-01" && c.corpo.endDate === "2026-12-20"));
});

test("sem acesso diz que falta conectar, e falha de verdade aparece com o código", async (t0) => {
  const log = t0.mock.method(console, "error", () => {});
  const estado = async (config: object, naRede: any) => { const t = preparar(config); t.rede = naRede; return (await t.pedir(DEZEMBRO)).dados; };
  const ligado = { analyticsConta: CONTA };
  assert.deepEqual(await estado({ analyticsConta: "" }, rede()), { estado: "sem_acesso" });
  assert.deepEqual(await estado(ligado, rede({})), { estado: "sem_acesso" });
  assert.deepEqual(await estado(ligado, rede({ siteEntry: [SITES[0], { siteUrl: "https://www.nbgstore.com.br/", permissionLevel: "siteUnverifiedUser" }] })), { estado: "sem_acesso" });
  const responder = (status: number, corpo = {}) => (c: Chamada) => (c.url.hostname === "oauth2.googleapis.com" ? { corpo: { access_token: "segredo-acesso" } } : { status, corpo });
  assert.deepEqual(await estado(ligado, responder(403)), { estado: "sem_acesso" });
  assert.deepEqual(await estado(ligado, responder(403, { error: { errors: [{ reason: "quotaExceeded" }] } })), { estado: "falhou", erro: "buscas limite" });
  assert.deepEqual(await estado(ligado, responder(500)), { estado: "falhou", erro: "buscas 500" });
  assert.doesNotMatch(JSON.stringify(log.mock.calls.map((c) => c.arguments)), /segredo|PRIVATE/);
});

test("período sem dado não vira zero", async () => {
  const t = preparar({ analyticsConta: CONTA });
  t.rede = rede(undefined, true);
  assert.deepEqual((await t.pedir(DEZEMBRO)).dados, { estado: "ok", total: null, ate: null, buscas: [], paginas: [] });
});

for (const largura of [360, 1280]) test(`as buscas do Google aparecem na tela Analytics em ${largura} pixels`, async (t) => {
  const previa = await abrirPrevia(0);
  t.after(() => previa.fechar());
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  t.after(() => contexto.close());
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const cartao = p.locator(".cartao", { has: p.getByRole("heading", { name: "Buscas no Google que mostram o site" }) });
  const abrir = async (resposta: object) => {
    await contexto.unroute("**/api/buscas?*");
    await contexto.route("**/api/buscas?*", (r: any) => r.fulfill({ json: resposta }));
    await p.goto(`${previa.endereco}/#geral`);
    await p.goto(`${previa.endereco}/#analytics?de=2026-12-01&ate=2026-12-20`);
    await cartao.waitFor();
    return (await cartao.innerText()).replace(/\s+/g, " ");
  };
  assert.match(await abrir({ estado: "sem_acesso" }), /Falta conectar o Google Search Console/);
  const l = (nome: string, cliques: number, vezes: number, posicao: number) => ({ nome, cliques, vezes, posicao });
  const texto = await abrir({ estado: "ok", total: { cliques: 30, vezes: 900, posicao: 8.24 }, ate: "2026-12-17", buscas: [l("<b>camiseta goku</b>", 12, 200, 3.5)], paginas: [l("https://loja.test/produtos/camiseta%20goku/", 9, 100, 4)] });
  assert.match(texto, /30 cliques, em 900 aparições, na posição média 8,2.*<b>camiseta goku<\/b>.*6,0%.*Dados até 17\/12\/2026/);
  await cartao.getByText("Ver por página").click();
  assert.match(await cartao.innerText(), /\/produtos\/camiseta goku\//);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});
