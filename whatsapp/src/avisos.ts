import type { Aviso, Config, Envio, Pedido } from "./tipos.ts";
import { lerData } from "./horario.ts";
import { normalizarTelefone, primeiroNome } from "./telefone.ts";
import { formatarValor, mensagemAlerta, mensagemMotoboy, mensagemPix, mensagemRastreio, mensagemRetirada } from "./textos.ts";

const STATUS_DESPACHADOS = new Set(["DISPATCHED", "READY_FOR_PICKUP", "DELIVERED"]);
const QUARENTA_E_OITO_HORAS_MS = 48 * 60 * 60 * 1000;
const ORIGENS_ACEITAS = new Set(["store", "mobile"]);

/**
 * Origem aceita em pedidos e checkouts: "store" ou "mobile".
 * Em pedidos, informe o canal para exigir "not-provided".
 */
export function origemValida(origem: unknown, ...canal: [] | [unknown]): boolean {
  if (typeof origem !== "string" || !ORIGENS_ACEITAS.has(origem)) return false;
  if (canal.length === 0) return true;
  return canal[0] === "not-provided";
}

export function enviosDoPedido(pedido: Pedido): Envio[] {
  const principais = Array.isArray(pedido.fulfillment_orders)
    ? pedido.fulfillment_orders
    : [];
  if (principais.length > 0) return principais;
  const alternativos = Array.isArray(pedido.fulfillments) ? pedido.fulfillments : [];
  return alternativos;
}

function statusNormalizado(envio: Envio): string {
  return String(envio.status ?? "").trim().toUpperCase();
}

export function envioDespachado(envio: Envio): boolean {
  return STATUS_DESPACHADOS.has(statusNormalizado(envio));
}

export function ehFreteMotoboy(envio: Envio, config: Config): boolean {
  const fretes = config.fretesMotoboy
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  if (fretes.length === 0) return false;
  const candidatos = [envio.shipping?.option?.name, envio.shipping?.carrier?.name]
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLowerCase());
  return candidatos.some((nome) => fretes.includes(nome));
}

export function dataDoEnvio(envio: Envio): Date | null {
  const status = statusNormalizado(envio);
  const historico = Array.isArray(envio.status_history) ? envio.status_history : [];
  let maisRecente: Date | null = null;
  for (const evento of historico) {
    if (String(evento?.to_status ?? "").trim().toUpperCase() !== status) continue;
    const data = lerData(evento?.happened_at);
    if (data && (!maisRecente || data.getTime() > maisRecente.getTime())) {
      maisRecente = data;
    }
  }
  if (maisRecente) return maisRecente;
  return lerData(envio.updated_at) ?? lerData(envio.fulfilled_at);
}

function metodoPix(pedido: Pedido): string {
  return String(pedido.payment_details?.method ?? "").trim().toLowerCase();
}

function temPixPendente(pedido: Pedido): boolean {
  if (metodoPix(pedido) !== "pix") return false;
  if (String(pedido.payment_status ?? "").trim().toLowerCase() !== "pending") return false;
  if (String(pedido.status ?? "").trim().toLowerCase() !== "open") return false;
  const cancelado = pedido.cancelled_at;
  return cancelado === null || cancelado === undefined || String(cancelado).trim() === "";
}

function pixAviso(
  pedido: Pedido,
  config: Config,
  agora: Date,
  nome: string,
  numero: string,
  telefone: string | null,
  origemId: string,
): Aviso | null {
  if (!temPixPendente(pedido)) return null;
  const criado = lerData(pedido.created_at);
  if (!criado) return null;
  const validade = config.pixValidadeMin;
  if (validade < 30) return null;
  const minutosLembrete = validade > 60 ? 30 : validade - 15;
  const lembreteEm = criado.getTime() + minutosLembrete * 60_000;
  const expiraEm = criado.getTime() + validade * 60_000;
  if (agora.getTime() < lembreteEm || agora.getTime() >= expiraEm) return null;
  return {
    chave: `pedido:${origemId}:pix`,
    tipo: "pix",
    pedido: numero,
    telefone,
    texto: mensagemPix(nome, numero, formatarValor(pedido.total)),
    origemId,
    nome,
    valor: formatarValor(pedido.total),
  };
}

