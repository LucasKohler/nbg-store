import type { Aviso, Contexto, Envio, Pedido } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { gravarEstado, lerEstado } from "./banco.ts";
import { podeRegistrarWebhook, temConfigEssencial } from "./config.ts";
import { horaBrasilia, lerData } from "./horario.ts";
import { listarAlterados, listarPagosAbertos, listarPixPendentes, lerPedido } from "./nuvemshop.ts";
import { registrarWebhook, enviarMensagem } from "./telegram.ts";
import { avisosDoPedido, dataDoEnvio, enviosDoPedido } from "./avisos.ts";
import { enviarCartao } from "./cartao.ts";
import { limitarChamadas, type ContextoLimitado } from "./limite.ts";
import { caminho, enviarModeloMeta } from "./meta.ts";
import {
  avisoHabilitado,
  ehTipoMarketing,
  entregarPendenteMarketing,
  lerAvaliacoesDoCiclo,
  lerCarrinhosDoCiclo,
  lerSacolasDoCiclo,
  limparSacolasDoCiclo,
  medirRecuperados,
  type CachePedidosSacola,
  type PendenteMarketing,
} from "./marketing.ts";

const LIMITE_CHAMADAS_CICLO = 45;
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

function horarioMetaAberto(agora: Date): boolean {
  const hora = horaBrasilia(agora);
  return hora >= 8 && hora < 22;
}

function esperaHorarioMetaSemReler(
  ctx: Contexto,
  pendente: Pendente,
  agora: Date,
): boolean {
  if (horarioMetaAberto(agora)) return false;
  if (pendente.motivo) return false;
  if (
    pendente.tipo !== "rastreio" &&
    pendente.tipo !== "motoboy" &&
    pendente.tipo !== "retirada"
  ) {
    return false;
  }
  const config = ctx.config;
  if (config.entrega !== "meta") return false;
  if (!avisoHabilitado(config, pendente.tipo)) return false;
  if (!config.metaToken || !config.metaPhoneNumberId) return false;
  if (pendente.tipo === "retirada" && !config.instrucoesRetirada.trim()) return false;
  return true;
}

async function notificarIncerteza(
  ctx: Contexto,
  aviso: { tipo: string; pedido: string },
): Promise<void> {
  try {
    await enviarMensagem(
      ctx,
      `O aviso ${aviso.tipo} do pedido #${aviso.pedido} ficou incerto: a Meta não respondeu. Confira antes de reenviar.`,
    );
  } catch (erro) {
    logErro("aviso_incerto", statusDoErro(erro));
  }
}

async function resolverEnviandoAntigos(ctx: Contexto, agora: Date): Promise<void> {
  const corte = new Date(agora.getTime() - SOBREPOSICAO_MS).toISOString();
  const resultado = await ctx.banco
    .prepare(
      `SELECT rowid AS id, tipo, pedido
       FROM avisos
       WHERE situacao = 'enviando' AND mudou_em < ?`,
    )
    .bind(corte)
    .all<{ id: number; tipo: string; pedido: string }>();
  for (const linha of resultado.results ?? []) {
    const troca = await ctx.banco
      .prepare(
        `UPDATE avisos SET situacao = 'incerto', mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando' AND mudou_em < ?`,
      )
      .bind(agora.toISOString(), linha.id, corte)
      .run();
    if ((troca.meta?.changes ?? 0) === 1) {
      await notificarIncerteza(ctx, linha);
    }
  }
}

interface Pendente {
  id: number;
  chave: string;
  tipo: string;
  pedido: string;
  origem_id: string;
  criado_em: string;
  tentativas: number;
  situacao: string;
  motivo: string | null;
}

async function enviarCartaoDoPendente(
  ctx: Contexto,
  aviso: Aviso,
  pedido: Pedido,
  pendente: Pendente,
  agora: Date,
  motivo: string | null,
): Promise<void> {
  const mensagemId = await enviarCartao(
    ctx,
    aviso,
    pedido,
    pendente.id,
    agora,
    motivo,
  );
  await ctx.banco
    .prepare(
      `UPDATE avisos
       SET mensagem_id = ?,
           situacao = CASE WHEN situacao = 'falhou' THEN 'novo' ELSE situacao END,
           mudou_em = ?
       WHERE rowid = ?`,
    )
    .bind(mensagemId, agora.toISOString(), pendente.id)
    .run();
}

