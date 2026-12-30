// Carrinhos, contas das redes e melhor horário. Tudo inventado, com a rede falsa.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";
import { executarCiclo } from "../src/fila.ts";
import { carrinhos } from "../src/fontes/carrinhos.ts";
import { contaInstagram, contaYoutube } from "../src/fontes/contas.ts";
import { instagram } from "../src/fontes/instagram.ts";
import { youtube } from "../src/fontes/youtube.ts";
import { gravarContas } from "../src/medidas.ts";
import type { Chamada, Teste } from "./apoio.ts";
import { ateOFim, preparar } from "./apoio.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

const DEZEMBRO = "de=2026-12-01&ate=2026-12-20";
const carrinho = (id: number, mudar = {}) => ({
  id, created_at: "2026-12-10T12:00:00+0000", completed_at: null, total: "89.90",
  products: [{ id: 1, product_id: 11, name: "Camiseta Goku (P)", price: "89.90", quantity: "1", image: { src: "https://exemplo/foto.png" } }], ...mudar,
});
const ver = async (t: Teste, rota: string, consulta = DEZEMBRO) => (await t.pedir(`/api/${rota}?${consulta}`)).dados;

test("nome, e-mail, telefone, endereço e link do carrinho não são pedidos nem guardados", async (t0) => {
  const t = preparar();
  const log: string[] = [];
  for (const nome of ["log", "error", "warn"] as const) t0.mock.method(console, nome, (...a: unknown[]) => log.push(a.join(" ")));
  const pessoal = { contact_name: "Maria Silva", contact_email: "maria@exemplo.com", contact_phone: "41999998888", shipping_address: "Rua das Flores", abandoned_checkout_url: "https://loja/checkout/v3/segredo-do-link" };
  t.rede = () => ({ corpo: [carrinho(1, pessoal)] });
  await ateOFim(t, carrinhos);
  const achavel = /Maria|maria@|99998888|Flores|segredo-do-link/;
  assert.equal(t.banco.um("select count(*) n from carrinhos").n, 1);
  t.rede = () => ({ corpo: [carrinho(2, { ...pessoal, total: "quebrado" })] });
  await executarCiclo(t.ctx, [carrinhos]);
  assert.match(log.join(), /nuvemshop formato/);
  for (const onde of [t.banco.despejo(), log.join("\n"), JSON.stringify(await ver(t, "carrinhos"))]) assert.doesNotMatch(onde, achavel);
  assert.equal(t.fora()[0].url.searchParams.get("fields"), "id,created_at,completed_at,total,products");
});

test("carrinho que virou compra sai dos abandonados, pela data ou pelo pedido, mesmo sem pagamento", async () => {
  const t = preparar();
  t.rede = () => ({ corpo: [carrinho(1), carrinho(2), carrinho(3, { total: "50.00" }), carrinho(4, { completed_at: { date: "2026-12-11 10:00:00.000000" } })] });
  await ateOFim(t, carrinhos);
  let r = await ver(t, "carrinhos");
  assert.deepEqual([r.abandonados, r.recuperados], [{ carrinhos: 3, valor: 22980 }, { carrinhos: 1, valor: 8990 }]);
  assert.deepEqual(r.pecas, [{ id: "11", nome: "Camiseta Goku (P)", carrinhos: 3, unidades: 3 }]);
  t.rede = () => ({ corpo: [carrinho(1, { completed_at: "2026-12-12T12:00:00+0000" })] });
  await ateOFim(t, carrinhos);
  t.banco.db.exec("insert into pedidos (id, canal, numero, situacao, criado_em, receita, atualizado_em) values ('2', 'site', '2', 'pendente', '2026-12-10', 1, '2026-12-10')");
  r = await ver(t, "carrinhos");
  assert.deepEqual(r.abandonados, { carrinhos: 1, valor: 5000 });
  assert.equal((await ver(t, "carrinhos", "de=2026-11-01&ate=2026-11-30")).abandonados.carrinhos, 0);
});

