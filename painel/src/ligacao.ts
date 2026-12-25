import type { Contexto } from "./tipos.ts";
import { DIA, diaDe, inicioDoDia, somarDias } from "./datas.ts";
import { ErroCampo } from "./http.ts";
import { VENDIDOS, ler } from "./somas.ts";

export interface PecaDoCatalogo { id: string; nome: string; foto: string | null }
const DO_CATALOGO = "instr(p.id, ':') = 0";
const MAXIMO_SUGESTOES = 5;
const MAXIMO_BUSCA = 20;
const MAXIMO_POR_POST = 30;
const JANELA_DIAS = 7;

/** Só letras e números, sem acento, com um espaço em volta de cada palavra. */
const palavras = (texto: string) => ` ${texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
/** "Camiseta Samurai Vegeta - Dragon Ball" vira "vegeta". */
const personagem = (nome: string) => palavras(palavras(nome.replace(/ - [^-]*$/, "")).replace(/ (camis\w*|over|size|oversized?|samurai|tradicional)(?= )/g, " "));

const catalogo = (ctx: Contexto) => ler<PecaDoCatalogo>(ctx, `select p.id, p.nome, p.foto from pecas p where ${DO_CATALOGO} order by p.nome, p.id`);

export async function buscarPecas(ctx: Contexto, busca: string): Promise<PecaDoCatalogo[]> {
  const partes = palavras(busca).trim().split(" ").filter(Boolean);
  if (!partes.length) return [];
  return (await catalogo(ctx)).filter((p) => partes.every((parte) => palavras(p.nome).includes(parte))).slice(0, MAXIMO_BUSCA);
}

/** Unidades vendidas das peças antes e a partir do post, com o mesmo número de dias de cada lado. */
async function comparar(ctx: Contexto, post: string, publicadoEm: string) {
  const dia = diaDe(publicadoEm);
  const passados = (Date.parse(diaDe(ctx.agora())) - Date.parse(dia)) / DIA + 1;
  const dias = Math.min(JANELA_DIAS, passados);
  const [antes, inicio, fim] = [somarDias(dia, -dias), dia, somarDias(dia, dias)].map(inicioDoDia);
  const [r] = await ler<{ primeiro: string | null; antes: number; depois: number }>(ctx, `
    select (select min(pago_em) from pedidos) as primeiro,
      coalesce(sum(i.quantidade) filter (where o.pago_em < ?3), 0) as antes, coalesce(sum(i.quantidade) filter (where o.pago_em >= ?3), 0) as depois
    from itens i join pedidos o on o.id = i.pedido_id
    where ${VENDIDOS} and o.pago_em >= ?2 and o.pago_em < ?4 and i.peca_id in (select peca_id from posts_pecas where post_id = ?1)`, post, antes, inicio, fim);
  // Antes do primeiro pedido do painel, zero seria falso
  return dias < 1 || !r.primeiro || diaDe(r.primeiro) > diaDe(antes) ? null : { dias, antes: r.antes, depois: r.depois };
}

export async function pecasDoPost(ctx: Contexto, post: { id: string; titulo: string | null; publicado_em: string | null }) {
  const [pecas, todas] = await Promise.all([
    ler<PecaDoCatalogo>(ctx, "select p.id, p.nome, p.foto from posts_pecas l join pecas p on p.id = l.peca_id where l.post_id = ? order by p.nome", post.id), catalogo(ctx),
  ]);
  const titulo = palavras(post.titulo ?? "");
  const sugestoes = todas.filter((p) => {
    const nome = personagem(p.nome);
    return nome.trim().length >= 3 && titulo.includes(nome) && !pecas.some((ligada) => ligada.id === p.id);
  }).slice(0, MAXIMO_SUGESTOES);
  return { pecas, sugestoes, vendas: pecas.length && post.publicado_em ? await comparar(ctx, post.id, post.publicado_em) : null };
}

export const postsDaPeca = (ctx: Contexto, peca: string) => ler<Record<string, unknown>>(ctx, `
  select p.id, p.rede, p.titulo, p.publicado_em as publicadoEm,
    (select m.views from medidas m where m.post_id = p.id and m.views is not null order by m.dia desc limit 1) as views
  from posts_pecas l join posts p on p.id = l.post_id where l.peca_id = ? order by p.publicado_em desc, p.id`, peca);

/** A lista enviada passa a ser a do post. Quem já estava ligada mantém o autor e a data. */
export async function ligarPecas(ctx: Contexto, corpo: Record<string, unknown>, email: string): Promise<void> {
  const { post, pecas } = corpo;
  if (typeof post !== "string" || !(await ler(ctx, "select 1 from posts where id = ?", post)).length) throw new ErroCampo("post", "Post não encontrado.");
  if (!Array.isArray(pecas) || pecas.some((p) => typeof p !== "string")) throw new ErroCampo("pecas", "Lista de peças inválida.");
  if (pecas.length > MAXIMO_POR_POST) throw new ErroCampo("pecas", `Um post aceita até ${MAXIMO_POR_POST} peças.`);
  const lista = JSON.stringify([...new Set(pecas)]);
  const [{ faltam }] = await ler<{ faltam: number }>(ctx, `select count(*) as faltam from json_each(?) n where not exists (select 1 from pecas p where p.id = n.value and ${DO_CATALOGO})`, lista);
  if (faltam) throw new ErroCampo("pecas", "Uma das peças não está no catálogo do site.");
  await ctx.banco.batch([
    ctx.banco.prepare("delete from posts_pecas where post_id = ? and peca_id not in (select value from json_each(?))").bind(post, lista),
    ctx.banco.prepare("insert or ignore into posts_pecas (post_id, peca_id, criado_por, criado_em) select ?, value, ?, ? from json_each(?)").bind(post, email, ctx.agora().toISOString(), lista),
  ]);
}
