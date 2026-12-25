import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { diaDe, diaValido } from "./datas.ts";
import { CANAIS } from "./pecas.ts";

/** Chama um serviço externo e devolve a resposta crua. Falha de rede vira código, sem a URL. */
export async function chamar(ctx: Contexto, servico: string, url: string | URL, opcoes: RequestInit = {}): Promise<Response> {
  // Chamada solta: como método do contexto, o fetch da Cloudflare recusa o `this`
  const { buscar } = ctx;
  try {
    return await buscar(String(url), { ...opcoes, signal: AbortSignal.timeout(10_000) });
  } catch (erro) {
    throw new ErroServico(servico, erro instanceof Error && erro.name === "TimeoutError" ? "timeout" : "rede");
  }
}

export async function lerJson(servico: string, resposta: Response): Promise<any> {
  try {
    return await resposta.json();
  } catch {
    throw new ErroServico(servico, "formato");
  }
}

export function json(dados: unknown, status = 200): Response {
  return Response.json(dados, { status });
}

export class ErroCampo extends Error {
  campo: string;
  constructor(campo: string, mensagem: string) {
    super(mensagem);
    this.campo = campo;
  }
}

export async function lerCorpo(req: Request): Promise<Record<string, unknown>> {
  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    corpo = null;
  }
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) throw new ErroCampo("", "Envio inválido.");
  return corpo as Record<string, unknown>;
}

export function inteiro(corpo: Record<string, unknown>, campo: string, maximo: number): number {
  const valor = corpo[campo];
  if (typeof valor !== "number" || !Number.isSafeInteger(valor) || valor < 0 || valor > maximo) {
    throw new ErroCampo(campo, "Informe um número válido, de zero para cima.");
  }
  return valor;
}

/** 'AAAA-MM'. */
export function lerMes(valor: unknown): string {
  if (typeof valor !== "string" || !diaValido(`${valor}-01`)) throw new ErroCampo("mes", "Mês inválido.");
  return valor;
}

/** `de` e `ate` da consulta. Sem eles, o mês atual. */
export function periodo(ctx: Contexto, url: URL): { de: string; ate: string } {
  const hoje = diaDe(ctx.agora());
  const de = url.searchParams.get("de") || `${hoje.slice(0, 8)}01`;
  const ate = url.searchParams.get("ate") || hoje;
  if (!diaValido(de)) throw new ErroCampo("de", "Data inválida.");
  if (!diaValido(ate) || ate < de) throw new ErroCampo("ate", "Data inválida.");
  return { de, ate };
}

/** Canal do filtro: vazio são todos. */
export function lerCanal(url: URL): string {
  const canal = url.searchParams.get("canal") ?? "";
  if (canal && canal !== "site" && !Object.hasOwn(CANAIS, canal)) throw new ErroCampo("canal", "Canal inválido.");
  return canal;
}
