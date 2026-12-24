import type { Contexto, Pendencia, Rota, Sentenca, Situacao } from "../tipos.ts";
import { ratear, soma } from "../calculo.ts";
import { DIA, diaDe, inicioDoDia, somarDias } from "../datas.ts";
import { NOMES } from "../fila.ts";
import { ErroCampo, json, periodo } from "../http.ts";
import { CANAIS } from "./importar.ts";
import { TAREFAS } from "../tarefas.ts";

const POR_PAGINA = 50;
/** Entram em vendas: pagos e não cancelados. */
const VENDIDOS = "o.pago_em is not null and o.situacao not in ('pendente', 'cancelado')";

interface Pedido {
  id: string; canal: string; numero: string; situacao: Situacao; criado_em: string; pago_em: string | null; enviado_em: string | null;
  receita: number; estornado: number | null; frete_cliente: number | null; frete_loja: number | null; frete_digitado: number | null;
  forma_pagamento: string | null; parcelas: number | null; taxa_estimada: number | null; taxa_confirmada: number | null;
  embalagem: number | null; imposto: number | null; lucro: number | null; pendencias: string;
}
interface Item {
  pedido_id: string; linha: number; peca_id: string; variacao: string | null; quantidade: number; valor: number;
  custo: number | null; voltou: number; nome: string; tipo: string | null; serie: string | null;
}

/** Null = falta o frete do cliente ou o valor do estorno, e não dá para saber quanto foi das peças. */
function vendido(p: Pedido): number | null {
  if (p.situacao === "cancelado") return 0;
  return p.frete_cliente === null || p.estornado === null ? null : Math.max(0, p.receita - p.estornado);
}
const margem = (lucro: number, receita: number) => (receita > 0 ? lucro / receita : null);

async function ler<T>(ctx: Contexto, sql: string, ...valores: unknown[]): Promise<T[]> {
  return (await ctx.banco.prepare(sql).bind(...valores).all<T>()).results ?? [];
}

/** Leituras que precisam contar a mesma história: o lote do D1 lê tudo no mesmo instante. */
async function lerJuntos<A, B>(ctx: Contexto, primeira: Sentenca, segunda: Sentenca): Promise<[A[], B[]]> {
  const [a, b] = await ctx.banco.batch([primeira, segunda]);
  return [(a.results ?? []) as A[], (b.results ?? []) as B[]];
}

/** Canal do filtro: vazio são todos. */
function lerCanal(url: URL): string {
  const canal = url.searchParams.get("canal") ?? "";
  if (canal && canal !== "site" && !Object.hasOwn(CANAIS, canal)) throw new ErroCampo("canal", "Canal inválido.");
  return canal;
}

function resumir(pedidos: Pedido[]) {
  const completos = pedidos.filter((p) => p.lucro !== null);
  const incompletos = pedidos.filter((p) => p.lucro === null);
  const motivos: Partial<Record<Pendencia, number>> = {};
  for (const p of incompletos) for (const motivo of JSON.parse(p.pendencias) as Pendencia[]) motivos[motivo] = (motivos[motivo] ?? 0) + 1;
  const lucro = soma(completos.map((p) => p.lucro!));
  return {
    vendas: soma(pedidos.map((p) => vendido(p) ?? 0)), pedidos: pedidos.length, lucro,
    margem: margem(lucro, soma(completos.map((p) => vendido(p)!))),
    incompletos: { total: incompletos.length, motivos },
  };
}

async function resumo(ctx: Contexto) {
  const hoje = diaDe(ctx.agora());
  const semana = somarDias(hoje, -6);
  const mes = `${hoje.slice(0, 8)}01`;
  const primeiro = semana < mes ? semana : mes;
  const pedidos = await ler<Pedido>(ctx, `select * from pedidos o where ${VENDIDOS} and o.pago_em >= ?`, inicioDoDia(primeiro));
  const desde = (dia: string) => resumir(pedidos.filter((p) => diaDe(p.pago_em!) >= dia));

  const estados = await ler<{ fonte: string; falhas: number; ultimo_erro: string | null; ultima_ok: string | null }>(ctx, "select * from tarefas");
  const tarefas = TAREFAS.filter((t) => t.intervaloMin !== null).map((t) => {
    const estado = estados.find((e) => e.fonte === t.fonte);
    const ultimaOk = estado?.ultima_ok ?? null;
    const atrasada = !ultimaOk || ctx.agora().getTime() - Date.parse(ultimaOk) > DIA;
    return {
      fonte: t.fonte, nome: NOMES[t.fonte], ultimaOk, erro: estado?.ultimo_erro ?? null,
      situacao: !t.configurada(ctx) ? "nao_configurada" : atrasada ? "atrasada" : estado!.falhas ? "falhando" : "ok",
    };
  });
  const doMes = pedidos.filter((p) => diaDe(p.pago_em!) >= mes);
  const canais = ["site", ...Object.keys(CANAIS)].map((canal) => ({ canal, ...resumir(doMes.filter((p) => p.canal === canal)) })).filter((c) => c.pedidos);
  const envios = [...Object.entries(CANAIS), ["tiktok", "Vídeos do TikTok"]].map(([canal, nome]) => (
    { nome, ultimo: estados.find((e) => e.fonte === `importar-${canal}`)?.ultima_ok ?? null }));
  return { hoje: desde(hoje), seteDias: desde(semana), mes: desde(mes), primeiroDia: primeiro, canais, tarefas, envios };
}

