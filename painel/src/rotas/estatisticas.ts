import type { Contexto, Rota } from "../tipos.ts";
import { soma } from "../calculo.ts";
import { DIA, diaDe, inicioDoDia, somarDias } from "../datas.ts";
import { json, lerCanal, periodo } from "../http.ts";
import type { Item, Pedido } from "../somas.ts";
import { VENDIDOS, ler, lerVendas, somarPecas, somarPedidos, vendido } from "../somas.ts";
import { preparandoClientes } from "./clientes.ts";

/** Com menos casos que isto, uma taxa ou mediana muda demais com um pedido só. */
const MINIMO = 20;
const MINIMO_DO_PAR = 3;
const DIAS_DA_VOLTA = 90;
const MAXIMO_DE_PECAS = 10;
/**
 * A loja não informa o dia do envio: nos pedidos lidos já enviados, `enviado_em` é a entrega ou a última mudança.
 * Só vale para o pedido que o painel viu sair, e ele lê a loja sem parar desde este dia.
 */
const ENVIO_DO_SITE_DESDE = "2026-12-26";

const taxa = (parte: number, casos: number) => ({ casos, parte, taxa: casos < MINIMO ? null : parte / casos });
function mediana(valores: number[]) {
  const casos = valores.length;
  if (casos < MINIMO) return { casos, mediana: null };
  const ordem = [...valores].sort((a, b) => a - b);
  return { casos, mediana: (ordem[Math.floor((casos - 1) / 2)] + ordem[Math.floor(casos / 2)]) / 2 };
}
const emDias = (de: string, ate: string) => (Date.parse(ate) - Date.parse(de)) / DIA;
const unidades = (itens: Item[]) => soma(itens.map((i) => i.quantidade));

function tamanhoDoPedido(pedidos: Pedido[], itens: Map<string, Item[]>) {
  const valores = pedidos.map(vendido).filter((v) => v !== null);
  const quantas = (p: Pedido) => unidades(itens.get(p.id) ?? []);
  const grupos = Map.groupBy(pedidos, (p) => Math.min(5, quantas(p)));
  const { mediana: meio, casos } = mediana(valores);
  return {
    valor: { casos, medio: casos ? Math.round(soma(valores) / casos) : null, mediano: meio === null ? null : Math.round(meio) },
    pecasPorPedido: pedidos.length ? soma(pedidos.map(quantas)) / pedidos.length : null,
    /** Por quantidade de peças no pedido. 5 quer dizer 5 ou mais. */
    porQuantidade: [...grupos].sort(([a], [b]) => a - b).map(([pecas, lista]) => {
      const { vendas, medio, lucro, margem, incompletos } = somarPedidos(lista, itens);
      return { pecas, pedidos: lista.length, vendas, medio, lucro: incompletos.total === lista.length ? null : lucro, margem, incompletos: incompletos.total };
    }),
  };
}

function compradasJuntas(itens: Map<string, Item[]>) {
  const pares = new Map<string, { pecas: { id: string; nome: string }[]; pedidos: number }>();
  for (const doPedido of itens.values()) {
    // A mesma peça em dois tamanhos é uma peça só
    const pecas = [...new Map(doPedido.map((i) => [i.peca_id, i.nome]))].map(([id, nome]) => ({ id, nome })).sort((a, b) => (a.id < b.id ? -1 : 1));
    pecas.forEach((a, i) => pecas.slice(i + 1).forEach((b) => {
      const chave = JSON.stringify([a.id, b.id]);
      const par = pares.get(chave) ?? { pecas: [a, b], pedidos: 0 };
      par.pedidos++;
      pares.set(chave, par);
    }));
  }
  return [...pares.values()].filter((p) => p.pedidos >= MINIMO_DO_PAR).sort((a, b) => b.pedidos - a.pedidos);
}

/** Quanto cada peça pesa no lucro. A base são as que deram lucro: com prejuízo no meio, as partes passariam de 100%. */
function pesoNoLucro(pedidos: Pedido[], itens: Map<string, Item[]>) {
  const pecas = somarPecas(pedidos, itens);
  const comLucro = pecas.filter((p) => p.lucro > 0);
  const comPrejuizo = pecas.filter((p) => p.lucro < 0);
  const total = soma(comLucro.map((p) => p.lucro));
  let somado = 0;
  const lista = comLucro.map((p) => ({ id: p.id, nome: p.nome, unidades: p.unidades, lucro: p.lucro, parte: p.lucro / total, acumulado: (somado += p.lucro) / total }));
  return {
    total, comLucro: comLucro.length, fazem80: total ? lista.findIndex((p) => p.acumulado >= 0.8) + 1 : null, lista: lista.slice(0, MAXIMO_DE_PECAS),
    prejuizo: { pecas: comPrejuizo.length, valor: soma(comPrejuizo.map((p) => p.lucro)) },
    unidadesForaDaConta: soma(pecas.map((p) => p.incompletas)),
  };
}

