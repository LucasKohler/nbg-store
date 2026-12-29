import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { listarClientesPorEmail } from "./nuvemshop.ts";
import { lerData } from "./horario.ts";
import { chamarGraph } from "./meta.ts";
import {
  normalizarTelefone,
  primeiroNome,
  telefoneCanonico,
  telefonesEquivalentes,
  variantesTelefone,
} from "./telefone.ts";
import {
  recursoSacolaLigado,
  telefoneNaListaSacola,
  telefonePermitido,
} from "./marketing.ts";

const LIMITE_CORPO_BYTES = 4096;
const REGEX_CODIGO = /^[A-HJ-NP-Z2-9]{12}$/;
const REGEX_CODIGO_NA_MENSAGEM =
  /\bsacola\s*:\s*([A-HJ-NP-Z2-9]{12})(?![A-HJ-NP-Z2-9])/i;
const FRASE_PEDIDO_CUPOM = "quero meu cupom da nbg store";
const VINTE_E_QUATRO_HORAS_MS = 24 * 60 * 60 * 1000;
const TEXTO_CUPOM =
  "Aqui está seu cupom: *VOLTA5* 🎮\n\n5% OFF em 1 peça (1 uso por cliente, desconto de até R$ 6,25), e soma com 5% OFF no Pix.\n\nVoltar para a sacola: https://www.nbgstore.com.br/comprar/\n\nQualquer dúvida sobre tamanho ou frete, é só responder por aqui. (Para não receber ofertas, responda SAIR.)";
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

class ErroLimiteGeral extends Error {
  status: 429 | 503;

  constructor(status: 429 | 503) {
    super("limite geral da sacola");
    this.name = "ErroLimiteGeral";
    this.status = status;
  }
}

