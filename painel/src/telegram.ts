import type { Contexto } from "./tipos.ts";
import { chamar } from "./http.ts";

/** Devolve se o aviso saiu. Falha aqui não pode derrubar a leitura que avisa. */
export async function avisar(ctx: Contexto, texto: string): Promise<boolean> {
  const { telegramBotToken, telegramChatId } = ctx.config;
  if (!telegramBotToken || !telegramChatId) return false;
  try {
    const resposta = await chamar(ctx, "telegram", `https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: telegramChatId, text: texto }),
    });
    return resposta.ok;
  } catch {
    return false;
  }
}
