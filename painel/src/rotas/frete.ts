import type { Contexto, Rota } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { diaDe, inicioDoDia, somarDias, somarMeses } from "../datas.ts";
import { json, periodo } from "../http.ts";
import { CANAIS } from "../pecas.ts";
import type { Pedido } from "../somas.ts";
import { NO_PERIODO, ler, somarPedidos } from "../somas.ts";
import { periodoAnterior, temHistorico } from "./resumo.ts";

type Linha = Pedido & { uf: string | null };
const MESES = 12;
const REGIOES: Record<string, string[]> = {
  "Norte": ["AC", "AM", "AP", "PA", "RO", "RR", "TO"],
  "Nordeste": ["AL", "BA", "CE", "MA", "PB", "PE", "PI", "RN", "SE"],
  "Centro-Oeste": ["DF", "GO", "MS", "MT"],
  "Sudeste": ["ES", "MG", "RJ", "SP"],
  "Sul": ["PR", "RS", "SC"],
};
const regiaoDe = (uf: string | null) => Object.keys(REGIOES).find((r) => REGIOES[r].includes(uf ?? "")) ?? null;

const custoDe = (p: Pedido) => p.frete_loja ?? p.frete_digitado;
/** O que saiu do bolso da loja: o custo do envio menos o que o cliente pagou. Negativo quer dizer que sobrou. */
function daLoja(p: Pedido): number | null {
  const custo = custoDe(p);
  return custo === null || p.frete_cliente === null ? null : custo - p.frete_cliente;
}

function grupo(pedidos: Linha[]) {
  const { vendas, medio, lucro, margem, incompletos } = somarPedidos(pedidos, new Map());
  const lidos = pedidos.filter((p) => daLoja(p) !== null);
  // Com pedido e nenhum valor conhecido, zero seria falso
  const somar = (valor: (p: Linha) => number) => (pedidos.length && !lidos.length ? null : soma(lidos.map(valor)));
  const total = somar((p) => custoDe(p)!);
  return {
    pedidos: pedidos.length, vendas, medio, lucro, margem, incompletos,
    frete: {
      total, cliente: somar((p) => p.frete_cliente!), loja: somar((p) => daLoja(p)!), medio: lidos.length ? Math.round(total! / lidos.length) : null,
      comLoja: lidos.filter((p) => daLoja(p)! > 0).length, semDado: pedidos.length - lidos.length,
    },
  };
}
/** Do maior frete para o menor. Sem estado fica por último. */
function agrupar(pedidos: Linha[], chave: (p: Linha) => string | null) {
  return [...Map.groupBy(pedidos, chave)].map(([valor, lista]) => ({ chave: valor, lista, ...grupo(lista) }))
    .sort((a, b) => Number(a.chave === null) - Number(b.chave === null) || (b.frete.total ?? 0) - (a.frete.total ?? 0) || b.pedidos - a.pedidos);
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const hoje = diaDe(ctx.agora());
  const anterior = periodoAnterior(de, ate);
  const primeiroMes = somarMeses(hoje, 1 - MESES);
  // Uma leitura só, para o período, o anterior e os meses saírem do mesmo instante
  const inicio = [`${primeiroMes}-01`, anterior.de].sort()[0];
  const fim = [hoje, ate].sort()[1];
  const [comparavel, todos] = await Promise.all([
    temHistorico(ctx, anterior.de, "site"),
    ler<Linha>(ctx, `select * from pedidos o where ${NO_PERIODO}`, inicioDoDia(inicio), inicioDoDia(somarDias(fim, 1)), ""),
  ]);
  const entre = (a: string, b: string) => todos.filter((p) => diaDe(p.pago_em!) >= a && diaDe(p.pago_em!) <= b);
  // Só o site informa o custo do envio e o estado. Nos outros canais, só se sabe o que descontaram da loja
  const site = todos.filter((p) => p.canal === "site");
  const agora = entre(de, ate);
  const doSite = agora.filter((p) => p.canal === "site");
  const antes = entre(anterior.de, anterior.ate).filter((p) => p.canal === "site");
  const pagosPelaLoja = doSite.filter((p) => (daLoja(p) ?? 0) > 0);
  return {
    hoje, periodo: { de, ate }, atual: grupo(doSite), antes: comparavel && antes.length ? { ...anterior, ...grupo(antes) } : null,
    regioes: agrupar(doSite, (p) => regiaoDe(p.uf)).map(({ lista, ...regiao }) => ({ ...regiao, estados: agrupar(lista, (p) => p.uf).map(({ lista: _, ...estado }) => estado) })),
    meses: Array.from({ length: MESES }, (_, i) => somarMeses(hoje, 1 - MESES + i)).map((mes) => {
      const { pedidos, frete } = grupo(site.filter((p) => diaDe(p.pago_em!).startsWith(mes)));
      return { mes, pedidos, frete };
    }),
    // Retirada não tem frete: fica fora da comparação
    comparar: { loja: grupo(pagosPelaLoja), cliente: grupo(doSite.filter((p) => (custoDe(p) ?? 0) > 0 && daLoja(p) !== null && daLoja(p)! <= 0)) },
    maiores: pagosPelaLoja.sort((a, b) => daLoja(b)! - daLoja(a)!).slice(0, 5).map((p) => ({ id: p.id, numero: p.numero, uf: p.uf, dia: diaDe(p.pago_em!), loja: daLoja(p) })),
    outros: Object.keys(CANAIS).map((canal) => {
      const { pedidos, frete } = grupo(agora.filter((p) => p.canal === canal));
      return { canal, pedidos, loja: frete.loja, comLoja: frete.comLoja, semDado: frete.semDado };
    }).filter((c) => c.pedidos),
  };
}

export const frete: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  return req.method === "GET" && url.pathname === "/api/frete" ? json(await resultado(ctx, url)) : null;
};
