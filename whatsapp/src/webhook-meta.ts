import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { lerData, formatarDataHoraBrasilia } from "./horario.ts";
import { normalizarTelefone, telefoneCanonico, variantesTelefone } from "./telefone.ts";
import { reservarRecebida } from "./banco.ts";
import { chamarGraph, motivoErroMeta } from "./meta.ts";
import { limitarChamadas } from "./limite.ts";
import { registrarSaida, TEXTO_SAIDA } from "./marketing.ts";
import { responderCupomSacola, textoPedeCupom } from "./sacola.ts";
import { dividirTexto } from "./textos.ts";
import {
  criarTopico,
  enviarArquivoTelegram,
  enviarMensagem,
} from "./telegram.ts";

const LIMITE_MIDIA_BYTES = 20 * 1024 * 1024;

function iguaisTempoConstante(a: Uint8Array, b: Uint8Array): boolean {
  const tamanho = Math.max(a.length, b.length);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < tamanho; i++) {
    diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diferenca === 0;
}

function hexParaBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function statusDoErro(erro: unknown): string | number {
  if (erro instanceof ErroServico) return erro.status;
  return "erro";
}

function logErro(etapa: string, erro: unknown): void {
  console.error(`etapa=${etapa} status=${String(statusDoErro(erro))}`);
}

