import type { Contexto } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { gravarEstado, lerEstado } from "./banco.ts";

function statusRede(erro: unknown): string {
  if (erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError")) {
    return "timeout";
  }
  return "rede";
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
  if (!resposta.ok) throw new ErroServico("telegram", resposta.status);

  let dados: any;
  try {
    dados = await resposta.json();
  } catch {
    throw new ErroServico("telegram", "formato");
  }
  if (dados && dados.ok === false) throw new ErroServico("telegram", 400);
  return dados ? dados.result : null;
}

export async function enviarMensagem(
  ctx: Contexto,
  texto: string,
  opcoes: {
    chatId?: string;
    disableNotification?: boolean;
    replyMarkup?: unknown;
  } = {},
): Promise<any> {
  const corpo: Record<string, unknown> = {
    chat_id: opcoes.chatId ?? ctx.config.telegramChatId,
    text: texto,
    disable_notification: opcoes.disableNotification ?? false,
  };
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
): Promise<void> {
  await chamarMetodo(ctx, "answerCallbackQuery", {
    callback_query_id: callbackId,
  });
}

export async function registrarWebhook(ctx: Contexto): Promise<void> {
  const { telegramBotToken, telegramSegredo, urlPublica } = ctx.config;
  if (!telegramBotToken || !telegramSegredo || !urlPublica) return;
  const url = `${urlPublica.replace(/\/+$/, "")}/telegram`;
  const registrada = await lerEstado(ctx.banco, "webhook_url");
  if (registrada === url) return;
  await chamarMetodo(ctx, "setWebhook", {
    url,
    secret_token: telegramSegredo,
    allowed_updates: ["message", "callback_query"],
  });
  await gravarEstado(ctx.banco, "webhook_url", url);
}
