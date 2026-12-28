import type { Aviso, Checkout, Cliente, Config, Contexto, Envio, Pedido } from "./tipos.ts";
import { ErroServico } from "./tipos.ts";
import { gravarEstado, lerEstado } from "./banco.ts";
import { dataBrasilia, horaBrasilia, intervaloMesBrasilia, lerData, mesBrasilia } from "./horario.ts";
import { enviarModeloMeta } from "./meta.ts";
import {
  lerCheckout,
  lerPedido,
  listarCheckouts,
  listarClientesPorEmail,
  listarPedidosAvaliacao,
  listarPedidosDoCliente,
} from "./nuvemshop.ts";
import { enviarMensagem } from "./telegram.ts";
import { enviosDoPedido, dataDoEnvio, origemValida } from "./avisos.ts";
import {
  normalizarTelefone,
  primeiroNome,
  telefoneCanonico,
  telefonesEquivalentes,
} from "./telefone.ts";

const MINUTO_MS = 60 * 1000;
const HORA_MS = 60 * MINUTO_MS;
const DIA_MS = 24 * HORA_MS;
const CINCO_DIAS_MS = 5 * DIA_MS;
const OITO_DIAS_MS = 8 * DIA_MS;
const TRES_DIAS_MS = 3 * DIA_MS;
const QUARENTA_E_OITO_HORAS_MS = 48 * HORA_MS;
const INTERVALO_CARRINHO_MS = 15 * MINUTO_MS;
const MAX_DETALHES_AVALIACAO = 20;
const MIN_CHAMADAS_AVALIACAO = 15;

export const TEXTO_SAIDA =
  "Pronto! Você não vai mais receber ofertas da NBG Store. Os avisos dos seus pedidos continuam chegando por aqui.";

