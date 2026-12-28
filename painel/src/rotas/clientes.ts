import type { Contexto, Rota } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { inicioDoDia, somarDias } from "../datas.ts";
import { historico } from "../fontes/nuvemshop.ts";
import { json, periodo } from "../http.ts";
import type { Pedido } from "../somas.ts";
import { NO_PERIODO, ler, somarPedidos } from "../somas.ts";

type Linha = Pedido & { uf: string | null; cupom: string | null; desconto_cupom: number | null; quem: string };
const ORDEM = ["novo", "voltou", "sem_dado"];

/** Uma linha por valor de `chave`, com o mesmo cálculo das outras telas. */
function agrupar(pedidos: Linha[], chave: (p: Linha) => string | null) {
  const grupos = Map.groupBy(pedidos, chave);
  return [...grupos].map(([valor, lista]) => {
    const { conta, taxasEstimadas, receitaCompleta, ...totais } = somarPedidos(lista, new Map());
    return { chave: valor, ...totais, desconto: soma(lista.map((p) => p.desconto_cupom ?? 0)) };
  }).sort((a, b) => Number(a.chave === null) - Number(b.chave === null) || (b.vendas ?? 0) - (a.vendas ?? 0) || b.pedidos - a.pedidos);
}

/** Sem o histórico todo, quem comprou antes apareceria como novo. */
export async function preparandoClientes(ctx: Contexto): Promise<boolean> {
  const [leitura] = await ler<{ terminou: number }>(ctx, "select ultima_ok is not null and cursor is null as terminou from tarefas where fonte = ?", historico.fonte);
  return historico.configurada(ctx) && !leitura?.terminou;
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const [pedidos, preparando] = await Promise.all([
    ler<Linha>(ctx, `
      select o.*, case when c.cliente is null then 'sem_dado'
        when exists (select 1 from compras a where a.cliente = c.cliente and (a.pago_em, a.pedido_id) < (c.pago_em, c.pedido_id)) then 'voltou'
        else 'novo' end as quem
      from pedidos o left join compras c on c.pedido_id = o.id where ${NO_PERIODO}`, inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), "site"),
    preparandoClientes(ctx),
  ]);
  return {
    preparando,
    clientes: preparando ? [] : agrupar(pedidos, (p) => p.quem).sort((a, b) => ORDEM.indexOf(a.chave!) - ORDEM.indexOf(b.chave!)),
    cupons: agrupar(pedidos, (p) => p.cupom), estados: agrupar(pedidos, (p) => p.uf),
  };
}

export const clientes: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  return req.method === "GET" && url.pathname === "/api/clientes" ? json(await resultado(ctx, url)) : null;
};
