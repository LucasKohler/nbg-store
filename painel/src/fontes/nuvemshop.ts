import type { Centavos, Contexto, Sentenca, Situacao, Tarefa } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { ratear, soma } from "../calculo.ts";
import { cuponsDe, gravarCompras, gravarTelefones, lerCompras, siglaDoEstado } from "../clientes.ts";
import { serieDaPeca, tipoDaPeca } from "../classificar.ts";
import { DIA, MINUTO, diaDe, inicioDoDia } from "../datas.ts";
import { chamar, lerJson } from "../http.ts";
import { lerPecas, ligar } from "../pecas.ts";
import { enfileirar, recalcular } from "../recalculo.ts";

// Cada pedido pode pedir mais uma chamada, e a loja aceita umas 40 seguidas
const PEDIDOS_POR_PAGINA = 40;
const PRODUTOS_POR_PAGINA = 100;
const HISTORICO_POR_PAGINA = 100;
const SOBREPOSICAO_MS = 5 * MINUTO;
// Sem nome, telefone nem endereço. Documento e e-mail viram um código em `lerCompras` e somem aqui mesmo.
// O que vier a mais nas entregas é descartado em `traduzirPedido`, que só tira delas a sigla do estado.
const CAMPOS_COMPRA = ["id", "status", "payment_status", "shipping_status", "created_at", "paid_at", "contact_identification", "contact_email"];
// `fulfillment_orders` e `transactions` só valem em `aggregates`: não são campos do pedido, e a loja recusa com 404.
const CAMPOS_PEDIDO = [
  ...CAMPOS_COMPRA, "number", "payment_details", "total", "updated_at", "products", "fulfillments", "coupon", "discount_coupon", "billing_province",
].join(",");
const ENVIADOS = new Set(["DISPATCHED", "IN_TRANSIT_TO_PICKUP", "READY_FOR_PICKUP", "DELIVERED"]);
const LIQUIDADAS = new Set(["paid", "partially_refunded", "refunded"]);

const formato = (detalhe = "") => new ErroServico("nuvemshop", `formato${detalhe && ` ${detalhe}`}`);

/** "109.90" ou 109.9 para 10990, sem passar por conta com vírgula flutuante. */
export function centavos(valor: unknown): Centavos {
  const partes = typeof valor === "string" || typeof valor === "number" ? /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(valor).trim()) : null;
  if (!partes) throw formato();
  const decimais = (partes[3] ?? "").padEnd(3, "0");
  const total = Number(partes[2]) * 100 + Number(decimais.slice(0, 2)) + (decimais[2] >= "5" ? 1 : 0);
  if (!Number.isSafeInteger(total)) throw formato();
  return partes[1] ? -total : total;
}

export function momento(valor: unknown): string {
  const data = new Date(typeof valor === "string" ? valor : NaN);
  if (Number.isNaN(data.getTime())) throw formato();
  return data.toISOString();
}

export function numero(valor: unknown): number {
  const lido = typeof valor === "number" || (typeof valor === "string" && valor) ? Number(valor) : NaN;
  if (!Number.isSafeInteger(lido) || lido < 0) throw formato();
  return lido;
}

export function identificador(valor: unknown): string {
  if ((typeof valor !== "string" && typeof valor !== "number") || valor === "") throw formato();
  return String(valor);
}

/** Uma consulta à loja, com o que ela respondeu. */
export async function consultarLoja(ctx: Contexto, recurso: string, parametros: Record<string, string>): Promise<any> {
  const url = new URL(`https://api.nuvemshop.com.br/2026-11/${encodeURIComponent(ctx.config.nuvemshopLojaId)}/${recurso}`);
  url.search = new URLSearchParams(parametros).toString();
  const resposta = await chamar(ctx, "nuvemshop", url, {
    headers: { Authorization: `Bearer ${ctx.config.nuvemshopToken}`, "User-Agent": "nbg-painel", Accept: "application/json" },
  });
  // Página além do fim é 404 com este texto, e não uma lista vazia
  if (resposta.status === 404) {
    const texto = await resposta.text();
    if (texto.includes("Last page is")) return [];
    // Do texto da loja só sai o nome de campo que o próprio painel pediu
    const recusados = (parametros.fields?.split(",") ?? []).filter((c) => new RegExp(`\\b${c}\\b`).test(texto));
    throw new ErroServico("nuvemshop", ["404", ...recusados].join(" "));
  }
  if (!resposta.ok) throw new ErroServico("nuvemshop", resposta.status);
  return lerJson("nuvemshop", resposta);
}