export async function tratarGetMeta(
  req: Request,
  ctx: Contexto,
): Promise<Response> {
  const url = new URL(req.url);
  const esperado = ctx.config.metaVerifyToken;
  const recebido = url.searchParams.get("hub.verify_token") ?? "";
  const modo = url.searchParams.get("hub.mode") ?? "";
  if (!esperado || modo !== "subscribe") {
    return new Response(null, { status: 403 });
  }
  const codificador = new TextEncoder();
  if (!iguaisTempoConstante(codificador.encode(recebido), codificador.encode(esperado))) {
    return new Response(null, { status: 403 });
  }
  const desafio = url.searchParams.get("hub.challenge") ?? "";
  return new Response(desafio, {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

async function assinaturaValida(
  raw: ArrayBuffer,
  cabecalho: string,
  segredo: string,
): Promise<boolean> {
  if (!segredo || !cabecalho.startsWith("sha256=")) return false;
  const bytesAssinatura = hexParaBytes(cabecalho.slice("sha256=".length));
  if (!bytesAssinatura) return false;
  const chave = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(segredo),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const esperada = new Uint8Array(
    await crypto.subtle.sign("HMAC", chave, new Uint8Array(raw)),
  );
  return iguaisTempoConstante(bytesAssinatura, esperada);
}

function retorno(status: number): Response {
  return new Response(null, { status });
}

function telefoneDoStatus(status: any): string {
  const recipiente = status?.recipient_id;
  return typeof recipiente === "string" ? recipiente : "";
}

async function processarStatus(
  ctx: Contexto,
  status: any,
  agora: Date,
): Promise<void> {
  if (!status || typeof status !== "object") return;
  const nomeStatus = String(status.status ?? "").trim().toLowerCase();
  const wamid = typeof status.id === "string" ? status.id.trim() : "";
  const chave =
    typeof status.biz_opaque_callback_data === "string"
      ? status.biz_opaque_callback_data
      : "";

  let linha: any = null;
  if (wamid) {
    linha = await ctx.banco
      .prepare(
        "SELECT rowid AS id, situacao, chave, wamid, telefone, tipo, pedido FROM avisos WHERE wamid = ?",
      )
      .bind(wamid)
      .first();
  }
  if (!linha && chave) {
    linha = await ctx.banco
      .prepare(
        "SELECT rowid AS id, situacao, chave, wamid, telefone, tipo, pedido FROM avisos WHERE chave = ?",
      )
      .bind(chave)
      .first();
  }
  if (!linha) return;

  const agoraIso = agora.toISOString();
  if (nomeStatus === "failed") {
    const proibidos = [
      ctx.config.metaToken,
      String(linha.telefone ?? ""),
      telefoneDoStatus(status),
      wamid,
    ];
    const motivo = motivoErroMeta(status, "falha no envio", proibidos);
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'falhou',
             motivo = ?,
             mudou_em = ?,
             wamid = COALESCE(wamid, ?),
             telefone = COALESCE(telefone, ?)
         WHERE rowid = ? AND situacao IN ('enviando', 'enviado', 'incerto')`,
      )
      .bind(
        motivo,
        agoraIso,
        wamid || null,
        telefoneDoStatus(status) || null,
        linha.id,
      )
      .run();
    return;
  }

  const mapa: Record<string, { alvo: string; aceitos: string[] }> = {
    sent: {
      alvo: "enviado",
      aceitos: ["novo", "enviando", "incerto"],
    },
    delivered: {
      alvo: "entregue",
      aceitos: ["novo", "enviando", "incerto", "enviado"],
    },
    read: {
      alvo: "lido",
      aceitos: ["novo", "enviando", "incerto", "enviado", "entregue"],
    },
  };
  const regra = mapa[nomeStatus];
  if (!regra) return;
  if (!regra.aceitos.includes(String(linha.situacao))) return;

  const marcadores = regra.aceitos.map(() => "?").join(",");
  const recipiente = telefoneDoStatus(status).replace(/\D/g, "");
  await ctx.banco
    .prepare(
      `UPDATE avisos
       SET situacao = ?,
           mudou_em = ?,
           wamid = COALESCE(wamid, ?),
           telefone = COALESCE(telefone, ?),
           enviado_em = COALESCE(enviado_em, ?),
           enviado_por = COALESCE(enviado_por, 'automatico')
       WHERE rowid = ? AND situacao IN (${marcadores})`,
    )
    .bind(
      regra.alvo,
      agoraIso,
      wamid || null,
      recipiente || null,
      agoraIso,
      linha.id,
      ...regra.aceitos,
    )
    .run();
}

function montarNomeTopico(nome: string, dados: { waId: string; semTelefone: boolean }): string {
  const base = (nome || "Cliente").trim();
  let sufixo: string;
  if (dados.semTelefone) {
    sufixo = " · sem telefone";
  } else {
    const digitos = dados.waId.replace(/\D/g, "");
    const final = digitos.slice(-4) || dados.waId.slice(-4);
    sufixo = ` · ${final}`;
  }
  const limite = 128;
  const espaco = Math.max(0, limite - sufixo.length);
  let cortado = "";
  for (const caractere of Array.from(base)) {
    if ((cortado + caractere).length > espaco) break;
    cortado += caractere;
  }
  return `${cortado.trimEnd()}${sufixo}`;
}

function dadosContato(mensagem: any, valor: any) {
  const contatos = Array.isArray(valor?.contacts) ? valor.contacts : [];
  const from =
    typeof mensagem?.from === "string" ? mensagem.from.trim() : "";
  const fromUserId =
    typeof mensagem?.from_user_id === "string"
      ? mensagem.from_user_id.trim()
      : "";
  const contato =
    (from
      ? contatos.find(
          (item: any) =>
            String(item?.wa_id ?? "") === from ||
            String(item?.user_id ?? "") === from,
        )
      : undefined) ??
    (fromUserId
      ? contatos.find((item: any) => String(item?.user_id ?? "") === fromUserId)
      : undefined) ??
    contatos[0];
  const nome = String(contato?.profile?.name ?? "").trim();
  let waId = from;
  let semTelefone = false;
  if (!waId) {
    const idUsuario = fromUserId || String(contato?.user_id ?? "").trim();
    if (idUsuario) {
      waId = idUsuario;
      semTelefone = true;
    } else {
      waId = String(contato?.wa_id ?? "").trim();
    }
  }
  return { nome, waId, semTelefone };
}

function dataDaMensagem(timestamp: unknown, padrao: Date): Date {
  const numero = Number(timestamp);
  if (Number.isFinite(numero) && numero > 0) return new Date(numero * 1000);
  return new Date(padrao.getTime());
}

async function ultimosAvisos(ctx: Contexto, telefone: string) {
  const variantes = variantesTelefone(telefone);
  if (variantes.length === 0) return [];
  const marcadores = variantes.map(() => "?").join(",");
  const resultado = await ctx.banco
    .prepare(
      `SELECT tipo, pedido, enviado_em, criado_em
       FROM avisos
       WHERE telefone IN (${marcadores})
         AND situacao IN ('enviado', 'entregue', 'lido')
       ORDER BY COALESCE(enviado_em, criado_em) DESC
       LIMIT 5`,
    )
    .bind(...variantes)
    .all<{
      tipo: string;
      pedido: string;
      enviado_em: string | null;
      criado_em: string;
    }>();
  return resultado.results ?? [];
}

async function montarIntro(
  ctx: Contexto,
  dados: { waId: string; semTelefone: boolean },
): Promise<string> {
  const linhas: string[] = [];
  if (dados.semTelefone) {
    linhas.push("Telefone: sem telefone");
    linhas.push(`Identificador: ${dados.waId}`);
  } else {
    const digitos = (normalizarTelefone(dados.waId) ?? dados.waId.replace(/\D/g, ""));
    linhas.push(`Telefone: ${dados.waId}`);
    linhas.push(`WhatsApp: https://wa.me/${digitos}`);
  }
  const avisos = await ultimosAvisos(ctx, dados.waId);
  linhas.push("Últimos avisos:");
  if (avisos.length === 0) {
    linhas.push("- nenhum");
  } else {
    for (const aviso of avisos) {
      const data =
        lerData(aviso.enviado_em) ?? lerData(aviso.criado_em) ?? ctx.agora();
      linhas.push(
        `- ${aviso.tipo} · pedido #${aviso.pedido} · ${formatarDataHoraBrasilia(data)}`,
      );
    }
  }
  return linhas.join("\n");
}

async function enviarTextoTopico(
  ctx: Contexto,
  topicoId: number,
  texto: string,
): Promise<void> {
  for (const parte of dividirTexto(texto, 4096)) {
    await enviarMensagem(ctx, parte, {
      chatId: ctx.config.telegramChatId,
      messageThreadId: topicoId,
    });
  }
}

interface ReferenciaConversa {
  waIdConversa: string;
  topicoId: number;
  nova: boolean;
}

async function buscarConversa(
  ctx: Contexto,
  waId: string,
): Promise<ReferenciaConversa | null> {
  const variantes = variantesTelefone(waId);
  if (variantes.length === 0) return null;
  const marcadores = variantes.map(() => "?").join(",");
  const linha = await ctx.banco
    .prepare(
      `SELECT wa_id, topico_id FROM conversas WHERE wa_id IN (${marcadores}) LIMIT 1`,
    )
    .bind(...variantes)
    .first<{ wa_id: string; topico_id: number }>();
  if (!linha) return null;
  return {
    waIdConversa: linha.wa_id,
    topicoId: Number(linha.topico_id),
    nova: false,
  };
}

async function garantirConversa(
  ctx: Contexto,
  dados: { nome: string; waId: string; semTelefone: boolean },
  dataMensagem: Date,
): Promise<ReferenciaConversa> {
  const existente = await buscarConversa(ctx, dados.waId);
  if (existente) return existente;

  const nomeTopico = montarNomeTopico(dados.nome, dados);
  const topicoId = await criarTopico(ctx, nomeTopico);
  await ctx.banco
    .prepare(
      `INSERT INTO conversas (wa_id, topico_id, ultima_recebida)
       VALUES (?, ?, ?)
       ON CONFLICT(wa_id) DO UPDATE SET topico_id = excluded.topico_id`,
    )
    .bind(dados.waId, topicoId, dataMensagem.toISOString())
    .run();
  const intro = await montarIntro(ctx, dados);
  await enviarTextoTopico(ctx, topicoId, intro);
  return { waIdConversa: dados.waId, topicoId, nova: true };
}

async function recriarTopico(
  ctx: Contexto,
  referencia: ReferenciaConversa,
  dados: { nome: string; waId: string; semTelefone: boolean },
): Promise<void> {
  const nomeTopico = montarNomeTopico(dados.nome, dados);
  const topicoId = await criarTopico(ctx, nomeTopico);
  await ctx.banco
    .prepare("UPDATE conversas SET topico_id = ? WHERE wa_id = ?")
    .bind(topicoId, referencia.waIdConversa)
    .run();
  referencia.topicoId = topicoId;
  const intro = await montarIntro(ctx, dados);
  await enviarTextoTopico(ctx, topicoId, intro);
}

function ehThreadApagado(erro: unknown): boolean {
  return (
    erro instanceof ErroServico &&
    typeof erro.descricao === "string" &&
    /message thread not found/i.test(erro.descricao)
  );
}

async function comTopico(
  ctx: Contexto,
  referencia: ReferenciaConversa,
  dados: { nome: string; waId: string; semTelefone: boolean },
  acao: (topicoId: number) => Promise<void>,
): Promise<void> {
  try {
    await acao(referencia.topicoId);
  } catch (erro) {
    if (!ehThreadApagado(erro)) throw erro;
    await recriarTopico(ctx, referencia, dados);
    await acao(referencia.topicoId);
  }
}

function hostPermitidoMeta(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "fbsbx.com" ||
    host.endsWith(".fbsbx.com") ||
    host === "whatsapp.net" ||
    host.endsWith(".whatsapp.net") ||
    host === "facebook.com" ||
    host.endsWith(".facebook.com")
  );
}

function notaTipo(tipo: string, mensagem: any): string {
  switch (tipo) {
    case "location":
      return "[localização]";
    case "contacts":
    case "contact":
      return "[contato]";
    case "reaction": {
      // Sem emoji, a pessoa retirou a reação
      const emoji = String(mensagem?.reaction?.emoji ?? "").trim();
      return emoji ? `Reagiu com ${emoji} a uma mensagem` : "Retirou a reação";
    }
    case "sticker":
      return "[figurinha]";
    case "button":
      return "[botão]";
    case "interactive":
      return "[interação]";
    default:
      return `[${tipo || "mensagem"}]`;
  }
}

async function copiarMidia(
  ctx: Contexto,
  mensagem: any,
  tipo: string,
  topicoId: number,
): Promise<void> {
  const dadosMidia = mensagem[tipo];
  const id = String(dadosMidia?.id ?? "").trim();
  if (!id) {
    await enviarTextoTopico(ctx, topicoId, `[mídia indisponível: ${tipo}]`);
    return;
  }
  const metaUrl = `https://graph.facebook.com/v27.0/${encodeURIComponent(id)}`;
  const respostaMeta = await chamarGraph(ctx, metaUrl, {
    method: "GET",
    headers: { Authorization: `Bearer ${ctx.config.metaToken}` },
  });
  if (respostaMeta.tipo === "sem_resposta") {
    throw new ErroServico("meta", respostaMeta.motivo);
  }
  if (respostaMeta.status >= 400 && respostaMeta.status < 500) {
    await enviarTextoTopico(ctx, topicoId, `[mídia indisponível: ${tipo}]`);
    return;
  }
  if (respostaMeta.status < 200 || respostaMeta.status >= 300) {
    throw new ErroServico("meta", respostaMeta.status);
  }
  const info = respostaMeta.dados ?? {};
  if (Number(info.file_size ?? 0) > LIMITE_MIDIA_BYTES) {
    await enviarTextoTopico(ctx, topicoId, `[mídia acima de 20 MB: ${tipo}]`);
    return;
  }
  const urlArquivo = typeof info.url === "string" ? info.url.trim() : "";
  if (!urlArquivo) {
    await enviarTextoTopico(ctx, topicoId, `[mídia indisponível: ${tipo}]`);
    return;
  }
  let hostPermitido = false;
  try {
    hostPermitido = hostPermitidoMeta(new URL(urlArquivo).hostname);
  } catch {
    hostPermitido = false;
  }
  const cabecalhos: Record<string, string> = {};
  if (hostPermitido && ctx.config.metaToken) {
    cabecalhos.Authorization = `Bearer ${ctx.config.metaToken}`;
  }
  let download: Response;
  try {
    download = await ctx.buscar(urlArquivo, {
      method: "GET",
      headers: cabecalhos,
      signal: AbortSignal.timeout(20000),
    });
  } catch (erro) {
    throw new ErroServico("meta", statusDoErro(erro));
  }
  if (download.status >= 400 && download.status < 500) {
    await enviarTextoTopico(ctx, topicoId, `[mídia indisponível: ${tipo}]`);
    return;
  }
  if (!download.ok) throw new ErroServico("meta", download.status);
  const tamanhoCabecalho = Number(download.headers.get("content-length") ?? 0);
  if (Number.isFinite(tamanhoCabecalho) && tamanhoCabecalho > LIMITE_MIDIA_BYTES) {
    await enviarTextoTopico(ctx, topicoId, `[mídia acima de 20 MB: ${tipo}]`);
    return;
  }
  const bytes = await download.arrayBuffer();
  if (bytes.byteLength > LIMITE_MIDIA_BYTES) {
    await enviarTextoTopico(ctx, topicoId, `[mídia acima de 20 MB: ${tipo}]`);
    return;
  }
  const mime = String(
    info.mime_type ?? dadosMidia?.mime_type ?? "application/octet-stream",
  );
  let metodo: string;
  let campo: string;
  let nomeArquivo: string;
  if (tipo === "image") {
    metodo = "sendPhoto";
    campo = "photo";
    nomeArquivo = "imagem.jpg";
  } else if (tipo === "video") {
    metodo = "sendVideo";
    campo = "video";
    nomeArquivo = "video.mp4";
  } else if (tipo === "document") {
    metodo = "sendDocument";
    campo = "document";
    nomeArquivo = String(dadosMidia?.filename ?? "arquivo");
  } else if (mime.toLowerCase().includes("ogg")) {
    metodo = "sendVoice";
    campo = "voice";
    nomeArquivo = "audio.ogg";
  } else {
    metodo = "sendAudio";
    campo = "audio";
    nomeArquivo = "audio";
  }
  const campos: Record<string, string> = {
    chat_id: ctx.config.telegramChatId,
    message_thread_id: String(topicoId),
  };
  const legenda =
    typeof dadosMidia?.caption === "string" ? dadosMidia.caption.trim() : "";
  if (legenda) {
    campos.caption = Array.from(legenda).slice(0, 1024).join("");
  }
  await enviarArquivoTelegram(ctx, metodo, campos, {
    campo,
    nome: nomeArquivo,
    mime,
    dados: bytes,
  });
}

async function copiarMensagem(
  ctx: Contexto,
  mensagem: any,
  referencia: ReferenciaConversa,
  dados: { nome: string; waId: string; semTelefone: boolean },
): Promise<void> {
  const tipo = String(mensagem?.type ?? "").trim().toLowerCase();
  await comTopico(ctx, referencia, dados, async (topicoId) => {
    if (tipo === "text") {
      const texto = String(mensagem?.text?.body ?? "");
      for (const parte of dividirTexto(texto, 4096)) {
        await enviarMensagem(ctx, parte, {
          chatId: ctx.config.telegramChatId,
          messageThreadId: topicoId,
        });
      }
      return;
    }
    if (
      tipo === "image" ||
      tipo === "audio" ||
      tipo === "video" ||
      tipo === "document"
    ) {
      await copiarMidia(ctx, mensagem, tipo, topicoId);
      return;
    }
    await enviarTextoTopico(ctx, topicoId, notaTipo(tipo, mensagem));
  });
}

async function atualizarUltimaRecebida(
  ctx: Contexto,
  waIdConversa: string,
  dataMensagem: Date,
): Promise<void> {
  const linha = await ctx.banco
    .prepare("SELECT ultima_recebida FROM conversas WHERE wa_id = ?")
    .bind(waIdConversa)
    .first<{ ultima_recebida: string }>();
  const atual = lerData(linha?.ultima_recebida);
  if (!atual || dataMensagem.getTime() > atual.getTime()) {
    await ctx.banco
      .prepare("UPDATE conversas SET ultima_recebida = ? WHERE wa_id = ?")
      .bind(dataMensagem.toISOString(), waIdConversa)
      .run();
  }
}

function textoEhSaida(texto: unknown): boolean {
  if (typeof texto !== "string") return false;
  const limpo = texto.trim().replace(/[.!]+$/, "").trim().toLowerCase();
  return limpo === "sair";
}

function mensagemEhSaida(mensagem: any): boolean {
  if (textoEhSaida(mensagem?.text?.body)) return true;
  const payload = mensagem?.button?.payload;
  if (typeof payload === "string" && payload.trim().toUpperCase() === "SAIR") {
    return true;
  }
  const id = mensagem?.interactive?.button_reply?.id;
  if (typeof id === "string" && id.trim().toUpperCase() === "SAIR") return true;
  return false;
}

function confirmacaoSaidaPermitida(ctx: Contexto, waId: string): boolean {
  const config = ctx.config;
  if (!config.metaToken || !config.metaPhoneNumberId) return false;
  if (config.entrega === "cartao") return false;
  if (config.entrega === "teste") {
    const alvo = telefoneCanonico(waId);
    if (!alvo) return false;
    return config.testeTelefones
      .map((telefone) => telefoneCanonico(telefone))
      .filter((telefone): telefone is string => Boolean(telefone))
      .includes(alvo);
  }
  return config.entrega === "meta";
}

async function confirmarSaida(ctx: Contexto, waId: string): Promise<void> {
  if (!confirmacaoSaidaPermitida(ctx, waId)) return;
  try {
    const url = `https://graph.facebook.com/v27.0/${encodeURIComponent(ctx.config.metaPhoneNumberId)}/messages`;
    await chamarGraph(ctx, url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ctx.config.metaToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: waId,
        type: "text",
        text: { body: TEXTO_SAIDA, preview_url: false },
      }),
    });
  } catch (erro) {
    logErro("saida_confirmacao", erro);
  }
}

