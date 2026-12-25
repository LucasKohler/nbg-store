import assert from "node:assert/strict";
import { test } from "node:test";
import { instagram } from "../src/fontes/instagram.ts";
import { youtube } from "../src/fontes/youtube.ts";
import type { Leitura } from "../src/medidas.ts";
import { gravarLeituras } from "../src/medidas.ts";
import type { Chamada, Teste } from "./apoio.ts";
import { EMAIL, ateOFim, preparar } from "./apoio.ts";

const DIA = 24 * 60;
const leitura = (views: number | null, mudar: Partial<Leitura> = {}): Leitura => ({
  id: "youtube:a", rede: "youtube", publicadoEm: "2026-12-01T12:00:00Z", titulo: "Vídeo", link: "https://youtu.be/a", metricas: { views }, ...mudar,
});
const ver = async (t: Teste, consulta = "") => (await t.pedir(`/api/conteudo${consulta}`)).dados;

function canal(t: Teste, videos: { id: string; publicado: string; estatisticas?: any }[]) {
  t.rede = ({ url }: Chamada) => {
    if (url.pathname.endsWith("/channels")) return { corpo: { items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] } };
    if (url.pathname.endsWith("/playlistItems")) {
      const segunda = url.searchParams.get("pageToken") === "p2";
      const pagina = videos.length > 50 ? (segunda ? videos.slice(50) : videos.slice(0, 50)) : videos;
      return { corpo: { items: pagina.map((v) => ({ contentDetails: { videoId: v.id, videoPublishedAt: v.publicado } })), ...(videos.length > 50 && !segunda && { nextPageToken: "p2" }) } };
    }
    const ids = url.searchParams.get("id")!.split(",");
    return { corpo: { items: videos.filter((v) => ids.includes(v.id)).map((v) => ({ id: v.id, snippet: { title: `Vídeo ${v.id}`, publishedAt: v.publicado }, statistics: v.estatisticas ?? { viewCount: "10", likeCount: "0" } })) } };
  };
}

test("duas leituras no dia deixam um registro só, com os números novos", async () => {
  const t = preparar();
  await gravarLeituras(t.ctx, [leitura(1000)]);
  await gravarLeituras(t.ctx, [leitura(1100)]);
  assert.deepEqual(t.banco.todos("select dia, views from medidas"), [{ dia: "2026-12-20", views: 1100 }]);
});

test("ganho entre dias, primeiro registro e correção para menos", async () => {
  const t = preparar();
  await gravarLeituras(t.ctx, [leitura(1000)]);
  assert.deepEqual((await ver(t)).posts[0].metricas.views, { total: 1000, ganho: null });
  t.avancar(DIA);
  await gravarLeituras(t.ctx, [leitura(1300), leitura(50, { id: "youtube:b" })]);
  const { posts, serie } = await ver(t);
  assert.deepEqual(posts.map((p: any) => p.metricas.views), [{ total: 1300, ganho: 300 }, { total: 50, ganho: null }]);
  assert.deepEqual(serie, [{ rede: "youtube", dia: "2026-12-21", views: 300 }]);
  t.avancar(DIA);
  await gravarLeituras(t.ctx, [leitura(1250)]);
  assert.equal((await ver(t, "?de=2026-12-22&ate=2026-12-22&posts=todos")).posts[0].metricas.views.ganho, -50);
  // Fora do período, o total aparece sem ganho inventado
  t.avancar(5 * DIA);
  assert.deepEqual((await ver(t, "?de=2026-12-25&ate=2026-12-27&posts=todos")).posts[0].metricas.views, { total: 1250, ganho: null });
});

test("um dia sem o número não apaga o ganho do gráfico", async () => {
  const t = preparar();
  for (const views of [1000, null, 1300]) { await gravarLeituras(t.ctx, [leitura(views)]); t.avancar(DIA); }
  const { posts, serie } = await ver(t);
  assert.equal(posts[0].metricas.views.ganho, 300);
  assert.deepEqual(serie, [{ rede: "youtube", dia: "2026-12-22", views: 300 }]);
});