async function entregarPelaMeta(
  ctx: Contexto,
  aviso: Aviso,
  pedido: Pedido,
  pendente: Pendente,
  agora: Date,
): Promise<void> {
  const resultado = await enviarModeloMeta(ctx, aviso);
  const agoraIso = agora.toISOString();

  if (resultado.tipo === "enviado") {
    const telefone = resultado.waId ?? aviso.telefone;
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET wamid = COALESCE(wamid, ?),
             telefone = ?,
             enviado_em = COALESCE(enviado_em, ?),
             enviado_por = COALESCE(enviado_por, 'automatico'),
             situacao = CASE WHEN situacao IN ('enviando', 'novo') THEN 'enviado' ELSE situacao END,
             mudou_em = CASE WHEN situacao IN ('enviando', 'novo') THEN ? ELSE mudou_em END
         WHERE rowid = ?`,
      )
      .bind(
        resultado.wamid,
        telefone,
        agoraIso,
        agoraIso,
        pendente.id,
      )
      .run();
    return;
  }

  if (resultado.tipo === "tentar") {
    const tentativas = Number(pendente.tentativas ?? 0) + 1;
    if (tentativas >= 3) {
      const troca = await ctx.banco
        .prepare(
          `UPDATE avisos
           SET situacao = 'novo', tentativas = ?, motivo = ?, mudou_em = ?
           WHERE rowid = ? AND situacao = 'enviando'`,
        )
        .bind(tentativas, resultado.motivo, agoraIso, pendente.id)
        .run();
      if ((troca.meta?.changes ?? 0) === 1) {
        await enviarCartaoDoPendente(
          ctx,
          aviso,
          pedido,
          { ...pendente, tentativas, situacao: "novo", motivo: resultado.motivo },
          agora,
          resultado.motivo,
        );
      }
      return;
    }
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'novo', tentativas = ?, mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando'`,
      )
      .bind(tentativas, agoraIso, pendente.id)
      .run();
    return;
  }

  if (resultado.tipo === "recusa") {
    const troca = await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'novo', motivo = ?, mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando'`,
      )
      .bind(resultado.motivo, agoraIso, pendente.id)
      .run();
    if ((troca.meta?.changes ?? 0) === 1) {
      await enviarCartaoDoPendente(
        ctx,
        aviso,
        pedido,
        { ...pendente, situacao: "novo", motivo: resultado.motivo },
        agora,
        resultado.motivo,
      );
    }
    return;
  }

  const troca = await ctx.banco
    .prepare(
      `UPDATE avisos SET situacao = 'incerto', mudou_em = ?
       WHERE rowid = ? AND situacao = 'enviando'`,
    )
    .bind(agoraIso, pendente.id)
    .run();
  if ((troca.meta?.changes ?? 0) === 1) {
    await notificarIncerteza(ctx, { tipo: aviso.tipo, pedido: aviso.pedido });
  }
}

