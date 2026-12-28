import type { Contexto, Rota } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { diaDe, inicioDoDia, somarDias } from "../datas.ts";
import { carrinhos as leitura } from "../fontes/carrinhos.ts";
import { json, periodo } from "../http.ts";
import { ler } from "../somas.ts";

const MAXIMO_DE_PECAS = 10;

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const [lista, [primeiro], [tarefa]] = await Promise.all([
    // O pedido nasce com o número do carrinho. Conta mesmo sem pagamento, como na data de conclusão da loja
    ler<{ valor: number; itens: string; concluido: number }>(ctx, `
      select c.valor, c.itens, c.concluido_em is not null or exists (select 1 from pedidos o where o.id = c.id and o.canal = 'site') as concluido
      from carrinhos c where c.criado_em >= ? and c.criado_em < ?`, inicioDoDia(de), inicioDoDia(somarDias(ate, 1))),
    ler<{ em: string | null }>(ctx, "select min(criado_em) as em from carrinhos"),
    ler<{ ultima_ok: string | null }>(ctx, "select ultima_ok from tarefas where fonte = ?", leitura.fonte),
  ]);
  const parados = lista.filter((c) => !c.concluido);
  const pecas = new Map<string, { id: string | null; nome: string; carrinhos: number; unidades: number }>();
  for (const { itens } of parados) {
    const doCarrinho = Map.groupBy(JSON.parse(itens) as { peca: string; nome: string; quantidade: number }[], (i) => i.peca || i.nome);
    for (const [chave, linhas] of doCarrinho) {
      const peca = pecas.get(chave) ?? { id: linhas[0].peca || null, nome: linhas[0].nome, carrinhos: 0, unidades: 0 };
      peca.carrinhos++;
      peca.unidades += soma(linhas.map((l) => l.quantidade));
      pecas.set(chave, peca);
    }
  }
  return {
    periodo: { de, ate }, lido: Boolean(tarefa?.ultima_ok), desde: primeiro?.em ? diaDe(primeiro.em) : null,
    abandonados: { carrinhos: parados.length, valor: soma(parados.map((c) => c.valor)) },
    /** A loja não entrega o carrinho que virou pedido antes de o painel ler: uma porcentagem seria falsa. */
    recuperados: { carrinhos: lista.length - parados.length, valor: soma(lista.filter((c) => c.concluido).map((c) => c.valor)) },
    pecas: [...pecas.values()].sort((a, b) => b.carrinhos - a.carrinhos || b.unidades - a.unidades).slice(0, MAXIMO_DE_PECAS),
  };
}

export const carrinhos: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  return req.method === "GET" && url.pathname === "/api/carrinhos" ? json(await resultado(ctx, url)) : null;
};