async function listarPedidos(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const situacao = url.searchParams.get("situacao") ?? "";
  const pagina = Number(url.searchParams.get("pagina") ?? 1);
  if (!Number.isSafeInteger(pagina) || pagina < 1) throw new ErroCampo("pagina", "Página inválida.");
  if (!["", "pago", "enviado", "cancelado", "devolvido", "incompleto"].includes(situacao)) throw new ErroCampo("situacao", "Situação inválida.");
  const linhas = await ler<Pedido>(ctx, `
    select * from pedidos o where o.pago_em >= ?1 and o.pago_em < ?2 and o.situacao <> 'pendente'
      and (?3 = '' or o.situacao = ?3 or (?3 = 'incompleto' and o.lucro is null)) and (?6 = '' or o.canal = ?6)
    order by o.pago_em desc, o.id desc limit ?4 offset ?5`,
  inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), situacao, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA, lerCanal(url));
  return {
    pedidos: linhas.slice(0, POR_PAGINA).map((p) => ({
      id: p.id, canal: p.canal, numero: p.numero, situacao: p.situacao, pagoEm: p.pago_em,
      vendas: vendido(p), lucro: p.lucro, pendencias: JSON.parse(p.pendencias),
    })),
    proxima: linhas.length > POR_PAGINA ? pagina + 1 : null,
  };
}

async function abrirPedido(ctx: Contexto, id: string) {
  const [[p], itens] = await lerJuntos<Pedido, Item>(ctx,
    ctx.banco.prepare("select * from pedidos where id = ?").bind(id),
    ctx.banco.prepare("select i.*, p.nome, p.tipo, p.serie from itens i join pecas p on p.id = i.peca_id where i.pedido_id = ? order by i.linha").bind(id));
  if (!p) return null;
  const menos = (valor: number | null) => (valor === null ? null : -valor || 0);
  const freteLoja = p.frete_loja ?? p.frete_digitado;
  const pendencias = JSON.parse(p.pendencias) as Pendencia[];
  // Gravado e ainda sem a conta nova: as parcelas guardadas são da conta velha
  const refazendo = p.lucro === null && !pendencias.length && p.situacao !== "pendente";
  // Cancelado antes do envio não tem conta: tudo é zero
  const conta = p.situacao === "cancelado" || refazendo ? [] : [
    { rotulo: "Peças vendidas", valor: p.frete_cliente === null ? null : p.receita },
    { rotulo: "Frete pago pelo cliente", valor: p.frete_cliente },
    ...(p.estornado === 0 ? [] : [{ rotulo: "Estorno", valor: menos(p.estornado) }]),
    { rotulo: "Taxa de pagamento", valor: menos(p.taxa_confirmada ?? p.taxa_estimada), origem: p.taxa_confirmada === null ? "estimada" : "confirmada" },
    ...itens.map((i) => ({ rotulo: `Custo: ${i.quantidade}x ${i.nome}`, valor: menos(i.custo), ...(i.voltou > 0 && { origem: `${i.voltou === i.quantidade ? "" : `${i.voltou} de ${i.quantidade} `}voltou para venda` }) })),
    { rotulo: "Embalagem", valor: menos(p.embalagem) },
    { rotulo: "Frete pago pela loja", valor: menos(freteLoja), ...(p.frete_loja === null && freteLoja !== null && { origem: "digitado" }) },
    { rotulo: "Imposto", valor: menos(p.imposto) },
  ];
  return {
    id: p.id, canal: p.canal, numero: p.numero, situacao: p.situacao, pagoEm: p.pago_em, enviadoEm: p.enviado_em,
    forma: p.forma_pagamento, parcelas: p.parcelas,
    taxaEstimada: refazendo ? null : p.taxa_estimada, taxaConfirmada: p.taxa_confirmada,
    podeDigitarFrete: p.frete_loja === null && p.situacao !== "cancelado", freteDigitado: p.frete_digitado,
    temEstorno: p.estornado !== 0, lucro: p.lucro, pendencias, refazendo, conta,
    itens: itens.map((i) => ({ linha: i.linha, peca: i.peca_id, nome: i.nome, variacao: i.variacao, quantidade: i.quantidade, valor: i.valor, voltou: i.voltou })),
  };
}