async function processarMensagem(
  ctx: Contexto,
  mensagem: any,
  valor: any,
  agora: Date,
): Promise<void> {
  const wamid = String(mensagem?.id ?? "").trim();
  if (!wamid) return;
  const reservou = await reservarRecebida(
    ctx.banco,
    wamid,
    agora.toISOString(),
  );
  if (!reservou) return;
  try {
    const dados = dadosContato(mensagem, valor);
    if (!dados.waId) throw new ErroServico("meta", "sem_remetente");
    const dataMensagem = dataDaMensagem(mensagem.timestamp, agora);
    const ehSaida = mensagemEhSaida(mensagem);
    let saiuAgora = false;
    if (ehSaida) {
      saiuAgora = await registrarSaida(ctx, dados.waId, agora);
    }
    const textoRecebido =
      typeof mensagem?.text?.body === "string" ? mensagem.text.body : "";
    let referencia: ReferenciaConversa | null = null;
    let erroCopia: unknown = null;
    try {
      referencia = await garantirConversa(ctx, dados, dataMensagem);
      await copiarMensagem(ctx, mensagem, referencia, dados);
      await atualizarUltimaRecebida(ctx, referencia.waIdConversa, dataMensagem);
    } catch (erro) {
      erroCopia = erro;
    }
    if (
      !ehSaida &&
      !dados.semTelefone &&
      !erroCopia &&
      referencia &&
      textoPedeCupom(textoRecebido)
    ) {
      const conversa = referencia;
      try {
        await responderCupomSacola(
          ctx,
          { waId: dados.waId, nome: dados.nome },
          textoRecebido,
          () =>
            comTopico(ctx, conversa, dados, async (topicoId) => {
              await enviarTextoTopico(
                ctx,
                topicoId,
                "Cupom VOLTA5 enviado automaticamente.",
              );
            }),
        );
      } catch (erro) {
        logErro("cupom_sacola", erro);
      }
    }
    if (ehSaida && saiuAgora) {
      await confirmarSaida(ctx, dados.waId);
    }
    if (erroCopia) throw erroCopia;
  } catch (erro) {
    await ctx.banco
      .prepare("DELETE FROM recebidas WHERE wamid = ?")
      .bind(wamid)
      .run();
    throw erro;
  }
}

