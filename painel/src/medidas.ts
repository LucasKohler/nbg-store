import type { Contexto } from "./tipos.ts";
import { DIA, diaDe } from "./datas.ts";

export const METRICAS = ["views", "curtidas", "comentarios", "compartilhamentos", "salvos", "alcance", "tempo_medio",
  // Só o Instagram informa: somam anúncios e Facebook. As de cima não contam anúncio
  "views_com_anuncio", "alcance_com_anuncio", "curtidas_com_anuncio", "comentarios_com_anuncio"] as const;
export type Metrica = (typeof METRICAS)[number];
export interface Leitura {
  id: string;
  rede: "youtube" | "instagram" | "tiktok";
  publicadoEm: string | null;
  titulo: string | null;
  link: string;
  /** 'reel', 'carrossel', 'foto', 'video', 'ate_3min' ou 'mais_3min' */
  formato?: string | null;
  /** Métrica que a rede não informou fica de fora ou nula, nunca zero. */
  metricas: Partial<Record<Metrica, number | null>>;
  /** Faltou uma parte por erro: o que veio é gravado, e o post é lido de novo no próximo ciclo. */
  incompleta?: boolean;
}

const RECENTE_MS = 90 * DIA;
const campo = (nome: string) => `json_extract(value, '$.${nome}')`;

/** Número informado pela rede, ou null. Os contadores do YouTube vêm em texto. */
export function contador(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const lido = Number(valor);
  return Number.isFinite(lido) && lido >= 0 ? Math.round(lido) : null;
}

/** Com autor, os números foram enviados por alguém: o que ficou vazio não apaga o que já entrou no mesmo dia. */
export async function gravarLeituras(ctx: Contexto, leituras: Leitura[], autor: string | null = null): Promise<void> {
  if (!leituras.length) return;
  const agora = ctx.agora();
  const dados = JSON.stringify(leituras);
  await ctx.banco.batch([
    ctx.banco.prepare(`
      insert into posts (id, rede, publicado_em, titulo, link, formato, lido_em)
      select ${["id", "rede", "publicadoEm", "titulo", "link", "formato"].map(campo).join(", ")}, case when ${campo("incompleta")} then null else ? end from json_each(?) where true
      on conflict (id) do update set
        publicado_em = coalesce(excluded.publicado_em, posts.publicado_em), titulo = coalesce(excluded.titulo, posts.titulo),
        link = excluded.link, formato = coalesce(excluded.formato, posts.formato), lido_em = excluded.lido_em`).bind(agora.toISOString(), dados),
    ctx.banco.prepare(`
      insert into medidas (post_id, dia, ${METRICAS.join(", ")}, digitado_por)
      select ${campo("id")}, ?, ${METRICAS.map((m) => campo(`metricas.${m}`)).join(", ")}, ? from json_each(?) where true
      on conflict (post_id, dia) do update set
        ${METRICAS.map((m) => `${m} = ${autor ? `coalesce(excluded.${m}, medidas.${m})` : `excluded.${m}`}`).join(", ")}, digitado_por = excluded.digitado_por`,
    ).bind(diaDe(agora), autor, dados),
  ]);
}

/** Dos posts listados, quais ler agora: até 90 dias, todo dia; mais antigos, uma vez por semana. */
export async function filtrarParaLer<T extends { id: string; publicadoEm: string }>(ctx: Contexto, posts: T[]): Promise<T[]> {
  const agora = ctx.agora();
  const { results = [] } = await ctx.banco.prepare(
    "select id, lido_em from posts where id in (select value from json_each(?))",
  ).bind(JSON.stringify(posts.map((p) => p.id))).all<{ id: string; lido_em: string | null }>();
  const lidos = new Map(results.map((p) => [p.id, p.lido_em]));
  return posts.filter((post) => {
    const lido = lidos.get(post.id);
    if (!lido) return true;
    if (agora.getTime() - Date.parse(post.publicadoEm) <= RECENTE_MS) return diaDe(lido) !== diaDe(agora);
    // Seis dias: a leitura roda a cada 23 horas e não pode passar de sete
    return agora.getTime() - Date.parse(lido) >= 6 * DIA;
  });
}

export interface MedidaDaConta { dia: string; metrica: string; /** Uma parte do número, como a idade */ recorte?: string; valor: number | null }

/** O que a rede não informou fica de fora, e nunca vira zero. */
export async function gravarContas(ctx: Contexto, rede: string, medidas: MedidaDaConta[]): Promise<void> {
  const dados = JSON.stringify(medidas.filter((m) => m.valor !== null).map((m) => ({ recorte: "", ...m })));
  // A divisão nova do dia troca a anterior inteira: um grupo que saiu dela não pode ficar
  await ctx.banco.batch([ctx.banco.prepare(`
    delete from medidas_conta where rede = ? and recorte <> '' and (dia, metrica) in (select ${campo("dia")}, ${campo("metrica")} from json_each(?) where ${campo("recorte")} <> '')`).bind(rede, dados),
  ctx.banco.prepare(`
    insert into medidas_conta (rede, dia, metrica, recorte, valor) select ?, ${["dia", "metrica", "recorte", "valor"].map(campo).join(", ")} from json_each(?) where true
    on conflict (rede, metrica, recorte, dia) do update set valor = excluded.valor`).bind(rede, dados)]);
}
