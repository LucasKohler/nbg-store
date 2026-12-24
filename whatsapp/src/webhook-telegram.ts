import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { montarTextoEnviado } from "./cartao.ts";
import {
  baixarArquivoTelegram,
  editarMensagem,
  enviarMensagem,
  obterArquivoTelegram,
  reagirMensagem,
  responderCallback,
} from "./telegram.ts";
import { lerData } from "./horario.ts";
import { telefoneCanonico } from "./telefone.ts";
import { reservarRecebida } from "./banco.ts";
import { chamarGraph, motivoErroMeta } from "./meta.ts";
import { limitarChamadas } from "./limite.ts";
import { dividirTexto } from "./textos.ts";

const VINTE_QUATRO_HORAS_MS = 24 * 60 * 60 * 1000;
const LIMITE_ARQUIVO_BYTES = 20 * 1024 * 1024;

function segredoIgual(recebido: string, esperado: string): boolean {
  const codificador = new TextEncoder();
  const a = codificador.encode(recebido);
  const b = codificador.encode(esperado);
  const tamanho = Math.max(a.length, b.length);
  let diferenca = a.length ^ b.length;
  for (let i = 0; i < tamanho; i++) {
    diferenca |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diferenca === 0;
}

function resposta(status: number): Response {
  return new Response(null, { status });
}

function statusDoErro(erro: unknown): string | number {
  if (erro instanceof ErroServico) return erro.status;
  return "erro";
}

function logErro(etapa: string, erro: unknown): void {
  console.error(`etapa=${etapa} status=${String(statusDoErro(erro))}`);
}

function nomeDeQuemTocou(from: any): string {
  const nome = String(from?.first_name ?? from?.username ?? "equipe").trim();
  return nome || "equipe";
}

async function responderCallbackSeguro(
  ctx: Contexto,
  callbackId: unknown,
  texto?: string,
): Promise<void> {
  if (!callbackId) return;
  try {
    await responderCallback(ctx, String(callbackId), texto);
  } catch (erro) {
    logErro("telegram_callback", erro);
  }
}

async function avisarTopico(
  ctx: Contexto,
  topicoId: number | string,
  texto: string,
): Promise<void> {
  await enviarMensagem(ctx, texto, {
    chatId: ctx.config.telegramChatId,
    messageThreadId: topicoId,
  });
}

async function tratarCallback(ctx: Contexto, callback: any): Promise<void> {
  const data = typeof callback.data === "string" ? callback.data : "";
  if (!data.startsWith("enviei:")) return;

  const idTexto = data.slice("enviei:".length);
  if (!/^\d+$/.test(idTexto)) return;

  const autorId = String(callback.from?.id ?? "");
  const atendentes = ctx.config.telegramAtendentes
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (atendentes.length > 0 && !atendentes.includes(autorId)) {
    await responderCallbackSeguro(
      ctx,
      callback.id,
      "Só a equipe pode marcar.",
    );
    return;
  }

  const rowid = Number(idTexto);
  let linha = await ctx.banco
    .prepare(
      "SELECT rowid AS id, situacao, enviado_por, enviado_em, mensagem_id FROM avisos WHERE rowid = ?",
    )
    .bind(rowid)
    .first<{
      id: number;
      situacao: string;
      enviado_por: string | null;
      enviado_em: string | null;
      mensagem_id: number | null;
    }>();

  if (!linha) {
    await responderCallbackSeguro(ctx, callback.id);
    return;
  }
  if (linha.situacao !== "novo" && linha.situacao !== "enviado") {
    await responderCallbackSeguro(ctx, callback.id);
    return;
  }

  const agora = ctx.agora();
  let autor = linha.enviado_por ?? nomeDeQuemTocou(callback.from);
  let quando = lerData(linha.enviado_em) ?? agora;

  if (linha.situacao === "novo") {
    const nome = nomeDeQuemTocou(callback.from);
    const resultado = await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'enviado', enviado_por = ?, enviado_em = ?, mudou_em = ?
         WHERE rowid = ? AND situacao = 'novo'`,
      )
      .bind(nome, agora.toISOString(), agora.toISOString(), rowid)
      .run();
    if ((resultado.meta?.changes ?? 0) > 0) {
      autor = nome;
      quando = agora;
    } else {
      linha = await ctx.banco
        .prepare(
          "SELECT rowid AS id, situacao, enviado_por, enviado_em, mensagem_id FROM avisos WHERE rowid = ?",
        )
        .bind(rowid)
        .first<{
          id: number;
          situacao: string;
          enviado_por: string | null;
          enviado_em: string | null;
          mensagem_id: number | null;
        }>();
      autor = linha?.enviado_por ?? nome;
      quando = linha?.enviado_em ? (lerData(linha.enviado_em) ?? agora) : agora;
    }
  }

  const textoOriginal = callback.message?.text;
  const messageId = callback.message?.message_id ?? linha?.mensagem_id;
  const chatId = callback.message?.chat?.id;
  if (
    typeof textoOriginal === "string" &&
    messageId !== undefined &&
    messageId !== null &&
    chatId !== undefined &&
    chatId !== null
  ) {
    try {
      await editarMensagem(
        ctx,
        String(chatId),
        Number(messageId),
        montarTextoEnviado(textoOriginal, autor, quando),
      );
    } catch (erro) {
      logErro("telegram_edicao", erro);
    }
  }
  await responderCallbackSeguro(ctx, callback.id);
}

function janelaAberta(
  ultimaRecebida: string | null | undefined,
  agora: Date,
): boolean {
  const ultima = lerData(ultimaRecebida);
  if (!ultima) return false;
  return agora.getTime() - ultima.getTime() < VINTE_QUATRO_HORAS_MS;
}

function modoAvisoEnvio(
  ctx: Contexto,
  waId: string,
): string | null {
  const config = ctx.config;
  if (config.entrega === "cartao") {
    return "Meta desligada: resposta ao cliente não está ativa.";
  }
  if (!config.metaToken || !config.metaPhoneNumberId) {
    return "Meta desligada: faltam META_TOKEN ou META_PHONE_NUMBER_ID.";
  }
  if (config.entrega === "teste") {
    const alvo = telefoneCanonico(waId);
    const testes = config.testeTelefones
      .map((telefone) => telefoneCanonico(telefone))
      .filter((telefone): telefone is string => Boolean(telefone));
    if (!alvo || !testes.includes(alvo)) {
      return "Número fora de TESTE_TELEFONES; mensagem não enviada.";
    }
    return null;
  }
  if (config.entrega !== "meta") {
    return "Meta desligada.";
  }
  return null;
}

type ResultadoRespostaMeta =
  | { tipo: "aceito" }
  | { tipo: "recusa"; motivo: string }
  | { tipo: "sem_resposta" };

async function enviarJsonMeta(
  ctx: Contexto,
  caminho: string,
  corpo: unknown,
  proibidos: string[],
): Promise<ResultadoRespostaMeta> {
  const url = `https://graph.facebook.com/v27.0/${caminho}`;
  const resposta = await chamarGraph(ctx, url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ctx.config.metaToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(corpo),
  });
  if (resposta.tipo === "sem_resposta") return { tipo: "sem_resposta" };
  if (resposta.status >= 200 && resposta.status < 300) return { tipo: "aceito" };
  return {
    tipo: "recusa",
    motivo: motivoErroMeta(
      resposta.dados,
      `HTTP ${resposta.status}`,
      [ctx.config.metaToken, ...proibidos],
    ),
  };
}

async function tratarResultadoEnvio(
  ctx: Contexto,
  topicoId: number,
  mensagemId: number | string | undefined | null,
  resultado: ResultadoRespostaMeta,
): Promise<void> {
  if (resultado.tipo === "aceito") {
    if (mensagemId !== undefined && mensagemId !== null) {
      try {
        await reagirMensagem(
          ctx,
          ctx.config.telegramChatId,
          mensagemId,
          "👍",
        );
      } catch (erro) {
        logErro("telegram_reacao", erro);
      }
    }
    return;
  }
  if (resultado.tipo === "recusa") {
    await avisarTopico(ctx, topicoId, `A Meta recusou: ${resultado.motivo}`);
    return;
  }
  await avisarTopico(
    ctx,
    topicoId,
    "A Meta não respondeu: pode ter chegado; confira antes de repetir.",
  );
}

async function responderTexto(
  ctx: Contexto,
  conversa: { wa_id: string },
  mensagem: any,
  topicoId: number,
  texto: string,
): Promise<void> {
  for (const parte of dividirTexto(texto, 4096)) {
    const resultado = await enviarJsonMeta(
      ctx,
      `${encodeURIComponent(ctx.config.metaPhoneNumberId)}/messages`,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: conversa.wa_id,
        type: "text",
        text: { body: parte, preview_url: false },
      },
      [conversa.wa_id, String(mensagem.from?.id ?? "")],
    );
    if (resultado.tipo !== "aceito") {
      await tratarResultadoEnvio(ctx, topicoId, mensagem.message_id, resultado);
      return;
    }
  }
  await tratarResultadoEnvio(ctx, topicoId, mensagem.message_id, {
    tipo: "aceito",
  });
}

