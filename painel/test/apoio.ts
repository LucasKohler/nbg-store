import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Banco, Config, Contexto, ResultadoBanco, Sentenca, Tarefa } from "../src/tipos.ts";
import { configDeAmbiente } from "../src/config.ts";
import { atender } from "../src/index.ts";

class SentencaFalsa implements Sentenca {
  db: DatabaseSync;
  sql: string;
  valores: any[];
  constructor(db: DatabaseSync, sql: string, valores: any[] = []) {
    this.db = db;
    this.sql = sql;
    this.valores = valores;
  }
  bind(...valores: unknown[]): Sentenca {
    // O D1 recusa undefined, e o SQLite do Node também
    return new SentencaFalsa(this.db, this.sql, valores);
  }
  async run(): Promise<ResultadoBanco> {
    return { meta: { changes: Number(this.db.prepare(this.sql).run(...this.valores).changes) } };
  }
  async first<T>(): Promise<T | null> {
    const linha = this.db.prepare(this.sql).get(...this.valores);
    return linha ? ({ ...linha } as T) : null;
  }
  async all<T>(): Promise<ResultadoBanco<T>> {
    return { results: this.db.prepare(this.sql).all(...this.valores).map((l) => ({ ...l }) as T) };
  }
}

/** D1 sobre SQLite de verdade, com a migração real. */
export class BancoFalso implements Banco {
  db = new DatabaseSync(":memory:");
  constructor() {
    this.db.exec("pragma foreign_keys = on");
    const pasta = new URL("../migrations/", import.meta.url);
    for (const nome of readdirSync(pasta).sort()) this.db.exec(readFileSync(new URL(nome, pasta), "utf8"));
  }
  prepare(sql: string): Sentenca {
    return new SentencaFalsa(this.db, sql);
  }
  async batch(sentencas: Sentenca[]): Promise<ResultadoBanco[]> {
    this.db.exec("begin");
    try {
      const resultados = [];
      for (const s of sentencas) resultados.push(/^\s*select/i.test((s as SentencaFalsa).sql) ? await s.all() : await s.run());
      this.db.exec("commit");
      return resultados;
    } catch (erro) {
      this.db.exec("rollback");
      throw erro;
    }
  }
  todos(sql: string, ...valores: any[]): any[] {
    return this.db.prepare(sql).all(...valores).map((l) => ({ ...l }));
  }
  um(sql: string, ...valores: any[]): any {
    return this.todos(sql, ...valores)[0];
  }
  /** Tudo o que está gravado, para procurar o que não deveria estar. */
  despejo(): string {
    return this.todos("select name from sqlite_master where type = 'table'")
      .map(({ name }) => JSON.stringify(this.todos(`select * from ${name}`))).join("\n");
  }
}

