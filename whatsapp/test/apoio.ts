import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createHmac } from "node:crypto";
import type { Banco, Contexto, Envio, Pedido, Sentenca, ResultadoBanco } from "../src/tipos.ts";
import { configDeAmbiente } from "../src/config.ts";

type ValorBind = string | number | null | undefined | boolean;

class SentencaFalsa implements Sentenca {
  db: DatabaseSync;
  sql: string;
  valores: ValorBind[];

  constructor(db: DatabaseSync, sql: string, valores: ValorBind[] = []) {
    this.db = db;
    this.sql = sql;
    this.valores = valores;
  }

  bind(...valores: unknown[]): Sentenca {
    return new SentencaFalsa(this.db, this.sql, valores as ValorBind[]);
  }

  async run(): Promise<ResultadoBanco> {
    const resultado = this.db.prepare(this.sql).run(...this.valores);
    return {
      success: true,
      meta: {
        changes: Number(resultado.changes),
        last_row_id: Number(resultado.lastInsertRowid),
      },
    };
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const linha = this.db.prepare(this.sql).get(...this.valores);
    if (linha === undefined) return null;
    return { ...linha } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<ResultadoBanco<T>> {
    const linhas = this.db.prepare(this.sql).all(...this.valores);
    return {
      success: true,
      results: linhas.map((linha) => ({ ...linha }) as T),
    };
  }
}

/** D1 simulado sobre SQLite de verdade, aplicando a migração real. */
export class BancoFalso implements Banco {
  db: DatabaseSync;

  constructor() {
    this.db = new DatabaseSync(":memory:");
    const pasta = new URL("../migrations/", import.meta.url);
    const arquivos = readdirSync(pasta)
      .filter((nome) => nome.endsWith(".sql"))
      .sort();
    for (const arquivo of arquivos) {
      this.db.exec(readFileSync(new URL(arquivo, pasta), "utf8"));
    }
  }

  prepare(sql: string): Sentenca {
    return new SentencaFalsa(this.db, sql);
  }

  async batch(sentencas: Sentenca[]): Promise<ResultadoBanco[]> {
    const resultados: ResultadoBanco[] = [];
    for (const sentenca of sentencas) resultados.push(await sentenca.run());
    return resultados;
  }

  todos<T = Record<string, unknown>>(sql: string, ...valores: ValorBind[]): T[] {
    return this.db.prepare(sql).all(...valores).map((linha) => ({ ...linha }) as T);
  }

  um<T = Record<string, unknown>>(sql: string, ...valores: ValorBind[]): T | null {
    const linha = this.db.prepare(sql).get(...valores);
    return linha === undefined ? null : ({ ...linha } as T);
  }

  executar(sql: string, ...valores: ValorBind[]): number {
    const resultado = this.db.prepare(sql).run(...valores);
    return Number(resultado.changes);
  }
}

export interface Chamada {
  url: string;
  metodo: string;
  cabecalhos: Record<string, string>;
  corpo: any;
  formulario?: Record<string, any>;
  host: string;
  caminho: string;
}

export interface RespostaFalsa {
  status?: number;
  json?: unknown;
  texto?: string;
  erro?: string;
}

type Responder = (
  url: URL,
  init: RequestInit,
  corpo: any,
  chamada: Chamada,
) => RespostaFalsa | Response | Promise<RespostaFalsa | Response>;

interface Manipulador {
  casar: (url: URL, init: RequestInit, corpo: any) => boolean;
  responder: Responder;
}

/** Rede falsa: grava todas as chamadas e responde pelas rotas cadastradas. */
export class RedeFalsa {
  chamadas: Chamada[] = [];
  manipuladores: Manipulador[] = [];

  quando(
    casar: (url: URL, init: RequestInit, corpo: any) => boolean,
    responder: Responder,
  ): void {
    this.manipuladores.push({ casar, responder });
  }

