import type { Contexto, Sentenca, Situacao, Tarefa } from "./tipos.ts";
import { calcularPedido } from "./calculo.ts";
import { diaDe, inicioDoDia } from "./datas.ts";

const POR_PAGINA = 100;

export interface LinhaCusto { id: number; alvo: string; valor: number; vale_desde: string }
export interface LinhaTaxa { id: number; regra: string; percentual: number; fixo: number; vale_desde: string }
interface LinhaPedido {
  id: string; canal: string; situacao: Situacao; criado_em: string; pago_em: string | null; enviado_em: string | null;
  receita: number; estornado: number | null; frete_cliente: number | null; frete_loja: number | null; frete_digitado: number | null;
  forma_pagamento: string | null; parcelas: number | null; taxa_confirmada: number | null;
}
interface LinhaItem { pedido_id: string; linha: number; peca_id: string; quantidade: number; voltou: number; tipo: string | null }

/** Qual linha da tabela de taxas vale para a forma de pagamento. Null = não dá para saber. */
export function regraDaTaxa(forma: string | null, parcelas: number | null): string | null {
  if (!forma) return null;
  if (forma === "credit_card") return parcelas ? `cartao_${parcelas}x` : null;
  if (forma === "debit_card") return "debito";
  if (forma === "pix" || forma === "boleto") return forma;
  return "outro";
}

/** O registro mais recente que já valia no dia. `linhas` vem da vigência mais nova para a mais antiga. */
export function vigente<T extends { vale_desde: string }>(linhas: T[], dia: string, serve: (linha: T) => boolean): T | null {
  return linhas.find((linha) => linha.vale_desde <= dia && serve(linha)) ?? null;
}

/** Tudo o que alimenta a conta destes pedidos: custos, taxas, a versão de cada um e o tipo de cada peça. */
const RETRATO = `(select json_array(
  (select max(id) from custos), (select max(id) from taxas),
  (select json_group_array(versao) from (select versao from pedidos where id in (select value from json_each(?)) order by id)),
  (select json_group_array(tipo) from (select p.tipo from itens i join pecas p on p.id = i.peca_id
    where i.pedido_id in (select value from json_each(?)) order by i.pedido_id, i.linha))))`;

export async function recalcular(ctx: Contexto, pedidos: string[]): Promise<void> {
  if (!pedidos.length) return;
  const ids = JSON.stringify(pedidos);
  // Um lote só: o retrato e os dados são do mesmo instante
  const lidos = await ctx.banco.batch([
    ctx.banco.prepare(`select ${RETRATO} as retrato`).bind(ids, ids),
    ctx.banco.prepare("select * from pedidos where id in (select value from json_each(?))").bind(ids),
    ctx.banco.prepare(`
      select i.*, p.tipo from itens i join pecas p on p.id = i.peca_id
      where i.pedido_id in (select value from json_each(?)) order by i.pedido_id, i.linha`).bind(ids),
    ctx.banco.prepare("select id, alvo, valor, vale_desde from custos order by vale_desde desc, id desc"),
    ctx.banco.prepare("select * from taxas where canal = 'site' order by vale_desde desc, id desc"),
  ]);
  const [[{ retrato }], linhas, itens, custos, taxas] = lidos.map((r) => r.results ?? []) as
    [[{ retrato: string }], LinhaPedido[], LinhaItem[], LinhaCusto[], LinhaTaxa[]];

  const novosPedidos: unknown[] = [];
  const novosItens: unknown[] = [];
  for (const pedido of linhas) {
    const dia = diaDe(pedido.pago_em ?? pedido.criado_em);
    const custoDe = (alvo: string) => vigente(custos, dia, (c) => c.alvo === alvo)?.valor ?? null;
    const doPedido = itens.filter((i) => i.pedido_id === pedido.id);
    const regra = regraDaTaxa(pedido.forma_pagamento, pedido.parcelas);
    const r = calcularPedido({
      situacao: pedido.situacao,
      enviado: pedido.enviado_em !== null,
      receita: pedido.receita,
      estornado: pedido.estornado,
      freteCliente: pedido.frete_cliente,
      freteLoja: pedido.frete_loja ?? pedido.frete_digitado,
      taxaConfirmada: pedido.taxa_confirmada,
      itens: doPedido.map((i) => ({
        quantidade: i.quantidade,
        custoUnitario: custoDe(`peca:${i.peca_id}`) ?? (i.tipo ? custoDe(`tipo:${i.tipo}`) : null),
        temTipo: i.tipo !== null,
        voltou: i.voltou,
      })),
    }, {
      embalagem: custoDe("embalagem"),
      imposto: custoDe("imposto"),
      // A tabela é do Nuvem Pago. Em outro canal, a taxa só vem do relatório dele
      taxa: pedido.canal === "site" ? vigente(taxas, dia, (t) => t.regra === regra) : null,
    });
    novosPedidos.push({ id: pedido.id, ...r, pendencias: JSON.stringify(r.pendencias) });
    doPedido.forEach((item, i) => novosItens.push({ pedido: pedido.id, linha: item.linha, custo: r.custos[i] }));
  }
  if (!novosPedidos.length) return;
  // O retrato é conferido na própria gravação: se algo mudou desde a leitura, nada entra e a conta recomeça
  const [gravados] = await ctx.banco.batch([
    ctx.banco.prepare(`
      update pedidos set
        taxa_estimada = json_extract(n.value, '$.taxaEstimada'), embalagem = json_extract(n.value, '$.embalagem'),
        imposto = json_extract(n.value, '$.imposto'), lucro = json_extract(n.value, '$.lucro'),
        pendencias = json_extract(n.value, '$.pendencias')
      from json_each(?) n where pedidos.id = json_extract(n.value, '$.id') and ${RETRATO} = ?`,
    ).bind(JSON.stringify(novosPedidos), ids, ids, retrato),
    ctx.banco.prepare(`
      update itens set custo = json_extract(n.value, '$.custo') from json_each(?) n
      where itens.pedido_id = json_extract(n.value, '$.pedido') and itens.linha = json_extract(n.value, '$.linha') and ${RETRATO} = ?`,
    ).bind(JSON.stringify(novosItens), ids, ids, retrato),
  ]);
  if (!gravados.meta?.changes) await recalcular(ctx, pedidos);
}