test("curtida oculta é sem dado; zero informado é zero", async () => {
  const t = preparar();
  canal(t, [{ id: "a", publicado: "2026-12-01T00:00:00Z", estatisticas: { viewCount: "10" } }, { id: "b", publicado: "2026-12-01T00:00:00Z", estatisticas: { viewCount: "9", likeCount: "0" } }]);
  await ateOFim(t, youtube);
  assert.deepEqual((await ver(t, "?posts=todos")).posts.map((p: any) => p.metricas.curtidas.total), [null, 0]);
});

test("YouTube: post recente todo dia, antigo uma vez por semana", async () => {
  const t = preparar();
  canal(t, [{ id: "novo", publicado: "2026-12-01T00:00:00Z" }, { id: "velho", publicado: "2026-09-11T00:00:00Z" }]);
  const lidosNoDia: string[] = [];
  for (let dia = 0; dia < 8; dia++) {
    const antes = t.chamadas.length;
    await ateOFim(t, youtube);
    lidosNoDia.push(t.chamadas.slice(antes).filter((c) => c.url.pathname.endsWith("/videos")).map((c) => c.url.searchParams.get("id")).join());
    t.avancar(23 * 60 + 15);
  }
  assert.equal(lidosNoDia[0], "novo,velho");
  assert.deepEqual(lidosNoDia.slice(1, 6), Array(5).fill("novo"));
  assert.ok(lidosNoDia.slice(6).some((ids) => ids.includes("velho")));
  assert.ok(t.fora().every((c) => c.cabecalhos.get("x-goog-api-key") === "segredo-youtube" && !c.url.href.includes("segredo")));
});

test("YouTube: canal com mais de 50 vídeos é lido em páginas", async () => {
  const t = preparar();
  canal(t, Array.from({ length: 60 }, (_, i) => ({ id: `v${i}`, publicado: "2026-12-01T00:00:00Z" })));
  await ateOFim(t, youtube);
  assert.equal(t.banco.um("select count(*) as n from medidas").n, 60);
});

const INSIGHTS: Record<string, number> = { views: 500, reach: 400, saved: 3, shares: 2, ig_reels_avg_watch_time: 7000, total_views: 9000, total_viewers: 6000, total_likes: 80, total_comments: 0 };
function perfil(t: Teste, posts: any[], recusa: (metricas: string[], c: Chamada) => any = () => null, contas: any[] = [{ id: "77" }], valores = INSIGHTS) {
  t.rede = (c) => {
    if (c.url.pathname.endsWith("/me/assigned_instagram_accounts")) return { corpo: { data: contas } };
    if (c.url.pathname.endsWith("/77/media")) return { corpo: { data: posts, paging: { cursors: { after: "x" } } } };
    const metricas = c.url.searchParams.get("metric")!.split(",");
    return recusa(metricas, c) ?? { corpo: { data: metricas.map((name) => ({ name, values: [{ value: valores[name] }] })) } };
  };
}
const postIg = (id: string, mudar = {}) => ({ id, caption: "Peça nova\n#nbg", media_type: "VIDEO", permalink: `https://www.instagram.com/p/${id}/`, timestamp: "2026-12-10T12:00:00+0000", like_count: 5, comments_count: 1, ...mudar });

test("Instagram: grava as métricas; uma recusada não derruba as outras", async () => {
  const t = preparar();
  perfil(t, [postIg("1"), postIg("2", { like_count: undefined })], (metricas, c) =>
    c.url.pathname.includes("/2/") && metricas.includes("shares") ? { status: 400, corpo: { error: { code: 100, message: "metric" } } } : null);
  await ateOFim(t, instagram);
  const medidas = t.banco.todos("select post_id, views, curtidas, compartilhamentos, salvos, alcance, tempo_medio from medidas order by post_id");
  assert.deepEqual(medidas, [
    { post_id: "instagram:1", views: 500, curtidas: 5, compartilhamentos: 2, salvos: 3, alcance: 400, tempo_medio: 7000 },
    { post_id: "instagram:2", views: 500, curtidas: null, compartilhamentos: null, salvos: 3, alcance: 400, tempo_medio: 7000 },
  ]);
  assert.equal(t.banco.um("select titulo from posts where id = 'instagram:1'").titulo, "Peça nova");
});