test("os carrinhos são lidos em páginas, só os 30 dias que a loja guarda", async () => {
  const t = preparar();
  t.rede = ({ url }) => ({ corpo: url.searchParams.get("page") === "1" ? Array.from({ length: 100 }, (_, i) => carrinho(i + 1)) : [carrinho(101)] });
  assert.equal(await ateOFim(t, carrinhos), null);
  assert.equal(t.banco.um("select count(*) n from carrinhos").n, 101);
  assert.deepEqual(t.fora().map((c) => c.url.searchParams.get("created_at_min")), Array(2).fill("2026-11-20T15:00:00.000Z"));
});

/** A conta do Instagram. `recusadas` são as métricas que a rede não aceita. */
const redeDaConta = (recusadas: string[] = []) => ({ url }: Chamada) => {
  if (url.pathname.endsWith("/me/assigned_instagram_accounts")) return { corpo: { data: [{ id: "77" }] } };
  if (url.pathname.endsWith("/77")) return { corpo: { followers_count: 1200, media_count: 548 } };
  if (url.pathname.endsWith("/77/media")) return { corpo: { data: [{ id: "1", media_type: "VIDEO", media_product_type: "REELS", permalink: "https://www.instagram.com/p/1/", timestamp: "2026-12-01T12:00:00+0000" }] } };
  if (url.pathname.endsWith("/1/insights")) return { corpo: { data: [{ name: "views", values: [{ value: 500 }] }] } };
  const metricas = url.searchParams.get("metric")!.split(",");
  if (metricas.some((m) => recusadas.includes(m))) return { status: 400, corpo: { error: { code: 100 } } };
  const recorte = url.searchParams.get("breakdown");
  const partes: Record<string, [string, number][]> = { follow_type: [["FOLLOWER", 5], ["NON_FOLLOWER", 2]], age: [["18-24", 600]], gender: [["M", 700], ["F", 300]], city: [["Curitiba", 90]], country: [["BR", 1100]] };
  return { corpo: { data: metricas.map((name) => ({ name, total_value: recorte ? { breakdowns: [{ results: partes[recorte].map(([nome, value]) => ({ dimension_values: [nome], value })) }] } : { value: 10 } })) } };
};

test("a conta do Instagram lê 28 dias na primeira vez, e depois só os dias novos", async () => {
  const t = preparar();
  t.rede = redeDaConta();
  const cursor = await ateOFim(t, contaInstagram);
  assert.equal(cursor, "2026-12-19");
  const dias = t.banco.todos("select dia, valor from medidas_conta where metrica = 'alcance' order by dia");
  assert.deepEqual([dias.length, dias[0].dia, dias.at(-1).dia], [27, "2026-11-22", "2026-12-18"]);
  const { contas } = await ver(t, "redes");
  assert.deepEqual([contas[0].seguidores, contas[0].ganho, contas[0].somas.alcance, contas[0].somas.seguiram.valor, contas[0].somas.deixaram.valor], [1200, null, { valor: 180, dias: 18 }, 90, 36]);
  assert.deepEqual([contas[0].publico.genero, contas[0].publico.pais], [{ em: "2026-12-20", partes: [{ nome: "M", valor: 700 }, { nome: "F", valor: 300 }] }, { em: "2026-12-20", partes: [{ nome: "BR", valor: 1100 }] }]);
  t.avancar(24 * 60);
  t.chamadas.length = 0;
  assert.equal(await ateOFim(t, contaInstagram, cursor), "2026-12-20");
  assert.equal(t.fora().filter((c) => c.url.searchParams.get("metric") === "follows_and_unfollows").length, 1);
  assert.ok(t.fora().every((c) => c.metodo === "GET"));
});

test("a divisão do público lida de novo no mesmo dia troca a anterior, sem mexer nos totais", async () => {
  const t = preparar();
  const [dia, metrica] = ["2026-12-20", "cidade"];
  await gravarContas(t.ctx, "instagram", [{ dia, metrica: "seguidores", valor: 9 }, { dia, metrica, recorte: "Curitiba", valor: 5 }, { dia, metrica, recorte: "Londrina", valor: 4 }]);
  await gravarContas(t.ctx, "instagram", [{ dia, metrica, recorte: "Curitiba", valor: 6 }]);
  assert.deepEqual(t.banco.todos("select recorte, valor from medidas_conta order by recorte"), [{ recorte: "", valor: 9 }, { recorte: "Curitiba", valor: 6 }]);
});

