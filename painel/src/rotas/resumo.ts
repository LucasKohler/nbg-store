import type { Contexto } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { DIA, diaDe, inicioDoDia, somarDias, somarMeses } from "../datas.ts";
import { comFechamento, lerFechamentos, mesInteiro } from "../fechamento.ts";
import { NOMES } from "../fila.ts";
import { comGastos, fimDoMes, lerLancados } from "../gastos.ts";
import { lerCanal, periodo } from "../http.ts";
import { CANAIS } from "../pecas.ts";
import { regraDaTaxa } from "../recalculo.ts";
import type { Pedido } from "../somas.ts";
import { VENDIDOS, ler, lerVendas, lucroDe, mostrar, somarPecas, somarPedidos, taxaDe, vendido } from "../somas.ts";
import { TAREFAS } from "../tarefas.ts";
import { viewsPorDia } from "./conteudo.ts";

const MESES = 6;

/** Os mesmos dias do mês anterior, se o período começa no dia 1 e fica nele; os mesmos do ano anterior, se começa em janeiro; senão, os dias logo antes. */
export function periodoAnterior(de: string, ate: string): { de: string; ate: string } {
  if (de.endsWith("-01") && de.slice(0, 7) === ate.slice(0, 7)) {
    const fim = somarDias(de, -1);
    const mesInteiro = somarDias(ate, 1).endsWith("-01");
    return { de: `${fim.slice(0, 8)}01`, ate: mesInteiro || ate.slice(8) > fim.slice(8) ? fim : fim.slice(0, 8) + ate.slice(8) };
  }
  if (de.endsWith("-01-01") && de.slice(0, 4) === ate.slice(0, 4)) {
    const passado = Number(de.slice(0, 4)) - 1;
    return { de: `${passado}-01-01`, ate: `${passado}${ate.slice(4) === "-02-29" ? "-02-28" : ate.slice(4)}` };
  }
  const dias = (Date.parse(ate) - Date.parse(de)) / DIA + 1;
  return { de: somarDias(de, -dias), ate: somarDias(de, -1) };
}

/** O painel não tem os pedidos de antes do primeiro mês lido. Comparar com um período que ele só viu em parte daria um aumento falso. */
export async function temHistorico(ctx: Contexto, desde: string, canal: string): Promise<boolean> {
  const [linha] = await ler<{ primeiro: string | null }>(ctx, "select min(pago_em) as primeiro from pedidos where ?1 = '' or canal = ?1", canal);
  return Boolean(linha.primeiro) && desde >= `${diaDe(linha.primeiro!).slice(0, 7)}-01`;
}

function porDia(pedidos: Pedido[], de: string, ate: string) {
  const dias = new Map<string, { dia: string; vendas: number | null; pedidos: number }>();
  for (let dia = de; dia <= ate; dia = somarDias(dia, 1)) dias.set(dia, { dia, vendas: 0, pedidos: 0 });
  for (const p of pedidos) {
    const linha = dias.get(diaDe(p.pago_em!))!;
    const valor = vendido(p);
    // O dia só fica sem dado se nenhum pedido dele tem o valor
    if (valor !== null) linha.vendas = (linha.vendas ?? 0) + valor;
    else if (!linha.pedidos) linha.vendas = null;
    linha.pedidos++;
  }
  return [...dias.values()];
}

/** Pedidos e taxa por forma de pagamento. Só o site informa a forma. */
function porForma(pedidos: Pedido[]) {
  const formas = new Map<string, Pedido[]>();
  for (const p of pedidos) {
    if (p.canal !== "site") continue;
    const regra = regraDaTaxa(p.forma_pagamento, p.parcelas) ?? "outro";
    formas.set(regra, [...(formas.get(regra) ?? []), p]);
  }
  return [...formas].map(([regra, lista]) => {
    const comTaxa = lista.filter((p) => taxaDe(p) !== null && p.frete_cliente !== null);
    const pago = soma(comTaxa.map((p) => p.receita + p.frete_cliente!));
    return {
      regra, pedidos: lista.length, taxa: pago ? soma(comTaxa.map((p) => taxaDe(p)!)) / pago : null,
      estimada: comTaxa.some((p) => p.taxa_confirmada === null),
    };
  }).sort((a, b) => b.pedidos - a.pedidos);
}