test("Instagram: os números com anúncio ficam ao lado dos sem anúncio, sem mudar views, ganho nem gráfico", async () => {
  const t = preparar();
  perfil(t, [postIg("1")]);
  await ateOFim(t, instagram);
  t.avancar(DIA);
  perfil(t, [postIg("1")], undefined, undefined, { ...INSIGHTS, views: 550, total_views: 12000 });
  await ateOFim(t, instagram);
  const { posts, serie } = await ver(t);
  const { metricas } = posts[0];
  assert.deepEqual([metricas.views, metricas.views_com_anuncio], [{ total: 550, ganho: 50 }, { total: 12000, ganho: 3000 }]);
  assert.deepEqual([metricas.alcance_com_anuncio.total, metricas.curtidas.total, metricas.curtidas_com_anuncio.total, metricas.comentarios_com_anuncio.total], [6000, 5, 80, 0]);
  assert.deepEqual(serie, [{ rede: "instagram", dia: "2026-12-21", views: 50 }]);
  const { dados } = await t.pedir("/api/conteudo/post?id=instagram:1");
  assert.deepEqual(dados.leituras.map((l: any) => [l.views, l.views_com_anuncio]), [[500, 9000], [550, 12000]]);
});

test("Instagram: recusar os números com anúncio não derruba os outros, e recusar um não derruba os demais", async () => {
  const t = preparar();
  perfil(t, [postIg("1"), postIg("2")], (metricas, c) =>
    metricas.some((m) => m.startsWith("total_") && (c.url.pathname.includes("/1/") || m === "total_viewers")) ? { status: 400, corpo: { error: { code: 100 } } } : null);
  await ateOFim(t, instagram);
  assert.deepEqual(t.banco.todos("select views, alcance, views_com_anuncio, alcance_com_anuncio, curtidas_com_anuncio, comentarios_com_anuncio from medidas order by post_id"), [
    { views: 500, alcance: 400, views_com_anuncio: null, alcance_com_anuncio: null, curtidas_com_anuncio: null, comentarios_com_anuncio: null },
    { views: 500, alcance: 400, views_com_anuncio: 9000, alcance_com_anuncio: null, curtidas_com_anuncio: 80, comentarios_com_anuncio: 0 },
  ]);
});

test("Instagram: erro nos números com anúncio aparece, mas os outros entram; só some quando dá certo", async () => {
  const t = preparar();
  perfil(t, [postIg("1"), postIg("2")], (metricas) => (metricas[0].startsWith("total_") ? { status: 403, corpo: { error: { code: 10 } } } : null));
  await assert.rejects(instagram.executar(t.ctx, null), /instagram 403\/10/);
  assert.deepEqual(t.banco.todos("select views, views_com_anuncio from medidas"), Array(2).fill({ views: 500, views_com_anuncio: null }));
  // Já recusado uma vez, não insiste em cada post
  assert.equal(t.fora().filter((c) => c.url.searchParams.get("metric")?.startsWith("total_")).length, 1);
  // O ciclo seguinte não pode terminar bem enquanto a recusa durar: isso apagaria o erro da tela
  await assert.rejects(instagram.executar(t.ctx, null), /instagram 403\/10/);
  perfil(t, [postIg("1"), postIg("2")]);
  assert.ok((await instagram.executar(t.ctx, null)).terminou);
  assert.deepEqual(t.banco.todos("select views, views_com_anuncio from medidas"), Array(2).fill({ views: 500, views_com_anuncio: 9000 }));
  const antes = t.fora().length;
  await instagram.executar(t.ctx, null);
  assert.equal(t.fora().length - antes, 2);
});

