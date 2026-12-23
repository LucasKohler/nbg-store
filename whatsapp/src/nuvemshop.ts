import type { Contexto, Pedido } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";

export const CAMPOS_PEDIDO =
  "id,number,origin,channel,status,payment_status,payment_details,total,currency,contact_name,contact_phone,contact_email,created_at,paid_at,cancelled_at,updated_at,products,fulfillment_orders,fulfillments";

const PAGINAS_MAXIMAS = 10;
const POR_PAGINA = 200;

function baseUrl(ctx: Contexto): string {
  return `https://api.nuvemshop.com.br/2026-11/${encodeURIComponent(ctx.config.nuvemshopLojaId)}`;
}

function cabecalhos(ctx: Contexto): Record<string, string> {
  return {
    Authorization: `Bearer ${ctx.config.nuvemshopToken}`,
    "User-Agent": "nbg-whatsapp",
    Accept: "application/json",
  };
}

function statusRede(erro: unknown): string {
  if (erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError")) {
    return "timeout";
  }
  return "rede";
}

async function chamar(ctx: Contexto, url: string): Promise<Response> {
  try {
    return await ctx.buscar(url, {
      method: "GET",
      headers: cabecalhos(ctx),
      signal: AbortSignal.timeout(10000),
    });
  } catch (erro) {
    throw new ErroServico("nuvemshop", statusRede(erro));
  }
}

async function listarPedidos(
  ctx: Contexto,
  parametros: Record<string, string>,
): Promise<Pedido[]> {
  const acumulado: Pedido[] = [];
  for (let pagina = 1; pagina <= PAGINAS_MAXIMAS; pagina++) {
    const url = new URL(`${baseUrl(ctx)}/orders`);
    url.searchParams.set("aggregates", "fulfillment_orders");
    url.searchParams.set("per_page", String(POR_PAGINA));
    url.searchParams.set("fields", CAMPOS_PEDIDO);
    for (const [chave, valor] of Object.entries(parametros)) {
      url.searchParams.set(chave, valor);
    }
    url.searchParams.set("page", String(pagina));

    const resposta = await chamar(ctx, url.toString());
    if (resposta.status === 404) {
      let corpo = "";
      try {
        corpo = await resposta.text();
      } catch {
        corpo = "";
      }
      if (corpo.includes("Last page is")) return acumulado;
      throw new ErroServico("nuvemshop", 404);
    }
    if (!resposta.ok) throw new ErroServico("nuvemshop", resposta.status);

    let dados: unknown;
    try {
      dados = await resposta.json();
    } catch {
      throw new ErroServico("nuvemshop", "formato");
    }
    if (!Array.isArray(dados)) throw new ErroServico("nuvemshop", "formato");

    const lote = dados as Pedido[];
    acumulado.push(...lote);
    if (lote.length < POR_PAGINA) return acumulado;
    if (pagina === PAGINAS_MAXIMAS) {
      throw new ErroServico("nuvemshop", "limite_paginas");
    }
  }
  return acumulado;
}

export async function listarAlterados(ctx: Contexto, desde: Date): Promise<Pedido[]> {
  return listarPedidos(ctx, { updated_at_min: desde.toISOString() });
}

export async function listarPixPendentes(ctx: Contexto, agora: Date): Promise<Pedido[]> {
  const desde = new Date(agora.getTime() - 48 * 60 * 60 * 1000);
  return listarPedidos(ctx, {
    payment_status: "pending",
    created_at_min: desde.toISOString(),
  });
}

export async function listarPagosAbertos(ctx: Contexto, agora: Date): Promise<Pedido[]> {
  const desde = new Date(agora.getTime() - 30 * 24 * 60 * 60 * 1000);
  return listarPedidos(ctx, {
    payment_status: "paid",
    status: "open",
    created_at_min: desde.toISOString(),
  });
}

export async function lerPedido(
  ctx: Contexto,
  id: string | number,
): Promise<Pedido | null> {
  const url = new URL(`${baseUrl(ctx)}/orders/${encodeURIComponent(String(id))}`);
  url.searchParams.set("aggregates", "fulfillment_orders");
  url.searchParams.set("fields", CAMPOS_PEDIDO);

  const resposta = await chamar(ctx, url.toString());
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new ErroServico("nuvemshop", resposta.status);

  try {
    const dados = (await resposta.json()) as unknown;
    if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
      throw new ErroServico("nuvemshop", "formato");
    }
    return dados as Pedido;
  } catch (erro) {
    if (erro instanceof ErroServico) throw erro;
    throw new ErroServico("nuvemshop", "formato");
  }
}
