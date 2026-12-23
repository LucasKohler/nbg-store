import type { Aviso, Contexto, Envio, Pedido } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { gravarEstado, lerEstado } from "./banco.ts";
import { podeRegistrarWebhook, temConfigEssencial } from "./config.ts";
import { lerData } from "./horario.ts";
import { listarAlterados, listarPagosAbertos, listarPixPendentes, lerPedido } from "./nuvemshop.ts";
import { registrarWebhook, enviarMensagem } from "./telegram.ts";
import { avisosDoPedido, dataDoEnvio, enviosDoPedido } from "./avisos.ts";
import { enviarCartao } from "./cartao.ts";

const SOBREPOSICAO_MS = 10 * 60 * 1000;
const HORA_MS = 60 * 60 * 1000;
const TRINTA_DIAS_MS = 30 * 24 * HORA_MS;
const LIMITE_ENTREGAS = 10;
const LIMITE_ERROS_AVISO = 3;

type OrigemLeitura = "alterados" | "pix" | "alerta";

function statusDoErro(erro: unknown): string | number {
  if (erro instanceof ErroServico) return erro.status;
  return "erro";
}

function logErro(etapa: string, status: string | number): void {
  console.error(`etapa=${etapa} status=${String(status)}`);
}

async function registrarWebhookSeguro(ctx: Contexto): Promise<void> {
  try {
    await registrarWebhook(ctx);
  } catch (erro) {
    logErro("webhook", statusDoErro(erro));
  }
}

function envioDoAviso(pedido: Pedido, aviso: Aviso): Envio | null {
  for (const envio of enviosDoPedido(pedido)) {
    if (aviso.chave.startsWith(`fo:${String(envio.id ?? "")}:`)) return envio;
  }
  return null;
}

function filtrarAvisos(
  pedido: Pedido,
  avisos: Aviso[],
  origem: OrigemLeitura,
  inicio: Date,
): Aviso[] {
  return avisos.filter((aviso) => {
    if (origem === "pix" && aviso.tipo !== "pix") return false;
    if (origem === "alerta" && aviso.tipo !== "alerta48h") return false;

    if (aviso.tipo === "rastreio" || aviso.tipo === "motoboy" || aviso.tipo === "retirada") {
      const envio = envioDoAviso(pedido, aviso);
      const despacho = envio ? dataDoEnvio(envio) : null;
      if (despacho && despacho.getTime() < inicio.getTime()) return false;
    }
    if (aviso.tipo === "pix") {
      const criado = lerData(pedido.created_at);
      if (criado && criado.getTime() < inicio.getTime()) return false;
    }
    if (aviso.tipo === "alerta48h") {
      const pago = lerData(pedido.paid_at);
      if (pago) {
        const limite = new Date(inicio.getTime() - TRINTA_DIAS_MS);
        if (pago.getTime() < limite.getTime()) return false;
      }
    }
    return true;
  });
}

async function gravarAvisos(
  ctx: Contexto,
  grupos: { origem: OrigemLeitura; pedidos: Pedido[] }[],
  inicio: Date,
  agora: Date,
): Promise<void> {
  const criadoEm = agora.toISOString();
  for (const grupo of grupos) {
    for (const pedido of grupo.pedidos) {
      const avisos = filtrarAvisos(
        pedido,
        avisosDoPedido(pedido, ctx.config, agora),
        grupo.origem,
        inicio,
      );
      for (const aviso of avisos) {
        await ctx.banco
          .prepare(
            `INSERT INTO avisos
               (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
             VALUES (?, ?, ?, ?, ?, ?, 'novo', 0, 0)
             ON CONFLICT(chave) DO NOTHING`,
          )
          .bind(
            aviso.chave,
            aviso.tipo,
            aviso.pedido,
            aviso.origemId,
            criadoEm,
            criadoEm,
          )
          .run();
      }
    }
  }
}

async function descartar(ctx: Contexto, rowid: string | number, agora: Date): Promise<void> {
  await ctx.banco
    .prepare("UPDATE avisos SET situacao = 'descartado', mudou_em = ? WHERE rowid = ?")
    .bind(agora.toISOString(), rowid)
    .run();
}

async function entregarPendentes(ctx: Contexto, agora: Date): Promise<void> {
  const resultado = await ctx.banco
    .prepare(
      `SELECT rowid AS id, chave, tipo, pedido, origem_id, criado_em, tentativas
       FROM avisos
       WHERE mensagem_id IS NULL AND situacao = 'novo'
       ORDER BY tentativas ASC, criado_em ASC
       LIMIT ?`,
    )
    .bind(LIMITE_ENTREGAS)
    .all<{
      id: number;
      chave: string;
      origem_id: string;
    }>();
  const pendentes = resultado.results ?? [];

  for (const pendente of pendentes) {
    try {
      const pedido = await lerPedido(ctx, pendente.origem_id);
      if (!pedido) {
        await descartar(ctx, pendente.id, agora);
        continue;
      }
      const aviso = avisosDoPedido(pedido, ctx.config, agora).find(
        (item) => item.chave === pendente.chave,
      );
      if (!aviso) {
        await descartar(ctx, pendente.id, agora);
        continue;
      }
      const mensagemId = await enviarCartao(ctx, aviso, pedido, pendente.id, agora);
      await ctx.banco
        .prepare("UPDATE avisos SET mensagem_id = ?, mudou_em = ? WHERE rowid = ?")
        .bind(mensagemId, agora.toISOString(), pendente.id)
        .run();
    } catch (erro) {
      logErro("entrega", statusDoErro(erro));
      await ctx.banco
        .prepare(
          "UPDATE avisos SET tentativas = tentativas + 1, mudou_em = ? WHERE rowid = ?",
        )
        .bind(agora.toISOString(), pendente.id)
        .run();
    }
  }
}