function alerta48hAviso(
  pedido: Pedido,
  agora: Date,
  nome: string,
  numero: string,
  telefone: string | null,
  origemId: string,
): Aviso | null {
  if (String(pedido.payment_status ?? "").trim().toLowerCase() !== "paid") return null;
  if (String(pedido.status ?? "").trim().toLowerCase() !== "open") return null;
  const pago = lerData(pedido.paid_at);
  if (!pago) return null;
  if (agora.getTime() - pago.getTime() <= QUARENTA_E_OITO_HORAS_MS) return null;

  const envios = enviosDoPedido(pedido);
  let semDespacho = envios.length === 0;
  if (envios.length > 0) {
    semDespacho = envios.some((envio) => {
      const tipo = String(envio.shipping?.type ?? "").trim().toLowerCase();
      return tipo === "ship" && !envioDespachado(envio);
    });
  }
  if (!semDespacho) return null;

  return {
    chave: `pedido:${origemId}:alerta48h`,
    tipo: "alerta48h",
    pedido: numero,
    telefone,
    texto: mensagemAlerta(numero),
    origemId,
    nome,
  };
}

/** Pura: decide os avisos a partir do pedido lido da API. */
export function avisosDoPedido(pedido: Pedido, config: Config, agora: Date): Aviso[] {
  if (!origemValida(pedido.origin, pedido.channel)) return [];

  const origemId = String(pedido.id ?? "");
  const numero = String(pedido.number ?? pedido.id ?? "");
  const nome = primeiroNome(pedido.contact_name);
  const telefone = normalizarTelefone(pedido.contact_phone);
  const avisos: Aviso[] = [];

  for (const envio of enviosDoPedido(pedido)) {
    const idEnvio = String(envio.id ?? "");
    const status = statusNormalizado(envio);
    const motoboy = ehFreteMotoboy(envio, config);

    if (status === "DISPATCHED" && motoboy) {
      avisos.push({
        chave: `fo:${idEnvio}:motoboy`,
        tipo: "motoboy",
        pedido: numero,
        telefone,
        texto: mensagemMotoboy(nome, numero),
        origemId,
        nome,
      });
    }

    const codigo = String(envio.tracking_info?.code ?? "").trim();
    if (status === "DISPATCHED" && !motoboy && codigo) {
      avisos.push({
        chave: `fo:${idEnvio}:rastreio:${codigo}`,
        tipo: "rastreio",
        pedido: numero,
        telefone,
        texto: mensagemRastreio(nome, numero, codigo, envio.tracking_info?.url),
        origemId,
        nome,
        codigo,
        link: envio.tracking_info?.url ?? null,
      });
    }

    const tipoFrete = String(envio.shipping?.type ?? "").trim().toLowerCase();
    if (tipoFrete === "pickup" && status === "READY_FOR_PICKUP") {
      avisos.push({
        chave: `fo:${idEnvio}:retirada`,
        tipo: "retirada",
        pedido: numero,
        telefone,
        texto: mensagemRetirada(nome, numero, config.instrucoesRetirada),
        origemId,
        nome,
        instrucoes: config.instrucoesRetirada,
      });
    }
  }

  const pix = pixAviso(pedido, config, agora, nome, numero, telefone, origemId);
  if (pix) avisos.push(pix);

  const alerta = alerta48hAviso(pedido, agora, nome, numero, telefone, origemId);
  if (alerta) avisos.push(alerta);

  const porChave = new Map<string, Aviso>();
  for (const aviso of avisos) {
    if (!porChave.has(aviso.chave)) porChave.set(aviso.chave, aviso);
  }
  return [...porChave.values()];
}