test("Instagram: token vencido ou limite param a leitura, mas o que já foi lido fica", async () => {
  const t = preparar();
  perfil(t, [postIg("1"), postIg("2")], (_m, c) => (c.url.pathname.includes("/2/") ? { status: 400, corpo: { error: { code: 190 } } } : null));
  await assert.rejects(instagram.executar(t.ctx, null), /instagram 400\/190/);
  assert.equal(t.banco.um("select count(*) as n from medidas").n, 1);
});

test("Instagram: nunca passa de 50 chamadas por ciclo e termina todos os posts", async () => {
  const t = preparar();
  perfil(t, Array.from({ length: 25 }, (_, i) => postIg(String(i))), (metricas) => (metricas.length > 1 ? { status: 400, corpo: { error: { code: 100 } } } : null));
  let cursor = null;
  let terminou = false;
  for (let ciclo = 0; !terminou && ciclo < 10; ciclo++) {
    const antes = t.chamadas.length;
    ({ cursor, terminou } = await instagram.executar(t.ctx, cursor));
    assert.ok(t.chamadas.length - antes <= 50);
  }
  assert.ok(terminou);
  assert.equal(t.banco.um("select count(*) as n from medidas").n, 25);
});

test("Instagram: lê a conta que o token alcança, só no endereço da Meta, sem gravar o token", async () => {
  const t = preparar();
  perfil(t, [postIg("1")]);
  await ateOFim(t, instagram);
  assert.ok(t.fora().every((c) => c.url.origin === "https://graph.facebook.com" && c.url.searchParams.get("access_token") === "segredo-instagram"));
  assert.deepEqual(t.fora().map((c) => c.url.pathname), ["/v27.0/me/assigned_instagram_accounts", "/v27.0/77/media", "/v27.0/1/insights", "/v27.0/1/insights"]);
  assert.doesNotMatch(t.banco.despejo(), /segredo-/);
});

test("Instagram: sem conta, ou com mais de uma, para e diz o motivo sem gravar nada", async () => {
  for (const [contas, motivo] of [[[], /instagram sem conta/], [[{ id: "77" }, { id: "88" }], /instagram mais de uma conta/]] as const) {
    const t = preparar();
    perfil(t, [postIg("1")], undefined, [...contas]);
    await assert.rejects(instagram.executar(t.ctx, null), motivo);
    assert.equal(t.fora().length, 1);
    assert.equal(t.banco.um("select count(*) as n from posts").n, 0);
  }
});

test("Instagram: token recusado ao procurar a conta aparece com o código da Meta", async () => {
  const t = preparar();
  t.rede = () => ({ status: 400, corpo: { error: { code: 190 } } });
  await assert.rejects(instagram.executar(t.ctx, null), /instagram 400\/190/);
});

const video = "https://www.tiktok.com/@nbgstore.br/video/7450000000000000001";

test("TikTok: números digitados em outra semana somam ao histórico do mesmo post", async () => {
  const t = preparar();
  const corpo = { link: `${video}?is_from_webapp=1`, titulo: "Prensa", views: 100, curtidas: 0 };
  assert.equal((await t.pedir("/api/conteudo/tiktok", { corpo })).status, 201);
  t.avancar(7 * DIA);
  assert.equal((await t.pedir("/api/conteudo/tiktok", { corpo: { link: video, views: 250 } })).status, 201);
  const { posts } = await ver(t, "?rede=tiktok&posts=todos");
  assert.equal(posts.length, 1);
  assert.deepEqual([posts[0].titulo, posts[0].link, posts[0].metricas.views], ["Prensa", video, { total: 250, ganho: 150 }]);
  // O segundo envio veio sem as curtidas: vale o último número informado
  assert.deepEqual(posts[0].metricas.curtidas, { total: 0, ganho: null });
  assert.equal(t.banco.um("select digitado_por from medidas").digitado_por, EMAIL);
});