  fetch = async (entrada: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url =
      typeof entrada === "string"
        ? new URL(entrada)
        : entrada instanceof URL
          ? new URL(entrada.toString())
          : new URL(entrada.url);
    const metodo = (init.method ?? "GET").toUpperCase();
    const cabecalhos: Record<string, string> = {};
    if (init.headers) {
      const cab = new Headers(init.headers);
      cab.forEach((valor, chave) => {
        cabecalhos[chave.toLowerCase()] = valor;
      });
    }
    let corpo: any = undefined;
    let formulario: Record<string, any> | undefined = undefined;
    if (typeof init.body === "string") {
      try {
        corpo = JSON.parse(init.body);
      } catch {
        corpo = init.body;
      }
    } else if (typeof FormData !== "undefined" && init.body instanceof FormData) {
      formulario = {};
      for (const [chave, valor] of init.body.entries()) {
        if (typeof valor === "string") {
          formulario[chave] = valor;
        } else {
          const arquivo = valor as File;
          formulario[chave] = {
            nome: arquivo.name,
            tipo: arquivo.type,
            tamanho: arquivo.size,
          };
        }
      }
    }
    const chamada: Chamada = {
      url: url.toString(),
      metodo,
      cabecalhos,
      corpo,
      formulario,
      host: url.hostname,
      caminho: url.pathname,
    };
    this.chamadas.push(chamada);

    const manipulador = this.manipuladores.find((m) => m.casar(url, init, corpo));
    if (!manipulador) {
      throw new Error(`Sem rota falsa para ${metodo} ${url.hostname}${url.pathname}`);
    }
    const resposta = await manipulador.responder(url, init, corpo, chamada);
    if (resposta instanceof Response) return resposta;
    if (resposta.erro !== undefined) throw new Error(resposta.erro);
    const status = resposta.status ?? 200;
    if (resposta.json !== undefined) {
      return new Response(JSON.stringify(resposta.json), {
        status,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(resposta.texto ?? "", { status });
  };

  chamadasEm(host: string): Chamada[] {
    return this.chamadas.filter((c) => c.host === host);
  }

  chamadasTelegram(metodo?: string): Chamada[] {
    return this.chamadas.filter((c) => {
      if (c.host !== "api.telegram.org") return false;
      if (!metodo) return true;
      return c.caminho.endsWith(`/${metodo}`);
    });
  }
}

export const ENV_PADRAO: Record<string, string> = {
  NUVEMSHOP_TOKEN: "token-nuvem-teste",
  NUVEMSHOP_LOJA_ID: "123456",
  TELEGRAM_BOT_TOKEN: "123456:TOKEN-SECRETO-TESTE",
  TELEGRAM_SEGREDO: "segredo-teste",
  TELEGRAM_CHAT_ID: "-1001234567890",
  TELEGRAM_ATENDENTES: "",
  URL_PUBLICA: "",
  ENTREGA: "cartao",
  AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix",
  TESTE_TELEFONES: "",
  META_PHONE_NUMBER_ID: "",
  PIX_VALIDADE_MIN: "1440",
  FRETES_MOTOBOY: "Lalamove, Motoboy",
  INSTRUCOES_RETIRADA: "Rua Teste, 10 - das 10h às 18h",
  TETO_MARKETING_MES: "30",
  TARIFA_MARKETING: "0.3217",
  CATEGORIA_AVALIACAO: "utilidade",
  MODELO_SEM_CUPOM: "",
  SACOLA_TELEFONES: "",
  ORIGENS_LOJA: "https://www.nbgstore.com.br,https://nbgstore.com.br",
};

export interface OpcoesAmbiente {
  env?: Record<string, string | undefined>;
  banco?: BancoFalso;
  rede?: RedeFalsa;
  agora?: Date | string;
  limitar?: (
    chave: string,
  ) => Promise<{ success?: boolean } | boolean> | { success?: boolean } | boolean;
  limitarGeral?: (
    chave: string,
  ) => Promise<{ success?: boolean } | boolean> | { success?: boolean } | boolean;
}

export function criarAmbiente(opcoes: OpcoesAmbiente = {}) {
  const banco = opcoes.banco ?? new BancoFalso();
  const rede = opcoes.rede ?? new RedeFalsa();
  let agora = opcoes.agora ? new Date(opcoes.agora) : new Date("2026-12-20T12:00:00Z");
  const env = { ...ENV_PADRAO, ...(opcoes.env ?? {}) };
  const config = configDeAmbiente(env);
  const binding = (env as Record<string, any>).LIMITE_SACOLA;
  const limitar = opcoes.limitar
    ? async (chave: string) => opcoes.limitar!(chave)
    : binding && typeof binding.limit === "function"
      ? async (chave: string) => binding.limit({ key: chave })
      : undefined;
  const bindingGeral = (env as Record<string, any>).LIMITE_SACOLA_GERAL;
  const limitarGeral = opcoes.limitarGeral
    ? async (chave: string) => opcoes.limitarGeral!(chave)
    : bindingGeral && typeof bindingGeral.limit === "function"
      ? async (chave: string) => bindingGeral.limit({ key: chave })
      : undefined;
  const ctx: Contexto = {
    config,
    banco,
    buscar: rede.fetch as typeof fetch,
    agora: () => new Date(agora),
    ...(limitar ? { limitar } : {}),
    ...(limitarGeral ? { limitarGeral } : {}),
  };
  return {
    ctx,
    banco,
    rede,
    config,
    env,
    definirAgora(valor: Date | string) {
      agora = new Date(valor);
    },
    avancar(ms: number) {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

export function limparData(texto: string | null | undefined): number | null {
  if (!texto) return null;
  const normalizado = texto.replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  const data = new Date(normalizado);
  return Number.isNaN(data.getTime()) ? null : data.getTime();
}

export async function definirEstado(
  banco: Banco,
  nome: string,
  valor: string,
): Promise<void> {
  await banco
    .prepare(
      "INSERT INTO estado (nome, valor) VALUES (?, ?) ON CONFLICT(nome) DO UPDATE SET valor = excluded.valor",
    )
    .bind(nome, valor)
    .run();
}

export async function lerEstadoBanco(banco: Banco, nome: string): Promise<string | null> {
  const linha = await banco
    .prepare("SELECT valor FROM estado WHERE nome = ?")
    .bind(nome)
    .first<{ valor: string }>();
  return linha ? linha.valor : null;
}

export function criarPedido(parcial: Partial<Pedido> = {}): Pedido {
  return {
    id: 9001,
    number: 1042,
    origin: "store",
    channel: "not-provided",
    status: "open",
    payment_status: "paid",
    payment_details: { method: "credit_card" },
    total: "189.90",
    currency: "BRL",
    contact_name: "Maria Silva",
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    created_at: "2026-12-20T10:00:00+0000",
    paid_at: "2026-12-20T10:05:00+0000",
    cancelled_at: null,
    updated_at: "2026-12-20T11:30:00+0000",
    products: [{ name: "Oversized Scorpion P" }],
    fulfillment_orders: [],
    fulfillments: [],
    ...parcial,
  };
}

export function criarEnvio(parcial: Partial<Envio> = {}): Envio {
  return {
    id: 701,
    status: "DISPATCHED",
    shipping: {
      type: "ship",
      carrier: { name: "Correios" },
      option: { name: "PAC" },
    },
    tracking_info: {
      code: "BR123456789",
      url: "https://rastreio.exemplo/BR123456789",
    },
    fulfilled_at: "2026-12-20T11:30:00+0000",
    updated_at: "2026-12-20T11:30:00+0000",
    status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-20T11:30:00+0000" }],
    ...parcial,
  };
}

export interface OpcoesNuvemshop {
  pedidos?: Pedido[];
  porId?: Record<string, Pedido | null>;
  falhar?: (url: URL, chamada: Chamada) => RespostaFalsa | null;
}

/** Servidor Nuvemshop falso que filtra pedidos pelos parâmetros da consulta. */
export function servirNuvemshop(rede: RedeFalsa, opcoes: OpcoesNuvemshop = {}) {
  const estado = {
    pedidos: opcoes.pedidos ?? [],
    porId: opcoes.porId ?? {},
    falhar: opcoes.falhar ?? null,
  };

  rede.quando(
    (url) => url.hostname === "api.nuvemshop.com.br",
    (url, init, _corpo, chamada) => {
      if (estado.falhar) {
        const falha = estado.falhar(url, chamada);
        if (falha) return falha;
      }
      const partes = url.pathname.split("/").filter(Boolean);
      const indiceOrders = partes.indexOf("orders");
      if (indiceOrders >= 0 && partes.length > indiceOrders + 1) {
        const id = partes[indiceOrders + 1];
        if (id in estado.porId) {
          const pedido = estado.porId[id];
          if (pedido === null) return { status: 404, texto: "Pedido não encontrado" };
          return { json: pedido };
        }
        const achado = estado.pedidos.find((p) => String(p.id) === id);
        if (!achado) return { status: 404, texto: "Pedido não encontrado" };
        return { json: achado };
      }

      let lista = estado.pedidos.slice();
      const params = url.searchParams;
      const pagamento = params.get("payment_status");
      if (pagamento) lista = lista.filter((p) => p.payment_status === pagamento);
      const status = params.get("status");
      if (status) lista = lista.filter((p) => p.status === status);
      const atualizadoMin = params.get("updated_at_min");
      if (atualizadoMin) {
        const limite = limparData(atualizadoMin) ?? 0;
        lista = lista.filter((p) => (limparData(p.updated_at) ?? 0) >= limite);
      }
      const criadoMin = params.get("created_at_min");
      if (criadoMin) {
        const limite = limparData(criadoMin) ?? 0;
        lista = lista.filter((p) => (limparData(p.created_at) ?? 0) >= limite);
      }
      const porPagina = Number(params.get("per_page") ?? "200");
      const pagina = Number(params.get("page") ?? "1");
      const inicio = (pagina - 1) * porPagina;
      return { json: lista.slice(inicio, inicio + porPagina) };
    },
  );

  return estado;
}

export interface TelefoneFalsoEstado {
  falharEnvio: boolean;
  falharEdicao: boolean;
  falharProximos: number;
  proximoMessageId: number;
  proximoTopicoId: number;
  enviados: any[];
  editados: any[];
  callbacks: any[];
  webhooks: any[];
  topicos: any[];
  reacoes: any[];
  midias: any[];
  arquivos: Record<string, { file_path: string; file_size?: number }>;
  responderMetodo?: (
    metodo: string,
    corpo: any,
    url: URL,
    init: RequestInit,
  ) => RespostaFalsa | Response | null | undefined | Promise<RespostaFalsa | Response | null | undefined>;
}

/** Telegram falso; grava os envios e permite derrubar sendMessage sob demanda. */
export function servirTelegram(
  rede: RedeFalsa,
  opcoes: Partial<TelefoneFalsoEstado> = {},
): TelefoneFalsoEstado {
  const estado: TelefoneFalsoEstado = {
    falharEnvio: opcoes.falharEnvio ?? false,
    falharEdicao: opcoes.falharEdicao ?? false,
    falharProximos: opcoes.falharProximos ?? 0,
    proximoMessageId: opcoes.proximoMessageId ?? 500,
    proximoTopicoId: opcoes.proximoTopicoId ?? 900,
    enviados: [],
    editados: [],
    callbacks: [],
    webhooks: [],
    topicos: [],
    reacoes: [],
    midias: [],
    arquivos: opcoes.arquivos ?? {},
    responderMetodo: opcoes.responderMetodo,
  };

  rede.quando(
    (url) => url.hostname === "api.telegram.org",
    async (url, init, corpo) => {
      if (url.pathname.startsWith("/file/")) {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "application/octet-stream" },
        });
      }
      const metodo = url.pathname.split("/").pop() ?? "";
      if (estado.responderMetodo) {
        const especial = await estado.responderMetodo(metodo, corpo, url, init);
        if (especial) return especial;
      }
      if (metodo === "sendMessage") {
        if (estado.falharProximos > 0) {
          estado.falharProximos--;
          return { status: 500, json: { ok: false } };
        }
        if (estado.falharEnvio) return { status: 500, json: { ok: false } };
        estado.enviados.push(corpo);
        const message_id = estado.proximoMessageId++;
        return { json: { ok: true, result: { message_id } } };
      }
      if (metodo === "editMessageText") {
        if (estado.falharEdicao) return { status: 500, json: { ok: false } };
        estado.editados.push(corpo);
        return { json: { ok: true, result: true } };
      }
      if (metodo === "answerCallbackQuery") {
        estado.callbacks.push(corpo);
        return { json: { ok: true, result: true } };
      }
      if (metodo === "setWebhook") {
        estado.webhooks.push(corpo);
        return { json: { ok: true, result: true } };
      }
      if (metodo === "createForumTopic") {
        estado.topicos.push(corpo);
        const message_thread_id = estado.proximoTopicoId++;
        return { json: { ok: true, result: { message_thread_id } } };
      }
      if (metodo === "setMessageReaction") {
        estado.reacoes.push(corpo);
        return { json: { ok: true, result: true } };
      }
      if (metodo === "getFile") {
        const fileId = String(corpo?.file_id ?? "");
        const arquivo = estado.arquivos[fileId] ?? {
          file_path: `arquivos/${fileId}`,
          file_size: 4,
        };
        return { json: { ok: true, result: { file_id: fileId, ...arquivo } } };
      }
      if (
        metodo === "sendPhoto" ||
        metodo === "sendVideo" ||
        metodo === "sendDocument" ||
        metodo === "sendVoice" ||
        metodo === "sendAudio"
      ) {
        estado.midias.push({ metodo, formulario: corpo, init });
        const message_id = estado.proximoMessageId++;
        return { json: { ok: true, result: { message_id } } };
      }
      return { json: { ok: true, result: true } };
    },
  );

  return estado;
}

export function cabecalhoTelegram(segredo: string): Record<string, string> {
  return { "X-Telegram-Bot-Api-Secret-Token": segredo };
}

export function requisicaoTelegram(
  corpo: unknown,
  segredo: string | null,
  url = "https://worker.exemplo/telegram",
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (segredo !== null) headers["X-Telegram-Bot-Api-Secret-Token"] = segredo;
  return new Request(url, {
    method: "POST",
    headers,
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

export function requisicaoMeta(
  corpo: unknown,
  segredo: string,
  opcoes: { url?: string; metodo?: string; assinatura?: string | null } = {},
): Request {
  const texto = typeof corpo === "string" ? corpo : JSON.stringify(corpo);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opcoes.assinatura !== null) {
    headers["X-Hub-Signature-256"] = opcoes.assinatura ?? assinaturaMeta(texto, segredo);
  }
  return new Request(opcoes.url ?? "https://worker.exemplo/meta", {
    method: opcoes.metodo ?? "POST",
    headers,
    body: texto,
  });
}

export function assinaturaMeta(corpo: string, segredo: string): string {
  return `sha256=${createHmac("sha256", segredo).update(corpo, "utf8").digest("hex")}`;
}

export function requisicaoMetaGet(parametros: Record<string, string>): Request {
  const url = new URL("https://worker.exemplo/meta");
  for (const [chave, valor] of Object.entries(parametros)) {
    url.searchParams.set(chave, valor);
  }
  return new Request(url.toString(), { method: "GET" });
}

export interface CheckoutFalso {
  id: number | string;
  storefront?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  abandoned_checkout_url?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
  products?: { name?: string | null; quantity?: number | string | null }[] | null;
  [chave: string]: unknown;
}

export function criarCheckout(parcial: Partial<CheckoutFalso> = {}): CheckoutFalso {
  return {
    id: 5001,
    storefront: "store",
    contact_name: "Maria Silva",
    contact_phone: "21 99999-8888",
    contact_email: "maria@exemplo.com",
    abandoned_checkout_url: "https://nbgstore.com.br/checkouts/5001",
    created_at: "2026-12-20T11:00:00+0000",
    completed_at: null,
    products: [{ name: "Oversized Scorpion P", quantity: 1 }],
    ...parcial,
  };
}

export interface ClienteFalso {
  id?: number | string;
  email?: string | null;
  phone?: string | null;
  accepts_marketing?: unknown;
  [chave: string]: unknown;
}

export function criarCliente(parcial: Partial<ClienteFalso> = {}): ClienteFalso {
  return {
    id: 1,
    email: "maria@exemplo.com",
    phone: "5521999998888",
    accepts_marketing: true,
    ...parcial,
  };
}

export interface OpcoesNuvemshopMarketing {
  pedidos?: Pedido[];
  porId?: Record<string, Pedido | null>;
  checkouts?: CheckoutFalso[];
  checkoutPorId?: Record<string, CheckoutFalso | null>;
  clientes?: ClienteFalso[];
  falhar?: (url: URL, chamada: Chamada) => RespostaFalsa | null;
}

/** Servidor Nuvemshop falso com pedidos, checkouts e clientes para marketing. */
export function servirNuvemshopMarketing(
  rede: RedeFalsa,
  opcoes: OpcoesNuvemshopMarketing = {},
) {
  const estado = {
    pedidos: opcoes.pedidos ?? [],
    porId: opcoes.porId ?? {},
    checkouts: opcoes.checkouts ?? [],
    checkoutPorId: opcoes.checkoutPorId ?? {},
    clientes: opcoes.clientes ?? [],
    falhar: opcoes.falhar ?? null,
  };

  rede.quando(
    (url) => url.hostname === "api.nuvemshop.com.br",
    (url, _init, _corpo, chamada) => {
      if (estado.falhar) {
        const falha = estado.falhar(url, chamada);
        if (falha) return falha;
      }
      const partes = url.pathname.split("/").filter(Boolean);
      const indiceOrders = partes.indexOf("orders");
      const indiceCheckouts = partes.indexOf("checkouts");
      const indiceClientes = partes.indexOf("customers");

      if (indiceOrders >= 0 && partes.length > indiceOrders + 1) {
        const id = decodeURIComponent(partes[indiceOrders + 1]);
        if (id in estado.porId) {
          const pedido = estado.porId[id];
          if (pedido === null) return { status: 404, texto: "Pedido não encontrado" };
          return { json: pedido };
        }
        const achado = estado.pedidos.find(
          (pedido) => String(pedido.id) === id,
        );
        if (!achado) return { status: 404, texto: "Pedido não encontrado" };
        return { json: achado };
      }

      if (indiceCheckouts >= 0) {
        if (partes.length > indiceCheckouts + 1) {
          const id = decodeURIComponent(partes[indiceCheckouts + 1]);
          if (id in estado.checkoutPorId) {
            const checkout = estado.checkoutPorId[id];
            if (checkout === null) {
              return { status: 404, texto: "Checkout não encontrado" };
            }
            return { json: checkout };
          }
          const achado = estado.checkouts.find((item) => String(item.id) === id);
          if (!achado) return { status: 404, texto: "Checkout não encontrado" };
          return { json: achado };
        }
        const porPagina = Number(url.searchParams.get("per_page") ?? "50");
        const pagina = Number(url.searchParams.get("page") ?? "1");
        const inicio = (pagina - 1) * porPagina;
        return { json: estado.checkouts.slice(inicio, inicio + porPagina) };
      }

      if (indiceClientes >= 0) {
        let lista = estado.clientes.slice();
        const email = url.searchParams.get("email");
        if (email) {
          const procurado = email.trim().toLowerCase();
          lista = lista.filter(
            (cliente) => String(cliente.email ?? "").trim().toLowerCase() === procurado,
          );
        }
        const porPagina = Number(url.searchParams.get("per_page") ?? "50");
        const pagina = Number(url.searchParams.get("page") ?? "1");
        const inicio = (pagina - 1) * porPagina;
        return { json: lista.slice(inicio, inicio + porPagina) };
      }

      if (indiceOrders >= 0) {
        let lista = estado.pedidos.slice();
        const pagamento = url.searchParams.get("payment_status");
        if (pagamento && pagamento.toLowerCase() !== "any") {
          lista = lista.filter(
            (pedido) =>
              String(pedido.payment_status ?? "").trim().toLowerCase() ===
              pagamento.trim().toLowerCase(),
          );
        }
        const status = url.searchParams.get("status");
        if (status && status.toLowerCase() !== "any") {
          lista = lista.filter(
            (pedido) =>
              String(pedido.status ?? "").trim().toLowerCase() ===
              status.trim().toLowerCase(),
          );
        }
        const atualizadoMin = url.searchParams.get("updated_at_min");
        if (atualizadoMin) {
          const limite = limparData(atualizadoMin) ?? 0;
          lista = lista.filter(
            (pedido) => (limparData(pedido.updated_at) ?? 0) >= limite,
          );
        }
        const criadoMin = url.searchParams.get("created_at_min");
        if (criadoMin) {
          const limite = limparData(criadoMin) ?? 0;
          lista = lista.filter(
            (pedido) => (limparData(pedido.created_at) ?? 0) >= limite,
          );
        }
        const q = url.searchParams.get("q");
        if (q) {
          const termo = q.trim().toLowerCase();
          const digitosTermo = termo.replace(/\D/g, "");
          lista = lista.filter((pedido) => {
            const email = String(pedido.contact_email ?? "").trim().toLowerCase();
            const telefone = String(pedido.contact_phone ?? "").replace(/\D/g, "");
            const nome = String(pedido.contact_name ?? "").trim().toLowerCase();
            if (email && (email === termo || email.includes(termo))) return true;
            if (nome && nome.includes(termo)) return true;
            if (digitosTermo.length >= 8 && telefone.includes(digitosTermo)) return true;
            return false;
          });
        }
        const porPagina = Number(url.searchParams.get("per_page") ?? "200");
        const pagina = Number(url.searchParams.get("page") ?? "1");
        const inicio = (pagina - 1) * porPagina;
        return { json: lista.slice(inicio, inicio + porPagina) };
      }

      return { status: 404, texto: "Rota não encontrada" };
    },
  );

  return estado;
}