async function lerPagina(ctx: Contexto, recurso: string, parametros: Record<string, string>): Promise<any[]> {
  const lista = await consultarLoja(ctx, recurso, parametros);
  if (!Array.isArray(lista)) throw formato();
  return lista;
}

type Custo = "consumer_cost" | "merchant_cost";
const CUSTOS: Custo[] = ["consumer_cost", "merchant_cost"];
/** Primeiro a consulta do pedido, que é completa, e depois o que veio na lista. */
const listasDeEnvio = (bruto: any): any[][] => [bruto.enviosDoPedido, bruto.fulfillment_orders, bruto.fulfillments].filter((lista) => Array.isArray(lista) && lista.length);

/** Soma o frete dos envios. Um envio sem valor deixa o total desconhecido, em vez de contar como zero. */
function somarFrete(envios: any[], campo: Custo): number | null {
  const valores = envios.map((e) => e?.shipping?.[campo]?.value ?? (e?.shipping?.type === "pickup" ? 0 : null));
  return !valores.length || valores.includes(null) ? null : soma(valores.map(centavos));
}

/** A lista pode trazer os envios sem os valores do frete. Eles vêm completos na consulta de cada pedido. */
async function completarEnvios(ctx: Contexto, brutos: any[]): Promise<void> {
  const tarefa = await ctx.banco.prepare("select ultimo_erro from tarefas where fonte = 'nuvemshop-pedidos'").first<{ ultimo_erro: string | null }>();
  // O erro passageiro refaz a página. O que insiste é de um pedido só, e não pode prender os outros
  // O próprio erro guarda quantas vezes seguidas o frete falhou: "nuvemshop 500 frete 2"
  const falhasDoFrete = Number(/ frete (\d+)$/.exec(tarefa?.ultimo_erro ?? "")?.[1] ?? 0);
  let semPermissao = false;
  for (const bruto of brutos) {
    if (listasDeEnvio(bruto).some((envios) => CUSTOS.every((campo) => somarFrete(envios, campo) !== null))) continue;
    bruto.enviosDoPedido = [];
    if (semPermissao) continue;
    try {
      const envios = await lerPagina(ctx, `orders/${encodeURIComponent(identificador(bruto.id))}/fulfillment-orders`, {});
      for (const campo of CUSTOS) somarFrete(envios, campo); // valor inválido falha aqui, e não na página
      bruto.enviosDoPedido = envios;
    } catch (erro) {
      if (!(erro instanceof ErroServico)) throw erro;
      semPermissao = erro.codigo === 403;
      const doPedido = Number(erro.codigo) >= 500 || erro.codigo === "timeout" || erro.codigo === "formato";
      if (!semPermissao && erro.codigo !== "404" && !(falhasDoFrete >= 3 && doPedido)) throw new ErroServico("nuvemshop", `${erro.codigo} frete ${falhasDoFrete + 1}`);
      if (erro.codigo !== "404") console.error(`frete não lido: nuvemshop ${erro.codigo}`);
    }
  }
}

