// O gasto lido da conta de anúncios da Meta. Tudo inventado, com a rede falsa.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";
import { executarCiclo } from "../src/fila.ts";
import { anunciosMeta } from "../src/fontes/anuncios.ts";
import type { Teste } from "./apoio.ts";
import { ateOFim, preparar } from "./apoio.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

const gasto = (dia: string, spend: string, mudar = {}) => ({ campaign_id: "77", campaign_name: "Oversized", spend, account_currency: "BRL", date_start: dia, date_stop: dia, ...mudar });
const guardado = (t: Teste) => t.banco.todos("select dia, campanha, valor from gasto_meta order by dia, campanha").map((l) => `${l.dia} ${l.campanha} ${l.valor}`);
const digitar = (t: Teste, plataforma: string, valor: number, mes = "2026-12") => t.pedir("/api/gastos/anuncios", { corpo: { plataforma, de: `${mes}-01`, ate: `${mes}-20`, valor } });
const ver = async (t: Teste, mes = "2026-12") => (await t.pedir(`/api/gastos?mes=${mes}`)).dados;
const noLucro = async (t: Teste, consulta = "de=2026-12-01&ate=2026-12-20") => (await t.pedir(`/api/resumo?${consulta}`)).dados.atual.gastos;

test("lê o gasto por dia e campanha, em todas as páginas, só da conta certa", async () => {
  const t = preparar();
  t.rede = ({ url }) => ({ corpo: url.searchParams.get("after")
    ? { data: [gasto("2026-12-11", "0.29", { campaign_id: "78" })], paging: { cursors: { after: "fim" } } }
    : { data: [gasto("2026-12-10", "10.05"), gasto("2026-12-11", "7")], paging: { cursors: { after: "p2" }, next: "https://exemplo/segredo" } } });
  assert.equal(await ateOFim(t, anunciosMeta), "2026-12-20");
  assert.deepEqual(guardado(t), ["2026-12-10 77 1005", "2026-12-11 77 700", "2026-12-11 78 29"]);
  const [primeira] = t.fora();
  assert.deepEqual([primeira.metodo, primeira.url.pathname.split("/").slice(2).join("/")], ["GET", "act_9/insights"]);
  assert.deepEqual(JSON.parse(primeira.url.searchParams.get("time_range")!), { since: "2026-09-01", until: "2026-12-20" });
});

test("relê os últimos 28 dias: valor corrigido troca, e campanha que sumiu sai", async () => {
  const t = preparar();
  t.rede = () => ({ corpo: { data: [gasto("2026-10-01", "5.00"), gasto("2026-12-10", "10.00"), gasto("2026-12-10", "3.00", { campaign_id: "78" })] } });
  await ateOFim(t, anunciosMeta);
  t.rede = () => ({ corpo: { data: [gasto("2026-12-10", "9.00")] } });
  await ateOFim(t, anunciosMeta, "2026-12-20");
  assert.deepEqual(guardado(t), ["2026-10-01 77 500", "2026-12-10 77 900"]);
  assert.equal(JSON.parse(t.fora()[1].url.searchParams.get("time_range")!).since, "2026-11-22");
  // Parada por mais de 28 dias: volta até o último dia lido
  await ateOFim(t, anunciosMeta, "2026-10-15");
  assert.equal(JSON.parse(t.fora()[2].url.searchParams.get("time_range")!).since, "2026-10-15");
});

test("resposta errada para a leitura sem apagar o que já estava guardado", async () => {
  const t = preparar();
  t.rede = () => ({ corpo: { data: [gasto("2026-12-10", "10.00")] } });
  await ateOFim(t, anunciosMeta);
  const ruins: [any, string][] = [
    [{ status: 400, corpo: { error: { code: 190, message: "segredo-anuncios" } } }, "400/190"],
    [{ corpo: { data: [gasto("2026-12-10", "10.00", { account_currency: "USD" })] } }, "moeda"],
    [{ corpo: { data: [gasto("2026-12-10", "dez")] } }, "formato"],
    [{ corpo: { data: [gasto("2026-12-10", "1.00", { campaign_id: null })] } }, "formato"],
    [{ corpo: { data: [], paging: { next: "x", cursors: { after: "igual" } } } }, "paginas"],
  ];
  for (const [resposta, codigo] of ruins) {
    t.rede = () => resposta;
    await assert.rejects(anunciosMeta.executar(t.ctx, "2026-12-20"), { message: `meta-anuncios ${codigo}` });
  }
  assert.deepEqual(guardado(t), ["2026-12-10 77 1000"]);
});

