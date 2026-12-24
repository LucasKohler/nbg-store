import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { gravarEstado, lerEstado } from "./banco.ts";

function statusRede(erro: unknown): string {
  if (erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError")) {
    return "timeout";
  }
  return "rede";
}

async function interpretarResposta(resposta: Response): Promise<any> {
  let dados: any = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }
  if (!resposta.ok) {
    const descricao =
      dados && typeof dados.description === "string" ? dados.description : "";
    throw new ErroServico("telegram", resposta.status, descricao);
  }
  if (!dados || (dados && dados.ok === false)) {
    const descricao =
      dados && typeof dados.description === "string" ? dados.description : "";
    throw new ErroServico("telegram", 400, descricao);
  }
  return dados ? dados.result : null;
}

async function chamarMetodo(
  ctx: Contexto,
  metodo: string,
  corpo: Record<string, unknown>,
): Promise<any> {
  if (!ctx.config.telegramBotToken) throw new ErroServico("telegram", "config");
  const url = `https://api.telegram.org/bot${ctx.config.telegramBotToken}/${metodo}`;
  let resposta: Response;
  try {
    resposta = await ctx.buscar(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(10000),
    });
  } catch (erro) {
    throw new ErroServico("telegram", statusRede(erro));
  }
  return interpretarResposta(resposta);
}

export async function enviarMensagem(
  ctx: Contexto,
  texto: string,
  opcoes: {
    chatId?: string;
    disableNotification?: boolean;
    replyMarkup?: unknown;
    messageThreadId?: number | string;
  } = {},
): Promise<any> {
  const corpo: Record<string, unknown> = {
    chat_id: opcoes.chatId ?? ctx.config.telegramChatId,
    text: texto,
    disable_notification: opcoes.disableNotification ?? false,
  };
  if (opcoes.messageThreadId !== undefined && opcoes.messageThreadId !== null) {
    corpo.message_thread_id = opcoes.messageThreadId;
  }
  if (opcoes.replyMarkup !== undefined) corpo.reply_markup = opcoes.replyMarkup;
  return chamarMetodo(ctx, "sendMessage", corpo);
}

export async function editarMensagem(
  ctx: Contexto,
  chatId: string,
  messageId: number,
  texto: string,
): Promise<void> {
  await chamarMetodo(ctx, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: texto,
    reply_markup: { inline_keyboard: [] },
  });
}

export async function responderCallback(
  ctx: Contexto,
  callbackId: string,
  texto?: string,
): Promise<void> {
  const corpo: Record<string, unknown> = { callback_query_id: callbackId };
  if (texto) corpo.text = texto;
  await chamarMetodo(ctx, "answerCallbackQuery", corpo);
}

export async function criarTopico(
  ctx: Contexto,
  nome: string,
): Promise<number> {
  const resultado = await chamarMetodo(ctx, "createForumTopic", {
    chat_id: ctx.config.telegramChatId,
    name: nome,
  });
  const id = Number(resultado?.message_thread_id);
  if (!Number.isFinite(id)) throw new ErroServico("telegram", "formato");
  return id;
}

export async function reagirMensagem(
  ctx: Contexto,
  chatId: string,
  messageId: number | string,
  emoji = "👍",
): Promise<void> {
  await chamarMetodo(ctx, "setMessageReaction", {
    chat_id: chatId,
    message_id: messageId,
    reaction: [{ type: "emoji", emoji }],
  });
}

export async function obterArquivoTelegram(
  ctx: Contexto,
  fileId: string,
): Promise<any> {
  return chamarMetodo(ctx, "getFile", { file_id: fileId });
}

export async function baixarArquivoTelegram(
  ctx: Contexto,
  caminho: string,
): Promise<Response> {
  if (!ctx.config.telegramBotToken) throw new ErroServico("telegram", "config");
  const url = `https://api.telegram.org/file/bot${ctx.config.telegramBotToken}/${String(caminho).replace(/^\/+/, "")}`;
  try {
    return await ctx.buscar(url, {
      method: "GET",
      signal: AbortSignal.timeout(20000),
    });
  } catch (erro) {
    throw new ErroServico("telegram", statusRede(erro));
  }
}

export async function enviarArquivoTelegram(
  ctx: Contexto,
  metodo: string,
  campos: Record<string, string>,
  arquivo: { campo: string; nome: string; mime: string; dados: ArrayBuffer },
): Promise<any> {
  if (!ctx.config.telegramBotToken) throw new ErroServico("telegram", "config");
  const url = `https://api.telegram.org/bot${ctx.config.telegramBotToken}/${metodo}`;
  const formulario = new FormData();
  for (const [chave, valor] of Object.entries(campos)) {
    formulario.append(chave, valor);
  }
  formulario.append(
    arquivo.campo,
    new Blob([arquivo.dados], { type: arquivo.mime || "application/octet-stream" }),
    arquivo.nome,
  );
  let resposta: Response;
  try {
    resposta = await ctx.buscar(url, {
      method: "POST",
      body: formulario,
      signal: AbortSignal.timeout(20000),
    });
  } catch (erro) {
    throw new ErroServico("telegram", statusRede(erro));
  }
  return interpretarResposta(resposta);
}

async function resumoSegredo(segredo: string): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(segredo)),
  );
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function registrarWebhook(ctx: Contexto): Promise<void> {
  const { telegramBotToken, telegramSegredo, urlPublica } = ctx.config;
  if (!telegramBotToken || !telegramSegredo || !urlPublica) return;
  const url = `${urlPublica.replace(/\/+$/, "")}/telegram`;
  const hash = await resumoSegredo(telegramSegredo);
  const registrada = await lerEstado(ctx.banco, "webhook_url");
  const hashRegistrado = await lerEstado(ctx.banco, "webhook_segredo");
  if (registrada === url && hashRegistrado === hash) return;
  await chamarMetodo(ctx, "setWebhook", {
    url,
    secret_token: telegramSegredo,
    allowed_updates: ["message", "callback_query"],
  });
  await gravarEstado(ctx.banco, "webhook_url", url);
  await gravarEstado(ctx.banco, "webhook_segredo", hash);
}
