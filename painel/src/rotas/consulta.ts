import type { Contexto, Pendencia, Rota } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { DIA, diaDe, inicioDoDia, somarDias } from "../datas.ts";
import { ErroCampo, json, lerCanal, periodo } from "../http.ts";
import { buscarPecas, postsDaPeca } from "../ligacao.ts";
import type { Item, Pedido } from "../somas.ts";
import { VENDIDOS, ler, lerVendas, margem, mostrar, somarPecas, taxaDe, totalizar, vendido } from "../somas.ts";
import { resumo } from "./resumo.ts";

const POR_PAGINA = 50;
const SITUACOES = ["", "pago", "enviado", "cancelado", "devolvido", "incompleto", "sem_frete"];
const FALTA_FRETE = "instr(o.pendencias, '\"frete\"') > 0";
const PARADA_DIAS = 60;
const MAXIMO_PARADAS = 100;

async function listarPedidos(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const situacao = url.searchParams.get("situacao") ?? "";
  const pagina = Number(url.searchParams.get("pagina") ?? 1);
  if (!Number.isSafeInteger(pagina) || pagina < 1) throw new ErroCampo("pagina", "Página inválida.");
  if (!SITUACOES.includes(situacao)) throw new ErroCampo("situacao", "Situação inválida.");
  const limites = [inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), lerCanal(url)];
  const filtro = "o.pago_em >= ?1 and o.pago_em < ?2 and (?3 = '' or o.canal = ?3) and o.situacao <> 'pendente'";
  const [linhas, [contagem]] = await Promise.all([
    ler<Pedido & { itens: string }>(ctx, `
      select o.*, (select json_group_array(json_object('nome', p.nome, 'variacao', i.variacao, 'quantidade', i.quantidade))
        from itens i join pecas p on p.id = i.peca_id where i.pedido_id = o.id) as itens
      from pedidos o where ${filtro}
        and (?4 = '' or o.situacao = ?4 or (?4 = 'incompleto' and o.lucro is null) or (?4 = 'sem_frete' and ${FALTA_FRETE}))
      order by o.pago_em desc, o.id desc limit ?5 offset ?6`, ...limites, situacao, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA),
    ler<Record<string, number>>(ctx, `
      select count(*) as todos, count(*) filter (where o.situacao = 'pago') as pago, count(*) filter (where ${FALTA_FRETE}) as sem_frete,
        count(*) filter (where o.lucro is null) as incompleto, count(*) filter (where o.situacao = 'devolvido') as devolvido,
        count(*) filter (where o.situacao = 'cancelado') as cancelado
      from pedidos o where ${filtro}`, ...limites),
  ]);
  return {
    pedidos: linhas.slice(0, POR_PAGINA).map((p) => ({
      id: p.id, canal: p.canal, numero: p.numero, situacao: p.situacao, pagoEm: p.pago_em, forma: p.forma_pagamento, parcelas: p.parcelas,
      vendas: vendido(p), lucro: p.lucro, pendencias: JSON.parse(p.pendencias), itens: JSON.parse(p.itens),
    })),
    contagem, proxima: linhas.length > POR_PAGINA ? pagina + 1 : null,
  };
}

async function abrirPedido(ctx: Contexto, id: string) {
  const [cabeca, linhas] = await ctx.banco.batch([
    ctx.banco.prepare("select * from pedidos where id = ?").bind(id),
    ctx.banco.prepare("select i.*, p.nome, p.tipo, p.serie from itens i join pecas p on p.id = i.peca_id where i.pedido_id = ? order by i.linha").bind(id),
  ]);
  const [p] = (cabeca.results ?? []) as unknown as Pedido[];
  const itens = (linhas.results ?? []) as unknown as Item[];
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
    { rotulo: "Custo do envio", valor: menos(freteLoja), ...(p.frete_loja === null && freteLoja !== null && { origem: "digitado" }) },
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

/** Em que grupo a peça vendida está, do que mais pede atenção ao que vai bem. */
function grupoDa(p: { margem: number | null; unidades: number }): string {
  if (p.margem === null) return "sem_dado";
  if (p.margem < 0.25) return "rende_pouco";
  return p.unidades >= 3 ? "campea" : "vende_pouco";
}

// Número só vale sem letra na variação: em "2,GG", o 2 é a estampa
const TAMANHOS = [/^(PP|P|M|G|GG|XG|XGG|EG|EGG|G\d|ÚNICO)$/, /^\d{1,2}$/];
/** O site separa a variação com barra ("G / Preto / costas") e a Shopee com vírgula ("Ciclope,G"). */
function tamanhoDe(variacao: string | null): string {
  const partes = (variacao ?? "").toUpperCase().split(/[/,]/).map((parte) => parte.trim());
  for (const tamanho of TAMANHOS) for (const parte of partes) if (tamanho.test(parte)) return parte;
  return "Sem tamanho";
}

/** Unidades compradas de cada tamanho, por tipo de peça. */
function tamanhosPorTipo(itens: Item[]): Record<string, Record<string, number>> {
  const tipos: Record<string, Record<string, number>> = {};
  for (const { tipo, variacao, quantidade } of itens) {
    const doTipo = (tipos[tipo ?? "sem_tipo"] ??= {});
    const tamanho = tamanhoDe(variacao);
    doTipo[tamanho] = (doTipo[tamanho] ?? 0) + quantidade;
  }
  return tipos;
}

async function produtos(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const { pedidos, itens } = await lerVendas(ctx, inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), lerCanal(url));
  const todas = somarPecas(pedidos, itens);
  const tipo = url.searchParams.get("tipo") ?? "";
  const serie = url.searchParams.get("serie") ?? "";
  const noFiltro = (p: { tipo: string | null; serie: string | null }) => (!tipo || p.tipo === tipo) && (!serie || p.serie === serie);
  const escolhidas = todas.filter(noFiltro);
  // Só o catálogo do site: peça de outro canal só existe aqui porque vendeu
  const paradas = await ler<{ id: string; nome: string; tipo: string | null; foto: string | null }>(ctx, `
    select id, nome, tipo, foto from pecas where instr(id, ':') = 0 and (?1 = '' or tipo = ?1) and (?2 = '' or serie = ?2) and id not in (
      select i.peca_id from itens i join pedidos o on o.id = i.pedido_id where ${VENDIDOS} and o.pago_em >= ?3)
    order by nome`, tipo, serie, new Date(ctx.agora().getTime() - PARADA_DIAS * DIA).toISOString());
  const fotos = new Map((await ler<{ id: string; foto: string }>(ctx, "select id, foto from pecas where foto is not null")).map((p) => [p.id, p.foto]));
  return {
    pecas: escolhidas.map(mostrar).map((p) => ({ ...p, grupo: grupoDa(p), foto: fotos.get(p.id) ?? null })),
    totais: mostrar(totalizar(escolhidas)),
    tamanhos: tamanhosPorTipo([...itens.values()].flat().filter(noFiltro)),
    paradas: { total: paradas.length, pecas: paradas.slice(0, MAXIMO_PARADAS) },
    series: [...new Set(todas.map((p) => p.serie).filter(Boolean))].sort(),
  };
}