test("métrica recusada fica sem dado, e as outras e os posts entram normalmente", async () => {
  const t = preparar();
  t.rede = redeDaConta(["profile_links_taps", "follower_demographics"]);
  await ateOFim(t, contaInstagram);
  await ateOFim(t, instagram);
  const [conta] = (await ver(t, "redes")).contas;
  assert.deepEqual([conta.somas.toques_no_perfil, conta.somas.alcance.valor, conta.publico.idade], [null, 180, { em: null, partes: [] }]);
  assert.deepEqual(t.banco.todos("select id, formato from posts"), [{ id: "instagram:1", formato: "reel" }]);
});

test("token vencido para a leitura da conta com o código, sem derrubar os posts", async (t0) => {
  t0.mock.method(console, "error", () => {});
  const t = preparar();
  const boa = redeDaConta();
  t.rede = (c) => (c.url.pathname.endsWith("/77/insights") ? { status: 400, corpo: { error: { code: 190 } } } : boa(c));
  assert.deepEqual([await executarCiclo(t.ctx, [contaInstagram]), await executarCiclo(t.ctx, [instagram])], ["instagram-conta", "instagram"]);
  assert.deepEqual(t.banco.todos("select fonte, ultimo_erro from tarefas order by fonte"), [{ fonte: "instagram", ultimo_erro: null }, { fonte: "instagram-conta", ultimo_erro: "instagram 400/190" }]);
});

test("o YouTube guarda os inscritos de cada dia, e o crescimento compara com antes do período", async () => {
  const t = preparar({}, "2026-11-28T15:00:00.000Z");
  let inscritos = "300";
  t.rede = () => ({ corpo: { items: [{ statistics: { subscriberCount: inscritos, viewCount: "9000", videoCount: "18" } }] } });
  await ateOFim(t, contaYoutube);
  t.avancar(22 * 24 * 60);
  inscritos = "340";
  await ateOFim(t, contaYoutube);
  const conta = (await ver(t, "redes")).contas[1];
  assert.deepEqual([conta.seguidores, conta.ganho, conta.desde], [340, 40, "2026-11-28"]);
  assert.equal((await ver(t, "redes")).contas[2].lida, false);
});

test("a duração do vídeo vira o formato do YouTube", async () => {
  const t = preparar();
  const duracoes: Record<string, string> = { a: "PT59S", b: "PT3M", c: "PT1H2S" };
  const item = (id: string) => ({ contentDetails: { videoId: id, videoPublishedAt: "2026-12-01T12:00:00Z", duration: duracoes[id] }, id, snippet: { publishedAt: "2026-12-01T12:00:00Z" }, statistics: { viewCount: "5" } });
  t.rede = ({ url }) => ({ corpo: { items: url.pathname.endsWith("/channels") ? [{ contentDetails: { relatedPlaylists: { uploads: "U" } } }] : Object.keys(duracoes).map(item) } });
  await ateOFim(t, youtube);
  assert.deepEqual(t.banco.todos("select formato from posts order by id").map((p) => p.formato), ["ate_3min", "ate_3min", "mais_3min"]);
});

function posts(t: Teste, total: number, quando: string, views: number, formato = "reel") {
  for (let i = 0; i < total; i++) {
    const id = `instagram:${quando}-${i}`;
    t.banco.todos("insert into posts (id, rede, publicado_em, link, formato) values (?, 'instagram', ?, 'x', ?) returning id", id, quando, formato);
    t.banco.todos("insert into medidas (post_id, dia, views) values (?, '2026-12-19', ?) returning dia", id, views + i);
  }
}