function prazoDeEnvio(pedidos: Pedido[]) {
  const valem = pedidos.filter((p) => p.canal !== "site" || diaDe(p.pago_em!) >= ENVIO_DO_SITE_DESDE);
  const dias = valem.filter((p) => p.enviado_em && p.enviado_em >= p.pago_em!).map((p) => emDias(p.pago_em!, p.enviado_em!));
  const entre = (de: number, ate: number) => dias.filter((d) => d > de && d <= ate).length;
  return {
    ...mediana(dias), siteDesde: ENVIO_DO_SITE_DESDE, foraDaConta: pedidos.length - valem.length,
    faixas: { ate3: entre(-1, 3), ate7: entre(3, 7), ate15: entre(7, 15), mais15: entre(15, Infinity) },
  };
}

/** Todo o histórico do site, e não só o período: quem volta costuma voltar meses depois. */
async function recompra(ctx: Contexto) {
  const [compras, valores] = await Promise.all([
    ler<{ cliente: string; pago_em: string }>(ctx, "select cliente, pago_em from compras order by pago_em, pedido_id"),
    ler<Pedido & { cliente: string }>(ctx, `select o.*, c.cliente from pedidos o join compras c on c.pedido_id = o.id where ${VENDIDOS} and o.canal = 'site'`),
  ]);
  const clientes = [...Map.groupBy(compras, (c) => c.cliente).values()].map((lista) => lista.map((c) => c.pago_em));
  const agora = ctx.agora().toISOString();
  // Quem comprou há menos de 90 dias ainda não teve o prazo todo para voltar
  const comPrazo = clientes.filter(([primeira]) => emDias(primeira, agora) >= DIAS_DA_VOLTA);
  const conhecidos = valores.filter((p) => vendido(p) !== null);
  const porCliente = [...Map.groupBy(conhecidos, (p) => p.cliente).values()].map((lista) => soma(lista.map((p) => vendido(p)!)));
  const primeiro = conhecidos.map((p) => p.pago_em!).sort()[0];
  return {
    desde: compras.length ? diaDe(compras[0].pago_em) : null, clientes: clientes.length,
    voltaram: taxa(clientes.filter((c) => c.length > 1).length, clientes.length),
    em90Dias: taxa(comPrazo.filter(([primeira, segunda]) => segunda && emDias(primeira, segunda) <= DIAS_DA_VOLTA).length, comPrazo.length),
    diasAteVoltar: mediana(clientes.filter((c) => c.length > 1).map(([primeira, segunda]) => emDias(primeira, segunda))),
    /** Quantos clientes compraram 1, 2, 3 e 4 ou mais vezes. */
    vezes: [1, 2, 3, 4].map((n) => clientes.filter((c) => Math.min(4, c.length) === n).length),
    valorPorCliente: { desde: primeiro ? diaDe(primeiro) : null, clientes: porCliente.length, medio: porCliente.length ? Math.round(soma(porCliente) / porCliente.length) : null },
  };
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const canal = lerCanal(url);
  const [inicio, fim] = [inicioDoDia(de), inicioDoDia(somarDias(ate, 1))];
  const [{ pedidos, itens }, criados, pagos, esperando, preparando] = await Promise.all([
    lerVendas(ctx, inicio, fim, canal),
    ler<{ pago_em: string | null }>(ctx, "select pago_em from pedidos o where o.criado_em >= ?1 and o.criado_em < ?2 and (?3 = '' or o.canal = ?3)", inicio, fim, canal),
    // Pelo dia do pagamento, como as vendas, e com os cancelados
    ler<{ situacao: string }>(ctx, "select situacao from pedidos o where o.pago_em >= ?1 and o.pago_em < ?2 and (?3 = '' or o.canal = ?3)", inicio, fim, canal),
    ler<{ pago_em: string }>(ctx, "select pago_em from pedidos o where o.situacao = 'pago' and o.pago_em is not null and (?1 = '' or o.canal = ?1) order by pago_em", canal),
    preparandoClientes(ctx),
  ]);
  const maisAntigo = esperando[0]?.pago_em;
  return {
    periodo: { de, ate }, pedidos: pedidos.length, ...tamanhoDoPedido(pedidos, itens),
    juntas: compradasJuntas(itens), pecas: pesoNoLucro(pedidos, itens),
    envio: { ...prazoDeEnvio(pedidos), esperando: { pedidos: esperando.length, desde: maisAntigo ? diaDe(maisAntigo) : null, maisAntigoEmDias: maisAntigo ? Math.floor(emDias(maisAntigo, ctx.agora().toISOString())) : null } },
    problemas: {
      naoPagos: taxa(criados.filter((p) => !p.pago_em).length, criados.length),
      cancelados: taxa(pagos.filter((p) => p.situacao === "cancelado").length, pagos.length),
      devolvidos: taxa(pagos.filter((p) => p.situacao === "devolvido").length, pagos.length),
    },
    // Só o site diz quem é o cliente
    recompra: canal && canal !== "site" ? { estado: "so_site" } : preparando ? { estado: "preparando" } : { estado: "ok", ...await recompra(ctx) },
  };
}

export const estatisticas: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  return req.method === "GET" && url.pathname === "/api/estatisticas" ? json(await resultado(ctx, url)) : null;
};
