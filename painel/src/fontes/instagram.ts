import type { Contexto, Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { cifrar, decifrar } from "../cifra.ts";
import { DIA } from "../datas.ts";
import { chamar, lerJson } from "../http.ts";
import type { Leitura, Metrica } from "../medidas.ts";
import { contador, filtrarParaLer, gravarLeituras } from "../medidas.ts";
import { avisar } from "../telegram.ts";

const BASE = "https://graph.instagram.com";
const VERSAO = "v27.0";
const POSTS_POR_PAGINA = 25;
// O plano grátis da Cloudflare permite 50 chamadas por execução; sobra espaço para lista, token e aviso
const CHAMADAS_POR_CICLO = 45;
const NOMES: Record<string, Metrica> = {
  views: "views", reach: "alcance", saved: "salvos", shares: "compartilhamentos", ig_reels_avg_watch_time: "tempo_medio",
};
const PIOR_CASO = Object.keys(NOMES).length + 1;

// A documentação só mostra o token no endereço. `chamar` nunca devolve nem registra o endereço.
async function consultar(ctx: Contexto, caminho: string, parametros: Record<string, string>): Promise<{ status: number; dados: any }> {
  const resposta = await chamar(ctx, "instagram", `${BASE}/${caminho}?${new URLSearchParams(parametros)}`);
  return { status: resposta.status, dados: await lerJson("instagram", resposta) };
}

const resumir = async (texto: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))), (b) => b.toString(16)).join("");

/** Token em uso, renovado quando faltam 10 dias. Trocar o segredo na Cloudflare substitui o que está guardado. */
async function tokenAtual(ctx: Contexto): Promise<string> {
  const { instagramToken, cifraChave } = ctx.config;
  const origem = await resumir(instagramToken);
  const linha = await ctx.banco.prepare("select dados, expira_em, avisada from conexoes where fonte = 'instagram'")
    .first<{ dados: string; expira_em: string; avisada: number }>();
  const guardado = linha && JSON.parse(await decifrar(cifraChave, linha.dados).catch(() => "null"));
  const agora = ctx.agora().getTime();

  const guardar = async (token: string, venceEm: number) => ctx.banco.prepare(`
    insert into conexoes (fonte, dados, expira_em) values ('instagram', ?, ?)
    on conflict (fonte) do update set dados = excluded.dados, expira_em = excluded.expira_em, avisada = 0`,
  ).bind(await cifrar(cifraChave, JSON.stringify({ token, origem })), new Date(venceEm).toISOString()).run();

  if (guardado?.origem !== origem) {
    // Não se sabe quando o token colado vence, e o Instagram só renova após 24 horas: tenta amanhã
    await guardar(instagramToken, agora + 11 * DIA);
    return instagramToken;
  }
  if (Date.parse(linha!.expira_em) - agora > 10 * DIA) return guardado.token;

  try {
    const { status, dados } = await consultar(ctx, "refresh_access_token", { grant_type: "ig_refresh_token", access_token: guardado.token });
    if (status !== 200 || typeof dados?.access_token !== "string" || !(dados.expires_in > 0)) throw new ErroServico("instagram", status);
    await guardar(dados.access_token, agora + dados.expires_in * 1000);
    return dados.access_token;
  } catch {
    if (!linha!.avisada && await avisar(ctx, "Painel: não consegui renovar o acesso ao Instagram. Gere um token novo e troque INSTAGRAM_TOKEN antes que ele vença.")) {
      await ctx.banco.prepare("update conexoes set avisada = 1 where fonte = 'instagram'").run();
    }
    return guardado.token;
  }
}

export const instagram: Tarefa = {
  fonte: "instagram",
  intervaloMin: 23 * 60,
  configurada: (ctx) => Boolean(ctx.config.instagramToken && ctx.config.cifraChave),
  async executar(ctx, cursor) {
    const token = await tokenAtual(ctx);
    let chamadas = 0;
    const ler = (caminho: string, parametros: Record<string, string>) => {
      chamadas++;
      return consultar(ctx, `${VERSAO}/${caminho}`, { ...parametros, access_token: token });
    };

    const lista = await ler("me/media", {
      fields: "id,caption,media_type,permalink,timestamp,like_count,comments_count",
      limit: String(POSTS_POR_PAGINA), ...(cursor && { after: cursor }),
    });
    if (lista.status !== 200) throw new ErroServico("instagram", lista.status);
    if (!Array.isArray(lista.dados?.data)) throw new ErroServico("instagram", "formato");

    /** null = o Instagram recusa esse pedido para este post. */
    const insights = async (id: string, metricas: string[]): Promise<Record<string, unknown> | null> => {
      const { status, dados } = await ler(`${encodeURIComponent(id)}/insights`, { metric: metricas.join(",") });
      // Código 100 = métrica que não vale para o post. Token vencido e limite também vêm como 400 e param a leitura
      if (status === 400 && dados?.error?.code === 100) return null;
      if (status !== 200 || !Array.isArray(dados?.data)) throw new ErroServico("instagram", dados?.error?.code ? `${status}/${Number(dados.error.code)}` : status);
      return Object.fromEntries(dados.data.map((m: any) => [m.name, m.values?.[0]?.value]));
    };

    const listados = lista.dados.data.map((p: any) => ({ ...p, id: `instagram:${p.id}`, original: String(p.id), publicadoEm: p.timestamp }));
    const paraLer = await filtrarParaLer<any>(ctx, listados);
    const leituras: Leitura[] = [];
    try {
      for (const post of paraLer) {
        if (chamadas + PIOR_CASO > CHAMADAS_POR_CICLO) break;
        const pedidas = Object.keys(NOMES).filter((m) => m !== "ig_reels_avg_watch_time" || post.media_type === "VIDEO");
        let valores = await insights(post.original, pedidas);
        if (!valores) {
          valores = {};
          for (const metrica of pedidas) Object.assign(valores, await insights(post.original, [metrica]));
        }
        leituras.push({
          id: post.id, rede: "instagram", publicadoEm: post.publicadoEm ?? null, link: String(post.permalink ?? "https://www.instagram.com/"),
          titulo: typeof post.caption === "string" ? post.caption.split("\n")[0].slice(0, 120) : null,
          metricas: {
            curtidas: contador(post.like_count), comentarios: contador(post.comments_count),
            ...Object.fromEntries(pedidas.map((m) => [NOMES[m], contador(valores![m])])),
          },
        });
      }
    } finally {
      // Se um post falhar, o que já foi lido fica guardado
      await gravarLeituras(ctx, leituras);
    }
    // Sobrou post nesta página: o próximo ciclo a relê, e os já lidos hoje ficam de fora
    if (leituras.length < paraLer.length) return { cursor, terminou: false };
    const { paging } = lista.dados;
    const proxima = paging?.next ? paging.cursors?.after : null;
    return { cursor: proxima ?? null, terminou: !proxima };
  },
};