async function subirMidiaMeta(
  ctx: Contexto,
  bytes: ArrayBuffer,
  nomeArquivo: string,
  mime: string,
  proibidos: string[],
): Promise<{ id: string } | ResultadoRespostaMeta> {
  const url = `https://graph.facebook.com/v27.0/${encodeURIComponent(ctx.config.metaPhoneNumberId)}/media`;
  const formulario = new FormData();
  formulario.append("messaging_product", "whatsapp");
  formulario.append(
    "file",
    new Blob([bytes], { type: mime || "application/octet-stream" }),
    nomeArquivo,
  );
  const resposta = await chamarGraph(ctx, url, {
    method: "POST",
    headers: { Authorization: `Bearer ${ctx.config.metaToken}` },
    body: formulario,
  });
  if (resposta.tipo === "sem_resposta") return { tipo: "sem_resposta" };
  if (resposta.status < 200 || resposta.status >= 300) {
    return {
      tipo: "recusa",
      motivo: motivoErroMeta(
        resposta.dados,
        `HTTP ${resposta.status}`,
        [ctx.config.metaToken, ...proibidos],
      ),
    };
  }
  const id = resposta.dados?.id;
  if (typeof id !== "string" || !id.trim()) return { tipo: "sem_resposta" };
  return { id: id.trim() };
}