export interface PendenteMarketing {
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

export type ResultadoPendente = "processado" | "ignorado" | "sem_orcamento";

export function ehTipoMarketing(tipo: string): boolean {
  return tipo === "carrinho" || tipo === "avaliacao";
}

export function entregaMarketingAtiva(config: Config): boolean {
  return config.entrega === "meta" || config.entrega === "teste";
}

export function avisoHabilitado(config: Config, tipo: string): boolean {
  if (!entregaMarketingAtiva(config)) return false;
  return config.avisosAutomaticos
    .map((item) => item.trim().toLowerCase())
    .includes(tipo.toLowerCase());
}

function categoriaMarketing(config: Config): boolean {
  return String(config.categoriaAvaliacao ?? "").trim().toLowerCase() === "marketing";
}

function telefoneEmTeste(config: Config, telefone: string | null | undefined): boolean {
  const alvo = telefoneCanonico(telefone);
  if (!alvo) return false;
  return config.testeTelefones
    .map((item) => telefoneCanonico(item))
    .filter((item): item is string => Boolean(item))
    .includes(alvo);
}

function telefonePermitido(config: Config, telefone: string | null | undefined): boolean {
  if (config.entrega === "teste") return telefoneEmTeste(config, telefone);
  return config.entrega === "meta";
}

function vazio(valor: unknown): boolean {
  return valor === null || valor === undefined || String(valor).trim() === "";
}

function caminhoDaUrl(valor: string | null | undefined): string | null {
  const bruto = String(valor ?? "").trim();
  if (!bruto) return null;
  let url: URL;
  try {
    url = new URL(bruto);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !url.hostname) return null;
  const prefixo = `${url.protocol}//${url.host}/`;
  if (!url.href.startsWith(prefixo)) return null;
  const resto = url.href.slice(prefixo.length);
  return resto.length > 0 ? resto : null;
}

function formatarProdutos(produtos: Checkout["products"]): string {
  const nomes = (Array.isArray(produtos) ? produtos : [])
    .map((produto) => String(produto?.name ?? "").trim())
    .filter((nome) => nome.length > 0);
  if (nomes.length === 0) return "";
  if (nomes.length === 1) return nomes[0];
  return `${nomes[0]} e mais ${nomes.length - 1}`;
}

function lerQuantidade(valor: unknown): number | null {
  if (typeof valor === "number") {
    return Number.isInteger(valor) && valor > 0 ? valor : null;
  }
  if (typeof valor === "string") {
    const texto = valor.trim();
    if (!/^\d+$/.test(texto)) return null;
    const numero = Number(texto);
    return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
  }
  return null;
}

function contarPecas(produtos: Checkout["products"]): number | null {
  if (!Array.isArray(produtos) || produtos.length === 0) return null;
  let total = 0;
  for (const produto of produtos) {
    const quantidade = lerQuantidade(produto?.quantity);
    if (quantidade === null) return null;
    total += quantidade;
    if (!Number.isSafeInteger(total)) return null;
  }
  return total;
}

function checkoutValidoParaLinha(
  checkout: Checkout,
  inicio: Date,
  agora: Date,
): boolean {
  if (String(checkout.id ?? "").trim() === "") return false;
  if (!origemValida(checkout.storefront)) return false;
  if (!vazio(checkout.completed_at)) return false;
  const criado = lerData(checkout.created_at);
  if (!criado) return false;
  const corte = agora.getTime() - DIA_MS;
  if (criado.getTime() <= corte) return false;
  if (criado.getTime() < inicio.getTime()) return false;
  if (!normalizarTelefone(checkout.contact_phone)) return false;
  return true;
}

function enviosConsiderados(pedido: Pedido): Envio[] {
  return enviosDoPedido(pedido).filter(
    (envio) =>
      String(envio.shipping?.type ?? "").trim().toLowerCase() !== "non-shippable",
  );
}

function resultadoEntregaPedido(
  pedido: Pedido,
): { ok: boolean; entregueEm: Date | null } {
  const envios = enviosConsiderados(pedido);
  if (envios.length === 0) return { ok: false, entregueEm: null };
  let maior: Date | null = null;
  for (const envio of envios) {
    if (String(envio.status ?? "").trim().toUpperCase() !== "DELIVERED") {
      return { ok: false, entregueEm: null };
    }
    const data = dataDoEnvio(envio) ?? lerData(envio.fulfilled_at);
    if (data && (!maior || data.getTime() > maior.getTime())) maior = data;
  }
  return { ok: true, entregueEm: maior };
}

function pedidoElegivelBase(pedido: Pedido): boolean {
  if (!origemValida(pedido.origin, pedido.channel)) return false;
  if (String(pedido.payment_status ?? "").trim().toLowerCase() !== "paid") return false;
  const status = String(pedido.status ?? "").trim().toLowerCase();
  if (status === "cancelled" || status === "refunded") return false;
  const entrega = resultadoEntregaPedido(pedido);
  if (!entrega.ok) return false;
  if (!normalizarTelefone(pedido.contact_phone)) return false;
  return true;
}

function pedidoValidoAvaliacao(pedido: Pedido): boolean {
  if (!pedidoElegivelBase(pedido)) return false;
  const entrega = resultadoEntregaPedido(pedido);
  return entrega.entregueEm !== null;
}

function pedidoElegivelGeracao(
  pedido: Pedido,
  inicio: Date,
  agora: Date,
): boolean {
  if (!pedidoElegivelBase(pedido)) return false;
  const entrega = resultadoEntregaPedido(pedido);
  if (!entrega.entregueEm) return false;
  const idade = agora.getTime() - entrega.entregueEm.getTime();
  if (idade < CINCO_DIAS_MS || idade > OITO_DIAS_MS) return false;
  if (entrega.entregueEm.getTime() < inicio.getTime()) return false;
  return true;
}

async function descartar(ctx: Contexto, rowid: string | number, agora: Date): Promise<void> {
  await ctx.banco
    .prepare("UPDATE avisos SET situacao = 'descartado', custo = 0, mudou_em = ? WHERE rowid = ?")
    .bind(agora.toISOString(), rowid)
    .run();
}

export async function gastoMarketingMes(ctx: Contexto, agora: Date): Promise<number> {
  const { inicio, fim } = intervaloMesBrasilia(agora);
  const resultado = await ctx.banco
    .prepare(
      `SELECT custo
       FROM avisos
       WHERE custo > 0 AND (
         (enviado_em IS NOT NULL AND enviado_em >= ? AND enviado_em < ?)
         OR (
           enviado_em IS NULL
           AND situacao IN ('enviando', 'incerto')
           AND mudou_em >= ? AND mudou_em < ?
         )
       )`,
    )
    .bind(
      inicio.toISOString(),
      fim.toISOString(),
      inicio.toISOString(),
      fim.toISOString(),
    )
    .all<{ custo: number }>();
  let total = 0;
  for (const linha of resultado.results ?? []) {
    const valor = Number(linha.custo ?? 0);
    if (Number.isFinite(valor)) total += valor;
  }
  return total;
}

async function avisarTeto(ctx: Contexto, agora: Date): Promise<void> {
  const mes = mesBrasilia(agora);
  const avisado = await lerEstado(ctx.banco, "teto_avisado");
  if (avisado === mes) return;
  try {
    await enviarMensagem(
      ctx,
      "Teto de marketing do mês atingido. Nenhum lembrete será enviado até o próximo mês.",
    );
    await gravarEstado(ctx.banco, "teto_avisado", mes);
  } catch {
    console.error("etapa=teto_aviso status=erro");
  }
}

export async function registrarSaida(
  ctx: Contexto,
  telefone: string | null | undefined,
  agora: Date,
): Promise<boolean> {
  const chave = telefoneCanonico(telefone) ?? String(telefone ?? "").trim();
  if (!chave) return false;
  const existente = await ctx.banco
    .prepare("SELECT saiu_em FROM preferencias WHERE telefone = ?")
    .bind(chave)
    .first<{ saiu_em: string | null }>();
  if (existente?.saiu_em) return false;
  const resultado = await ctx.banco
    .prepare(
      `INSERT INTO preferencias (telefone, saiu_em)
       VALUES (?, ?)
       ON CONFLICT(telefone) DO UPDATE SET saiu_em = excluded.saiu_em
       WHERE preferencias.saiu_em IS NULL`,
    )
    .bind(chave, agora.toISOString())
    .run();
  return (resultado.meta?.changes ?? 0) === 1;
}

async function temSaida(ctx: Contexto, telefone: string): Promise<boolean> {
  const chave = telefoneCanonico(telefone);
  if (!chave) return false;
  const linha = await ctx.banco
    .prepare("SELECT saiu_em FROM preferencias WHERE telefone = ?")
    .bind(chave)
    .first<{ saiu_em: string | null }>();
  return Boolean(linha?.saiu_em);
}

async function bloqueadaAvaliacao(ctx: Contexto, telefone: string): Promise<boolean> {
  const chave = telefoneCanonico(telefone);
  if (!chave) return false;
  const linha = await ctx.banco
    .prepare("SELECT saiu_em, problema_em FROM preferencias WHERE telefone = ?")
    .bind(chave)
    .first<{ saiu_em: string | null; problema_em: string | null }>();
  return Boolean(linha?.saiu_em || linha?.problema_em);
}

async function houveMarketing48h(
  ctx: Contexto,
  telefone: string,
  agora: Date,
): Promise<boolean> {
  const alvo = telefoneCanonico(telefone);
  if (!alvo) return false;
  const desde = new Date(agora.getTime() - QUARENTA_E_OITO_HORAS_MS).toISOString();
  const resultado = await ctx.banco
    .prepare(
      `SELECT telefone
       FROM avisos
       WHERE custo > 0
         AND (
           (enviado_em IS NOT NULL AND enviado_em >= ?)
           OR (situacao IN ('enviando', 'incerto') AND mudou_em >= ?)
         )`,
    )
    .bind(desde, desde)
    .all<{ telefone: string | null }>();
  return (resultado.results ?? []).some((linha) => {
    const canon = telefoneCanonico(linha.telefone);
    return canon !== null && canon === alvo;
  });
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
  } catch {
    console.error("etapa=aviso_incerto status=erro");
  }
}