test("sem o acesso, nada é pedido e o digitado segue valendo", async () => {
  const t = preparar({ metaAnunciosToken: "" });
  assert.equal(await executarCiclo(t.ctx, [anunciosMeta]), null);
  await digitar(t, "meta", 20000);
  const { meta, anuncios } = await ver(t);
  assert.deepEqual([meta, anuncios[0].conta, t.fora().length], [{ conectada: false, campanhas: [] }, true, 0]);
});

test("no mês com gasto lido, o digitado como Meta não soma; as outras plataformas e os outros meses sim", async () => {
  const t = preparar();
  await t.pedir("/api/gastos/fixos", { corpo: { nome: "Plano", valor: 3100, mes: "2026-11" } });
  for (const [plataforma, valor] of [["meta", 20000], ["outra", 5000]] as const) await digitar(t, plataforma, valor);
  await digitar(t, "meta", 8000, "2026-11");
  t.rede = () => ({ corpo: { data: [gasto("2026-11-05", "0"), gasto("2026-12-10", "10.00", { campaign_name: "Verão" }), gasto("2026-12-11", "7.00"), gasto("2026-12-12", "0", { campaign_name: "Natal" })] } });
  await ateOFim(t, anunciosMeta);
  const soma = async (consulta?: string) => Object.fromEntries((await noLucro(t, consulta)).anuncios.map((a: any) => [a.plataforma, a.valor]));
  assert.deepEqual(await soma(), { outra: 5000, meta: 1700 });
  // O gasto lido fica no dia em que aconteceu
  assert.equal((await soma("de=2026-12-11&ate=2026-12-20")).meta, 700);
  assert.deepEqual(await soma("de=2026-11-01&ate=2026-11-30"), { meta: 8000 });
  const { meta, anuncios } = await ver(t);
  assert.deepEqual(meta, { conectada: true, campanhas: [{ campanha: "77", nome: "Natal", valor: 1700 }] });
  assert.deepEqual(anuncios.map((a: any) => [a.plataforma, a.conta]), [["meta", false], ["outra", true]]);
});

test("a tela Gastos mostra o lido, marca o que não soma e cabe em 360 pixels", async (t0) => {
  const previa = await abrirPrevia(0);
  t0.after(() => previa.fechar());
  previa.teste.banco.db.exec(`delete from anuncios; insert into gasto_meta values ('2026-12-10', '77', 'Oversized <img src=x>', 1700);
    insert into anuncios (plataforma, de, ate, valor, criado_por, criado_em) values ('meta', '2026-12-01', '2026-12-20', 1500, 'teste', '2026-12-20'), ('outra', '2026-12-01', '2026-12-20', 400, 'teste', '2026-12-20')`);
  const contexto = await chrome.newContext({ viewport: { width: 360, height: 740 } });
  t0.after(() => contexto.close());
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  await p.goto(`${previa.endereco}/#gastos?mes=2026-12`);
  const lido = p.getByRole("region", { name: "Lido da Meta" });
  await lido.waitFor({ timeout: 8000 });
  assert.match(await lido.innerText(), /Oversized <img src=x>[\s\S]*17,00/);
  const digitados = await p.getByRole("region", { name: "Anúncios" }).innerText();
  assert.match(digitados, /15,00 \(não soma\)/);
  assert.match(digitados, /2 lançamentos[\s\S]*4,00/);
  assert.match(await p.locator("main").innerText(), /entra sozinho/);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});
