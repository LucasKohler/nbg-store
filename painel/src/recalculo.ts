import type { Contexto, Sentenca, Situacao, Tarefa } from "./tipos.ts";
import { calcularPedido } from "./calculo.ts";
import { diaDe, inicioDoDia } from "./datas.ts";

const POR_PAGINA = 100;

export interface LinhaCusto { id: number; alvo: string; valor: number; vale_desde: string }
export interface LinhaTaxa { id: number; regra: string; percentual: number; fixo: number; vale_desde: string }
interface LinhaPedido {
  id: string; situacao: Situacao; criado_em: string; pago_em: string | null; enviado_em: string | null;
  receita: number; estornado: number | null; frete_cliente: number | null; frete_loja: number | null; frete_digitado: number | null;
  forma_pagamento: string | null; parcelas: number | null; taxa_confirmada: number | null; atualizado_em: string;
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

export async function recalcular(ctx: Contexto, pedidos: string[]): Promise<void> {
  if (!pedidos.length) return;
  const ids = JSON.stringify(pedidos);
  const ler = async <T>(sql: string, ...valores: unknown[]) => (await ctx.banco.prepare(sql).bind(...valores).all<T>()).results ?? [];
  // Retrato do que alimenta a conta, para notar custo, taxa ou tipo gravado enquanto ela roda
  const retrato = async () => JSON.stringify(await ler(`
    select (select max(id) from custos) as custo, (select max(id) from taxas) as taxa, (
      select json_group_array(tipo) from (select p.tipo from itens i join pecas p on p.id = i.peca_id
        where i.pedido_id in (select value from json_each(?)) order by i.pedido_id, i.linha)
    ) as tipos`, ids));
  const antes = await retrato();
  const linhas = await ler<LinhaPedido>("select * from pedidos where id in (select value from json_each(?))", ids);
  const itens = await ler<LinhaItem>(`
    select i.*, p.tipo from itens i join pecas p on p.id = i.peca_id
    where i.pedido_id in (select value from json_each(?)) order by i.pedido_id, i.linha`, ids);
  const custos = await ler<LinhaCusto>("select id, alvo, valor, vale_desde from custos order by vale_desde desc, id desc");
  const taxas = await ler<LinhaTaxa>("select * from taxas where canal = ? order by vale_desde desc, id desc", "site");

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
      taxa: vigente(taxas, dia, (t) => t.regra === regra),
    });
    novosPedidos.push({ id: pedido.id, lido: pedido.atualizado_em, ...r, pendencias: JSON.stringify(r.pendencias) });
    doPedido.forEach((item, i) => novosItens.push({ pedido: pedido.id, linha: item.linha, custo: r.custos[i], lido: pedido.atualizado_em }));
  }
  // Se o pedido mudou depois da leitura acima, esta conta é velha: quem mudou refaz a dele
  await ctx.banco.batch([
    ctx.banco.prepare(`
      update pedidos set
        taxa_estimada = json_extract(n.value, '$.taxaEstimada'), embalagem = json_extract(n.value, '$.embalagem'),
        imposto = json_extract(n.value, '$.imposto'), lucro = json_extract(n.value, '$.lucro'),
        pendencias = json_extract(n.value, '$.pendencias')
      from json_each(?) n where pedidos.id = json_extract(n.value, '$.id')
        and pedidos.atualizado_em = json_extract(n.value, '$.lido')`).bind(JSON.stringify(novosPedidos)),
    ctx.banco.prepare(`
      update itens set custo = json_extract(n.value, '$.custo') from json_each(?) n
      where itens.pedido_id = json_extract(n.value, '$.pedido') and itens.linha = json_extract(n.value, '$.linha')
        and exists (select 1 from pedidos p where p.id = itens.pedido_id and p.atualizado_em = json_extract(n.value, '$.lido'))`,
    ).bind(JSON.stringify(novosItens)),
  ]);
  if (await retrato() !== antes) await recalcular(ctx, pedidos);
}

/** Recalcula, em páginas, os pedidos pagos a partir do dia. Um pedido novo na fila recomeça do dia mais antigo. */
export function enfileirarRecalculo(ctx: Contexto, dia: string): Sentenca {
  const cursor = JSON.stringify({ desde: inicioDoDia(dia), depois: "" });
  // Soltar a reserva faz a execução em andamento não gravar o cursor antigo por cima deste
  return ctx.banco.prepare(`
    insert into tarefas (fonte, cursor, proxima_em) values ('recalculo', ?1, ?2)
    on conflict (fonte) do update set
      cursor = case when json_extract(tarefas.cursor, '$.inicio') <= json_extract(?1, '$.desde')
          or json_extract(tarefas.cursor, '$.desde') <= json_extract(?1, '$.desde')
        then json_object('desde', coalesce(json_extract(tarefas.cursor, '$.inicio'), json_extract(tarefas.cursor, '$.desde')), 'depois', '')
        else ?1 end,
      proxima_em = ?2, reservada_ate = null`,
  ).bind(cursor, ctx.agora().toISOString());
}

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