export function traduzirPedido(bruto: any) {
  const total = centavos(bruto.total);
  const criadoEm = momento(bruto.created_at);
  const listas = listasDeEnvio(bruto);
  const envios: any[] = listas[0] ?? bruto.enviosDoPedido ?? bruto.fulfillment_orders ?? bruto.fulfillments;
  const produtos: any[] = bruto.products;
  if (!Array.isArray(envios) || !Array.isArray(produtos) || !produtos.length) throw formato();

  const [freteCliente, freteLoja] = CUSTOS.map((campo) =>
    listas.map((lista) => somarFrete(lista, campo)).find((valor) => valor !== null) ?? null);
  if ((freteCliente ?? 0) > total) throw formato();
  const receita = total - (freteCliente ?? 0);

  // Transação recusada ou pendente não cobrou nada
  const transacoes: any[] = (bruto.transactions ?? []).filter((t: any) => LIQUIDADAS.has(t.status));
  const cobrancas = transacoes.map((t) => t.info?.merchant_charges);
  const taxaConfirmada = cobrancas.length && cobrancas.every((lista) => Array.isArray(lista) && lista.length)
    ? soma(cobrancas.flat().map((c) => centavos(c.amount?.value)))
    : null;

  const pagamento = bruto.payment_status;
  let estornado: number | null = 0;
  if (pagamento === "refunded") estornado = total;
  else {
    const estornos = transacoes.filter((t) => t.status !== "paid" || t.refunded_amount?.value != null).map((t) => t.refunded_amount?.value ?? null);
    const somados = estornos.includes(null) ? null : soma(estornos.map(centavos));
    // "Estorno parcial" sem nenhum valor também é desconhecido
    estornado = pagamento === "partially_refunded" && !somados ? null : somados === null ? null : Math.min(somados, total);
  }

  const enviados = listas.flat().filter((e) => ENVIADOS.has(e.status));
  const enviado = enviados.length > 0 || ["shipped", "delivered"].includes(bruto.shipping_status);
  const enviadoEm = enviado ? momento(enviados.find((e) => e.fulfilled_at)?.fulfilled_at ?? bruto.updated_at) : null;
  // Com o pedido dividido, só chegou quando todos os envios chegaram
  const chegou = bruto.shipping_status === "delivered" || listas.some((lista) => lista.every((e) => e.status === "DELIVERED"));
  // Cancelado depois do envio não está a caminho, mesmo sem estorno
  const entregue = !enviado || (!chegou && bruto.status === "cancelled") ? null : chegou;
  const pago = LIQUIDADAS.has(pagamento);
  const situacao: Situacao = !enviado && (bruto.status === "cancelled" || pagamento === "refunded") ? "cancelado"
    : !pago ? "pendente"
    : pagamento === "refunded" ? "devolvido"
    : enviado ? "enviado" : "pago";

  const cupom = cuponsDe(bruto.coupon);
  const quantidades = produtos.map((p) => numero(p.quantity));
  if (quantidades.includes(0)) throw formato();
  const valores = ratear(receita, produtos.map((p, i) => centavos(p.price) * quantidades[i]));
  return {
    id: identificador(bruto.id),
    numero: identificador(bruto.number),
    situacao, criadoEm, enviadoEm, entregue,
    pagoEm: pago ? momento(bruto.paid_at ?? bruto.created_at) : null,
    receita, estornado, freteCliente, freteLoja,
    forma: typeof bruto.payment_details?.method === "string" ? bruto.payment_details.method : null,
    parcelas: Number(bruto.payment_details?.installments) || null,
    taxaConfirmada,
    uf: listas.flat().map((e) => siglaDoEstado(e?.destination?.province?.code) ?? siglaDoEstado(e?.destination?.province?.name)).find(Boolean) ?? siglaDoEstado(bruto.billing_province),
    cupom, descontoCupom: cupom ? centavos(bruto.discount_coupon ?? 0) : null,
    itens: produtos.map((p, i) => {
      const nome = String(p.name_without_variants || p.name || "Produto sem nome");
      return {
        pedido: identificador(bruto.id),
        linha: numero(p.id),
        peca: p.product_id == null ? `avulso:${nome}` : identificador(p.product_id),
        nome, tipo: tipoDaPeca(nome), serie: serieDaPeca(nome),
        variacao: (p.variant_values ?? []).filter((v: unknown) => typeof v === "string").join(" / ") || null,
        quantidade: quantidades[i],
        valor: valores[i],
      };
    }),
  };
}

const campo = (nome: string) => `json_extract(value, '$.${nome}')`;

type DoSite = "uf" | "cupom" | "descontoCupom";
type PedidoLido = Omit<ReturnType<typeof traduzirPedido>, DoSite> & Partial<Pick<ReturnType<typeof traduzirPedido>, DoSite>>;