async function tetoAntecipado(
  ctx: Contexto,
  custo: number,
  agora: Date,
): Promise<boolean> {
  const totalMes = await gastoMarketingMes(ctx, agora);
  return totalMes + custo > ctx.config.tetoMarketingMes;
}

async function travarEEnviarMarketing(
  ctx: Contexto,
  aviso: Aviso,
  pendente: PendenteMarketing,
  agora: Date,
  custo: number,
): Promise<boolean> {
  const agoraIso = agora.toISOString();
  const trava = await ctx.banco
    .prepare(
      `UPDATE avisos
       SET situacao = 'enviando', custo = ?, telefone = ?, mudou_em = ?
       WHERE rowid = ? AND situacao = 'novo'`,
    )
    .bind(custo, aviso.telefone ?? null, agoraIso, pendente.id)
    .run();
  if ((trava.meta?.changes ?? 0) !== 1) return false;

  const totalMes = await gastoMarketingMes(ctx, agora);
  if (totalMes > ctx.config.tetoMarketingMes) {
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'descartado', custo = 0, mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando'`,
      )
      .bind(agoraIso, pendente.id)
      .run();
    await avisarTeto(ctx, agora);
    return true;
  }

  const resultado = await enviarModeloMeta(ctx, aviso);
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
      .bind(resultado.wamid, telefone, agoraIso, agoraIso, pendente.id)
      .run();
    return true;
  }

  if (resultado.tipo === "tentar") {
    const tentativas = Number(pendente.tentativas ?? 0) + 1;
    const alvo = tentativas >= 3 ? "descartado" : "novo";
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = ?, tentativas = ?, motivo = ?, custo = 0, mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando'`,
      )
      .bind(alvo, tentativas, resultado.motivo, agoraIso, pendente.id)
      .run();
    return true;
  }

  if (resultado.tipo === "recusa") {
    await ctx.banco
      .prepare(
        `UPDATE avisos
         SET situacao = 'falhou', motivo = ?, custo = 0, mudou_em = ?
         WHERE rowid = ? AND situacao = 'enviando'`,
      )
      .bind(resultado.motivo, agoraIso, pendente.id)
      .run();
    return true;
  }

  const troca = await ctx.banco
    .prepare(
      `UPDATE avisos
       SET situacao = 'incerto', mudou_em = ?
       WHERE rowid = ? AND situacao = 'enviando'`,
    )
    .bind(agoraIso, pendente.id)
    .run();
  if ((troca.meta?.changes ?? 0) === 1) {
    await notificarIncerteza(ctx, { tipo: aviso.tipo, pedido: aviso.pedido });
  }
  return true;
}