async function executarCiclo(
  ctx: Contexto,
  marcarEtapa: (etapa: string) => void,
): Promise<void> {
  const agora = ctx.agora();
  const inicioCiclo = new Date(agora.getTime());

  marcarEtapa("cursor");
  let cursor = await lerEstado(ctx.banco, "cursor");
  let inicioTexto = await lerEstado(ctx.banco, "inicio");
  let primeiraExecucao = false;

  if (!cursor) {
    primeiraExecucao = true;
    cursor = inicioCiclo.toISOString();
    inicioTexto = inicioTexto ?? cursor;
    await gravarEstado(ctx.banco, "cursor", cursor);
    await gravarEstado(ctx.banco, "inicio", inicioTexto);
  } else if (!inicioTexto) {
    inicioTexto = cursor;
    await gravarEstado(ctx.banco, "inicio", inicioTexto);
  }

  const cursorData = lerData(cursor) ?? inicioCiclo;
  const inicio = lerData(inicioTexto) ?? cursorData;

  const ultimoAlertaTexto = await lerEstado(ctx.banco, "ultimo_alerta");
  const ultimoAlerta = lerData(ultimoAlertaTexto);
  const alertaDevido =
    !ultimoAlerta || inicioCiclo.getTime() - ultimoAlerta.getTime() >= HORA_MS;

  const grupos: { origem: OrigemLeitura; pedidos: Pedido[] }[] = [];

  if (!primeiraExecucao) {
    marcarEtapa("pedidos");
    const desde = new Date(cursorData.getTime() - SOBREPOSICAO_MS);
    grupos.push({ origem: "alterados", pedidos: await listarAlterados(ctx, desde) });

    marcarEtapa("pix");
    grupos.push({ origem: "pix", pedidos: await listarPixPendentes(ctx, inicioCiclo) });
  }

  if (alertaDevido) {
    marcarEtapa("alerta");
    grupos.push({ origem: "alerta", pedidos: await listarPagosAbertos(ctx, inicioCiclo) });
  }

  marcarEtapa("gravacao");
  await gravarAvisos(ctx, grupos, inicio, inicioCiclo);

  marcarEtapa("cursor");
  await gravarEstado(ctx.banco, "cursor", inicioCiclo.toISOString());
  if (alertaDevido) {
    await gravarEstado(ctx.banco, "ultimo_alerta", inicioCiclo.toISOString());
  }

  marcarEtapa("entregas");
  await entregarPendentes(ctx, inicioCiclo);
}

async function tratarErroCiclo(
  ctx: Contexto,
  etapa: string,
  erro: unknown,
): Promise<void> {
  logErro(etapa, statusDoErro(erro));
  try {
    const atualTexto = await lerEstado(ctx.banco, "erros_seguidos");
    const atual = Number(atualTexto ?? "0");
    const contagem = (Number.isFinite(atual) ? atual : 0) + 1;
    await gravarEstado(ctx.banco, "erros_seguidos", String(contagem));

    if (contagem >= LIMITE_ERROS_AVISO) {
      const avisado = await lerEstado(ctx.banco, "erro_avisado");
      if (avisado !== "1") {
        try {
          await enviarMensagem(
            ctx,
            `Atenção: o robô falhou ${contagem} ciclos seguidos. Verifique a publicação.`,
          );
          await gravarEstado(ctx.banco, "erro_avisado", "1");
        } catch (falhaAviso) {
          logErro("aviso_erro", statusDoErro(falhaAviso));
        }
      }
    }
  } catch (falhaEstado) {
    logErro("estado", statusDoErro(falhaEstado));
  }
}

export async function rodarCiclo(ctx: Contexto): Promise<void> {
  if (!temConfigEssencial(ctx.config)) {
    if (podeRegistrarWebhook(ctx.config)) await registrarWebhookSeguro(ctx);
    return;
  }

  await registrarWebhookSeguro(ctx);

  let etapa = "inicio";
  const marcarEtapa = (nome: string) => {
    etapa = nome;
  };

  try {
    await executarCiclo(ctx, marcarEtapa);
    await gravarEstado(ctx.banco, "erros_seguidos", "0");
    await gravarEstado(ctx.banco, "erro_avisado", "0");
    await gravarEstado(ctx.banco, "ultimo_ciclo", ctx.agora().toISOString());
  } catch (erro) {
    await tratarErroCiclo(ctx, etapa, erro);
  }
}