function traduzirPagina(brutos: any[]): PedidoLido[] {
  return brutos.map((bruto) => {
    try {
      return traduzirPedido(bruto);
    } catch {
      // O número do pedido não identifica o cliente e diz onde olhar
      throw formato(`pedido ${Number(bruto?.number) || "?"}`);
    }
  });
}

/** Grava pedidos já traduzidos, de qualquer canal, e refaz a conta deles. `trava` vai na frente, no mesmo lote: se ela falhar, nada entra. */
export async function gravarPedidos(ctx: Contexto, pedidos: PedidoLido[], canal = "site", autor: string | null = null, trava: Sentenca[] = []): Promise<void> {
  if (!pedidos.length) return;
  const agora = ctx.agora().toISOString();
  const itens = JSON.stringify(pedidos.flatMap((p) => p.itens));
  const cabecas = JSON.stringify(pedidos.map(({ itens: _, ...p }) => p));
  // O lucro fica vazio até a conta nova: lucro velho nunca aparece junto de dado novo
  await ctx.banco.batch([
    ...trava,
    ctx.banco.prepare(`
      insert into pecas (id, nome, tipo, serie, atualizado_em)
      select ${["peca", "nome", "tipo", "serie"].map(campo).join(", ")}, ? from json_each(?) where true
      on conflict (id) do nothing`).bind(agora, itens),
    ctx.banco.prepare(`
      insert into pedidos (id, numero, situacao, criado_em, pago_em, enviado_em, receita, estornado,
        frete_cliente, frete_loja, forma_pagamento, parcelas, taxa_confirmada, uf, cupom, desconto_cupom, entregue, atualizado_em, canal, ajustado_por)
      select ${campo("id")}, ${["numero", "situacao", "criadoEm", "pagoEm", "enviadoEm", "receita", "estornado",
        "freteCliente", "freteLoja", "forma", "parcelas", "taxaConfirmada", "uf", "cupom", "descontoCupom", "entregue"].map(campo).join(", ")}, ?, ?, ?
      from json_each(?) where true
      on conflict (id) do update set
        numero = excluded.numero, situacao = excluded.situacao, criado_em = excluded.criado_em, pago_em = excluded.pago_em,
        -- Sem a data do envio, a loja só dá a da última mudança do pedido: vale a mais antiga já vista
        enviado_em = case when excluded.canal = 'site' and pedidos.enviado_em < excluded.enviado_em then pedidos.enviado_em else excluded.enviado_em end,
        receita = excluded.receita, estornado = excluded.estornado,
        frete_cliente = excluded.frete_cliente, frete_loja = excluded.frete_loja, forma_pagamento = excluded.forma_pagamento,
        parcelas = excluded.parcelas, taxa_confirmada = excluded.taxa_confirmada,
        uf = excluded.uf, cupom = excluded.cupom, desconto_cupom = excluded.desconto_cupom, entregue = excluded.entregue, atualizado_em = excluded.atualizado_em,
        ajustado_por = coalesce(excluded.ajustado_por, pedidos.ajustado_por), versao = pedidos.versao + 1, lucro = null, pendencias = '[]'`,
    ).bind(agora, canal, autor, cabecas),
    // Item tirado do pedido na loja sai daqui também
    ctx.banco.prepare(`
      delete from itens where pedido_id in (select ${campo("id")} from json_each(?1))
        and (pedido_id, linha) not in (select ${campo("pedido")}, ${campo("linha")} from json_each(?2))`,
    ).bind(cabecas, itens),
    ctx.banco.prepare(`
      insert into itens (pedido_id, linha, peca_id, variacao, quantidade, valor)
      select ${["pedido", "linha", "peca", "variacao", "quantidade", "valor"].map(campo).join(", ")} from json_each(?) where true
      on conflict (pedido_id, linha) do update set
        peca_id = excluded.peca_id, variacao = excluded.variacao, quantidade = excluded.quantidade, valor = excluded.valor,
        voltou = case when itens.peca_id = excluded.peca_id then min(itens.voltou, excluded.quantidade) else 0 end`,
    ).bind(itens),
  ]);
  await recalcular(ctx, pedidos.map((p) => p.id));
}

