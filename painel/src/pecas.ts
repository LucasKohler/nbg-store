import type { Contexto, ResultadoBanco, Sentenca } from "./tipos.ts";
import { enfileirar } from "./recalculo.ts";

export const CANAIS: Record<string, string> = { shopee: "Shopee", tiktok_shop: "TikTok Shop" };
export const chaveDoNome = (nome: string) => nome.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** As peças do site e os nomes delas: serve para saber se o catálogo lido ainda vale. */
export const CATALOGO = "(select json_group_array(id || ' ' || nome) from (select id, nome from pecas where instr(id, ':') = 0 order by id))";

export interface Pecas {
  catalogo: string;
  /** Peça do site pelo nome. Nome repetido no site é nulo, porque não dá para saber qual é. */
  doSite: Map<string, string | null>;
  /** Peças que entraram por outro canal antes do catálogo, e a do site que fica no lugar. */
  trocas: Map<string, string>;
  /** Resultado das consultas pedidas junto, todas do mesmo instante. */
  outras: ResultadoBanco[];
}

export async function lerPecas(ctx: Contexto, consultas: Sentenca[] = []): Promise<Pecas> {
  const [lidas, digital, ...outras] = await ctx.banco.batch([
    ctx.banco.prepare("select id, nome from pecas"), ctx.banco.prepare(`select ${CATALOGO} as catalogo`), ...consultas,
  ]);
  const pecas = (lidas.results ?? []) as { id: string; nome: string }[];
  const { catalogo } = digital.results![0] as { catalogo: string };
  const doSite = new Map<string, string | null>();
  for (const { id, nome } of pecas) {
    if (!id.includes(":")) doSite.set(chaveDoNome(nome), doSite.has(chaveDoNome(nome)) ? null : id);
  }
  const trocas = new Map<string, string>();
  for (const { id, nome } of pecas) {
    const para = doSite.get(chaveDoNome(nome));
    if (para && Object.hasOwn(CANAIS, id.split(":")[0])) trocas.set(id, para);
  }
  return { catalogo, doSite, trocas, outras };
}

/**
 * Sentenças que juntam as peças de outros canais às do site, para ir em um lote só.
 * Sem custo próprio no site, vão os dados à mão nos outros canais: na mesma data, vale o último digitado, como em Ajustes.
 * O tipo dado à mão só vai se os canais concordarem.
 */
export function ligar(ctx: Contexto, trocas: Map<string, string>): Sentenca[] {
  if (!trocas.size) return [];
  const lista = JSON.stringify([...trocas].map(([de, para]) => ({ de, para })));
  const troca = "(select json_extract(value, '$.de') as de, json_extract(value, '$.para') as para from json_each(?))";
  return [
    enfileirar(ctx, `select min(o.pago_em) as desde from ${troca} t join itens i on i.peca_id in (t.de, t.para) join pedidos o on o.id = i.pedido_id`, lista),
    ctx.banco.prepare(`
      insert into custos (alvo, valor, vale_desde, criado_por, criado_em)
      select 'peca:' || t.para, c.valor, c.vale_desde, c.criado_por, c.criado_em from ${troca} t join custos c on c.alvo = 'peca:' || t.de
      where not exists (select 1 from custos p where p.alvo = 'peca:' || t.para) order by c.id`).bind(lista),
    ctx.banco.prepare(`
      update pecas set tipo = a.tipo, tipo_manual = 1, ajustado_por = a.ajustado_por
      from (select t.para, min(p.tipo) as tipo, min(p.ajustado_por) as ajustado_por from ${troca} t join pecas p on p.id = t.de
        where p.tipo_manual = 1 group by t.para having count(distinct p.tipo) = 1) a
      where pecas.id = a.para and pecas.tipo_manual = 0`).bind(lista),
    ctx.banco.prepare(`
      update pedidos set versao = versao + 1, lucro = null, pendencias = '[]'
      where id in (select i.pedido_id from itens i join ${troca} t on t.de = i.peca_id)`).bind(lista),
    ctx.banco.prepare(`update itens set peca_id = t.para from ${troca} t where itens.peca_id = t.de`).bind(lista),
    ctx.banco.prepare(`delete from pecas where id in (select de from ${troca})`).bind(lista),
  ];
}