test("melhor horário usa o fuso da loja, pula post novo e não dá mediana com menos de 20", async () => {
  const t = preparar();
  posts(t, 20, "2026-12-02T01:30:00+0000", 100); // terça, 22h30 em São Paulo
  posts(t, 19, "2026-12-03T13:00:00+0000", 900, "foto"); // quinta, 10h
  posts(t, 5, "2026-12-18T13:00:00+0000", 9000);
  // Antigos que o Instagram devolve com 0 views
  posts(t, 30, "2020-12-03T13:00:00+0000", 0);
  t.banco.db.exec("update medidas set views = 0 where post_id like 'instagram:2020%'");
  // No YouTube, zero é zero mesmo
  t.banco.db.exec("insert into posts (id, rede, publicado_em, link) values ('youtube:z', 'youtube', '2026-12-01T12:00:00Z', 'x'); insert into medidas (post_id, dia, views) values ('youtube:z', '2026-12-19', 0)");
  const [m, y] = (await ver(t, "redes")).melhores;
  assert.equal(y.posts, 1);
  assert.deepEqual([m.posts, m.faixas, m.semana], [39,
    [{ nome: 2, casos: 19, mediana: null }, { nome: 5, casos: 20, mediana: 109.5 }], [{ nome: 2, casos: 20, mediana: 109.5 }, { nome: 4, casos: 19, mediana: null }]]);
  assert.deepEqual(m.formatos, [{ nome: "reel", casos: 20, mediana: 109.5 }, { nome: "foto", casos: 19, mediana: null }]);
});

for (const largura of [360, 1280]) test(`carrinhos, contas e melhor horário aparecem nas telas em ${largura} pixels`, async (t) => {
  const previa = await abrirPrevia(0);
  t.after(() => previa.fechar());
  const { teste } = previa;
  teste.rede = () => ({ corpo: [carrinho(501), carrinho(502, { products: [{ product_id: null, name: "<img src=x onerror=alert(1)>", quantity: 2 }] })] });
  await executarCiclo(teste.ctx, [carrinhos]);
  teste.rede = redeDaConta();
  await ateOFim(teste, contaInstagram);
  posts(teste, 20, "2026-12-02T01:30:00+0000", 100);
  posts(teste, 20, "2026-12-03T13:00:00+0000", 900, "foto");
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  const texto = async (nome: string) => (await p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) }).last().innerText()).replace(/\s+/g, " ");
  const cabe = async () => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
  await p.goto(`${previa.endereco}/#estatisticas?${DEZEMBRO}`);
  await p.getByRole("heading", { name: "Carrinhos abandonados" }).waitFor();
  assert.match(await texto("Carrinhos abandonados"), /2 somando R\$ 179,80 .*<img src=x/);
  await cabe();
  await p.goto(`${previa.endereco}/#estatisticas?de=2026-10-01&ate=2026-10-31`);
  await p.getByText("Nenhum carrinho guardado neste período").waitFor();
  // Uma métrica com menos dias, seguidores que a rede parou de informar e um empate
  teste.banco.db.exec("delete from medidas_conta where metrica = 'cliques_no_site' and dia > '2026-12-02'; update medidas_conta set dia = '2026-12-15' where metrica = 'seguidores'");
  posts(teste, 20, "2026-12-04T13:00:00+0000", 900, "carrossel");
  await p.goto(`${previa.endereco}/#conteudo?${DEZEMBRO}`);
  await p.getByRole("heading", { name: "Suas contas" }).waitFor();
  assert.match(await texto("Conta do Instagram"), /Seguidores 1\.200 Última leitura em 15\/12\/2026.*Alcance 180.*Cliques no site \(só 2 dias\) 20/);
  assert.match(await texto("Conta do TikTok"), /não entrega estes números/);
  assert.match(await texto("Gênero do público"), /Homens 700 · 70,0%/);
  assert.match(await texto("Quando e o que postar"), /8h às 12h \(910 views, 41 posts\).*empate: Quinta, Sexta \(910 views\).*empate: (Foto, Carrossel|Carrossel, Foto)/);
  await cabe();
});