const configurada = (ctx: Contexto) => Boolean(ctx.config.nuvemshopToken && ctx.config.nuvemshopLojaId);

export const pedidos: Tarefa = {
  fonte: "nuvemshop-pedidos",
  intervaloMin: 55, // com o cron de 15 minutos, dá uma leitura por hora
  configurada,
  async executar(ctx, cursor) {
    const agora = ctx.agora();
    const inicial = ctx.config.inicio ? inicioDoDia(ctx.config.inicio) : new Date(agora.getTime() - 90 * DIA).toISOString();
    const guardado = cursor ? JSON.parse(cursor) : { desde: inicial, pagina: 1, inicio: null, entregas: true };
    // Cursor de antes de o painel guardar a entrega: volta 45 dias, uma vez, para trazê-la
    const voltar = new Date(agora.getTime() - 45 * DIA).toISOString();
    const { desde, pagina, inicio } = guardado.entregas ? guardado : { desde: guardado.desde < voltar ? guardado.desde : voltar, pagina: 1, inicio: null };
    const comecou = inicio ?? agora.toISOString();
    const lote = await lerPagina(ctx, "orders", {
      updated_at_min: desde, status: "any", aggregates: "fulfillment_orders,transactions",
      fields: CAMPOS_PEDIDO, per_page: String(PEDIDOS_POR_PAGINA), page: String(pagina),
    });
    await completarEnvios(ctx, lote);
    const lidos = traduzirPagina(lote);
    // As compras entram no mesmo lote dos pedidos: ou valem os dois, ou nenhum
    const pagos = new Map(lidos.map((p) => [p.id, p.situacao === "cancelado" ? null : p.pagoEm]));
    await gravarPedidos(ctx, lidos, "site", null, gravarCompras(ctx, await lerCompras(ctx, lote, (bruto) => pagos.get(String(bruto.id)) ?? null)));
    if (lote.length === PEDIDOS_POR_PAGINA) {
      return { cursor: JSON.stringify({ desde, pagina: pagina + 1, inicio: comecou, entregas: true }), terminou: false };
    }
    const proximo = new Date(Date.parse(comecou) - SOBREPOSICAO_MS).toISOString();
    return { cursor: JSON.stringify({ desde: proximo, pagina: 1, inicio: null, entregas: true }), terminou: true };
  },
};

/** Quando o pedido foi pago, se ele vale como compra. Um pedido antigo com data estranha fica de fora, em vez de prender a leitura. */
function pagoNoHistorico(bruto: any): string | null {
  const enviado = ["shipped", "delivered"].includes(bruto.shipping_status);
  if (!LIQUIDADAS.has(bruto.payment_status) || (!enviado && (bruto.status === "cancelled" || bruto.payment_status === "refunded"))) return null;
  const data = new Date(bruto.paid_at ?? bruto.created_at ?? NaN);
  return Number.isNaN(data.getTime()) ? null : data.toISOString();
}

/** Lê uma vez todos os pedidos da loja, só para saber quem já tinha comprado. Eles não entram em `pedidos`. */
export const historico: Tarefa = {
  fonte: "nuvemshop-clientes",
  intervaloMin: null,
  configurada: (ctx) => configurada(ctx) && Boolean(ctx.config.cifraChave),
  async executar(ctx, cursor) {
    const pagina = Number(cursor ?? 1);
    const lote = await lerPagina(ctx, "orders", {
      status: "any", fields: CAMPOS_COMPRA.join(","), per_page: String(HISTORICO_POR_PAGINA), page: String(pagina),
    });
    const compras = gravarCompras(ctx, await lerCompras(ctx, lote, pagoNoHistorico));
    if (compras.length) await ctx.banco.batch(compras);
    const terminou = lote.length < HISTORICO_POR_PAGINA;
    return { cursor: terminou ? null : String(pagina + 1), terminou };
  },
};

