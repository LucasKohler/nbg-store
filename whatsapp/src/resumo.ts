import type { Contexto } from "./tipos.ts";
import { formatarDataHoraBrasilia, idadeTexto, inicioDiaBrasilia, lerData } from "./horario.ts";
import { lerEstado } from "./banco.ts";
import { enviarMensagem } from "./telegram.ts";

async function limparAntigos(ctx: Contexto, agora: Date): Promise<void> {
  const corteOitoDias = new Date(agora.getTime() - 8 * 24 * 60 * 60 * 1000).toISOString();
  const corteNoventaDias = new Date(
    agora.getTime() - 90 * 24 * 60 * 60 * 1000,
  ).toISOString();

  await ctx.banco
    .prepare("DELETE FROM recebidas WHERE recebida_em < ?")
    .bind(corteOitoDias)
    .run();
  await ctx.banco
    .prepare("DELETE FROM avisos WHERE mudou_em < ?")
    .bind(corteNoventaDias)
    .run();
  await ctx.banco
    .prepare("DELETE FROM conversas WHERE ultima_recebida < ?")
    .bind(corteNoventaDias)
    .run();
}

export async function mandarResumo(ctx: Contexto): Promise<void> {
  if (!ctx.config.telegramBotToken || !ctx.config.telegramChatId) return;
  const agora = ctx.agora();
  await limparAntigos(ctx, agora);

  const cortePix = new Date(
    agora.getTime() - ctx.config.pixValidadeMin * 60_000,
  ).toISOString();
  const esperandoResultado = await ctx.banco
    .prepare(
      `SELECT tipo, pedido, criado_em
       FROM avisos
       WHERE mensagem_id IS NOT NULL AND situacao = 'novo'
         AND NOT (tipo = 'pix' AND criado_em < ?)
       ORDER BY criado_em ASC
       LIMIT 20`,
    )
    .bind(cortePix)
    .all<{ tipo: string; pedido: string; criado_em: string }>();
  const esperando = esperandoResultado.results ?? [];

  const inicioHoje = inicioDiaBrasilia(agora, 0);
  const inicioOntem = inicioDiaBrasilia(agora, -1);
  const enviadosResultado = await ctx.banco
    .prepare(
      `SELECT COUNT(*) AS total
       FROM avisos
       WHERE enviado_em IS NOT NULL
         AND enviado_em >= ?
         AND enviado_em < ?
         AND situacao IN ('enviado', 'entregue', 'lido')`,
    )
    .bind(inicioOntem.toISOString(), inicioHoje.toISOString())
    .first<{ total: number }>();
  const enviadosOntem = Number(enviadosResultado?.total ?? 0);

  const ultimoCicloTexto = await lerEstado(ctx.banco, "ultimo_ciclo");
  const ultimoCiclo = lerData(ultimoCicloTexto);

  const linhas = ["Resumo das 9h", ""];
  if (esperando.length === 0) {
    linhas.push("Nenhum cartão esperando envio.");
  } else {
    linhas.push(`Cartões esperando envio (${esperando.length}):`);
    for (const item of esperando) {
      const criado = lerData(item.criado_em);
      const idade = criado ? idadeTexto(criado, agora) : "agora";
      linhas.push(`- ${item.tipo} · pedido #${item.pedido} · ${idade}`);
    }
  }
  linhas.push("");
  linhas.push(`Enviados ontem: ${enviadosOntem}`);
  linhas.push(
    `Último ciclo bom: ${ultimoCiclo ? formatarDataHoraBrasilia(ultimoCiclo) : "nenhum"}`,
  );

  await enviarMensagem(ctx, linhas.join("\n"));
}