/**
 * Sentença que põe na fila a nova conta dos pedidos pagos desde o momento que `origem` devolve em `desde` (nulo = nenhum).
 * Vai no mesmo lote da mudança, para uma nunca ficar gravada sem a outra. Um pedido novo recomeça do momento mais antigo.
 */
export function enfileirar(ctx: Contexto, origem: string, ...valores: unknown[]): Sentenca {
  // Soltar a reserva faz a execução em andamento não gravar o cursor antigo por cima deste
  return ctx.banco.prepare(`
    insert into tarefas (fonte, cursor, proxima_em)
    select 'recalculo', json_object('desde', q.desde, 'depois', ''), ? from (${origem}) q where q.desde is not null
    on conflict (fonte) do update set
      cursor = case when json_extract(tarefas.cursor, '$.inicio') <= json_extract(excluded.cursor, '$.desde')
          or json_extract(tarefas.cursor, '$.desde') <= json_extract(excluded.cursor, '$.desde')
        then json_object('desde', coalesce(json_extract(tarefas.cursor, '$.inicio'), json_extract(tarefas.cursor, '$.desde')), 'depois', '')
        else excluded.cursor end,
      proxima_em = excluded.proxima_em, reservada_ate = null`,
  ).bind(ctx.agora().toISOString(), ...valores);
}

export const enfileirarRecalculo = (ctx: Contexto, dia: string): Sentenca => enfileirar(ctx, "select ? as desde", inicioDoDia(dia));

export const recalculo: Tarefa = {
  fonte: "recalculo",
  intervaloMin: null,
  configurada: () => true,
  async executar(ctx, cursor) {
    if (!cursor) return { cursor: null, terminou: true };
    const { desde, depois, inicio = desde } = JSON.parse(cursor);
    const { results = [] } = await ctx.banco.prepare(`
      select id, pago_em from pedidos where (pago_em, id) > (?, ?) order by pago_em, id limit ?`,
    ).bind(desde, depois, POR_PAGINA).all<{ id: string; pago_em: string }>();
    await recalcular(ctx, results.map((p) => p.id));
    if (results.length < POR_PAGINA) return { cursor: null, terminou: true };
    const ultimo = results[results.length - 1];
    return { cursor: JSON.stringify({ desde: ultimo.pago_em, depois: ultimo.id, inicio }), terminou: false };
  },
};
