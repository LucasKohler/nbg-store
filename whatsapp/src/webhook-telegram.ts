import type { Contexto } from "./tipos.ts";
import { montarTextoEnviado } from "./cartao.ts";
import { editarMensagem, enviarMensagem, responderCallback } from "./telegram.ts";
import { lerData } from "./horario.ts";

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

function nomeDeQuemTocou(from: any): string {
  const nome = String(from?.first_name ?? from?.username ?? "equipe").trim();
  return nome || "equipe";
}

export async function tratarWebhookTelegram(
  req: Request,
  ctx: Contexto,
): Promise<Response> {
  const segredoRecebido = req.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
  if (!ctx.config.telegramSegredo) return resposta(401);
  if (!segredoIgual(segredoRecebido, ctx.config.telegramSegredo)) return resposta(401);

  let update: any;
  try {
    update = await req.json();
  } catch {
    return resposta(400);
  }
  if (!update || typeof update !== "object" || Array.isArray(update)) {
    return resposta(400);
  }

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
    return resposta(200);
  }

  const callback = update.callback_query;
  const chatId = callback?.message?.chat?.id ?? mensagem?.chat?.id;
  if (chatId === undefined || chatId === null) return resposta(200);
  if (!ctx.config.telegramChatId || String(chatId) !== String(ctx.config.telegramChatId)) {
    return resposta(403);
  }

  if (callback) {
    const data = typeof callback.data === "string" ? callback.data : "";
    if (!data.startsWith("enviei:")) return resposta(200);

    const idTexto = data.slice("enviei:".length);
    if (!/^\d+$/.test(idTexto)) return resposta(200);

    const autorId = callback.from?.id;
    if (
      ctx.config.telegramAtendentes.length > 0 &&
      !ctx.config.telegramAtendentes.includes(String(autorId ?? ""))
    ) {
      return resposta(403);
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
      if (callback.id) await responderCallback(ctx, String(callback.id));
      return resposta(200);
    }
    if (linha.situacao !== "novo" && linha.situacao !== "enviado") {
      if (callback.id) await responderCallback(ctx, String(callback.id));
      return resposta(200);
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
    if (typeof textoOriginal === "string" && messageId !== undefined && messageId !== null) {
      await editarMensagem(
        ctx,
        String(chatId),
        Number(messageId),
        montarTextoEnviado(textoOriginal, autor, quando),
      );
    }
    if (callback.id) await responderCallback(ctx, String(callback.id));
    return resposta(200);
  }

  return resposta(200);
}