test("TikTok: link ou número inválido não grava e diz o campo", async () => {
  const t = preparar();
  const links = ["", "texto", "https://vm.tiktok.com/ZM123/", "https://tiktok.com.golpe.com/@a/video/7450000000000000001", "https://www.tiktok.com/@nbgstore.br", "javascript:alert(1)"];
  for (const link of links) {
    const r = await t.pedir("/api/conteudo/tiktok", { corpo: { link, views: 1 } });
    assert.deepEqual([r.status, r.dados.campo], [400, "link"]);
    assert.ok(r.dados.mensagem);
  }
  for (const views of [undefined, -1, "10", 1.5]) {
    const r = await t.pedir("/api/conteudo/tiktok", { corpo: { link: video, views } });
    assert.deepEqual([r.status, r.dados.campo], [400, "views"]);
  }
  assert.equal(t.banco.um("select count(*) as n from posts").n, 0);
});

test("dia sem número antes do período não esconde o ganho", async () => {
  const t = preparar();
  for (const views of [1000, null, 1300]) { await gravarLeituras(t.ctx, [leitura(views)]); t.avancar(DIA); }
  const { posts, serie } = (await t.pedir("/api/conteudo?de=2026-12-22&ate=2026-12-22&posts=todos")).dados;
  assert.deepEqual([posts[0].metricas.views.ganho, serie[0].views], [300, 300]);
});

test("o post aberto traz as leituras e a média dos outros da mesma rede", async () => {
  const t = preparar();
  await gravarLeituras(t.ctx, [leitura(100), leitura(400, { id: "youtube:b" }), leitura(200, { id: "youtube:c" })]);
  t.avancar(DIA);
  await gravarLeituras(t.ctx, [leitura(250)]);
  const { dados } = await t.pedir("/api/conteudo/post?id=youtube:a");
  assert.deepEqual(dados.leituras.map((l: any) => [l.dia, l.views, l.digitado]), [["2026-12-20", 100, 0], ["2026-12-21", 250, 0]]);
  assert.deepEqual(dados.media, { views: 300, posts: 2 });
  assert.equal((await t.pedir("/api/conteudo/post?id=youtube:z")).status, 404);
});

test("a lista traz só os posts publicados no período, com o total de hoje; todos, só quando pedido", async () => {
  const t = preparar();
  // Lidos em 20/12: o de novembro aparece em novembro mesmo sem leitura naquele mês
  await gravarLeituras(t.ctx, [
    leitura(10, { id: "youtube:nov", publicadoEm: "2026-11-15T12:00:00Z" }), leitura(20, { id: "youtube:antigo", publicadoEm: "2020-10-31T12:00:00Z" }),
    leitura(30, { id: "youtube:dez" }), leitura(40, { id: "tiktok:1", rede: "tiktok", publicadoEm: null }),
  ]);
  const ids = async (consulta: string) => (await ver(t, consulta)).posts.map((p: any) => p.id);
  assert.deepEqual(await ids("?de=2026-11-01&ate=2026-11-30"), ["youtube:nov"]);
  assert.deepEqual(await ids("?de=2026-01-01&ate=2026-12-20"), ["youtube:dez", "youtube:nov"]);
  assert.deepEqual(await ids("?de=2026-11-01&ate=2026-11-30&posts=todos"), ["tiktok:1", "youtube:dez", "youtube:antigo", "youtube:nov"]);
  const novembro = await ver(t, "?de=2026-11-01&ate=2026-11-30");
  assert.deepEqual([novembro.posts[0].metricas.views, novembro.semData], [{ total: 10, ganho: null }, 1]);
  assert.equal((await ver(t, "?rede=youtube")).semData, 0);
  assert.equal((await ver(t, "?posts=todos")).semData, 0);
});

test("o dia da publicação é o de São Paulo, em qualquer formato de horário", async () => {
  const t = preparar();
  // Meia-noite de 1º de dezembro aqui, e um segundo antes dela
  const horarios = { a: "2026-12-01T03:00:00+0000", b: "2026-12-01T03:00:00Z", c: "2026-12-01T03:00:00.000Z", d: "2026-12-01T02:59:59+0000", e: "2026-12-01T02:59:59.000Z" };
  await gravarLeituras(t.ctx, Object.entries(horarios).map(([id, publicadoEm]) => leitura(1, { id: `youtube:${id}`, publicadoEm })));
  const ids = async (consulta: string) => (await ver(t, consulta)).posts.map((p: any) => p.id.slice(-1)).sort().join("");
  assert.equal(await ids("?de=2026-12-01&ate=2026-12-01"), "abc");
  assert.equal(await ids("?de=2026-11-30&ate=2026-11-30"), "de");
});

