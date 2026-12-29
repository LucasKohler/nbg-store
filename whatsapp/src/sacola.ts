import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { listarClientesPorEmail } from "./nuvemshop.ts";
import {
  normalizarTelefone,
  primeiroNome,
  telefonesEquivalentes,
} from "./telefone.ts";
import { recursoSacolaLigado, telefoneNaListaSacola } from "./marketing.ts";

const LIMITE_CORPO_BYTES = 4096;
const REGEX_CODIGO = /^[A-HJ-NP-Z2-9]{12}$/;
const MAX_ITENS = 30;
const MAX_NOME = 80;
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ItemSacola {
  nome: string;
  quantidade: number;
}

type ResultadoItens =
  | { ok: false }
  | { ok: true; itens: ItemSacola[]; pecas: number };

function cabecalhosCors(origem: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origem,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function responderSacola(status: number, origem?: string): Response {
  return new Response(null, {
    status,
    headers: origem ? cabecalhosCors(origem) : undefined,
  });
}

function origemPermitida(ctx: Contexto, req: Request): string | null {
  const bruto = req.headers.get("Origin");
  if (!bruto) return null;
  const origem = bruto.trim().replace(/\/+$/, "");
  if (!origem) return null;
  const permitidas = ctx.config.origensLoja.map((item) =>
    String(item ?? "")
      .trim()
      .replace(/\/+$/, "")
      .toLowerCase(),
  );
  return permitidas.includes(origem.toLowerCase()) ? origem : null;
}

async function lerCorpoLimitado(
  req: Request,
): Promise<{ grande: boolean; texto: string }> {
  if (!req.body) return { grande: false, texto: "" };
  const leitor = req.body.getReader();
  const decodificador = new TextDecoder();
  let total = 0;
  let texto = "";
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > LIMITE_CORPO_BYTES) {
        try {
          await leitor.cancel();
        } catch {
          // já fechado
        }
        return { grande: true, texto: "" };
      }
      texto += decodificador.decode(value, { stream: true });
    }
    texto += decodificador.decode();
  } finally {
    try {
      leitor.releaseLock();
    } catch {
      // ignora
    }
  }
  return { grande: false, texto };
}

function limitePermitido(resultado: { success?: boolean } | boolean): boolean {
  if (typeof resultado === "boolean") return resultado;
  if (resultado && typeof resultado === "object") {
    return resultado.success !== false;
  }
  return true;
}

function statusDoErro(erro: unknown): string | number {
  if (erro instanceof ErroServico) return erro.status;
  return "erro";
}

function nomeNormalizado(valor: unknown): { ok: boolean; nome: string | null } {
  if (typeof valor !== "string") return { ok: false, nome: null };
  const base = valor
    .toWellFormed()
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return { ok: false, nome: null };
  if (/http|www\.|:\/\/|@/i.test(base)) return { ok: true, nome: null };
  const corte = Array.from(base).slice(0, MAX_NOME).join("").trim();
  return { ok: true, nome: corte || null };
}

function normalizarItens(bruto: unknown): ResultadoItens {
  if (!Array.isArray(bruto) || bruto.length > MAX_ITENS) return { ok: false };
  const itens: ItemSacola[] = [];
  let pecas = 0;
  for (const item of bruto) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false };
    }
    const dados = item as Record<string, unknown>;
    const quantidade = dados.quantidade;
    if (
      typeof quantidade !== "number" ||
      !Number.isInteger(quantidade) ||
      quantidade < 1 ||
      quantidade > 99
    ) {
      return { ok: false };
    }
    const limpo = nomeNormalizado(dados.nome);
    if (!limpo.ok) return { ok: false };
    const nome = limpo.nome ?? "";
    itens.push({ nome, quantidade });
    pecas += quantidade;
  }
  return { ok: true, itens, pecas };
}

function emailNormalizado(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const email = valor.trim().toLowerCase();
  if (!email || !REGEX_EMAIL.test(email)) return null;
  return email;
}

function primeiroNomeSanitizado(valor: unknown): string | null {
  const limpo = nomeNormalizado(valor);
  if (!limpo.nome) return null;
  return primeiroNome(limpo.nome) || null;
}

