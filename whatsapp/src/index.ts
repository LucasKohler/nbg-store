import type { Banco, Contexto, LimitadorSacola } from "./tipos.ts";
import { configDeAmbiente } from "./config.ts";
import { rodarCiclo } from "./ciclo.ts";
import { mandarResumo } from "./resumo.ts";
import { tratarWebhookTelegram } from "./webhook-telegram.ts";
import { tratarGetMeta, tratarPostMeta } from "./webhook-meta.ts";
import { tratarSacola } from "./sacola.ts";

export { avisosDoPedido } from "./avisos.ts";
export { rodarCiclo } from "./ciclo.ts";
export { mandarResumo } from "./resumo.ts";

export interface Ambiente extends Record<string, unknown> {
  BANCO?: Banco;
  LIMITE_SACOLA?: LimitadorSacola;
  LIMITE_SACOLA_GERAL?: LimitadorSacola;
}

export function criarContexto(env: Ambiente): Contexto {
  if (!env.BANCO) throw new Error("Binding BANCO ausente");
  return {
    config: configDeAmbiente(env),
    banco: env.BANCO,
    buscar: ((entrada: RequestInfo | URL, init?: RequestInit) =>
      fetch(entrada, init)) as typeof fetch,
    agora: () => new Date(),
    limitar: env.LIMITE_SACOLA
      ? (chave: string) => env.LIMITE_SACOLA!.limit({ key: chave })
      : undefined,
    limitarGeral: env.LIMITE_SACOLA_GERAL
      ? (chave: string) => env.LIMITE_SACOLA_GERAL!.limit({ key: chave })
      : undefined,
  };
}

export function tratar(req: Request, ctx: Contexto): Promise<Response> {
  const url = new URL(req.url);
  if (url.pathname === "/telegram" && req.method === "POST") {
    return tratarWebhookTelegram(req, ctx);
  }
  if (url.pathname === "/meta" && req.method === "GET") {
    return tratarGetMeta(req, ctx);
  }
  if (url.pathname === "/meta" && req.method === "POST") {
    return tratarPostMeta(req, ctx);
  }
  if (url.pathname === "/sacola" && (req.method === "POST" || req.method === "OPTIONS")) {
    return tratarSacola(req, ctx);
  }
  return Promise.resolve(new Response("Não encontrado", { status: 404 }));
}

export default {
  async fetch(req: Request, env: Ambiente): Promise<Response> {
    return tratar(req, criarContexto(env));
  },
  async scheduled(
    controller: { cron?: string },
    env: Ambiente,
    _ctx?: unknown,
  ): Promise<void> {
    const ctx = criarContexto(env);
    if (controller.cron === "0 12 * * *") {
      await mandarResumo(ctx);
    } else {
      await rodarCiclo(ctx);
    }
  },
};