test("os totais de cada rede contam todos os posts, e não só os 100 da lista", async () => {
  const t = preparar();
  const post = (i: number, metricas: any) => leitura(null, { id: `instagram:${i}`, rede: "instagram", metricas });
  await gravarLeituras(t.ctx, [
    ...Array.from({ length: 118 }, (_, i) => post(i, { views: 10, curtidas: 1, salvos: null })),
    // Sem interação informada, sem views ou com zero views: contam como post, e não mexem no engajamento
    post(200, { views: 1000 }), post(201, { views: null, curtidas: 50 }), post(202, { views: 0, curtidas: 50 }),
    leitura(5, { publicadoEm: "2020-01-01T12:00:00Z" }),
  ]);
  const { posts, redes } = await ver(t);
  assert.equal(posts.length, 100);
  assert.deepEqual(redes.find((r: any) => r.rede === "instagram"), { rede: "instagram", desde: "2026-12-20", posts: 121, views: 2180, engajamento: 0.1, ganho: null });
  // A rede lida, mas sem post no período, aparece com zero
  assert.deepEqual(redes.find((r: any) => r.rede === "youtube"), { rede: "youtube", desde: "2026-12-20", posts: 0, views: 0, engajamento: null, ganho: null });
  assert.equal(redes.length, 2);
});

test("o crescimento da rede soma também os posts de antes do período", async () => {
  const t = preparar();
  const antigo = { id: "youtube:b", publicadoEm: "2020-01-01T12:00:00Z" };
  await gravarLeituras(t.ctx, [leitura(100), leitura(500, antigo)]);
  t.avancar(DIA);
  await gravarLeituras(t.ctx, [leitura(130), leitura(570, antigo)]);
  const { posts, redes } = await ver(t);
  assert.deepEqual([posts.length, redes[0].posts, redes[0].views, redes[0].ganho], [1, 1, 130, 100]);
  // A última leitura vale para o total, mesmo com o período terminando antes dela
  const ontem = await ver(t, "?de=2026-12-01&ate=2026-12-20");
  assert.deepEqual([ontem.posts[0].metricas.views, ontem.redes[0].ganho], [{ total: 130, ganho: null }, null]);
});

test("leitura sem um dos números não apaga o total, o ganho nem a soma da rede", async () => {
  const t = preparar();
  // 1.000 em 20/12, 1.300 em 21/12 e, em 22/12, só as curtidas
  for (const metricas of [{ views: 1000 }, { views: 1300, curtidas: 13 }, { views: null, curtidas: 26 }]) {
    await gravarLeituras(t.ctx, [leitura(null, { metricas })]);
    t.avancar(DIA);
  }
  const { posts, redes, serie } = await ver(t, "?de=2026-12-21&ate=2026-12-22&posts=todos");
  assert.deepEqual([posts[0].metricas.views, posts[0].metricas.curtidas], [{ total: 1300, ganho: 300 }, { total: 26, ganho: 13 }]);
  assert.deepEqual([redes[0].views, redes[0].engajamento, redes[0].ganho, serie.length], [1300, 0.02, 300, 1]);
});

test("rede lida sem nenhuma view informada continua nos cartões, com as views sem dado", async () => {
  const t = preparar();
  await gravarLeituras(t.ctx, [leitura(null, { id: "instagram:1", rede: "instagram", metricas: { curtidas: 5 } })]);
  const { posts, redes } = await ver(t);
  assert.equal(posts.length, 1);
  assert.deepEqual(redes, [{ rede: "instagram", desde: null, posts: 1, views: null, engajamento: null, ganho: null }]);
});