async function produtos(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const limites = [inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), lerCanal(url)];
  const filtro = `${VENDIDOS} and o.pago_em >= ?1 and o.pago_em < ?2 and (?3 = '' or o.canal = ?3)`;
  const [pedidos, itens] = await lerJuntos<Pedido, Item>(ctx, ctx.banco.prepare(`select * from pedidos o where ${filtro}`).bind(...limites), ctx.banco.prepare(`
    select i.*, p.nome, p.tipo, p.serie from itens i join pecas p on p.id = i.peca_id join pedidos o on o.id = i.pedido_id
    where ${filtro} order by i.pedido_id, i.linha`).bind(...limites));
  const porPedido = new Map<string, Item[]>();
  for (const item of itens) {
    const lista = porPedido.get(item.pedido_id);
    if (lista) lista.push(item);
    else porPedido.set(item.pedido_id, [item]);
  }

  const novo = () => ({ unidades: 0, receita: 0, lucro: 0, receitaCompleta: 0, incompletas: 0, semVendas: 0 });
  const pecas = new Map<string, ReturnType<typeof novo> & { id: string; nome: string; tipo: string | null; serie: string | null }>();
  for (const pedido of pedidos) {
    const doPedido = porPedido.get(pedido.id) ?? [];
    const valores = doPedido.map((i) => i.valor);
    const vendas = vendido(pedido);
    const receitas = ratear(vendas ?? 0, valores);
    // O que é do pedido inteiro (frete, taxa, embalagem, imposto, estorno) se divide pela receita de cada item
    const comum = pedido.lucro === null ? null : ratear(pedido.lucro - soma(doPedido.map((i) => i.valor - i.custo!)), valores);
    doPedido.forEach((item, i) => {
      const peca = pecas.get(item.peca_id) ?? { ...novo(), id: item.peca_id, nome: item.nome, tipo: item.tipo, serie: item.serie };
      pecas.set(item.peca_id, peca);
      peca.unidades += item.quantidade;
      peca.receita += receitas[i];
      if (vendas === null) peca.semVendas += item.quantidade;
      if (comum) {
        peca.lucro += item.valor - item.custo! + comum[i];
        peca.receitaCompleta += receitas[i];
      } else peca.incompletas += item.quantidade;
    });
  }

  const todas = [...pecas.values()];
  const tipo = url.searchParams.get("tipo") ?? "";
  const serie = url.searchParams.get("serie") ?? "";
  const escolhidas = todas.filter((p) => (!tipo || p.tipo === tipo) && (!serie || p.serie === serie));
  const totais = novo();
  for (const peca of escolhidas) for (const campo of Object.keys(totais) as (keyof typeof totais)[]) totais[campo] += peca[campo];
  // Sem nenhum pedido com o dado, "R$ 0,00" seria falso
  const mostrar = <T extends typeof totais>({ receitaCompleta, semVendas, ...p }: T) => ({
    ...p, semVendas, receita: semVendas === p.unidades && p.unidades ? null : p.receita,
    lucro: p.incompletas === p.unidades && p.unidades ? null : p.lucro, margem: margem(p.lucro, receitaCompleta),
  });
  return {
    pecas: escolhidas.sort((a, b) => b.lucro - a.lucro || b.receita - a.receita).map(mostrar),
    totais: mostrar(totais),
    series: [...new Set(todas.map((p) => p.serie).filter(Boolean))].sort(),
  };
}

export const consulta: Rota = async (req, ctx) => {
  if (req.method !== "GET") return null;
  const url = new URL(req.url);
  if (url.pathname === "/api/resumo") return json(await resumo(ctx));
  if (url.pathname === "/api/pedidos") return json(await listarPedidos(ctx, url));
  if (url.pathname === "/api/produtos") return json(await produtos(ctx, url));
  // O id de outro canal tem dois-pontos: shopee:2412ABC
  const pedido = /^\/api\/pedidos\/([\w-]+(?:(?::|%3A)[\w-]+)?)$/i.exec(url.pathname);
  if (!pedido) return null;
  const aberto = await abrirPedido(ctx, decodeURIComponent(pedido[1]));
  return aberto && json(aberto);
};