async function abrirPeca(ctx: Contexto, url: URL) {
  const id = url.searchParams.get("id") ?? "";
  const [ficha] = await ler<{ id: string; nome: string; tipo: string | null; serie: string | null; foto: string | null }>(ctx, "select id, nome, tipo, serie, foto from pecas where id = ?", id);
  if (!ficha) return null;
  const { de, ate } = periodo(ctx, url);
  const { pedidos, itens } = await lerVendas(ctx, inicioDoDia(de), inicioDoDia(somarDias(ate, 1)), lerCanal(url));
  const peca = somarPecas(pedidos, itens).find((p) => p.id === id);
  const tamanhos: Record<string, number> = {};
  const canais: Record<string, number> = {};
  const dias: Record<string, number> = {};
  const completos: Pedido[] = [];
  for (const pedido of pedidos) {
    const dela = (itens.get(pedido.id) ?? []).filter((i) => i.peca_id === id);
    if (!dela.length) continue;
    if (pedido.lucro !== null) completos.push(pedido);
    for (const { variacao, quantidade } of dela) {
      const tamanho = tamanhoDe(variacao);
      tamanhos[tamanho] = (tamanhos[tamanho] ?? 0) + quantidade;
      canais[pedido.canal] = (canais[pedido.canal] ?? 0) + quantidade;
      const dia = diaDe(pedido.pago_em!);
      dias[dia] = (dias[dia] ?? 0) + quantidade;
    }
  }
  const unidades = peca ? peca.unidades - peca.incompletas : 0;
  const pago = soma(completos.map((p) => p.receita + p.frete_cliente!));
  return {
    ...ficha, periodo: { de, ate }, vendas: peca ? mostrar(peca) : null,
    unidade: !peca || !unidades ? null : {
      preco: Math.round(peca.receitaCompleta / unidades), custo: Math.round(peca.custo / unidades), lucro: Math.round(peca.lucro / unidades),
      margem: margem(peca.lucro, peca.receitaCompleta),
      // Parte do preço que vai para taxa e imposto, para testar outro preço
      proporcional: pago ? soma(completos.map((p) => taxaDe(p)! + p.imposto!)) / pago : 0,
    },
    tamanhos, canais, dias, posts: await postsDaPeca(ctx, id),
  };
}

export const consulta: Rota = async (req, ctx) => {
  if (req.method !== "GET") return null;
  const url = new URL(req.url);
  if (url.pathname === "/api/resumo") return json(await resumo(ctx, url));
  if (url.pathname === "/api/leitura") {
    const [linha] = await ler<{ ultima_ok: string | null }>(ctx, "select ultima_ok from tarefas where fonte = 'nuvemshop-pedidos'");
    return json({ ultimaOk: linha?.ultima_ok ?? null });
  }
  if (url.pathname === "/api/pedidos") return json(await listarPedidos(ctx, url));
  if (url.pathname === "/api/produtos") return json(await produtos(ctx, url));
  if (url.pathname === "/api/pecas") return json({ pecas: await buscarPecas(ctx, url.searchParams.get("busca") ?? "") });
  if (url.pathname === "/api/peca") {
    const peca = await abrirPeca(ctx, url);
    return peca && json(peca);
  }
  // O id de outro canal tem dois-pontos: shopee:2412ABC
  const pedido = /^\/api\/pedidos\/([\w-]+(?:(?::|%3A)[\w-]+)?)$/i.exec(url.pathname);
  if (!pedido) return null;
  const aberto = await abrirPedido(ctx, decodeURIComponent(pedido[1]));
  return aberto && json(aberto);
};
