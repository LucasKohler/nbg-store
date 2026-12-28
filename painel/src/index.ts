import type { Contexto, Rota } from "./tipos.ts";
import { identificar } from "./acesso.ts";
import { configDeAmbiente } from "./config.ts";
import { executarFila } from "./fila.ts";
import { ErroCampo, json } from "./http.ts";
import { atenderMcp } from "./mcp.ts";
import { ajustes } from "./rotas/ajustes.ts";
import { buscas } from "./rotas/buscas.ts";
import { carrinhos } from "./rotas/carrinhos.ts";
import { clientes } from "./rotas/clientes.ts";
import { consulta } from "./rotas/consulta.ts";
import { conteudo } from "./rotas/conteudo.ts";
import { estatisticas } from "./rotas/estatisticas.ts";
import { fechamento } from "./rotas/fechamento.ts";
import { frete } from "./rotas/frete.ts";
import { gastos } from "./rotas/gastos.ts";
import { importar } from "./rotas/importar.ts";
import { redes } from "./rotas/redes.ts";
import { visitas } from "./rotas/visitas.ts";
import { TAREFAS } from "./tarefas.ts";

const ROTAS: Rota[] = [consulta, clientes, ajustes, gastos, fechamento, frete, conteudo, importar, visitas, estatisticas, carrinhos, redes, buscas];
interface Arquivos { fetch(req: Request): Promise<Response> }

const PROTECAO = {
  "content-security-policy": "default-src 'none'; script-src 'self'; connect-src 'self'; manifest-src 'self'; img-src 'self' data: https://*.mitiendanube.com; "
    + "style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

async function responder(req: Request, ctx: Contexto, arquivos: Arquivos): Promise<Response> {
  const url = new URL(req.url);
  // Dois logins separados: o do agente não abre as telas nem grava, e o das telas não abre o MCP
  const { accessAud, accessAudMcp } = ctx.config;
  const doMcp = /^\/mcp(\/|$)/.test(url.pathname);
  const email = await identificar(req, ctx, doMcp ? accessAudMcp : accessAud);
  if (!email || (doMcp && accessAudMcp === accessAud)) return new Response("Acesso negado.", { status: 403 });
  if (doMcp) return atenderMcp(req, ctx, email);
  if (req.method !== "GET" && req.method !== "HEAD" && req.headers.get("origin") !== url.origin) {
    return new Response("Origem recusada.", { status: 403 });
  }
  if (!url.pathname.startsWith("/api/")) return arquivos.fetch(req);
  try {
    for (const rota of ROTAS) {
      const resposta = await rota(req, ctx, email);
      if (resposta) return resposta;
    }
    return json({ mensagem: "Não encontrado." }, 404);
  } catch (erro) {
    if (erro instanceof ErroCampo) return json({ campo: erro.campo, mensagem: erro.message }, 400);
    // Só o tipo do erro: a mensagem pode trazer dado do pedido
    console.error(JSON.stringify({ rota: url.pathname, erro: erro instanceof Error ? erro.name : "desconhecido" }));
    return json({ mensagem: "Algo falhou aqui. Tente de novo." }, 500);
  }
}

export async function atender(req: Request, ctx: Contexto, arquivos: Arquivos): Promise<Response> {
  const original = await responder(req, ctx, arquivos);
  const resposta = new Response(original.body, original);
  for (const [nome, valor] of Object.entries(PROTECAO)) resposta.headers.set(nome, valor);
  resposta.headers.set("cache-control", "private, no-store");
  return resposta;
}

function contextoDe(env: Record<string, any>): Contexto {
  return { config: configDeAmbiente(env), banco: env.BANCO, buscar: fetch, agora: () => new Date() };
}

export default {
  fetch: (req: Request, env: Record<string, any>) => atender(req, contextoDe(env), env.ARQUIVOS),
  async scheduled(_evento: unknown, env: Record<string, any>) {
    await executarFila(contextoDe(env), TAREFAS);
  },
};