export const TIME = "nbg.cloudflareaccess.com";
export const EMAIL = "dono@exemplo.com";
export const ORIGEM = "https://painel.exemplo";
const algoritmo = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const gerarPar = () => crypto.subtle.generateKey(
  { ...algoritmo, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"],
) as Promise<CryptoKeyPair>;
const par = await gerarPar();
const jwk = await crypto.subtle.exportKey("jwk", par.publicKey);
const base64Url = (dados: string | ArrayBuffer) => Buffer.from(dados as any).toString("base64url");

export async function assinar(agora: Date, mudar: Record<string, unknown> = {}, outraChave = false, cabecalho = {}): Promise<string> {
  const segundos = Math.floor(agora.getTime() / 1000);
  const partes = [
    { alg: "RS256", kid: "chave-1", ...cabecalho },
    { iss: `https://${TIME}`, aud: ["publico-1"], email: EMAIL, iat: segundos, exp: segundos + 3600, ...mudar },
  ].map((p) => base64Url(JSON.stringify(p))).join(".");
  const chave = outraChave ? (await gerarPar()).privateKey : par.privateKey;
  return `${partes}.${base64Url(await crypto.subtle.sign(algoritmo.name, chave, new TextEncoder().encode(partes)))}`;
}

export interface Chamada { url: URL; metodo: string; cabecalhos: Headers; corpo: any }
type Resposta = { status?: number; corpo?: unknown; texto?: string } | Error;

export function preparar(config: Partial<Config> = {}, agora = "2026-12-20T15:00:00.000Z") {
  const banco = new BancoFalso();
  const chamadas: Chamada[] = [];
  const teste = {
    banco, chamadas, agora: new Date(agora),
    /** Rede falsa. O teste troca esta função. */
    rede: (_c: Chamada): Resposta => ({ status: 500 }),
    avancar(minutos: number) { teste.agora = new Date(teste.agora.getTime() + minutos * 60_000); },
    avisos: () => chamadas.filter((c) => c.url.hostname === "api.telegram.org"),
    fora: () => chamadas.filter((c) => !["api.telegram.org", TIME].includes(c.url.hostname)),
    ctx: null as unknown as Contexto,
    async pedir(caminho: string, opcoes: { corpo?: unknown; origem?: string | null; token?: string | null; metodo?: string } = {}) {
      const headers = new Headers();
      const token = opcoes.token === undefined ? await assinar(teste.agora) : opcoes.token;
      if (token) headers.set("cf-access-jwt-assertion", token);
      const grava = opcoes.corpo !== undefined;
      if (grava && opcoes.origem !== null) headers.set("origin", opcoes.origem ?? ORIGEM);
      const req = new Request(ORIGEM + caminho, {
        method: opcoes.metodo ?? (grava ? "POST" : "GET"), headers, body: grava ? JSON.stringify(opcoes.corpo) : undefined,
      });
      const resposta = await atender(req, teste.ctx, { fetch: async () => new Response("arquivo da tela") });
      const texto = await resposta.text();
      let dados: any = texto;
      try { dados = JSON.parse(texto); } catch {}
      return { status: resposta.status, dados, cabecalhos: resposta.headers };
    },
  };
  teste.ctx = {
    config: { ...configDeAmbiente({
      ACCESS_TIME: TIME, ACCESS_AUD: "publico-1", ACCESS_AUD_MCP: "publico-mcp", TELEGRAM_BOT_TOKEN: "segredo-telegram", TELEGRAM_CHAT_ID: "1",
      NUVEMSHOP_TOKEN: "segredo-loja", NUVEMSHOP_LOJA_ID: "7", YOUTUBE_CHAVE: "segredo-youtube", YOUTUBE_CANAL: "UC1",
      INSTAGRAM_TOKEN: "segredo-instagram", META_ANUNCIOS_TOKEN: "segredo-anuncios", META_ANUNCIOS_CONTA: "9", CIFRA_CHAVE: "segredo-cifra",
    }), ...config },
    banco,
    agora: () => teste.agora,
    buscar: (async (entrada: any, opcoes: any = {}) => {
      const chamada = { url: new URL(String(entrada)), metodo: opcoes.method ?? "GET", cabecalhos: new Headers(opcoes.headers), corpo: opcoes.body instanceof URLSearchParams ? Object.fromEntries(opcoes.body) : opcoes.body ? JSON.parse(opcoes.body) : null };
      chamadas.push(chamada);
      if (chamada.url.hostname === TIME) return Response.json({ keys: [{ ...jwk, kid: "chave-1" }] });
      if (chamada.url.hostname === "api.telegram.org") return Response.json({ ok: true });
      const resposta = teste.rede(chamada);
      if (resposta instanceof Error) throw resposta;
      return new Response(resposta.texto ?? JSON.stringify(resposta.corpo ?? null), { status: resposta.status ?? 200 });
    }) as typeof fetch,
  };
  return teste;
}
export type Teste = ReturnType<typeof preparar>;

/** Roda a tarefa até terminar, como os ciclos do cron fariam. */
export async function ateOFim(teste: Teste, tarefa: Tarefa, cursor: string | null = null): Promise<string | null> {
  for (let volta = 0; volta < 50; volta++) {
    const r = await tarefa.executar(teste.ctx, cursor);
    cursor = r.cursor;
    if (r.terminou) return cursor;
  }
  throw new Error("a tarefa não terminou");
}

export function pedidoLoja(mudar: Record<string, any> = {}): any {
  return {
    id: 9001, number: 1042, status: "open", payment_status: "paid", shipping_status: "unshipped",
    payment_details: { method: "pix", credit_card_company: null, installments: 1 },
    total: "89.90", created_at: "2026-12-10T14:00:00+0000", paid_at: "2026-12-10T14:05:00+0000", updated_at: "2026-12-10T14:05:00+0000",
    products: [produtoPedido()], fulfillment_orders: [envio()], transactions: [], ...mudar,
  };
}
export function produtoPedido(mudar: Record<string, any> = {}): any {
  return {
    id: 501, product_id: 11, variant_id: "426", name: "Camiseta Goku - Dragon Ball (P, Preta)", name_without_variants: "Camiseta Goku - Dragon Ball",
    price: "89.90", quantity: "1", variant_values: ["P", "Preta"], ...mudar,
  };
}
export function envio(cliente: unknown = 0, loja: unknown = 0, mudar: Record<string, any> = {}): any {
  const custo = (value: unknown) => (value === null ? null : { value, currency: "BRL" });
  return { status: "UNPACKED", fulfilled_at: null, shipping: { type: "ship", consumer_cost: custo(cliente), merchant_cost: custo(loja) }, ...mudar };
}

/** A lista de pedidos da loja, sem nada a mais na consulta de cada pedido. */
export const redeDaLoja = (lista: any[]) => ({ url }: Chamada): Resposta =>
  url.pathname.endsWith("/fulfillment-orders") ? { status: 404, texto: "Not Found" } : { corpo: lista };

/** Os custos dos exemplos da especificação. */
export function cadastrarCustos(banco: BancoFalso, desde = "2026-01-01"): void {
  const linhas = { "tipo:tradicional": 3500, "tipo:samurai": 4000, "tipo:oversized": 5500, embalagem: 750, imposto: 400 };
  for (const [alvo, valor] of Object.entries(linhas)) {
    banco.todos("insert into custos (alvo, valor, vale_desde, criado_por, criado_em) values (?, ?, ?, 'teste', '2026-01-01') returning id", alvo, valor, desde);
  }
}