export async function lerCarrinhosDoCiclo(
  ctx: Contexto,
  inicio: Date,
  agora: Date,
): Promise<void> {
  if (!avisoHabilitado(ctx.config, "carrinho")) return;
  const ultimoTexto = await lerEstado(ctx.banco, "ultimo_carrinho");
  const ultimo = lerData(ultimoTexto);
  if (ultimo && agora.getTime() - ultimo.getTime() < INTERVALO_CARRINHO_MS) return;

  const corte = agora.getTime() - DIA_MS;
  const checkouts: Checkout[] = [];
  for (let pagina = 1; pagina <= 3; pagina++) {
    const lote = await listarCheckouts(ctx, pagina);
    checkouts.push(...lote);
    if (lote.length < 50) break;
    const paginaAntiga = lote.every((checkout) => {
      const criado = lerData(checkout.created_at);
      return criado !== null && criado.getTime() <= corte;
    });
    if (paginaAntiga) break;
  }

  const criadoEm = agora.toISOString();
  for (const checkout of checkouts) {
    if (!checkoutValidoParaLinha(checkout, inicio, agora)) continue;
    const id = String(checkout.id ?? "");
    await ctx.banco
      .prepare(
        `INSERT INTO avisos
           (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
         VALUES (?, 'carrinho', ?, ?, ?, ?, 'novo', 0, 0)
         ON CONFLICT(chave) DO NOTHING`,
      )
      .bind(`checkout:${id}`, id, id, criadoEm, criadoEm)
      .run();
  }
  await gravarEstado(ctx.banco, "ultimo_carrinho", criadoEm);
}

