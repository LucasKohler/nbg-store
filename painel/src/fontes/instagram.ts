import type { Contexto, Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { chamar, lerJson } from "../http.ts";
import type { Leitura, Metrica } from "../medidas.ts";
import { contador, filtrarParaLer, gravarLeituras } from "../medidas.ts";

const BASE = "https://graph.facebook.com";
export const VERSAO = "v27.0";
const POSTS_POR_PAGINA = 25;
// Lê em partes: o que já foi lido fica gravado se a execução parar no meio
const CHAMADAS_POR_CICLO = 45;
const NOMES: Record<string, Metrica> = {
  views: "views", reach: "alcance", saved: "salvos", shares: "compartilhamentos", ig_reels_avg_watch_time: "tempo_medio",
};
// Pedidas à parte: se a Meta recusar uma delas, as de cima não são afetadas
const COM_ANUNCIO: Record<string, Metrica> = {
  total_views: "views_com_anuncio", total_viewers: "alcance_com_anuncio", total_likes: "curtidas_com_anuncio", total_comments: "comentarios_com_anuncio",
};
const PIOR_CASO = Object.keys(NOMES).length + Object.keys(COM_ANUNCIO).length + 2;

// A documentação só mostra o token no endereço. `chamar` nunca devolve nem registra o endereço.
export async function consultar(ctx: Contexto, caminho: string, parametros: Record<string, string>, servico = "instagram"): Promise<{ status: number; dados: any }> {
  const resposta = await chamar(ctx, servico, `${BASE}/${caminho}?${new URLSearchParams(parametros)}`);
  return { status: resposta.status, dados: await lerJson(servico, resposta) };
}

export const falha = (status: number, dados: any, servico = "instagram") => new ErroServico(servico, dados?.error?.code ? `${status}/${Number(dados.error.code)}` : status);

/** Com este token, `me` é o usuário do sistema, e não a conta do Instagram. */
export async function contaDoInstagram(ctx: Contexto): Promise<string> {
  const contas = await consultar(ctx, `${VERSAO}/me/assigned_instagram_accounts`, { fields: "id", access_token: ctx.config.instagramToken });
  if (contas.status !== 200) throw falha(contas.status, contas.dados);
  if (!Array.isArray(contas.dados?.data)) throw new ErroServico("instagram", "formato");
  if (contas.dados.data.length !== 1) throw new ErroServico("instagram", contas.dados.data.length ? "mais de uma conta" : "sem conta");
  return String(contas.dados.data[0].id);
}

/** O que o painel chama de formato, para comparar os posts. */
function formatoDe(post: any): string | null {
  if (post.media_product_type === "REELS") return "reel";
  return ({ CAROUSEL_ALBUM: "carrossel", IMAGE: "foto", VIDEO: "video" } as Record<string, string>)[post.media_type] ?? null;
}

export const instagram: Tarefa = {
  fonte: "instagram",
  intervaloMin: 23 * 60,
  configurada: (ctx) => Boolean(ctx.config.instagramToken),
  async executar(ctx, cursor) {
    // A conta é a primeira chamada
    let chamadas = 1;
    const ler = (caminho: string, parametros: Record<string, string>) => {
      chamadas++;
      return consultar(ctx, `${VERSAO}/${caminho}`, { ...parametros, access_token: ctx.config.instagramToken });
    };

    const lista = await ler(`${encodeURIComponent(await contaDoInstagram(ctx))}/media`, {
      fields: "id,caption,media_type,media_product_type,permalink,timestamp,like_count,comments_count",
      limit: String(POSTS_POR_PAGINA), ...(cursor && { after: cursor }),
    });
    if (lista.status !== 200) throw falha(lista.status, lista.dados);
    if (!Array.isArray(lista.dados?.data)) throw new ErroServico("instagram", "formato");

    /** null = o Instagram recusa esse pedido para este post. */
    const insights = async (id: string, metricas: string[]): Promise<Record<string, unknown> | null> => {
      const { status, dados } = await ler(`${encodeURIComponent(id)}/insights`, { metric: metricas.join(",") });
      // Código 100 = métrica que não vale para o post. Token vencido e limite também vêm como 400 e param a leitura
      if (status === 400 && dados?.error?.code === 100) return null;
      if (status !== 200 || !Array.isArray(dados?.data)) throw falha(status, dados);
      return Object.fromEntries(dados.data.map((m: any) => [m.name, m.values?.[0]?.value]));
    };

    /** As métricas do post com os nomes do painel. Se o conjunto for recusado, pede uma por vez. */
    const medir = async (id: string, nomes: Record<string, Metrica>, pedidas = Object.keys(nomes)): Promise<Leitura["metricas"]> => {
      let valores = await insights(id, pedidas);
      if (!valores) {
        valores = {};
        for (const metrica of pedidas) Object.assign(valores, await insights(id, [metrica]));
      }
      return Object.fromEntries(pedidas.map((m) => [nomes[m], contador(valores![m])]));
    };

    const listados = lista.dados.data.map((p: any) => ({ ...p, id: `instagram:${p.id}`, original: String(p.id), publicadoEm: p.timestamp }));
    const paraLer = await filtrarParaLer<any>(ctx, listados);
    const leituras: Leitura[] = [];
    let falhaComAnuncio: unknown = null;
    try {
      for (const post of paraLer) {
        if (chamadas + PIOR_CASO > CHAMADAS_POR_CICLO) break;
        const pedidas = Object.keys(NOMES).filter((m) => m !== "ig_reels_avg_watch_time" || post.media_type === "VIDEO");
        const leitura: Leitura = {
          id: post.id, rede: "instagram", formato: formatoDe(post), publicadoEm: post.publicadoEm ?? null, link: String(post.permalink ?? "https://www.instagram.com/"),
          titulo: typeof post.caption === "string" ? post.caption.split("\n")[0].slice(0, 120) : null,
          metricas: {
            curtidas: contador(post.like_count), comentarios: contador(post.comments_count),
            ...await medir(post.original, NOMES, pedidas),
          },
        };
        leituras.push(leitura);
        // Depois de um erro nos números com anúncio, os de sempre ainda entram. O erro aparece no fim, e estes posts são
        // relidos até dar certo: se contassem como lidos, o próximo ciclo terminaria bem e esconderia o problema
        try {
          if (!falhaComAnuncio) Object.assign(leitura.metricas, await medir(post.original, COM_ANUNCIO));
        } catch (erro) {
          falhaComAnuncio = erro;
        }
        leitura.incompleta = Boolean(falhaComAnuncio);
      }
    } finally {
      // Se um post falhar, o que já foi lido fica guardado
      await gravarLeituras(ctx, leituras);
    }
    if (falhaComAnuncio) throw falhaComAnuncio;
    // Sobrou post nesta página: o próximo ciclo a relê, e os já lidos hoje ficam de fora
    if (leituras.length < paraLer.length) return { cursor, terminou: false };
    const { paging } = lista.dados;
    const proxima = paging?.next ? paging.cursors?.after : null;
    return { cursor: proxima ?? null, terminou: !proxima };
  },
};