async function responderMidia(
  ctx: Contexto,
  conversa: { wa_id: string },
  mensagem: any,
  topicoId: number,
  especificacao: {
    fileId: string;
    tipoMeta: "image" | "document";
    nomeArquivo: string;
    mime: string;
    filename?: string;
  },
): Promise<void> {
  let informacao: any;
  try {
    informacao = await obterArquivoTelegram(ctx, especificacao.fileId);
  } catch (erro) {
    logErro("telegram_getfile", erro);
    await avisarTopico(
      ctx,
      topicoId,
      "Não foi possível obter o arquivo; não foi enviado.",
    );
    return;
  }
  const tamanho = Number(informacao?.file_size ?? 0);
  if (tamanho > LIMITE_ARQUIVO_BYTES) {
    await avisarTopico(
      ctx,
      topicoId,
      "Arquivo acima de 20 MB; não foi enviado.",
    );
    return;
  }
  const caminho = String(informacao?.file_path ?? "");
  if (!caminho) {
    await avisarTopico(
      ctx,
      topicoId,
      "Não foi possível obter o arquivo; não foi enviado.",
    );
    return;
  }
  let bytes: ArrayBuffer;
  try {
    const download = await baixarArquivoTelegram(ctx, caminho);
    if (!download.ok) {
      await avisarTopico(
        ctx,
        topicoId,
        "Não foi possível obter o arquivo; não foi enviado.",
      );
      return;
    }
    const tamanhoCabecalho = Number(download.headers.get("content-length") ?? 0);
    if (Number.isFinite(tamanhoCabecalho) && tamanhoCabecalho > LIMITE_ARQUIVO_BYTES) {
      await avisarTopico(
        ctx,
        topicoId,
        "Arquivo acima de 20 MB; não foi enviado.",
      );
      return;
    }
    bytes = await download.arrayBuffer();
  } catch (erro) {
    logErro("telegram_download", erro);
    await avisarTopico(
      ctx,
      topicoId,
      "Não foi possível obter o arquivo; não foi enviado.",
    );
    return;
  }
  if (bytes.byteLength > LIMITE_ARQUIVO_BYTES) {
    await avisarTopico(
      ctx,
      topicoId,
      "Arquivo acima de 20 MB; não foi enviado.",
    );
    return;
  }
  const proibidos = [conversa.wa_id, String(mensagem.from?.id ?? "")];
  const upload = await subirMidiaMeta(
    ctx,
    bytes,
    especificacao.nomeArquivo,
    especificacao.mime,
    proibidos,
  );
  if ("id" in upload) {
    const legenda =
      typeof mensagem.caption === "string" ? mensagem.caption : undefined;
    const objeto: Record<string, unknown> = { id: upload.id };
    if (legenda) objeto.caption = legenda;
    if (especificacao.tipoMeta === "document" && especificacao.filename) {
      objeto.filename = especificacao.filename;
    }
    const resultado = await enviarJsonMeta(
      ctx,
      `${encodeURIComponent(ctx.config.metaPhoneNumberId)}/messages`,
      {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: conversa.wa_id,
        type: especificacao.tipoMeta,
        [especificacao.tipoMeta]: objeto,
      },
      proibidos,
    );
    await tratarResultadoEnvio(
      ctx,
      topicoId,
      mensagem.message_id,
      resultado,
    );
    return;
  }
  await tratarResultadoEnvio(ctx, topicoId, mensagem.message_id, upload);
}

