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
  assert.equal((await ver(t, "?de=2026-12-22&ate=2026-12-22")).posts[0].metricas.views.ganho, -50);
  // Fora do período, o total aparece sem ganho inventado
  t.avancar(5 * DIA);
  assert.deepEqual((await ver(t, "?de=2026-12-25&ate=2026-12-27")).posts[0].metricas.views, { total: 1250, ganho: null });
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
  assert.deepEqual((await ver(t)).posts.map((p: any) => p.metricas.curtidas.total), [null, 0]);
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

const INSIGHTS: Record<string, number> = { views: 500, reach: 400, saved: 3, shares: 2, ig_reels_avg_watch_time: 7000 };
function perfil(t: Teste, posts: any[], recusa: (metricas: string[], c: Chamada) => any = () => null) {
  t.rede = (c) => {
    if (c.url.pathname === "/refresh_access_token") return { corpo: { access_token: "segredo-novo", expires_in: 60 * 86400 } };
    if (c.url.pathname.endsWith("/me/media")) return { corpo: { data: posts, paging: { cursors: { after: "x" } } } };
    const metricas = c.url.searchParams.get("metric")!.split(",");
    return recusa(metricas, c) ?? { corpo: { data: metricas.map((name) => ({ name, values: [{ value: INSIGHTS[name] }] })) } };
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

test("Instagram: o token se renova a 10 dias do fim e fica cifrado", async () => {
  const t = preparar();
  perfil(t, []);
  const renovacoes = () => t.fora().filter((c) => c.url.pathname === "/refresh_access_token").length;
  await ateOFim(t, instagram);
  assert.equal(renovacoes(), 0);
  t.avancar(DIA);
  await ateOFim(t, instagram);
  assert.equal(renovacoes(), 1);
  assert.equal(t.fora().at(-1)!.url.searchParams.get("access_token"), "segredo-novo");
  t.avancar(49 * DIA);
  await ateOFim(t, instagram);
  assert.equal(renovacoes(), 1);
  t.avancar(DIA);
  await ateOFim(t, instagram);
  assert.equal(renovacoes(), 2);
  assert.doesNotMatch(t.banco.despejo(), /segredo-/);
});

test("Instagram: renovação recusada mantém o token e avisa uma vez; trocar o segredo resolve", async () => {
  const t = preparar();
  perfil(t, []);
  await ateOFim(t, instagram);
  const normal = t.rede;
  t.rede = (c) => (c.url.pathname === "/refresh_access_token" ? { status: 400, corpo: { error: { code: 190 } } } : normal(c));
  for (let dia = 0; dia < 3; dia++) { t.avancar(DIA); await ateOFim(t, instagram); }
  assert.equal(t.avisos().length, 1);
  assert.equal(t.fora().at(-1)!.url.searchParams.get("access_token"), "segredo-instagram");
  t.ctx.config.instagramToken = "segredo-trocado";
  await ateOFim(t, instagram);
  assert.equal(t.fora().at(-1)!.url.searchParams.get("access_token"), "segredo-trocado");
});

const video = "https://www.tiktok.com/@nbgstore.br/video/7450000000000000001";

test("TikTok: números digitados em outra semana somam ao histórico do mesmo post", async () => {
  const t = preparar();
  const corpo = { link: `${video}?is_from_webapp=1`, titulo: "Prensa", views: 100, curtidas: 0 };
  assert.equal((await t.pedir("/api/conteudo/tiktok", { corpo })).status, 201);
  t.avancar(7 * DIA);
  assert.equal((await t.pedir("/api/conteudo/tiktok", { corpo: { link: video, views: 250 } })).status, 201);
  const { posts } = await ver(t, "?rede=tiktok");
  assert.equal(posts.length, 1);
  assert.deepEqual([posts[0].titulo, posts[0].link, posts[0].metricas.views], ["Prensa", video, { total: 250, ganho: 150 }]);
  assert.deepEqual(posts[0].metricas.curtidas, { total: null, ganho: null });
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
  const { posts, serie } = (await t.pedir("/api/conteudo?de=2026-12-22&ate=2026-12-22")).dados;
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