export async function lerAvaliacoesDoCiclo(
  ctx: Contexto,
  inicio: Date,
  agora: Date,
  restantes: () => number = () => Number.POSITIVE_INFINITY,
): Promise<void> {
  if (!avisoHabilitado(ctx.config, "avaliacao")) return;
  if (horaBrasilia(agora) < 10) return;
  const hoje = dataBrasilia(agora);
  const ultima = await lerEstado(ctx.banco, "ultima_avaliacao");
  if (ultima === hoje) return;

  const desde = new Date(agora.getTime() - 10 * DIA_MS);
  const pedidos = await listarPedidosAvaliacao(ctx, desde);
  const criadoEm = agora.toISOString();
  const candidatosDetalhe: { id: string; pedido: Pedido }[] = [];

  const gravar = async (id: string, numero: string): Promise<void> => {
    await ctx.banco
      .prepare(
        `INSERT INTO avisos
           (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
         VALUES (?, 'avaliacao', ?, ?, ?, ?, 'novo', 0, 0)
         ON CONFLICT(chave) DO NOTHING`,
      )
      .bind(`pedido:${id}:avaliacao`, numero, id, criadoEm, criadoEm)
      .run();
  };

  for (const pedido of pedidos) {
    const id = String(pedido.id ?? "").trim();
    if (!id) continue;
    if (!pedidoElegivelBase(pedido)) continue;
    const entrega = resultadoEntregaPedido(pedido);
    if (entrega.entregueEm) {
      if (!pedidoElegivelGeracao(pedido, inicio, agora)) continue;
      const numero = String(pedido.number ?? pedido.id ?? "");
      await gravar(id, numero);
      continue;
    }
    candidatosDetalhe.push({ id, pedido });
  }

  candidatosDetalhe.sort((a, b) => {
    const dataA = lerData(a.pedido.updated_at)?.getTime() ?? 0;
    const dataB = lerData(b.pedido.updated_at)?.getTime() ?? 0;
    return dataA - dataB;
  });

  let detalhesLidos = 0;
  for (const candidato of candidatosDetalhe) {
    if (detalhesLidos >= MAX_DETALHES_AVALIACAO) break;
    if (restantes() < MIN_CHAMADAS_AVALIACAO) break;
    const chave = `pedido:${candidato.id}:avaliacao`;
    const existente = await ctx.banco
      .prepare("SELECT 1 AS x FROM avisos WHERE chave = ?")
      .bind(chave)
      .first();
    if (existente) continue;

    detalhesLidos++;
    let detalhe: Pedido | null;
    try {
      detalhe = await lerPedido(ctx, candidato.id);
    } catch (erro) {
      const status = erro instanceof ErroServico ? erro.status : "erro";
      console.error(`etapa=avaliacoes status=${String(status)}`);
      continue;
    }
    if (!detalhe) continue;
    if (!pedidoElegivelGeracao(detalhe, inicio, agora)) continue;
    const numero = String(detalhe.number ?? detalhe.id ?? candidato.id);
    await gravar(candidato.id, numero);
  }

  await gravarEstado(ctx.banco, "ultima_avaliacao", hoje);
}

