// Os números da conta em cada rede. Tarefas à parte: se uma falhar, a leitura dos posts não para.
import type { Contexto, Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { diaDe, inicioDoDia, somarDias } from "../datas.ts";
import type { MedidaDaConta } from "../medidas.ts";
import { contador, gravarContas } from "../medidas.ts";
import { VERSAO, consultar, contaDoInstagram, falha, instagram } from "./instagram.ts";
import { consultar as consultarYoutube, youtube } from "./youtube.ts";

const POR_DIA: Record<string, string> = {
  reach: "alcance", views: "views", accounts_engaged: "contas_engajadas", total_interactions: "interacoes", profile_links_taps: "toques_no_perfil", website_clicks: "cliques_no_site",
};
const PUBLICO: Record<string, string> = { age: "idade", gender: "genero", city: "cidade", country: "pais" };
const DIAS_ANTIGOS = 28;
// O Instagram pode levar até 48 horas para fechar o número de um dia
const ATRASO = 2;
const DIAS_POR_CICLO = 4;

/** Um dia por vez. O cursor é o próximo dia a ler, e na primeira vez começa 28 dias atrás. */
export const contaInstagram: Tarefa = {
  fonte: "instagram-conta",
  intervaloMin: 23 * 60,
  configurada: instagram.configurada,
  async executar(ctx, cursor) {
    const hoje = diaDe(ctx.agora());
    const ultimo = somarDias(hoje, -ATRASO);
    const limite = somarDias(hoje, -DIAS_ANTIGOS);
    const token = { access_token: ctx.config.instagramToken };
    const conta = encodeURIComponent(await contaDoInstagram(ctx));
    /** null = a rede recusa esta métrica para esta conta. Token vencido e limite de uso param a leitura. */
    const insights = async (metrica: string, parametros: Record<string, string>): Promise<any[] | null> => {
      const { status, dados } = await consultar(ctx, `${VERSAO}/${conta}/insights`, { metric: metrica, metric_type: "total_value", ...parametros, ...token });
      if ([10, 100].includes(dados?.error?.code)) return null;
      if (status !== 200 || !Array.isArray(dados?.data)) throw falha(status, dados);
      return dados.data;
    };
    const partes = (lista: any[] | null): [string, number | null][] => (lista?.[0]?.total_value?.breakdowns?.[0]?.results ?? [])
      .map((r: any) => [String(r.dimension_values?.at(-1) ?? ""), contador(r.value)]);

    const medidas: MedidaDaConta[] = [];
    let dia = cursor && cursor > limite ? cursor : limite;
    const { status, dados } = await consultar(ctx, `${VERSAO}/${conta}`, { fields: "followers_count,media_count", ...token });
    if (status !== 200) throw falha(status, dados);
    medidas.push({ dia: hoje, metrica: "seguidores", valor: contador(dados.followers_count) }, { dia: hoje, metrica: "posts", valor: contador(dados.media_count) });
    for (let lidos = 0; dia <= ultimo && lidos < DIAS_POR_CICLO; lidos++, dia = somarDias(dia, 1)) {
      const janela = { period: "day", since: String(Date.parse(inicioDoDia(dia)) / 1000), until: String(Date.parse(inicioDoDia(somarDias(dia, 1))) / 1000 - 1) };
      let lista = await insights(Object.keys(POR_DIA).join(","), janela);
      if (!lista) lista = (await Promise.all(Object.keys(POR_DIA).map((m) => insights(m, janela)))).flatMap((l) => l ?? []);
      for (const m of lista) if (Object.hasOwn(POR_DIA, m.name)) medidas.push({ dia, metrica: POR_DIA[m.name], valor: contador(m.total_value?.value) });
      for (const [quem, valor] of partes(await insights("follows_and_unfollows", { ...janela, breakdown: "follow_type" }))) {
        if (quem === "FOLLOWER" || quem === "NON_FOLLOWER") medidas.push({ dia, metrica: quem === "FOLLOWER" ? "seguiram" : "deixaram", valor });
      }
    }
    const terminou = dia > ultimo;
    if (terminou) {
      for (const [recorte, metrica] of Object.entries(PUBLICO)) {
        const lista = partes(await insights("follower_demographics", { period: "lifetime", timeframe: "this_month", breakdown: recorte }));
        for (const [nome, valor] of lista) if (nome) medidas.push({ dia: hoje, metrica, recorte: nome, valor });
      }
    }
    await gravarContas(ctx, "instagram", medidas);
    return { cursor: dia, terminou };
  },
};

export const contaYoutube: Tarefa = {
  fonte: "youtube-conta",
  intervaloMin: 23 * 60,
  configurada: youtube.configurada,
  async executar(ctx: Contexto) {
    const { items: [canal] } = await consultarYoutube(ctx, "channels", { part: "statistics", id: ctx.config.youtubeCanal });
    if (!canal) throw new ErroServico("youtube", "canal");
    const { subscriberCount, viewCount, videoCount, hiddenSubscriberCount } = canal.statistics ?? {};
    const dia = diaDe(ctx.agora());
    await gravarContas(ctx, "youtube", [
      { dia, metrica: "seguidores", valor: hiddenSubscriberCount ? null : contador(subscriberCount) },
      { dia, metrica: "views_do_canal", valor: contador(viewCount) }, { dia, metrica: "posts", valor: contador(videoCount) },
    ]);
    return { cursor: null, terminou: true };
  },
};
