import type { Contexto, Rota } from "../tipos.ts";
import { mediana, soma } from "../calculo.ts";
import { DIA, diaDe } from "../datas.ts";
import { json, periodo } from "../http.ts";
import { ler } from "../somas.ts";

const REDES = ["instagram", "youtube", "tiktok"];
const PUBLICO = ["idade", "genero", "cidade", "pais"];
const SOMADAS = ["alcance", "views", "contas_engajadas", "interacoes", "toques_no_perfil", "cliques_no_site", "seguiram", "deixaram"];
// Post novo ainda está ganhando views, e pareceria pior que os outros
const DIAS_DO_POST = 7;
const FUSO_H = 3;

interface Medida { rede: string; dia: string; metrica: string; valor: number }

function conta(rede: string, medidas: Medida[], publico: (Medida & { recorte: string })[], de: string) {
  const dela = medidas.filter((m) => m.rede === rede);
  const seguidores = dela.filter((m) => m.metrica === "seguidores");
  const ultimo = seguidores.at(-1);
  const antes = seguidores.findLast((m) => m.dia < de) ?? seguidores[0];
  return {
    rede, lida: dela.length > 0, desde: seguidores[0]?.dia ?? null, seguidores: ultimo?.valor ?? null, seguidoresEm: ultimo?.dia ?? null,
    // Compara com a última leitura de antes do período ou, na falta, com a primeira
    ganho: ultimo && ultimo.dia >= de && antes.dia !== ultimo.dia ? ultimo.valor - antes.valor : null,
    serie: seguidores.filter((m) => m.dia >= de).map(({ dia, valor }) => ({ dia, seguidores: valor })),
    /** Soma dos dias do período que a rede informou. */
    somas: Object.fromEntries(SOMADAS.map((metrica) => {
      const dias = dela.filter((m) => m.metrica === metrica && m.dia >= de);
      return [metrica, dias.length ? { valor: soma(dias.map((m) => m.valor)), dias: dias.length } : null];
    })),
    publico: Object.fromEntries(PUBLICO.map((metrica) => {
      const partes = publico.filter((m) => m.rede === rede && m.metrica === metrica);
      return [metrica, { em: partes[0]?.dia ?? null, partes: partes.map(({ recorte, valor }) => ({ nome: recorte, valor })) }];
    })),
  };
}

/**
 * De todos os posts lidos, e não só dos do período: são poucos por mês. O Instagram responde 0 views em posts
 * antigos que tiveram alcance: é número que falta, e contá-lo zeraria a mediana.
 */
async function melhores(ctx: Contexto) {
  const ate = new Date(ctx.agora().getTime() - DIAS_DO_POST * DIA).toISOString().slice(0, 19);
  const posts = await ler<{ rede: string; em: string; link: string; formato: string | null; views: number }>(ctx, `
    select * from (select p.rede, p.publicado_em as em, p.link, p.formato, (select m.views from medidas m where m.post_id = p.id and m.views is not null order by m.dia desc limit 1) as views
    from posts p where substr(p.publicado_em, 1, 19) < ?) where views > 0 or (views = 0 and rede <> 'instagram')`, ate);
  const grupos = <T>(lista: typeof posts, chave: (p: (typeof posts)[number]) => T) => [...Map.groupBy(lista, chave)].map(([nome, doGrupo]) => ({ nome, ...mediana(doGrupo.map((p) => p.views)) }));
  const aqui = (em: string) => new Date(Date.parse(em) - FUSO_H * 3600_000);
  return REDES.map((rede) => {
    const dela = posts.filter((p) => p.rede === rede);
    return {
      rede, posts: dela.length,
      /** Faixas de 4 horas: 0 é da meia-noite às 4h. */
      faixas: grupos(dela, (p) => Math.floor(aqui(p.em).getUTCHours() / 4)).sort((a, b) => a.nome - b.nome),
      /** 0 é domingo. */
      semana: grupos(dela, (p) => aqui(p.em).getUTCDay()).sort((a, b) => a.nome - b.nome),
      formatos: grupos(dela, (p) => (rede === "tiktok" ? (p.link.includes("/photo/") ? "foto" : "video") : p.formato)).filter((f) => f.nome !== null).sort((a, b) => b.casos - a.casos),
    };
  });
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const [medidas, publico, melhor] = await Promise.all([
    ler<Medida>(ctx, "select rede, dia, metrica, valor from medidas_conta where recorte = '' and (metrica = 'seguidores' or dia >= ?1) and dia <= ?2 order by dia", de, ate),
    // O público é o de hoje: a rede não informa o de antes
    ler<Medida & { recorte: string }>(ctx, `
      select rede, dia, metrica, recorte, valor from medidas_conta m where recorte <> '' and dia = (select max(z.dia) from medidas_conta z where z.rede = m.rede and z.metrica = m.metrica) order by valor desc`),
    melhores(ctx),
  ]);
  return { hoje: diaDe(ctx.agora()), periodo: { de, ate }, contas: REDES.map((rede) => conta(rede, medidas, publico, de)), melhores: melhor };
}

export const redes: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  return req.method === "GET" && url.pathname === "/api/redes" ? json(await resultado(ctx, url)) : null;
};