/** Pedidos por dia da semana (0 = domingo) e faixa de 4 horas, no fuso de São Paulo. */
function porHorario(pedidos: Pedido[]): number[][] {
  const mapa = Array.from({ length: 6 }, () => Array<number>(7).fill(0));
  for (const p of pedidos) {
    const local = new Date(Date.parse(p.criado_em) - 3 * 3600_000);
    mapa[Math.floor(local.getUTCHours() / 4)][local.getUTCDay()]++;
  }
  return mapa;
}

/**
 * Pedidos pagos que ainda não chegaram no cliente, de qualquer data.
 * Nem toda entrega é marcada na loja: depois de 30 dias do envio, o pedido conta como entregue.
 */
async function preverEntregas(ctx: Contexto, canal: string) {
  const limite = new Date(ctx.agora().getTime() - 30 * DIA).toISOString();
  const abertos = await ler<Pedido>(ctx, `
    select * from pedidos o where ${VENDIDOS} and (?1 = '' or o.canal = ?1)
      and (o.situacao = 'pago' or (o.situacao = 'enviado' and o.entregue is not 1 and coalesce(o.enviado_em, o.pago_em) >= ?2))`, canal, limite);
  const somar = (lista: Pedido[]) => {
    const total = somarPedidos(lista, new Map());
    return { pedidos: total.pedidos, vendas: total.vendas, lucro: lucroDe(total), incompletos: total.incompletos.total, semVendas: lista.filter((p) => vendido(p) === null).length };
  };
  const conhecidos = abertos.filter((p) => p.situacao === "pago" || p.entregue === 0);
  return {
    enviar: somar(conhecidos.filter((p) => p.situacao === "pago")), caminho: somar(conhecidos.filter((p) => p.situacao === "enviado")),
    total: somar(conhecidos), semInformacao: abertos.length - conhecidos.length,
  };
}