async function tratarMensagemEquipe(
  ctx: Contexto,
  mensagem: any,
  update: any,
): Promise<void> {
  if (mensagem?.from?.is_bot === true) return;
  const threadId = mensagem?.message_thread_id;
  if (threadId === undefined || threadId === null || threadId === "") return;

  const conversa = await ctx.banco
    .prepare(
      "SELECT wa_id, topico_id, ultima_recebida FROM conversas WHERE topico_id = ?",
    )
    .bind(Number(threadId))
    .first<{ wa_id: string; topico_id: number; ultima_recebida: string }>();
  if (!conversa) return;

  if (update.update_id !== undefined && update.update_id !== null) {
    const reservou = await reservarRecebida(
      ctx.banco,
      `tg:${update.update_id}`,
      ctx.agora().toISOString(),
    );
    if (!reservou) return;
  }

  const topicoId = Number(threadId);
  const texto = typeof mensagem.text === "string" ? mensagem.text : null;
  if (texto !== null && texto.trimStart().startsWith("//")) return;
  const legenda =
    typeof mensagem.caption === "string" ? mensagem.caption : null;
  if (legenda !== null && legenda.trimStart().startsWith("//")) return;

  const atendentes = ctx.config.telegramAtendentes
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (atendentes.length === 0) {
    await avisarTopico(
      ctx,
      topicoId,
      "Aviso: ninguém configurado em TELEGRAM_ATENDENTES; mensagem não enviada ao cliente.",
    );
    return;
  }
  const autorId = String(mensagem?.from?.id ?? "");
  if (!atendentes.includes(autorId)) return;

  if (texto !== null) {
    const inicio = texto.trimStart();
    if (inicio.startsWith("/")) {
      const encontrado = /^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/.exec(
        inicio,
      );
      const comando = encontrado ? encontrado[1].toLowerCase() : "";
      if (comando === "problema" || comando === "resolvido") {
        const chave =
          telefoneCanonico(conversa.wa_id) ?? String(conversa.wa_id);
        if (comando === "problema") {
          await ctx.banco
            .prepare(
              `INSERT INTO preferencias (telefone, problema_em)
               VALUES (?, ?)
               ON CONFLICT(telefone) DO UPDATE SET problema_em = excluded.problema_em`,
            )
            .bind(chave, ctx.agora().toISOString())
            .run();
          await avisarTopico(ctx, topicoId, "Cliente marcado com /problema.");
        } else {
          await ctx.banco
            .prepare(
              `INSERT INTO preferencias (telefone, problema_em)
               VALUES (?, NULL)
               ON CONFLICT(telefone) DO UPDATE SET problema_em = NULL`,
            )
            .bind(chave)
            .run();
          await avisarTopico(ctx, topicoId, "Cliente desmarcado (/resolvido).");
        }
        return;
      }
      await avisarTopico(
        ctx,
        topicoId,
        "Comando desconhecido. Use /problema ou /resolvido.",
      );
      return;
    }

    if (!janelaAberta(conversa.ultima_recebida, ctx.agora())) {
      await avisarTopico(
        ctx,
        topicoId,
        "A janela de 24 h fechou; a mensagem não foi enviada.",
      );
      return;
    }
    const avisoModo = modoAvisoEnvio(ctx, conversa.wa_id);
    if (avisoModo) {
      await avisarTopico(ctx, topicoId, avisoModo);
      return;
    }
    await responderTexto(ctx, conversa, mensagem, topicoId, texto);
    return;
  }

  if (!janelaAberta(conversa.ultima_recebida, ctx.agora())) {
    await avisarTopico(
      ctx,
      topicoId,
      "A janela de 24 h fechou; a mensagem não foi enviada.",
    );
    return;
  }
  const avisoModo = modoAvisoEnvio(ctx, conversa.wa_id);
  if (avisoModo) {
    await avisarTopico(ctx, topicoId, avisoModo);
    return;
  }

  if (Array.isArray(mensagem.photo) && mensagem.photo.length > 0) {
    const maior = mensagem.photo.reduce((melhor: any, atual: any) => {
      const areaAtual = Number(atual?.width ?? 0) * Number(atual?.height ?? 0);
      const areaMelhor = Number(melhor?.width ?? 0) * Number(melhor?.height ?? 0);
      return areaAtual > areaMelhor ? atual : melhor;
    });
    const fileId = String(maior?.file_id ?? "");
    if (!fileId) {
      await avisarTopico(
        ctx,
        topicoId,
        "Tipo de mensagem não suportado; não foi enviado ao cliente.",
      );
      return;
    }
    await responderMidia(ctx, conversa, mensagem, topicoId, {
      fileId,
      tipoMeta: "image",
      nomeArquivo: "foto.jpg",
      mime: String(maior?.mime_type ?? "image/jpeg"),
    });
    return;
  }

  if (mensagem.document) {
    const fileId = String(mensagem.document.file_id ?? "");
    if (!fileId) {
      await avisarTopico(
        ctx,
        topicoId,
        "Tipo de mensagem não suportado; não foi enviado ao cliente.",
      );
      return;
    }
    const nomeArquivo = String(mensagem.document.file_name ?? "arquivo");
    await responderMidia(ctx, conversa, mensagem, topicoId, {
      fileId,
      tipoMeta: "document",
      nomeArquivo,
      mime: String(mensagem.document.mime_type ?? "application/octet-stream"),
      filename: nomeArquivo,
    });
    return;
  }

  await avisarTopico(
    ctx,
    topicoId,
    "Tipo de mensagem não suportado; não foi enviado ao cliente.",
  );
}

