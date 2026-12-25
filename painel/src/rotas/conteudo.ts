import type { Contexto, Rota } from "../tipos.ts";
import { diaDe, diaValido, inicioDoDia } from "../datas.ts";
import { ErroCampo, inteiro, json, lerCorpo, periodo } from "../http.ts";
import { ligarPecas, pecasDoPost } from "../ligacao.ts";
import type { Metrica } from "../medidas.ts";
import { METRICAS, gravarLeituras } from "../medidas.ts";

const REDES = ["youtube", "instagram", "tiktok"];
const LIMITE_POSTS = 100;

/** Views ganhas em cada dia, por rede: a diferença entre uma leitura do post e a anterior. */
export async function viewsPorDia(ctx: Contexto, de: string, ate: string, rede: string) {
  const { results = [] } = await ctx.banco.prepare(`
    select rede, dia, sum(ganho) as views from (
      select p.rede, m.dia, m.views - lag(m.views) over (partition by m.post_id order by m.dia) as ganho
      from medidas m join posts p on p.id = m.post_id where (?3 = '' or p.rede = ?3) and m.dia <= ?2 and m.views is not null
    ) where ganho is not null and dia >= ?1 group by rede, dia order by rede, dia`).bind(de, ate, rede).all<{ rede: string; dia: string; views: number }>();
  return results;
}

/** Um post, com todas as leituras e a média de views dos outros 10 mais novos da mesma rede. */
async function abrirPost(ctx: Contexto, id: string) {
  const post = await ctx.banco.prepare("select * from posts where id = ?").bind(id).first<Record<string, any>>();
  if (!post) return null;
  const { results: leituras = [] } = await ctx.banco.prepare(
    `select dia, ${METRICAS.join(", ")}, digitado_por is not null as digitado from medidas where post_id = ? order by dia`).bind(id).all();
  const media = await ctx.banco.prepare(`
    select avg(views) as views, count(*) as posts from (
      select (select max(views) from medidas m where m.post_id = p.id) as views from posts p
      where p.rede = ? and p.id <> ? order by p.publicado_em desc limit 10) where views is not null`).bind(post.rede, id).first<{ views: number | null; posts: number }>();
  return {
    id: post.id, rede: post.rede, titulo: post.titulo, link: post.link, publicadoEm: post.publicado_em, leituras,
    media: media?.posts ? { views: Math.round(media.views!), posts: media.posts } : null,
    ...await pecasDoPost(ctx, post as { id: string; titulo: string | null; publicado_em: string | null }),
  };
}

async function mostrar(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const rede = url.searchParams.get("rede") ?? "";
  if (rede && !REDES.includes(rede)) throw new ErroCampo("rede", "Rede inválida.");
  const ler = async (sql: string) => (await ctx.banco.prepare(sql).bind(de, ate, rede).all<Record<string, any>>()).results ?? [];

  // Último registro até o fim do período, contra o último número de antes dele (ou o primeiro de dentro, se não houver).
  // A base é por métrica, porque a rede pode deixar de informar uma delas em algum dia
  const base = (m: Metrica) => `coalesce(
    (select ${m} from medidas a where a.post_id = r.id and a.dia < ?1 and a.${m} is not null order by a.dia desc limit 1),
    (select ${m} from medidas a where a.post_id = r.id and a.dia >= ?1 and a.dia < r.fim and a.${m} is not null order by a.dia limit 1))`;
  const linhas = await ler(`
    with ultimos as (
      select p.*, (select max(dia) from medidas m where m.post_id = p.id and m.dia <= ?2) as fim
      from posts p where ?3 = '' or p.rede = ?3
    )
    select r.*, ${METRICAS.map((m) => `b.${m} as total_${m}, case when r.fim >= ?1 then b.${m} - ${base(m)} end as ganho_${m}`).join(", ")}
    from ultimos r join medidas b on b.post_id = r.id and b.dia = r.fim
    order by ganho_views is null, ganho_views desc, total_views desc limit ${LIMITE_POSTS}`);
  const serie = await viewsPorDia(ctx, de, ate, rede);
  return {
    posts: linhas.map((l) => ({
      id: l.id, rede: l.rede, titulo: l.titulo, link: l.link, publicadoEm: l.publicado_em, lidoEm: l.fim,
      metricas: Object.fromEntries(METRICAS.map((m) => [m, { total: l[`total_${m}`], ganho: l[`ganho_${m}`] }])),
    })),
    serie,
  };
}

/** Só o endereço completo traz o código do vídeo; o link curto do aplicativo não. */
export function lerLink(valor: unknown): { id: string; link: string } {
  let url: URL | null = null;
  try {
    url = new URL(String(valor ?? "").trim());
  } catch {}
  const partes = url && /^https?:$/.test(url.protocol) && /^(www\.|m\.)?tiktok\.com$/.test(url.hostname)
    ? /^\/(@[\w.-]+)\/(video|photo)\/(\d{5,25})\/?$/.exec(url.pathname) : null;
  if (!partes) {
    throw new ErroCampo("link", "Use o endereço completo do vídeo, como https://www.tiktok.com/@perfil/video/7450000000000000001. Links curtos do aplicativo não servem: abra no navegador e copie de lá.");
  }
  return { id: partes[3], link: `https://www.tiktok.com/${partes[1]}/${partes[2]}/${partes[3]}` };
}

async function gravarTiktok(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const { id, link } = lerLink(corpo.link);
  const metricas: Partial<Record<Metrica, number | null>> = { views: inteiro(corpo, "views", 1e12) };
  for (const campo of ["curtidas", "comentarios", "compartilhamentos"] as const) {
    metricas[campo] = corpo[campo] == null ? null : inteiro(corpo, campo, 1e12);
  }
  if (corpo.publicadoEm != null && (!diaValido(corpo.publicadoEm) || corpo.publicadoEm > diaDe(ctx.agora()))) {
    throw new ErroCampo("publicadoEm", "Data inválida.");
  }
  await gravarLeituras(ctx, [{
    id: `tiktok:${id}`, rede: "tiktok", link, metricas,
    titulo: typeof corpo.titulo === "string" ? corpo.titulo.trim().slice(0, 120) || null : null,
    publicadoEm: corpo.publicadoEm == null ? null : inicioDoDia(corpo.publicadoEm as string),
  }], email);
}

export const conteudo: Rota = async (req, ctx, email) => {
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/api/conteudo") return json(await mostrar(ctx, url));
  if (req.method === "GET" && url.pathname === "/api/conteudo/post") {
    const post = await abrirPost(ctx, url.searchParams.get("id") ?? "");
    return post && json(post);
  }
  if (req.method === "POST" && url.pathname === "/api/conteudo/post/pecas") {
    await ligarPecas(ctx, await lerCorpo(req), email);
    return json({ ok: true });
  }
  if (req.method === "POST" && url.pathname === "/api/conteudo/tiktok") {
    await gravarTiktok(ctx, await lerCorpo(req), email);
    return json({ ok: true }, 201);
  }
  return null;
};
