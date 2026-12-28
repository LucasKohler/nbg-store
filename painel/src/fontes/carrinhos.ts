import type { Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { DIA } from "../datas.ts";
import { centavos, consultarLoja, identificador, momento, numero, pedidos } from "./nuvemshop.ts";

const POR_PAGINA = 100;
// A loja só entrega os últimos 30 dias. Um a menos, para não pedir o dia que ela já está apagando
const DIAS = 29;

/** Relê os 29 dias a cada vez: o carrinho antigo ainda pode virar compra. Nenhum contato é pedido. */
export const carrinhos: Tarefa = {
  fonte: "nuvemshop-carrinhos",
  intervaloMin: 175,
  configurada: pedidos.configurada,
  async executar(ctx, cursor) {
    const { desde, pagina } = cursor ? JSON.parse(cursor) : { desde: new Date(ctx.agora().getTime() - DIAS * DIA).toISOString(), pagina: 1 };
    const lista = await consultarLoja(ctx, "checkouts", {
      created_at_min: desde, fields: "id,created_at,completed_at,total,products", per_page: String(POR_PAGINA), page: String(pagina),
    });
    if (!Array.isArray(lista)) throw new ErroServico("nuvemshop", "formato");
    const lidos = JSON.stringify(lista.map((c) => {
      const concluido = c.completed_at?.date ?? c.completed_at;
      return {
        id: identificador(c.id), criadoEm: momento(c.created_at), valor: centavos(c.total), concluidoEm: concluido ? momento(concluido) : null,
        itens: (Array.isArray(c.products) ? c.products : []).map((p: any) => ({ peca: String(p.product_id ?? ""), nome: String(p.name ?? "Produto sem nome").slice(0, 200), quantidade: numero(p.quantity) })),
      };
    }));
    const campo = (nome: string) => `json_extract(value, '$.${nome}')`;
    await ctx.banco.prepare(`
      insert into carrinhos (id, criado_em, valor, concluido_em, itens) select ${["id", "criadoEm", "valor", "concluidoEm", "itens"].map(campo).join(", ")} from json_each(?) where true
      on conflict (id) do update set valor = excluded.valor, itens = excluded.itens, concluido_em = coalesce(excluded.concluido_em, carrinhos.concluido_em)`).bind(lidos).run();
    const terminou = lista.length < POR_PAGINA;
    return { cursor: terminou ? null : JSON.stringify({ desde, pagina: pagina + 1 }), terminou };
  },
};
