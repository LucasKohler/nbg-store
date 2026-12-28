import type { Contexto, Pendencia, Situacao } from "./tipos.ts";
import { ratear, soma } from "./calculo.ts";

/** Entram em vendas: pagos e não cancelados. */
export const VENDIDOS = "o.pago_em is not null and o.situacao not in ('pendente', 'cancelado')";
/** Período (?1 a ?2, sem incluir o fim) e canal (?3, vazio são todos). */
export const NO_PERIODO = `${VENDIDOS} and o.pago_em >= ?1 and o.pago_em < ?2 and (?3 = '' or o.canal = ?3)`;

export interface Pedido {
  id: string; canal: string; numero: string; situacao: Situacao; criado_em: string; pago_em: string | null; enviado_em: string | null; entregue: number | null;
  receita: number; estornado: number | null; frete_cliente: number | null; frete_loja: number | null; frete_digitado: number | null;
  forma_pagamento: string | null; parcelas: number | null; taxa_estimada: number | null; taxa_confirmada: number | null;
  embalagem: number | null; imposto: number | null; lucro: number | null; pendencias: string;
}
export interface Item {
  pedido_id: string; linha: number; peca_id: string; variacao: string | null; quantidade: number; valor: number;
  custo: number | null; voltou: number; nome: string; tipo: string | null; serie: string | null;
}

/** Null = falta o frete do cliente ou o valor do estorno, e não dá para saber quanto foi das peças. */
export function vendido(p: Pedido): number | null {
  if (p.situacao === "cancelado") return 0;
  return p.frete_cliente === null || p.estornado === null ? null : Math.max(0, p.receita - p.estornado);
}
export const margem = (lucro: number, receita: number) => (receita > 0 ? lucro / receita : null);
/** Lucro de um grupo de pedidos. Com todos incompletos, não há o que somar. */
export const lucroDe = (t: { pedidos: number; lucro: number; incompletos: { total: number } }) => (t.pedidos && t.incompletos.total === t.pedidos ? null : t.lucro);
export const taxaDe = (p: Pedido) => p.taxa_confirmada ?? p.taxa_estimada;

export async function ler<T>(ctx: Contexto, sql: string, ...valores: unknown[]): Promise<T[]> {
  return (await ctx.banco.prepare(sql).bind(...valores).all<T>()).results ?? [];
}

/** Pedidos e itens do período. O lote do D1 lê os dois no mesmo instante, para contarem a mesma história. */
export async function lerVendas(ctx: Contexto, de: string, ate: string, canal: string): Promise<{ pedidos: Pedido[]; itens: Map<string, Item[]> }> {
  const [a, b] = await ctx.banco.batch([
    ctx.banco.prepare(`select * from pedidos o where ${NO_PERIODO}`).bind(de, ate, canal),
    ctx.banco.prepare(`
      select i.*, p.nome, p.tipo, p.serie from itens i join pecas p on p.id = i.peca_id join pedidos o on o.id = i.pedido_id
      where ${NO_PERIODO} order by i.pedido_id, i.linha`).bind(de, ate, canal),
  ]);
  const itens = new Map<string, Item[]>();
  for (const item of (b.results ?? []) as unknown as Item[]) {
    const lista = itens.get(item.pedido_id);
    if (lista) lista.push(item);
    else itens.set(item.pedido_id, [item]);
  }
  return { pedidos: (a.results ?? []) as unknown as Pedido[], itens };
}

/** Totais de vários pedidos. `conta` só tem os completos, e as linhas dela somam o lucro. */
export function somarPedidos(pedidos: Pedido[], itens: Map<string, Item[]>) {
  const completos = pedidos.filter((p) => p.lucro !== null);
  const incompletos = pedidos.filter((p) => p.lucro === null);
  const motivos: Partial<Record<Pendencia, number>> = {};
  for (const p of incompletos) for (const motivo of JSON.parse(p.pendencias) as Pendencia[]) motivos[motivo] = (motivos[motivo] ?? 0) + 1;
  const total = (valor: (p: Pedido) => number | null) => soma(completos.map((p) => valor(p)!));
  const lucro = total((p) => p.lucro);
  const receitaCompleta = total(vendido);
  const conhecidos = pedidos.map(vendido).filter((v) => v !== null);
  // Com pedido no período e nenhum valor conhecido, zero seria falso
  const vendas = pedidos.length && !conhecidos.length ? null : soma(conhecidos);
  return {
    vendas, pedidos: pedidos.length, medio: conhecidos.length ? Math.round(vendas! / conhecidos.length) : null,
    lucro, receitaCompleta, margem: margem(lucro, receitaCompleta),
    incompletos: { total: incompletos.length, motivos },
    conta: {
      pecas: total((p) => p.receita), freteCliente: total((p) => p.frete_cliente), estorno: -total((p) => p.estornado) || 0,
      taxas: -total(taxaDe) || 0, custo: -total((p) => soma((itens.get(p.id) ?? []).map((i) => i.custo!))) || 0,
      embalagem: -total((p) => p.embalagem) || 0, freteLoja: -total((p) => p.frete_loja ?? p.frete_digitado) || 0, imposto: -total((p) => p.imposto) || 0,
    },
    taxasEstimadas: completos.filter((p) => p.taxa_confirmada === null).length,
  };
}

const nova = () => ({ unidades: 0, receita: 0, lucro: 0, custo: 0, receitaCompleta: 0, incompletas: 0, semVendas: 0 });
export type Totais = ReturnType<typeof nova>;
export type Peca = Totais & { id: string; nome: string; tipo: string | null; serie: string | null };

export function somarPecas(pedidos: Pedido[], itens: Map<string, Item[]>): Peca[] {
  const pecas = new Map<string, Peca>();
  for (const pedido of pedidos) {
    const doPedido = itens.get(pedido.id) ?? [];
    const valores = doPedido.map((i) => i.valor);
    const vendas = vendido(pedido);
    const receitas = ratear(vendas ?? 0, valores);
    // O que é do pedido inteiro (frete, taxa, embalagem, imposto, estorno) se divide pela receita de cada item
    const comum = pedido.lucro === null ? null : ratear(pedido.lucro - soma(doPedido.map((i) => i.valor - i.custo!)), valores);
    doPedido.forEach((item, i) => {
      const peca = pecas.get(item.peca_id) ?? { ...nova(), id: item.peca_id, nome: item.nome, tipo: item.tipo, serie: item.serie };
      pecas.set(item.peca_id, peca);
      peca.unidades += item.quantidade;
      peca.receita += receitas[i];
      if (vendas === null) peca.semVendas += item.quantidade;
      if (comum) {
        peca.lucro += item.valor - item.custo! + comum[i];
        peca.custo += item.custo!;
        peca.receitaCompleta += receitas[i];
      } else peca.incompletas += item.quantidade;
    });
  }
  return [...pecas.values()].sort((a, b) => b.lucro - a.lucro || b.receita - a.receita);
}

export function totalizar(pecas: Totais[]): Totais {
  const totais = nova();
  for (const peca of pecas) for (const campo of Object.keys(totais) as (keyof Totais)[]) totais[campo] += peca[campo];
  return totais;
}

/** Sem nenhum pedido com o dado, "R$ 0,00" seria falso. */
export function mostrar<T extends Totais>({ receitaCompleta, custo, ...p }: T) {
  return {
    ...p, receita: p.semVendas === p.unidades && p.unidades ? null : p.receita,
    lucro: p.incompletas === p.unidades && p.unidades ? null : p.lucro, margem: margem(p.lucro, receitaCompleta),
  };
}
