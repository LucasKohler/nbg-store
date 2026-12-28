import type { Contexto, Tarefa } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { MINUTO } from "./datas.ts";
import { avisar } from "./telegram.ts";

export const NOMES: Record<string, string> = {
  "nuvemshop-pedidos": "Pedidos do site",
  "nuvemshop-produtos": "Produtos do site",
  "nuvemshop-clientes": "Histórico de clientes",
  "nuvemshop-telefones": "Telefones para o atendimento",
  "nuvemshop-carrinhos": "Carrinhos abandonados",
  youtube: "YouTube",
  "youtube-conta": "Seguidores do YouTube",
  instagram: "Instagram",
  "instagram-conta": "Seguidores e público do Instagram",
  "meta-anuncios": "Gasto com anúncios da Meta",
  recalculo: "Recálculo do lucro",
};
// Menor que o intervalo do cron, para uma execução interrompida voltar já no ciclo seguinte
const RESERVA_MS = 14 * MINUTO;
const NUNCA = "9999-12-31T00:00:00.000Z";
// Depois disso nenhuma leitura começa. A última pode levar uns 8 minutos se tudo demorar, e a execução é cortada em 15
const TEMPO_DA_FILA_MS = 5 * MINUTO;

/** Roda a fila até não sobrar nada na hora ou o tempo acabar. A fonte que falha só volta na execução seguinte. */
export async function executarFila(ctx: Contexto, tarefas: Tarefa[]): Promise<void> {
  const inicio = ctx.agora().getTime();
  let restantes = tarefas;
  while (ctx.agora().getTime() < inicio + TEMPO_DA_FILA_MS) {
    // Toda reserva vence junto, contada do começo da execução: se ela for cortada, a seguinte já pega a leitura
    const rodada = await rodarProxima(ctx, restantes, inicio + RESERVA_MS);
    if (!rodada) return;
    if (rodada.falhou) restantes = restantes.filter((t) => t.fonte !== rodada.fonte);
  }
}

/** Roda a tarefa mais atrasada. Devolve a fonte executada, ou null se não havia nada a fazer. */
export async function executarCiclo(ctx: Contexto, tarefas: Tarefa[]): Promise<string | null> {
  return (await rodarProxima(ctx, tarefas, ctx.agora().getTime() + RESERVA_MS))?.fonte ?? null;
}

async function rodarProxima(ctx: Contexto, tarefas: Tarefa[], reservadaAte: number): Promise<{ fonte: string; falhou: boolean } | null> {
  const prontas = tarefas.filter((t) => t.configurada(ctx));
  if (!prontas.length) return null;
  const inicio = ctx.agora();
  const agora = inicio.toISOString();
  const fontes = JSON.stringify(prontas.map((t) => t.fonte));
  const reserva = `${new Date(reservadaAte).toISOString()}#${crypto.randomUUID()}`;

  await ctx.banco.prepare(
    "insert or ignore into tarefas (fonte, proxima_em) select value, ? from json_each(?)",
  ).bind(agora, fontes).run();
  const linha = await ctx.banco.prepare(`
    update tarefas set reservada_ate = ?1 where fonte = (
      select fonte from tarefas
      where fonte in (select value from json_each(?2)) and proxima_em <= ?3
        and (reservada_ate is null or reservada_ate <= ?3)
      order by proxima_em, fonte limit 1
    ) returning fonte, cursor`,
  ).bind(reserva, fontes, agora).first<{ fonte: string; cursor: string | null }>();
  if (!linha) return null;

  const tarefa = prontas.find((t) => t.fonte === linha.fonte)!;
  try {
    const { cursor, terminou } = await tarefa.executar(ctx, linha.cursor);
    const proxima = !terminou ? agora
      : tarefa.intervaloMin === null ? NUNCA
      : new Date(inicio.getTime() + tarefa.intervaloMin * MINUTO).toISOString();
    // A reserva no `where` impede gravar por cima de quem pegou a tarefa depois
    await ctx.banco.prepare(`
      update tarefas set cursor = ?, proxima_em = ?, reservada_ate = null,
        falhas = 0, avisada = 0, ultimo_erro = null, ultima_ok = ?
      where fonte = ? and reservada_ate = ?`,
    ).bind(cursor, proxima, agora, tarefa.fonte, reserva).run();
  } catch (erro) {
    await registrarFalha(ctx, tarefa.fonte, reserva, agora, erro);
    return { fonte: tarefa.fonte, falhou: true };
  }
  return { fonte: tarefa.fonte, falhou: false };
}

async function registrarFalha(ctx: Contexto, fonte: string, reserva: string, agora: string, erro: unknown): Promise<void> {
  const codigo = erro instanceof ErroServico ? erro.message : `interno ${erro instanceof Error ? erro.name : ""}`.trim();
  console.error(JSON.stringify({ fonte, erro: codigo }));
  // Um minuto depois: no ciclo seguinte ela tenta de novo, mas perde o empate para as outras fontes
  const linha = await ctx.banco.prepare(`
    update tarefas set falhas = falhas + 1, ultimo_erro = ?, proxima_em = ?, reservada_ate = null
    where fonte = ? and reservada_ate = ? returning falhas, avisada`,
  ).bind(codigo, new Date(Date.parse(agora) + MINUTO).toISOString(), fonte, reserva).first<{ falhas: number; avisada: number }>();
  if (!linha || linha.falhas < 3 || linha.avisada) return;
  if (await avisar(ctx, `Painel: a leitura "${NOMES[fonte] ?? fonte}" parou (${codigo}). Vou continuar tentando.`)) {
    await ctx.banco.prepare("update tarefas set avisada = 1 where fonte = ?").bind(fonte).run();
  }
}