async function processarUpdate(update: any, ctx: Contexto): Promise<void> {
  const mensagem = update.message;
  if (
    mensagem &&
    !ctx.config.telegramChatId &&
    typeof mensagem.text === "string" &&
    /^\/id(\s|@|$)/.test(mensagem.text.trim())
  ) {
    const chatId = mensagem.chat?.id;
    const autorId = mensagem.from?.id;
    if (chatId !== undefined && chatId !== null) {
      await enviarMensagem(
        ctx,
        `ID do grupo: ${chatId}\nID de quem escreveu: ${autorId ?? ""}`,
        { chatId: String(chatId) },
      );
    }
    return;
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat?.id ?? mensagem?.chat?.id;
  if (chatId === undefined || chatId === null) return;
  if (
    !ctx.config.telegramChatId ||
    String(chatId) !== String(ctx.config.telegramChatId)
  ) {
    return;
  }

  if (callback) {
    await tratarCallback(ctx, callback);
    return;
  }
  if (mensagem) {
    await tratarMensagemEquipe(ctx, mensagem, update);
  }
}

export async function tratarWebhookTelegram(
  req: Request,
  ctx: Contexto,
): Promise<Response> {
  const segredoRecebido = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!ctx.config.telegramSegredo) return resposta(401);
  if (!segredoIgual(segredoRecebido, ctx.config.telegramSegredo)) {
    return resposta(401);
  }

  let update: any;
  try {
    update = await req.json();
  } catch {
    return resposta(400);
  }
  if (!update || typeof update !== "object" || Array.isArray(update)) {
    return resposta(400);
  }

  try {
    const limite = limitarChamadas(ctx, 50);
    await processarUpdate(update, limite.ctx);
  } catch (erro) {
    logErro("telegram", erro);
  }
  return resposta(200);
}
