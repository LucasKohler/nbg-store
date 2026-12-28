import type { Contexto, Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { chamar, lerJson } from "../http.ts";
import { contador, filtrarParaLer, gravarLeituras } from "../medidas.ts";

export async function consultar(ctx: Contexto, recurso: string, parametros: Record<string, string>): Promise<any> {
  const url = `https://www.googleapis.com/youtube/v3/${recurso}?${new URLSearchParams(parametros)}`;
  const resposta = await chamar(ctx, "youtube", url, { headers: { "X-goog-api-key": ctx.config.youtubeChave } });
  if (!resposta.ok) throw new ErroServico("youtube", resposta.status);
  const dados = await lerJson("youtube", resposta);
  if (!Array.isArray(dados?.items)) throw new ErroServico("youtube", "formato");
  return dados;
}

// O YouTube não diz se o vídeo é um Short. Até 3 minutos ele pode ser
function formatoDe(duracao: unknown): string | null {
  const partes = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(duracao ?? ""));
  if (!partes) return null;
  const [dias, horas, minutos, segundos] = partes.slice(1).map((p) => Number(p ?? 0));
  return ((dias * 24 + horas) * 60 + minutos) * 60 + segundos <= 180 ? "ate_3min" : "mais_3min";
}

export const youtube: Tarefa = {
  fonte: "youtube",
  intervaloMin: 23 * 60,
  configurada: (ctx) => Boolean(ctx.config.youtubeChave && ctx.config.youtubeCanal),
  async executar(ctx, cursor) {
    const { lista, pagina } = cursor ? JSON.parse(cursor) : { lista: null, pagina: null };
    const envios = lista ?? (await consultar(ctx, "channels", { part: "contentDetails", id: ctx.config.youtubeCanal }))
      .items[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!envios) throw new ErroServico("youtube", "canal");

    const resposta = await consultar(ctx, "playlistItems", {
      part: "contentDetails", playlistId: envios, maxResults: "50", ...(pagina && { pageToken: pagina }),
    });
    const listados = resposta.items
      // Vídeo privado aparece na lista sem data de publicação
      .filter((item: any) => item.contentDetails?.videoPublishedAt)
      .map((item: any) => ({ id: `youtube:${item.contentDetails.videoId}`, publicadoEm: item.contentDetails.videoPublishedAt }));
    const paraLer = await filtrarParaLer(ctx, listados);
    if (paraLer.length) {
      const videos = await consultar(ctx, "videos", {
        part: "snippet,statistics,contentDetails", id: paraLer.map((v: any) => v.id.slice("youtube:".length)).join(","), maxResults: "50",
      });
      await gravarLeituras(ctx, videos.items.map((v: any) => ({
        id: `youtube:${v.id}`, rede: "youtube", formato: formatoDe(v.contentDetails?.duration), publicadoEm: v.snippet?.publishedAt ?? null, titulo: v.snippet?.title ?? null,
        link: `https://www.youtube.com/watch?v=${encodeURIComponent(v.id)}`,
        metricas: {
          views: contador(v.statistics?.viewCount),
          curtidas: contador(v.statistics?.likeCount),
          comentarios: contador(v.statistics?.commentCount),
        },
      })));
    }
    const proxima = resposta.nextPageToken;
    return { cursor: proxima ? JSON.stringify({ lista: envios, pagina: proxima }) : null, terminou: !proxima };
  },
};