async function exigirLimiteGeral(ctx: Contexto, origem: string): Promise<void> {
  if (!ctx.limitarGeral) throw new ErroLimiteGeral(503);
  let permitido: boolean;
  try {
    permitido = limitePermitido(await ctx.limitarGeral(origem));
  } catch (erro) {
    console.error(`etapa=sacola_limite_geral status=${String(statusDoErro(erro))}`);
    throw new ErroLimiteGeral(503);
  }
  if (!permitido) throw new ErroLimiteGeral(429);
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
  agora: Date,
): Promise<void> {
  const existente = await ctx.banco
    .prepare("SELECT origem FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ origem: string }>();
  if (existente && existente.origem !== "janelinha") return;
  if (!existente && itens.length === 0) return;
  if (!existente) await exigirLimiteGeral(ctx, "janelinha");
  const agoraIso = agora.toISOString();
  const itensTexto = JSON.stringify(itens);
  await ctx.banco
    .prepare(
      `INSERT INTO sacolas
         (codigo, origem, telefone, nome, itens, pecas,
          criada_em, mudou_em, ligada_em, lembrete_em, cupom_em)
       VALUES (?, 'janelinha', NULL, NULL, ?, ?, ?, ?, NULL, NULL, NULL)
       ON CONFLICT(codigo) DO UPDATE SET
         itens = excluded.itens,
         pecas = excluded.pecas,
         criada_em = CASE
           WHEN sacolas.pecas = 0 AND excluded.pecas > 0 THEN excluded.criada_em
           ELSE sacolas.criada_em
         END,
         mudou_em = excluded.mudou_em
       WHERE sacolas.origem = 'janelinha'
         AND sacolas.mudou_em <= excluded.mudou_em`,
    )
    .bind(codigo, itensTexto, pecas, agoraIso, agoraIso)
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
  const existente = await ctx.banco
    .prepare("SELECT origem, telefone, nome FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ origem: string; telefone: string | null; nome: string | null }>();
  if (existente && existente.origem !== "cadastro") return;

  const agoraIso = agora.toISOString();
  const itensTexto = JSON.stringify(itens);
  const telefoneCorpo =
    typeof dados.telefone === "string" ? dados.telefone.trim() : "";
  const telefoneNormalizado = normalizarTelefone(telefoneCorpo);

  if (itens.length === 0) {
    if (existente?.telefone && !telefonePermitido(ctx.config, existente.telefone)) {
      return;
    }
    if (
      telefoneNormalizado &&
      !telefonePermitido(ctx.config, telefoneNormalizado)
    ) {
      return;
    }
    if (!existente) {
      if (!telefoneNaListaSacola(ctx.config, telefoneNormalizado)) return;
      await exigirLimiteGeral(ctx, "cadastro");
    }
    await ctx.banco
      .prepare(
        `INSERT INTO sacolas
           (codigo, origem, telefone, nome, itens, pecas,
            criada_em, mudou_em, ligada_em, lembrete_em, cupom_em)
         VALUES (?, 'cadastro', ?, ?, ?, 0, ?, ?, NULL, NULL, NULL)
         ON CONFLICT(codigo) DO UPDATE SET
           itens = excluded.itens,
           pecas = excluded.pecas,
           mudou_em = excluded.mudou_em
         WHERE sacolas.origem = 'cadastro'
           AND sacolas.mudou_em <= excluded.mudou_em`,
      )
      .bind(
        codigo,
        existente?.telefone ?? null,
        existente?.nome ?? null,
        itensTexto,
        agoraIso,
        agoraIso,
      )
      .run();
    return;
  }

  const email = emailNormalizado(dados.email);
  if (!email || !telefoneNormalizado) return;
  if (!telefoneNaListaSacola(ctx.config, telefoneNormalizado)) return;
  if (!telefonePermitido(ctx.config, telefoneNormalizado)) return;

  let telefone: string;
  let nome: string | null;
  if (
    existente?.telefone &&
    telefonesEquivalentes(existente.telefone, telefoneNormalizado)
  ) {
    telefone = existente.telefone;
    nome = existente.nome ?? null;
  } else {
    await exigirLimiteGeral(ctx, "cadastro");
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

    telefone = normalizarTelefone(cliente.phone) ?? telefoneNormalizado;
    if (!telefoneNaListaSacola(ctx.config, telefone)) return;
    if (!telefonePermitido(ctx.config, telefone)) return;
    nome = primeiroNomeSanitizado(cliente.name);
  }

  const gravacao = await ctx.banco
    .prepare(
      `INSERT INTO sacolas
         (codigo, origem, telefone, nome, itens, pecas,
          criada_em, mudou_em, ligada_em, lembrete_em, cupom_em)
       VALUES (?, 'cadastro', ?, ?, ?, ?, ?, ?, NULL, NULL, NULL)
       ON CONFLICT(codigo) DO UPDATE SET
         telefone = excluded.telefone,
         nome = excluded.nome,
         itens = excluded.itens,
         pecas = excluded.pecas,
         criada_em = CASE
           WHEN sacolas.pecas = 0 AND excluded.pecas > 0 THEN excluded.criada_em
           ELSE sacolas.criada_em
         END,
         mudou_em = excluded.mudou_em
       WHERE sacolas.origem = 'cadastro'
         AND sacolas.mudou_em <= excluded.mudou_em`,
    )
    .bind(codigo, telefone, nome, itensTexto, pecas, agoraIso, agoraIso)
    .run();

  if ((gravacao.meta?.changes ?? 0) !== 1) return;
  const variantes = variantesTelefone(telefone);
  if (variantes.length === 0) return;
  const marcadores = variantes.map(() => "?").join(",");
  const anteriores = await ctx.banco
    .prepare(
      `SELECT codigo
       FROM sacolas
       WHERE origem = 'cadastro' AND lembrete_em IS NULL AND codigo <> ?
         AND telefone IN (${marcadores})`,
    )
    .bind(codigo, ...variantes)
    .all<{ codigo: string }>();
  for (const anterior of anteriores.results ?? []) {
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
    if (erro instanceof ErroLimiteGeral) {
      return responderSacola(erro.status, origem);
    }
    console.error(`etapa=sacola status=${String(statusDoErro(erro))}`);
  }
  return responderSacola(204, origem);
}

// Resposta com o cupom

export function textoPedeCupom(texto: unknown): boolean {
  if (typeof texto !== "string") return false;
  const limpo = texto
    .toWellFormed()
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return limpo.includes(FRASE_PEDIDO_CUPOM);
}

function codigoNaMensagem(texto: string): string | null {
  const achado = REGEX_CODIGO_NA_MENSAGEM.exec(texto.toWellFormed());
  if (!achado) return null;
  const codigo = achado[1].toUpperCase();
  return REGEX_CODIGO.test(codigo) ? codigo : null;
}

async function ligarSacolaPeloCodigo(
  ctx: Contexto,
  codigo: string,
  waId: string,
  nome: string | null,
  agora: Date,
): Promise<void> {
  if (!telefonePermitido(ctx.config, waId)) return;
  const sacola = await ctx.banco
    .prepare("SELECT origem, telefone, criada_em FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ origem: string; telefone: string | null; criada_em: string }>();
  if (!sacola) return;
  if (sacola.origem !== "janelinha") return;
  if (sacola.telefone) return;
  const criada = lerData(sacola.criada_em);
  if (!criada) return;
  if (agora.getTime() - criada.getTime() >= VINTE_E_QUATRO_HORAS_MS) return;
  const telefone = normalizarTelefone(waId) ?? waId;
  await ctx.banco
    .prepare(
      `UPDATE sacolas
       SET telefone = ?, nome = COALESCE(?, nome), ligada_em = ?
       WHERE codigo = ? AND origem = 'janelinha' AND telefone IS NULL`,
    )
    .bind(telefone, nome, agora.toISOString(), codigo)
    .run();
}

async function marcarCupomNaSacola(
  ctx: Contexto,
  codigo: string,
  waId: string,
  agoraIso: string,
): Promise<void> {
  const sacola = await ctx.banco
    .prepare("SELECT telefone FROM sacolas WHERE codigo = ?")
    .bind(codigo)
    .first<{ telefone: string | null }>();
  if (!sacola || !telefonesEquivalentes(sacola.telefone, waId)) return;
  await ctx.banco
    .prepare(
      "UPDATE sacolas SET cupom_em = COALESCE(cupom_em, ?) WHERE codigo = ?",
    )
    .bind(agoraIso, codigo)
    .run();
}

async function reservarCupom(
  ctx: Contexto,
  chave: string,
  agora: Date,
): Promise<boolean> {
  const corte = new Date(
    agora.getTime() - VINTE_E_QUATRO_HORAS_MS,
  ).toISOString();
  const resultado = await ctx.banco
    .prepare(
      `INSERT INTO estado (nome, valor) VALUES (?, ?)
       ON CONFLICT(nome) DO UPDATE SET valor = excluded.valor
       WHERE estado.valor <= ?`,
    )
    .bind(chave, agora.toISOString(), corte)
    .run();
  return (resultado.meta?.changes ?? 0) === 1;
}

async function liberarCupom(
  ctx: Contexto,
  chave: string,
  agoraIso: string,
): Promise<void> {
  await ctx.banco
    .prepare("DELETE FROM estado WHERE nome = ? AND valor = ?")
    .bind(chave, agoraIso)
    .run();
}

export async function responderCupomSacola(
  ctx: Contexto,
  dados: { waId: string; nome: string },
  texto: string,
  avisarTopico: () => Promise<void>,
): Promise<void> {
  const config = ctx.config;
  if (!recursoSacolaLigado(config, "janelinha")) return;
  if (!telefoneNaListaSacola(config, dados.waId)) return;
  const agora = ctx.agora();
  const agoraIso = agora.toISOString();

  const codigo = codigoNaMensagem(texto);
  if (codigo) {
    await ligarSacolaPeloCodigo(
      ctx,
      codigo,
      dados.waId,
      primeiroNomeSanitizado(dados.nome),
      agora,
    );
  }

  if (!config.metaToken || !config.metaPhoneNumberId) return;
  if (!telefonePermitido(config, dados.waId)) return;

  const chave = `cupom:${telefoneCanonico(dados.waId) ?? dados.waId}`;
  if (!(await reservarCupom(ctx, chave, agora))) return;

  const to = normalizarTelefone(dados.waId) ?? dados.waId.replace(/\D/g, "");
  const url = `https://graph.facebook.com/v27.0/${encodeURIComponent(config.metaPhoneNumberId)}/messages`;
  const resposta = await chamarGraph(ctx, url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.metaToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "text",
      text: { body: TEXTO_CUPOM, preview_url: false },
    }),
  });

  if (resposta.tipo === "sem_resposta") {
    console.error(`etapa=cupom_sacola status=${resposta.motivo}`);
    return;
  }
  if (resposta.status >= 200 && resposta.status < 300) {
    if (codigo) await marcarCupomNaSacola(ctx, codigo, dados.waId, agoraIso);
    try {
      await avisarTopico();
    } catch (erro) {
      console.error(`etapa=cupom_aviso status=${String(statusDoErro(erro))}`);
    }
    return;
  }
  if (resposta.status !== 429 && resposta.status < 500) {
    await liberarCupom(ctx, chave, agoraIso);
  }
  console.error(`etapa=cupom_sacola status=${resposta.status}`);
}