export async function medirRecuperados(
  ctx: Contexto,
  pedidos: Pedido[],
  agora: Date,
): Promise<void> {
  void agora;
  for (const pedido of pedidos) {
    if (!origemValida(pedido.origin, pedido.channel)) continue;
    if (String(pedido.payment_status ?? "").trim().toLowerCase() !== "paid") continue;
    const criado = lerData(pedido.created_at);
    if (!criado) continue;
    const telefonePedido = telefoneCanonico(pedido.contact_phone);
    if (!telefonePedido) continue;
    const idPedido = String(pedido.id ?? "").trim();
    if (!idPedido) continue;

    const jaMedido = await ctx.banco
      .prepare("SELECT 1 AS x FROM avisos WHERE recuperado = ? LIMIT 1")
      .bind(idPedido)
      .first();
    if (jaMedido) continue;

    const desde = new Date(criado.getTime() - TRES_DIAS_MS).toISOString();
    const candidatos = await ctx.banco
      .prepare(
        `SELECT rowid AS id, telefone
         FROM avisos
         WHERE tipo = 'carrinho'
           AND situacao IN ('enviado', 'entregue', 'lido')
           AND enviado_em IS NOT NULL
           AND enviado_em >= ? AND enviado_em <= ?
           AND recuperado IS NULL
         ORDER BY enviado_em DESC`,
      )
      .bind(desde, criado.toISOString())
      .all<{ id: number; telefone: string | null }>();
    const escolhido = (candidatos.results ?? []).find((linha) => {
      const canon = telefoneCanonico(linha.telefone);
      return canon !== null && canon === telefonePedido;
    });
    if (!escolhido) continue;
    await ctx.banco
      .prepare(
        "UPDATE avisos SET recuperado = ? WHERE rowid = ? AND recuperado IS NULL",
      )
      .bind(idPedido, escolhido.id)
      .run();
  }
}

