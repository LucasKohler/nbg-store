import type { Contexto, Rota } from "../tipos.ts";
import { diaDe, diaValido, inicioDoDia, somarDias } from "../datas.ts";
import { ErroCampo, inteiro, json, lerCorpo, periodo } from "../http.ts";
import { ligarPecas, pecasDoPost } from "../ligacao.ts";
import type { Metrica } from "../medidas.ts";
import { METRICAS, gravarLeituras } from "../medidas.ts";

const REDES = ["youtube", "instagram", "tiktok"];
const LIMITE_POSTS = 100;
const INTERACOES = ["curtidas", "comentarios", "compartilhamentos", "salvos"] as const;

/** Views ganhas em cada dia, por rede: a diferença entre uma leitura do post e a anterior. */
async function viewsPorDia(ctx: Contexto, de: string, ate: string, rede: string) {
  const { results = [] } = await ctx.banco.prepare(`
    select rede, dia, sum(ganho) as views from (
      select p.rede, m.dia, m.views - lag(m.views) over (partition by m.post_id order by m.dia) as ganho
      from medidas m join posts p on p.id = m.post_id where (?3 = '' or p.rede = ?3) and m.dia <= ?2 and m.views is not null
    ) where ganho is not null and dia >= ?1 group by rede, dia order by rede, dia`).bind(de, ate, rede).all<{ rede: string; dia: string; views: number }>();
  return results;
}

// Cada rede escreve o fim do horário de um jeito ("Z", ".000Z", "+0000"), sempre em UTC: compara só até os segundos
const limites = (de: string, ate: string) => [inicioDoDia(de), inicioDoDia(somarDias(ate, 1))].map((d) => d.slice(0, 19));
/** Posts já lidos: ?1 é a rede ('' = todas), e ?2 e ?3 são os limites da publicação (nulo = qualquer data). */
const ESCOLHIDOS = `(?1 = '' or p.rede = ?1) and exists (select 1 from medidas m where m.post_id = p.id)
  and (?2 is null or (substr(p.publicado_em, 1, 19) >= ?2 and substr(p.publicado_em, 1, 19) < ?3))`;
/** O último número que a rede informou, porque ela pode deixar de informar um deles em algum dia. */
const numeroDe = (m: Metrica, quando = "", ordem = "desc") => `(select a.${m} from medidas a where a.post_id = r.id and a.${m} is not null ${quando} order by a.dia ${ordem} limit 1)`;

/** Os posts escolhidos, somados por rede. O engajamento só conta post com views e com alguma interação informada. */
async function somarRedes(ctx: Contexto, rede: string, inicio: string | null, fim: string | null) {
  const { results = [] } = await ctx.banco.prepare(`
    with r as (select p.id, p.rede from posts p where ${ESCOLHIDOS}),
      n as (select r.rede, ${["views" as const, ...INTERACOES].map((m) => `${numeroDe(m)} as ${m}`).join(", ")} from r),
      t as (select rede, views, case when coalesce(${INTERACOES.join(", ")}) is not null then ${INTERACOES.map((i) => `coalesce(${i}, 0)`).join(" + ")} end as interacoes from n)
    select rede, count(*) as posts, sum(views) as views, sum(case when views > 0 then interacoes end) as interacoes, sum(case when interacoes is not null then views end) as vistas
    from t group by rede`).bind(rede, inicio, fim).all<{ rede: string; posts: number; views: number | null; interacoes: number | null; vistas: number | null }>();
  return results;
}

/** Posts publicados no período e as views deles até hoje, por rede. `lida` diz se o painel já leu algum post dela. */
export async function redesDoPeriodo(ctx: Contexto, de: string, ate: string) {
  const [inicio, fim] = limites(de, ate);
  const [somas, { results: lidas = [] }] = await Promise.all([
    somarRedes(ctx, "", inicio, fim),
    ctx.banco.prepare("select distinct p.rede from posts p join medidas m on m.post_id = p.id").all<{ rede: string }>(),
  ]);
  return ["instagram", "youtube", "tiktok"].map((rede) => {
    const soma = somas.find((s) => s.rede === rede);
    return { rede, lida: lidas.some((l) => l.rede === rede), posts: soma?.posts ?? 0, views: soma ? soma.views : 0 };
  });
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
  const todos = url.searchParams.get("posts") === "todos";
  const [inicio, fim] = todos ? [null, null] : limites(de, ate);
  const ler = async <T = Record<string, any>>(sql: string, ...valores: unknown[]) => (await ctx.banco.prepare(sql).bind(...valores).all<T>()).results ?? [];
  const daRede = "(?1 = '' or p.rede = ?1)";
  // O ganho compara o último número do período com o último de antes dele (ou o primeiro de dentro, se for de outro dia)
  const noPeriodo = "and a.dia between ?4 and ?5";
  const ganhoDe = (m: Metrica) => `${numeroDe(m, noPeriodo)} - coalesce(${numeroDe(m, "and a.dia < ?4")}, ${numeroDe(m, `${noPeriodo}
    and a.dia < (select max(z.dia) from medidas z where z.post_id = r.id and z.${m} is not null and z.dia between ?4 and ?5)`, "asc")})`;
  const colunas = (metricas: readonly Metrica[]) => metricas.map((m) => `${numeroDe(m)} as total_${m}, ${ganhoDe(m)} as ganho_${m}`).join(", ");
  const ordem = `${todos ? "ganho_views is null, ganho_views desc, " : ""}total_views desc, publicado_em desc`;
  const [linhas, somas, medindo, [semData], serie] = await Promise.all([
    // Escolhe os posts só pelas views, e lê as outras métricas só dos escolhidos
    ler(`
      with r as (select p.* from posts p where ${ESCOLHIDOS}),
        lista as (select r.*, ${colunas(["views"])} from r order by ${ordem} limit ${LIMITE_POSTS})
      select r.*, (select max(dia) from medidas m where m.post_id = r.id) as ultimo, ${colunas(METRICAS.filter((m) => m !== "views"))}
      from lista r order by ${ordem}`, rede, inicio, fim, de, ate),
    somarRedes(ctx, rede, inicio, fim),
    ler<{ rede: string; desde: string | null }>(`
      select p.rede, min(case when m.views is not null then m.dia end) as desde from medidas m join posts p on p.id = m.post_id where ${daRede} group by p.rede`, rede),
    ler<{ total: number }>(`select count(*) as total from posts p where ${daRede} and exists (select 1 from medidas m where m.post_id = p.id) and p.publicado_em is null`, rede),
    viewsPorDia(ctx, de, ate, rede),
  ]);
  return {
    periodo: { de, ate },
    posts: linhas.map((l) => ({
      id: l.id, rede: l.rede, titulo: l.titulo, link: l.link, publicadoEm: l.publicado_em, lidoEm: l.ultimo,
      metricas: Object.fromEntries(METRICAS.map((m) => [m, { total: l[`total_${m}`], ganho: l[`ganho_${m}`] }])),
    })),
    redes: medindo.map(({ rede, desde }) => {
      const soma = somas.find((s) => s.rede === rede);
      const dias = serie.filter((d) => d.rede === rede);
      return {
        rede, desde, posts: soma?.posts ?? 0, views: soma ? soma.views : 0, engajamento: soma?.vistas ? soma.interacoes! / soma.vistas : null,
        // De todos os posts da rede, e não só dos publicados no período
        ganho: dias.length ? dias.reduce((s, d) => s + d.views, 0) : null,
      };
    }),
    semData: todos ? 0 : semData.total,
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
