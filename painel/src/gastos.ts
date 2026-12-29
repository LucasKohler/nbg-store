import type { Centavos, Contexto } from "./tipos.ts";
import { soma } from "./calculo.ts";
import { somarDias } from "./datas.ts";
import { ler, lucroDe, margem } from "./somas.ts";
import type { somarPedidos } from "./somas.ts";

export const PLATAFORMAS: Record<string, string> = { meta: "Meta", google: "Google", tiktok: "TikTok", shopee: "Shopee", outra: "Outra" };

/** Cada gravação é um registro novo: no mês vale o mais recente daquele nome. */
export interface Fixo { id: number; nome: string; valor: Centavos; vale_desde: string; criado_por: string; criado_em: string }
export interface Anuncio { id: number; plataforma: string; de: string; ate: string; valor: Centavos; criado_por: string; criado_em: string }
export interface Lancados { fixos: Fixo[]; anuncios: Anuncio[] }
export interface Gastos {
  fixos: { nome: string; valor: Centavos }[]; anuncios: { plataforma: string; valor: Centavos }[];
  totalFixos: Centavos; totalAnuncios: Centavos;
  /** Dias do período e dos meses que ele toca: "24 de 31 dias". */
  dias: number; diasDosMeses: number;
}

const diaDoMes = (dia: string) => Number(dia.slice(8));
/** Último dia de 'AAAA-MM'. */
export const fimDoMes = (mes: string) => somarDias(`${somarDias(`${mes}-28`, 4).slice(0, 7)}-01`, -1);
export const chaveDoNome = (nome: string) => nome.trim().replace(/\s+/g, " ").toLowerCase();

/** Parte dos dias `a` a `b` (a partir de 1) de um valor que cobre `n` dias. Partes seguidas somam o valor cheio. */
export function parteDosDias(valor: Centavos, a: number, b: number, n: number): Centavos {
  return Math.round((valor * b) / n) - Math.round((valor * (a - 1)) / n);
}

/**
 * `anuncios` é o que entra na conta. No mês em que a Meta informou gasto, o digitado como Meta fica de fora, para não
 * contar duas vezes. O que foi gasto por outra conta entra como "Outra". `digitados` traz todos, para a tela.
 */
export async function lerLancados(ctx: Contexto): Promise<Lancados & { digitados: Anuncio[] }> {
  const [fixos, digitados, lidos] = await Promise.all([
    ler<Fixo>(ctx, "select * from gastos_fixos order by vale_desde, id"),
    ler<Anuncio>(ctx, "select id, plataforma, de, ate, valor, criado_por, criado_em from anuncios where apagado_em is null order by de, id"),
    ler<{ dia: string; valor: Centavos }>(ctx, "select dia, sum(valor) as valor from gasto_meta where valor > 0 group by dia order by dia"),
  ]);
  const mesesLidos = new Set(lidos.map((l) => l.dia.slice(0, 7)));
  const daMeta = lidos.map(({ dia, valor }): Anuncio => ({ id: 0, plataforma: "meta", de: dia, ate: dia, valor, criado_por: "", criado_em: "" }));
  return { fixos, digitados, anuncios: [...digitados.filter((a) => a.plataforma !== "meta" || !mesesLidos.has(a.de.slice(0, 7))), ...daMeta] };
}

/** O registro de cada nome que vale no mês, inclusive o encerrado. Mapa vazio = nada cadastrado até ali. */
export function fixosDoMes(fixos: Fixo[], mes: string): Map<string, Fixo> {
  const validos = new Map<string, Fixo>();
  for (const f of fixos) if (f.vale_desde <= mes) validos.set(chaveDoNome(f.nome), f);
  return validos;
}

/** Devolve o primeiro mês do período sem gasto fixo cadastrado, se houver: com ele, o lucro final seria falso. */
export function somarGastos({ fixos, anuncios }: Lancados, de: string, ate: string): Gastos | string {
  const porNome = new Map<string, { nome: string; valor: Centavos }>();
  let [dias, diasDosMeses] = [0, 0];
  for (let inicio = de; inicio <= ate; inicio = somarDias(fimDoMes(inicio.slice(0, 7)), 1)) {
    const mes = inicio.slice(0, 7);
    const fim = fimDoMes(mes);
    const [a, b, n] = [diaDoMes(inicio), diaDoMes(ate < fim ? ate : fim), diaDoMes(fim)];
    const doMes = fixosDoMes(fixos, mes);
    if (!doMes.size) return mes;
    for (const [chave, f] of doMes) {
      const antes = porNome.get(chave)?.valor ?? 0;
      porNome.set(chave, { nome: f.nome, valor: antes + parteDosDias(f.valor, a, b, n) });
    }
    dias += b - a + 1;
    diasDosMeses += n;
  }
  const porPlataforma = new Map<string, Centavos>();
  for (const x of anuncios) {
    if (x.ate < de || x.de > ate) continue;
    // As datas de um lançamento ficam no mesmo mês, então o dia do mês basta
    const primeiro = diaDoMes(x.de) - 1;
    const valor = parteDosDias(x.valor, diaDoMes(x.de > de ? x.de : de) - primeiro, diaDoMes(x.ate < ate ? x.ate : ate) - primeiro, diaDoMes(x.ate) - primeiro);
    porPlataforma.set(x.plataforma, (porPlataforma.get(x.plataforma) ?? 0) + valor);
  }
  const listaFixos = [...porNome.values()].filter((f) => f.valor);
  const listaAnuncios = [...porPlataforma].map(([plataforma, valor]) => ({ plataforma, valor }));
  return {
    fixos: listaFixos, anuncios: listaAnuncios, dias, diasDosMeses,
    totalFixos: soma(listaFixos.map((f) => f.valor)), totalAnuncios: soma(listaAnuncios.map((x) => x.valor)),
  };
}

/** Junta os gastos à soma dos pedidos. Num canal só não há lucro final: os gastos são da loja inteira. */
export function comGastos<T extends ReturnType<typeof somarPedidos>>(total: T, lancados: Lancados, de: string, ate: string, canal: string) {
  const somados = canal ? null : somarGastos(lancados, de, ate);
  const [gastos, faltaGasto] = typeof somados === "string" ? [null, somados] : [somados, null];
  const lucro = lucroDe(total);
  const lucroFinal = gastos && lucro !== null ? lucro - gastos.totalAnuncios - gastos.totalFixos : null;
  return {
    ...total, gastos, faltaGasto, lucroFinal,
    margemFinal: lucroFinal === null ? null : margem(lucroFinal, total.receitaCompleta),
  };
}