/** Lê os telefones à parte, para a leitura dos pedidos não pedir nenhum contato. Tudo na primeira vez, depois só o que mudou. */
export const telefones: Tarefa = {
  fonte: "nuvemshop-telefones",
  intervaloMin: 55,
  configurada: historico.configurada,
  async executar(ctx, cursor) {
    const { desde, pagina, inicio } = cursor ? JSON.parse(cursor) : { desde: null, pagina: 1, inicio: null };
    const comecou = inicio ?? ctx.agora().toISOString();
    const lote = await lerPagina(ctx, "orders", {
      status: "any", fields: "id,contact_phone", per_page: String(HISTORICO_POR_PAGINA), page: String(pagina), ...(desde && { updated_at_min: desde }),
    });
    await gravarTelefones(ctx, lote);
    const terminou = lote.length < HISTORICO_POR_PAGINA;
    const proximo = terminou ? { desde: new Date(Date.parse(comecou) - SOBREPOSICAO_MS).toISOString(), pagina: 1, inicio: null } : { desde, pagina: pagina + 1, inicio: comecou };
    return { cursor: JSON.stringify(proximo), terminou };
  },
};

/** Os textos da loja vêm por idioma: { pt: "..." }. */
function emPortugues(texto: unknown): string {
  if (typeof texto === "string") return texto;
  const porIdioma = Object(texto) as Record<string, unknown>;
  const valor = porIdioma.pt ?? Object.values(porIdioma)[0];
  return typeof valor === "string" ? valor : "";
}

/** A primeira foto, na versão de 240 pixels. Só do endereço da loja: é o único que a proteção da página aceita. */
function fotoDe(imagens: any): string | null {
  const [primeira] = Array.isArray(imagens) ? [...imagens].sort((a, b) => (a?.position ?? 0) - (b?.position ?? 0)) : [];
  if (!URL.canParse(primeira?.src)) return null;
  const url = new URL(primeira.src);
  if (!/^https?:$/.test(url.protocol) || !url.hostname.endsWith(".mitiendanube.com")) return null;
  return `https://${url.hostname}${url.pathname.replace(/-\d+-\d+(\.\w+)$/, "-240-0$1")}`;
}

export const produtos: Tarefa = {
  fonte: "nuvemshop-produtos",
  intervaloMin: 23 * 60,
  configurada,
  async executar(ctx, cursor) {
    const pagina = Number(cursor ?? 1);
    const lote = await lerPagina(ctx, "products", {
      fields: "id,name,handle,images", sort_by: "created-at-ascending", per_page: String(PRODUTOS_POR_PAGINA), page: String(pagina),
    });
    const pecas = JSON.stringify(lote.map((bruto) => {
      const nome = emPortugues(bruto.name);
      const endereco = emPortugues(bruto.handle);
      if (!nome) throw formato();
      return { id: identificador(bruto.id), nome, tipo: tipoDaPeca(nome, endereco), serie: serieDaPeca(nome), link: endereco || null, foto: fotoDe(bruto.images) };
    }));
    // Pedidos já lidos com o tipo antigo precisam de nova conta. Vem antes, porque compara com o tipo ainda gravado
    const refazer = enfileirar(ctx, `
      select min(o.pago_em) as desde from json_each(?) n
      join pecas p on p.id = json_extract(n.value, '$.id') and p.tipo_manual = 0 and p.tipo is not json_extract(n.value, '$.tipo')
      join itens i on i.peca_id = p.id join pedidos o on o.id = i.pedido_id`, pecas);
    const gravar = ctx.banco.prepare(`
      insert into pecas (id, nome, tipo, serie, link, foto, atualizado_em)
      select ${["id", "nome", "tipo", "serie", "link", "foto"].map(campo).join(", ")}, ? from json_each(?) where true
      on conflict (id) do update set
        nome = excluded.nome, serie = excluded.serie, link = excluded.link, foto = excluded.foto, atualizado_em = excluded.atualizado_em,
        tipo = case when pecas.tipo_manual then pecas.tipo else excluded.tipo end`,
    ).bind(ctx.agora().toISOString(), pecas);
    await ctx.banco.batch([refazer, gravar]);
    const terminou = lote.length < PRODUTOS_POR_PAGINA;
    const juntar = terminou ? ligar(ctx, (await lerPecas(ctx)).trocas) : [];
    if (juntar.length) await ctx.banco.batch(juntar);
    return { cursor: terminou ? null : String(pagina + 1), terminou };
  },
};