export async function resumo(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const canal = lerCanal(url);
  const hoje = diaDe(ctx.agora());
  const anterior = periodoAnterior(de, ate);
  const primeiroMes = somarMeses(hoje, 1 - MESES);
  // Uma leitura só, para o período, o anterior e os meses saírem do mesmo instante
  const inicio = [`${primeiroMes}-01`, anterior.de].sort()[0];
  const fim = [hoje, ate].sort()[1];
  const [comparavel, { pedidos, itens }, posts, views, estados, [fila], motivos, lancados, fechamentos, previsao] = await Promise.all([
    temHistorico(ctx, anterior.de, canal),
    lerVendas(ctx, inicioDoDia(inicio), inicioDoDia(somarDias(fim, 1)), canal),
    ler<{ publicado_em: string }>(ctx, "select publicado_em from posts where publicado_em >= ? and publicado_em < ?", inicioDoDia(de), inicioDoDia(somarDias(ate, 1))),
    viewsPorDia(ctx, de, ate, ""),
    ler<{ fonte: string; falhas: number; ultimo_erro: string | null; ultima_ok: string | null }>(ctx, "select * from tarefas"),
    ler<{ total: number; desde: string | null }>(ctx, "select count(*) as total, min(pago_em) as desde from pedidos where situacao = 'pago' and pago_em is not null"),
    ler<{ motivo: string; total: number; desde: string }>(ctx, `
      select m.value as motivo, count(*) as total, min(o.pago_em) as desde from pedidos o, json_each(o.pendencias) m
      where ${VENDIDOS} group by m.value order by total desc`),
    lerLancados(ctx),
    lerFechamentos(ctx),
    preverEntregas(ctx, canal),
  ]);

  const entre = (a: string, b: string) => pedidos.filter((p) => diaDe(p.pago_em!) >= a && diaDe(p.pago_em!) <= b);
  const agora = entre(de, ate);
  const antes = entre(anterior.de, anterior.ate);
  const dias = porDia(agora, de, ate).map((d) => ({ ...d, posts: posts.filter((p) => diaDe(p.publicado_em) === d.dia).length }));
  const tarefas = TAREFAS.filter((t) => t.intervaloMin !== null).map((t) => {
    const estado = estados.find((e) => e.fonte === t.fonte);
    const ultimaOk = estado?.ultima_ok ?? null;
    const atrasada = !ultimaOk || ctx.agora().getTime() - Date.parse(ultimaOk) > DIA;
    return {
      fonte: t.fonte, nome: NOMES[t.fonte], ultimaOk, erro: estado?.ultimo_erro ?? null,
      situacao: !t.configurada(ctx) ? "nao_configurada" : atrasada ? "atrasada" : estado!.falhas ? "falhando" : "ok",
    };
  });
  /** A conta do período, com os gastos. Mês inteiro já fechado, com todos os canais, vem do que foi guardado. */
  const conta = (lista: Pedido[], inicio: string, fim: string) => comFechamento(
    comGastos(somarPedidos(lista, itens), lancados, inicio, fim, canal), canal ? undefined : fechamentos.get(mesInteiro(inicio, fim) ?? ""));
  const contaAntes = conta(antes, anterior.de, anterior.ate);
  const meses = Array.from({ length: MESES }, (_, i) => somarMeses(hoje, 1 - MESES + i));
  const pecas = somarPecas(agora, itens).map(mostrar);
  return {
    hoje, periodo: { de, ate }, previsao,
    atual: conta(agora, de, ate),
    // Sem pedido no período anterior não há o que comparar: "+100%" seria falso
    antes: comparavel && contaAntes.pedidos ? { ...anterior, ...contaAntes, dias: porDia(antes, anterior.de, anterior.ate) } : null,
    dias, formas: porForma(agora), horarios: porHorario(agora),
    canais: ["site", ...Object.keys(CANAIS)].map((c) => ({ canal: c, ...somarPedidos(agora.filter((p) => p.canal === c), itens) })).filter((c) => c.pedidos),
    meses: meses.map((mes) => {
      const fim = mes === hoje.slice(0, 7) ? hoje : fimDoMes(mes);
      const total = conta(pedidos.filter((p) => diaDe(p.pago_em!).startsWith(mes)), `${mes}-01`, fim);
      // Mês sem pedido pode ser de antes da primeira leitura: só vira prejuízo se foi conferido e fechado
      const temConta = total.fechamento !== null || total.incompletos.total < total.pedidos;
      return { mes, lucro: temConta ? total.lucro : null, lucroFinal: temConta ? total.lucroFinal : null, faltaGasto: total.faltaGasto, pedidos: total.pedidos, incompletos: total.incompletos.total, fechado: Boolean(total.fechamento) };
    }),
    melhores: pecas.filter((p) => p.lucro !== null && p.lucro > 0).slice(0, 4),
    redes: ["instagram", "youtube", "tiktok"].map((rede) => {
      const lidas = views.filter((v) => v.rede === rede);
      return { rede, views: lidas.length ? soma(lidas.map((v) => v.views)) : null };
    }),
    pendencias: {
      enviar: { total: fila.total, desde: fila.desde && diaDe(fila.desde) },
      motivos: motivos.map((m) => ({ ...m, desde: diaDe(m.desde) })),
      margemBaixa: pecas.filter((p) => p.margem !== null && p.margem < 0.15).map(({ id, nome, margem }) => ({ id, nome, margem })),
    },
    tarefas,
    envios: [...Object.entries(CANAIS), ["tiktok", "Vídeos do TikTok"]].map(([c, nome]) => (
      { canal: c, nome, ultimo: estados.find((e) => e.fonte === `importar-${c}`)?.ultima_ok ?? null })),
  };
}