async function gravarJanelinha(
  ctx: Contexto,
  codigo: string,
  itens: ItemSacola[],
  pecas: number,
  dados: Record<string, unknown>,
  agora: Date,
): Promise<void> {
  const existente = await ctx.banco
    .prepare("SELECT origem FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ origem: string }>();
  const agoraIso = agora.toISOString();
  const itensTexto = JSON.stringify(itens);
  if (existente) {
    if (existente.origem !== "janelinha") return;
    await ctx.banco
      .prepare(
        `UPDATE sacolas
         SET itens = ?, pecas = ?, mudou_em = ?
         WHERE codigo = ? AND origem = 'janelinha'`,
      )
      .bind(itensTexto, pecas, agoraIso, codigo)
      .run();
    return;
  }
  if (itens.length === 0) return;
  const nome =
    dados.nome === undefined ? null : nomeNormalizado(dados.nome).nome;
  await ctx.banco
    .prepare(
      `INSERT INTO sacolas
         (codigo, origem, telefone, nome, itens, pecas,
          criada_em, mudou_em, ligada_em, lembrete_em, cupom_em)
       VALUES (?, 'janelinha', NULL, ?, ?, ?, ?, ?, NULL, NULL, NULL)`,
    )
    .bind(codigo, nome, itensTexto, pecas, agoraIso, agoraIso)
    .run();
}

async function gravarCadastro(
  ctx: Contexto,
  codigo: string,
  itens: ItemSacola[],
  pecas: number,
  dados: Record<string, unknown>,
  agora: Date,
): Promise<void> {
  const email = emailNormalizado(dados.email);
  const telefoneCorpo =
    typeof dados.telefone === "string" ? dados.telefone.trim() : "";
  const telefoneNormalizado = normalizarTelefone(telefoneCorpo);
  if (!email || !telefoneNormalizado) return;
  if (!telefoneNaListaSacola(ctx.config, telefoneNormalizado)) return;

  let clientes;
  try {
    clientes = await listarClientesPorEmail(ctx, email);
  } catch (erro) {
    if (erro instanceof ErroServico && erro.servico === "limite") throw erro;
    console.error(`etapa=sacola_cadastro status=${String(statusDoErro(erro))}`);
    return;
  }

  const cliente = clientes.find(
    (item) =>
      String(item.email ?? "").trim().toLowerCase() === email &&
      telefonesEquivalentes(item.phone, telefoneCorpo),
  );
  if (!cliente) return;

  const telefone =
    normalizarTelefone(cliente.phone) ?? telefoneNormalizado;
  if (!telefoneNaListaSacola(ctx.config, telefone)) return;
  const nome = primeiroNomeSanitizado(cliente.name);

  const existente = await ctx.banco
    .prepare("SELECT origem FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ origem: string }>();
  if (existente && existente.origem !== "cadastro") return;
  if (!existente && itens.length === 0) return;

  const agoraIso = agora.toISOString();
  const itensTexto = JSON.stringify(itens);
  if (existente) {
    await ctx.banco
      .prepare(
        `UPDATE sacolas
         SET telefone = ?, nome = ?, itens = ?, pecas = ?, mudou_em = ?
         WHERE codigo = ? AND origem = 'cadastro'`,
      )
      .bind(telefone, nome, itensTexto, pecas, agoraIso, codigo)
      .run();
  } else {
    await ctx.banco
      .prepare(
        `INSERT INTO sacolas
           (codigo, origem, telefone, nome, itens, pecas,
            criada_em, mudou_em, ligada_em, lembrete_em, cupom_em)
         VALUES (?, 'cadastro', ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)`,
      )
      .bind(codigo, telefone, nome, itensTexto, pecas, agoraIso, agoraIso)
      .run();
  }

  const anteriores = await ctx.banco
    .prepare(
      `SELECT codigo, telefone
       FROM sacolas
       WHERE origem = 'cadastro' AND lembrete_em IS NULL AND codigo <> ?`,
    )
    .bind(codigo)
    .all<{ codigo: string; telefone: string | null }>();
  for (const anterior of anteriores.results ?? []) {
    if (!telefonesEquivalentes(anterior.telefone, telefone)) continue;
    await ctx.banco
      .prepare("DELETE FROM sacolas WHERE codigo = ? AND origem = 'cadastro'")
      .bind(anterior.codigo)
      .run();
  }
}

export async function tratarSacola(
  req: Request,
  ctx: Contexto,
): Promise<Response> {
  const origem = origemPermitida(ctx, req);
  if (req.method === "OPTIONS") {
    if (!origem) return responderSacola(403);
    return responderSacola(204, origem);
  }
  if (!origem) return responderSacola(403);

  const corpo = await lerCorpoLimitado(req);
  if (corpo.grande) return responderSacola(413, origem);

  if (!ctx.limitar) return responderSacola(503, origem);
  const chave = (req.headers.get("CF-Connecting-IP") ?? "").trim();
  let permitido: boolean;
  try {
    permitido = limitePermitido(await ctx.limitar(chave));
  } catch (erro) {
    console.error(`etapa=sacola_limite status=${String(statusDoErro(erro))}`);
    return responderSacola(503, origem);
  }
  if (!permitido) return responderSacola(429, origem);

  let dados: unknown;
  try {
    dados = JSON.parse(corpo.texto);
  } catch {
    return responderSacola(204, origem);
  }
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
    return responderSacola(204, origem);
  }
  const registro = dados as Record<string, unknown>;

  const origemSacola =
    typeof registro.origem === "string" ? registro.origem.trim() : "";
  if (origemSacola !== "janelinha" && origemSacola !== "cadastro") {
    return responderSacola(204, origem);
  }
  if (!recursoSacolaLigado(ctx.config, origemSacola)) {
    return responderSacola(204, origem);
  }

  const codigo =
    typeof registro.codigo === "string" ? registro.codigo.trim() : "";
  if (!REGEX_CODIGO.test(codigo)) return responderSacola(204, origem);

  const resultadoItens = normalizarItens(registro.itens);
  if (!resultadoItens.ok) return responderSacola(204, origem);

  const agora = ctx.agora();
  try {
    if (origemSacola === "janelinha") {
      await gravarJanelinha(
        ctx,
        codigo,
        resultadoItens.itens,
        resultadoItens.pecas,
        registro,
        agora,
      );
    } else {
      await gravarCadastro(
        ctx,
        codigo,
        resultadoItens.itens,
        resultadoItens.pecas,
        registro,
        agora,
      );
    }
  } catch (erro) {
    console.error(`etapa=sacola status=${String(statusDoErro(erro))}`);
  }
  return responderSacola(204, origem);
}