async function entregarCarrinho(
  ctx: Contexto,
  pendente: PendenteMarketing,
  agora: Date,
  restantes: () => number,
): Promise<ResultadoPendente> {
  if (!avisoHabilitado(ctx.config, "carrinho")) return "ignorado";
  const hora = horaBrasilia(agora);
  const dentroHorario = hora >= 8 && hora < 21;

  if (!dentroHorario) return "ignorado";

  if (restantes() < 4) return "sem_orcamento";
  const checkout = await lerCheckout(ctx, pendente.origem_id);
  if (!checkout) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const criado = lerData(checkout.created_at);
  if (!criado || agora.getTime() - criado.getTime() >= DIA_MS) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (!origemValida(checkout.storefront) || !vazio(checkout.completed_at)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const telefone = normalizarTelefone(checkout.contact_phone);
  if (!telefone) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const caminhoCheckout = caminhoDaUrl(checkout.abandoned_checkout_url);
  if (!caminhoCheckout) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const email = String(checkout.contact_email ?? "").trim().toLowerCase();
  if (!email) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (!telefonePermitido(ctx.config, checkout.contact_phone)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const produtos = formatarProdutos(checkout.products);
  if (!produtos) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const pecas = contarPecas(checkout.products);
  if (pecas === null) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (await tetoAntecipado(ctx, ctx.config.tarifaMarketing, agora)) {
    await descartar(ctx, pendente.id, agora);
    await avisarTeto(ctx, agora);
    return "processado";
  }

  const clientes: Cliente[] = await listarClientesPorEmail(ctx, email);
  const cliente = clientes.find(
    (item) => String(item.email ?? "").trim().toLowerCase() === email,
  );
  if (!cliente || cliente.accepts_marketing !== true) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }

  const pedidos = await listarPedidosDoCliente(ctx, criado, email);
  const bloqueado = pedidos.some((pedido) => {
    const status = String(pedido.status ?? "").trim().toLowerCase();
    if (status === "cancelled") return false;
    const mesmoEmail =
      String(pedido.contact_email ?? "").trim().toLowerCase() === email;
    const mesmoTelefone = telefonesEquivalentes(
      pedido.contact_phone,
      checkout.contact_phone,
    );
    if (!mesmoEmail && !mesmoTelefone) return false;
    const pedidoCriado = lerData(pedido.created_at);
    if (!pedidoCriado) return false;
    return pedidoCriado.getTime() >= criado.getTime();
  });
  if (bloqueado) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }

  if (await temSaida(ctx, telefone)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (await houveMarketing48h(ctx, telefone, agora)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }

  const aviso: Aviso = {
    chave: pendente.chave,
    tipo: "carrinho",
    pedido: pendente.pedido,
    telefone,
    texto: "",
    origemId: pendente.origem_id,
    nome: primeiroNome(checkout.contact_name),
    produtos,
    linkCheckout: caminhoCheckout,
    pecas,
  };
  const processou = await travarEEnviarMarketing(
    ctx,
    aviso,
    pendente,
    agora,
    ctx.config.tarifaMarketing,
  );
  return processou ? "processado" : "ignorado";
}

async function entregarAvaliacao(
  ctx: Contexto,
  pendente: PendenteMarketing,
  agora: Date,
  restantes: () => number,
): Promise<ResultadoPendente> {
  if (!avisoHabilitado(ctx.config, "avaliacao")) return "ignorado";
  const hora = horaBrasilia(agora);
  if (hora < 10 || hora >= 19) return "ignorado";
  const marketing = categoriaMarketing(ctx.config);
  const minimo = marketing ? 3 : 2;
  if (restantes() < minimo) return "sem_orcamento";

  const pedido = await lerPedido(ctx, pendente.origem_id);
  if (!pedido) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (!pedidoValidoAvaliacao(pedido)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const entrega = resultadoEntregaPedido(pedido);
  if (!entrega.ok || !entrega.entregueEm) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  const idade = agora.getTime() - entrega.entregueEm.getTime();
  if (idade > OITO_DIAS_MS) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (idade < CINCO_DIAS_MS) return "ignorado";

  const telefone = normalizarTelefone(pedido.contact_phone);
  if (!telefone) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (!telefonePermitido(ctx.config, pedido.contact_phone)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }
  if (await bloqueadaAvaliacao(ctx, telefone)) {
    await descartar(ctx, pendente.id, agora);
    return "processado";
  }

  if (marketing) {
    if (await tetoAntecipado(ctx, ctx.config.tarifaMarketing, agora)) {
      await descartar(ctx, pendente.id, agora);
      await avisarTeto(ctx, agora);
      return "processado";
    }
    const email = String(pedido.contact_email ?? "").trim().toLowerCase();
    if (!email) {
      await descartar(ctx, pendente.id, agora);
      return "processado";
    }
    const clientes = await listarClientesPorEmail(ctx, email);
    const cliente = clientes.find(
      (item) => String(item.email ?? "").trim().toLowerCase() === email,
    );
    if (!cliente || cliente.accepts_marketing !== true) {
      await descartar(ctx, pendente.id, agora);
      return "processado";
    }
    if (await houveMarketing48h(ctx, telefone, agora)) {
      await descartar(ctx, pendente.id, agora);
      return "processado";
    }
  }

  const aviso: Aviso = {
    chave: pendente.chave,
    tipo: "avaliacao",
    pedido: pendente.pedido,
    telefone,
    texto: "",
    origemId: pendente.origem_id,
    nome: primeiroNome(pedido.contact_name),
  };
  const custo = marketing ? ctx.config.tarifaMarketing : 0;
  const processou = await travarEEnviarMarketing(
    ctx,
    aviso,
    pendente,
    agora,
    custo,
  );
  return processou ? "processado" : "ignorado";
}

export async function entregarPendenteMarketing(
  ctx: Contexto,
  pendente: PendenteMarketing,
  agora: Date,
  restantes: () => number,
): Promise<ResultadoPendente> {
  if (pendente.situacao !== "novo") return "ignorado";
  if (pendente.tipo === "carrinho") {
    return entregarCarrinho(ctx, pendente, agora, restantes);
  }
  if (pendente.tipo === "avaliacao") {
    return entregarAvaliacao(ctx, pendente, agora, restantes);
  }
  return "ignorado";
}
