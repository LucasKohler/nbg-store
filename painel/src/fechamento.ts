import type { Contexto } from "./tipos.ts";
import { fimDoMes } from "./gastos.ts";
import type { comGastos } from "./gastos.ts";
import { ler } from "./somas.ts";

export type Total = ReturnType<typeof comGastos>;
/** `versao` muda se o formato mudar, para os meses antigos continuarem legíveis. */
export type Fechado = Total & { versao: 1 };
export interface Fechamento { mes: string; dados: Fechado; por: string; em: string }

/** Só os fechamentos em vigor, por mês. */
export async function lerFechamentos(ctx: Contexto): Promise<Map<string, Fechamento>> {
  const linhas = await ler<{ mes: string; dados: string; fechado_por: string; fechado_em: string }>(ctx,
    "select mes, dados, fechado_por, fechado_em from fechamentos where reaberto_em is null");
  return new Map(linhas.map((l) => [l.mes, { mes: l.mes, dados: JSON.parse(l.dados), por: l.fechado_por, em: l.fechado_em }]));
}

/** 'AAAA-MM' se o período é aquele mês inteiro. */
export function mesInteiro(de: string, ate: string): string | null {
  const mes = de.slice(0, 7);
  return de === `${mes}-01` && ate === fimDoMes(mes) ? mes : null;
}

const doResultado = (t: Total) => JSON.stringify([
  t.vendas, t.pedidos, t.lucro, t.lucroFinal, t.incompletos.total, Object.values(t.conta), t.gastos?.totalFixos, t.gastos?.totalAnuncios,
]);
/** O que a conta de hoje daria, se já não for a mesma que foi guardada. */
export function diferenca(fechado: Fechado, hoje: Total): { lucroFinal: number | null } | null {
  return doResultado(fechado) === doResultado(hoje) ? null : { lucroFinal: hoje.lucroFinal };
}

/** Troca a conta de hoje pela guardada, quando o mês está fechado. */
export function comFechamento(hoje: Total, fechado: Fechamento | undefined) {
  if (!fechado) return { ...hoje, fechamento: null };
  return { ...fechado.dados, fechamento: { em: fechado.em, por: fechado.por, diferenca: diferenca(fechado.dados, hoje) } };
}
