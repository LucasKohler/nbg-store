// O gasto da conta de anúncios da Meta. Só leitura: com `ads_read`, o token não cria, altera nem paga anúncio.
import type { Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { diaDe, diaValido, somarDias } from "../datas.ts";
import { VERSAO, consultar, falha } from "./instagram.ts";

const SERVICO = "meta-anuncios";
const PRIMEIRA_VEZ = 90;
// A Meta ainda acerta o gasto dos últimos dias, por exemplo ao descontar cliques inválidos
const RELER = 28;
const PAGINAS = 20;

export const anunciosMeta: Tarefa = {
  fonte: "meta-anuncios",
  intervaloMin: 6 * 60,
  configurada: (ctx) => Boolean(ctx.config.metaAnunciosToken && ctx.config.metaAnunciosConta),
  /** O cursor é o último dia lido. */
  async executar(ctx, cursor) {
    const hoje = diaDe(ctx.agora());
    const recente = somarDias(hoje, -RELER);
    // Começa num dia 1º: o gasto lido substitui o digitado do mês inteiro, e meio mês lido esconderia o resto
    const desde = !cursor ? `${somarDias(hoje, -PRIMEIRA_VEZ).slice(0, 7)}-01` : cursor < recente ? cursor : recente;
    const linhas = new Map<string, { dia: string; campanha: string; nome: string; valor: number }>();
    let depois = "";
    for (let pagina = 1; ; pagina++) {
      const { status, dados } = await consultar(ctx, `${VERSAO}/act_${encodeURIComponent(ctx.config.metaAnunciosConta)}/insights`, {
        level: "campaign", time_increment: "1", fields: "campaign_id,campaign_name,spend,account_currency", limit: "500",
        time_range: JSON.stringify({ since: desde, until: hoje }), ...(depois && { after: depois }), access_token: ctx.config.metaAnunciosToken,
      }, SERVICO);
      if (status !== 200) throw falha(status, dados, SERVICO);
      if (!Array.isArray(dados?.data)) throw new ErroServico(SERVICO, "formato");
      for (const l of dados.data) {
        const [dia, campanha] = [l?.date_start, String(l?.campaign_id ?? "")];
        if (l?.account_currency !== "BRL") throw new ErroServico(SERVICO, "moeda");
        if (!diaValido(dia) || dia < desde || dia > hoje || !/^\d+$/.test(campanha) || !/^\d+(\.\d+)?$/.test(l.spend)) throw new ErroServico(SERVICO, "formato");
        linhas.set(`${dia} ${campanha}`, { dia, campanha, nome: String(l.campaign_name || campanha).slice(0, 120), valor: Math.round(Number(l.spend) * 100) });
      }
      const proxima = dados.paging?.next ? String(dados.paging.cursors?.after ?? "") : "";
      if (!dados.paging?.next) break;
      // Sem todas as páginas o gasto sairia menor do que foi
      if (!proxima || proxima === depois || pagina === PAGINAS) throw new ErroServico(SERVICO, "paginas");
      depois = proxima;
    }
    await ctx.banco.batch([
      ctx.banco.prepare("delete from gasto_meta where dia >= ?").bind(desde),
      ctx.banco.prepare(`insert into gasto_meta (dia, campanha, nome, valor)
        select value ->> 'dia', value ->> 'campanha', value ->> 'nome', value ->> 'valor' from json_each(?)`).bind(JSON.stringify([...linhas.values()])),
    ]);
    return { cursor: hoje, terminou: true };
  },
};