export async function tratarPostMeta(
  req: Request,
  ctx: Contexto,
): Promise<Response> {
  const cabecalho = req.headers.get("X-Hub-Signature-256") ?? "";
  const segredo = ctx.config.metaAppSecret;
  if (!segredo || !cabecalho) return retorno(401);
  const raw = await req.arrayBuffer();
  if (!(await assinaturaValida(raw, cabecalho, segredo))) return retorno(401);

  let dados: any;
  try {
    dados = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return retorno(400);
  }
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) {
    return retorno(400);
  }

  const agora = ctx.agora();
  const limite = limitarChamadas(ctx, 50);
  const ctxReq = limite.ctx;
  let falhouMensagem = false;
  let estourou = false;
  const entradas = Array.isArray(dados.entry) ? dados.entry : [];
  paradas: for (const entrada of entradas) {
    const mudancas = Array.isArray(entrada?.changes) ? entrada.changes : [];
    for (const mudanca of mudancas) {
      const valor = mudanca?.value;
      if (!valor || typeof valor !== "object") continue;
      const phoneId = String(valor?.metadata?.phone_number_id ?? "");
      if (!ctx.config.metaPhoneNumberId || phoneId !== ctx.config.metaPhoneNumberId) {
        continue;
      }
      const statuses = Array.isArray(valor.statuses) ? valor.statuses : [];
      for (const status of statuses) {
        if (limite.excedeu()) {
          estourou = true;
          break paradas;
        }
        try {
          await processarStatus(ctxReq, status, agora);
        } catch (erro) {
          logErro("meta_status", erro);
        }
      }
      const mensagens = Array.isArray(valor.messages) ? valor.messages : [];
      for (const mensagem of mensagens) {
        if (limite.excedeu()) {
          estourou = true;
          break paradas;
        }
        try {
          await processarMensagem(ctxReq, mensagem, valor, agora);
        } catch (erro) {
          logErro("meta_mensagem", erro);
          falhouMensagem = true;
        }
      }
    }
  }
  return retorno(falhouMensagem || estourou ? 500 : 200);
}
