import type { Contexto } from "./tipos.ts";
import { enfileirar } from "./recalculo.ts";

export const CANAIS: Record<string, string> = { shopee: "Shopee", tiktok_shop: "TikTok Shop" };
export const chaveDoNome = (nome: string) => nome.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Peças do site pelo nome. Nome repetido no site vira nulo, porque não dá para saber qual é.
 * Peça que entrou por outro canal antes do catálogo passa a ser a do site, com o tipo e o custo dados à mão.
 */
export async function ligarPecas(ctx: Contexto): Promise<Map<string, string | null>> {
  const { results = [] } = await ctx.banco.prepare("select id, nome from pecas").all<{ id: string; nome: string }>();
  const doSite = new Map<string, string | null>();
  for (const { id, nome } of results) {
    if (!id.includes(":")) doSite.set(chaveDoNome(nome), doSite.has(chaveDoNome(nome)) ? null : id);
  }
  const trocas = results.filter(({ id }) => Object.hasOwn(CANAIS, id.split(":")[0]))
    .map(({ id, nome }) => ({ de: id, para: doSite.get(chaveDoNome(nome)) })).filter((t) => t.para);
  if (!trocas.length) return doSite;
  const lista = JSON.stringify(trocas);
  const troca = "(select json_extract(value, '$.de') as de, json_extract(value, '$.para') as para from json_each(?))";
  await ctx.banco.batch([
    enfileirar(ctx, `select min(o.pago_em) as desde from ${troca} t join itens i on i.peca_id in (t.de, t.para) join pedidos o on o.id = i.pedido_id`, lista),
    ctx.banco.prepare(`
      insert into custos (alvo, valor, vale_desde, criado_por, criado_em)
      select 'peca:' || t.para, c.valor, c.vale_desde, c.criado_por, c.criado_em from ${troca} t join custos c on c.alvo = 'peca:' || t.de
      where not exists (select 1 from custos p where p.alvo = 'peca:' || t.para) order by c.id`).bind(lista),
    ctx.banco.prepare(`
      update pecas set tipo = a.tipo, tipo_manual = 1, ajustado_por = a.ajustado_por
      from ${troca} t join pecas a on a.id = t.de where pecas.id = t.para and a.tipo_manual = 1 and pecas.tipo_manual = 0`).bind(lista),
    ctx.banco.prepare(`
      update pedidos set versao = versao + 1, lucro = null, pendencias = '[]'
      where id in (select i.pedido_id from itens i join ${troca} t on t.de = i.peca_id)`).bind(lista),
    ctx.banco.prepare(`update itens set peca_id = t.para from ${troca} t where itens.peca_id = t.de`).bind(lista),
    ctx.banco.prepare(`delete from pecas where id in (select de from ${troca})`).bind(lista),
  ]);
  return doSite;
}