async function entregarPendentes(
  ctx: Contexto,
  inicio: Date,
  agora: Date,
  restantes: () => number,
): Promise<void> {
  await resolverEnviandoAntigos(ctx, agora);
  const resultado = await ctx.banco
    .prepare(
      `SELECT rowid AS id, chave, tipo, pedido, origem_id, criado_em, tentativas, situacao, motivo
       FROM avisos
       WHERE mensagem_id IS NULL
         AND situacao IN ('novo', 'falhou')
         AND NOT (tipo IN ('carrinho', 'avaliacao', 'sacola') AND situacao = 'falhou')
       ORDER BY CASE WHEN tipo IN ('carrinho', 'avaliacao', 'sacola') THEN 1 ELSE 0 END ASC,
                tentativas ASC, criado_em ASC, rowid ASC
       LIMIT 200`,
    )
    .all<Pendente>();
  const pendentes = resultado.results ?? [];
  const cacheSacola: CachePedidosSacola = {};
  let processados = 0;

  for (const pendente of pendentes) {
    if (processados >= LIMITE_ENTREGAS) break;
    try {
      if (ehTipoMarketing(pendente.tipo)) {
        const decisao = await entregarPendenteMarketing(
          ctx,
          pendente as PendenteMarketing,
          agora,
          restantes,
          cacheSacola,
        );
        if (decisao === "processado") processados++;
        continue;
      }

      if (esperaHorarioMetaSemReler(ctx, pendente, agora)) continue;
      if (restantes() < 2) continue;

      const pedido = await lerPedido(ctx, pendente.origem_id);
      if (!pedido) {
        await descartar(ctx, pendente.id, agora);
        processados++;
        continue;
      }
      const aviso = avisosDoPedido(pedido, ctx.config, agora).find(
        (item) => item.chave === pendente.chave,
      );
      if (!aviso) {
        await descartar(ctx, pendente.id, agora);
        processados++;
        continue;
      }
      if (
        aviso.tipo === "rastreio" ||
        aviso.tipo === "motoboy" ||
        aviso.tipo === "retirada"
      ) {
        const envio = envioDoAviso(pedido, aviso);
        const despacho = envio ? dataDoEnvio(envio) : null;
        if (despacho && despacho.getTime() < inicio.getTime()) {
          await descartar(ctx, pendente.id, agora);
          processados++;
          continue;
        }
      }
      const motivo = pendente.motivo ? String(pendente.motivo) : null;
      const modo = motivo ? "cartao" : caminho(aviso, ctx.config);
      if (
        modo === "meta" &&
        (aviso.tipo === "rastreio" ||
          aviso.tipo === "motoboy" ||
          aviso.tipo === "retirada") &&
        !horarioMetaAberto(agora)
      ) {
        continue;
      }
      processados++;
      if (modo === "cartao") {
        await enviarCartaoDoPendente(ctx, aviso, pedido, pendente, agora, motivo);
        continue;
      }
      const trava = await ctx.banco
        .prepare(
          `UPDATE avisos SET situacao = 'enviando', custo = 0, mudou_em = ?
           WHERE rowid = ? AND situacao = 'novo'`,
        )
        .bind(agora.toISOString(), pendente.id)
        .run();
      if ((trava.meta?.changes ?? 0) !== 1) continue;
      await entregarPelaMeta(ctx, aviso, pedido, pendente, agora);
    } catch (erro) {
      if (erro instanceof ErroServico && erro.servico === "limite") {
        break;
      }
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
  limite: ContextoLimitado,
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
    const alterados = await listarAlterados(ctx, desde);
    grupos.push({ origem: "alterados", pedidos: alterados });
    await medirRecuperados(ctx, alterados, inicioCiclo);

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

  marcarEtapa("carrinhos");
  try {
    await lerCarrinhosDoCiclo(ctx, inicio, inicioCiclo);
  } catch (erro) {
    if (
      (erro instanceof ErroServico && erro.servico === "limite") ||
      limite.excedeu()
    ) {
      throw new ErroServico("limite", "limite");
    }
    logErro("carrinhos", statusDoErro(erro));
  }

  marcarEtapa("avaliacoes");
  try {
    await lerAvaliacoesDoCiclo(ctx, inicio, inicioCiclo, limite.restantes);
  } catch (erro) {
    if (
      (erro instanceof ErroServico && erro.servico === "limite") ||
      limite.excedeu()
    ) {
      throw new ErroServico("limite", "limite");
    }
    logErro("avaliacoes", statusDoErro(erro));
  }

  marcarEtapa("sacolas");
  try {
    await lerSacolasDoCiclo(ctx, inicio, inicioCiclo, limite.restantes);
    await limparSacolasDoCiclo(ctx, inicioCiclo);
  } catch (erro) {
    if (
      (erro instanceof ErroServico && erro.servico === "limite") ||
      limite.excedeu()
    ) {
      throw new ErroServico("limite", "limite");
    }
    logErro("sacolas", statusDoErro(erro));
  }

  if (limite.excedeu() || limite.restantes() === 0) {
    throw new ErroServico("limite", "limite");
  }

  marcarEtapa("entregas");
  await entregarPendentes(ctx, inicio, inicioCiclo, limite.restantes);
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
  const limiteTotal = limitarChamadas(ctx, 50);
  const ctxTotal = limiteTotal.ctx;
  const limite = limitarChamadas(ctxTotal, LIMITE_CHAMADAS_CICLO);
  const ctxCiclo = limite.ctx;

  if (!temConfigEssencial(ctxCiclo.config)) {
    if (podeRegistrarWebhook(ctxCiclo.config)) await registrarWebhookSeguro(ctxCiclo);
    return;
  }

  await registrarWebhookSeguro(ctxCiclo);

  let etapa = "inicio";
  const marcarEtapa = (nome: string) => {
    etapa = nome;
  };

  try {
    await executarCiclo(ctxCiclo, marcarEtapa, limite);
    await gravarEstado(ctxTotal.banco, "erros_seguidos", "0");
    await gravarEstado(ctxTotal.banco, "erro_avisado", "0");
    await gravarEstado(ctxTotal.banco, "ultimo_ciclo", ctxTotal.agora().toISOString());
  } catch (erro) {
    await tratarErroCiclo(ctxTotal, etapa, erro);
  }
}
