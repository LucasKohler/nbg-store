import type { Aviso, Contexto, Pedido } from "./tipos.ts";
import { ehSilencioso, formatarDataHoraBrasilia, formatarHoraBrasilia, lerData } from "./horario.ts";
import { primeiroNome } from "./telefone.ts";
import { enviarMensagem } from "./telegram.ts";

const ROTULOS: Record<string, string> = {
  rastreio: "Rastreio",
  motoboy: "Entregador",
  retirada: "Retirada",
  pix: "Pix",
  alerta48h: "Alerta 7 dias",
  carrinho: "Carrinho",
  avaliacao: "Avaliação",
};

function rotuloTipo(tipo: string): string {
  return ROTULOS[tipo] ?? tipo;
}

function resumoProdutos(pedido: Pedido): string {
  const nomes = (Array.isArray(pedido.products) ? pedido.products : [])
    .map((produto) => String(produto?.name ?? "").trim())
    .filter((nome) => nome.length > 0);
  if (nomes.length === 0) return "";
  if (nomes.length <= 2) return nomes.join(", ");
  return `${nomes[0]}, ${nomes[1]} +${nomes.length - 2}`;
}

export function montarTextoCartao(
  aviso: Aviso,
  pedido: Pedido,
  motivo?: string | null,
): string {
  const linhas = [`${rotuloTipo(aviso.tipo)} · pedido #${aviso.pedido}`];
  const nome = primeiroNome(pedido.contact_name);
  const produtos = resumoProdutos(pedido);
  linhas.push(produtos ? `${nome} · ${produtos}` : nome);

  if (aviso.tipo === "alerta48h") {
    const pago = lerData(pedido.paid_at);
    if (pago) linhas.push(`Pago em ${formatarDataHoraBrasilia(pago)}`);
  } else if (aviso.tipo === "pix") {
    const criado = lerData(pedido.created_at);
    if (criado) linhas.push(`Pedido em ${formatarDataHoraBrasilia(criado)}`);
  }

  if (!aviso.telefone && aviso.tipo !== "alerta48h") {
    linhas.push("sem telefone, use o e-mail");
  }
  if (motivo) {
    linhas.push(`A Meta recusou: ${motivo}`);
  }
  return linhas.join("\n");
}

export function montarTeclado(aviso: Aviso, rowid: string | number): unknown {
  const botoes: Record<string, string>[] = [];
  if (aviso.tipo !== "alerta48h" && aviso.telefone) {
    const texto = aviso.texto.toWellFormed();
    botoes.push({
      text: "Enviar no WhatsApp",
      url: `https://wa.me/${aviso.telefone}?text=${encodeURIComponent(texto)}`,
    });
  }
  botoes.push({
    text: aviso.tipo === "alerta48h" ? "Resolvido" : "Enviei",
    callback_data: `enviei:${rowid}`,
  });
  return { inline_keyboard: [botoes] };
}

export async function enviarCartao(
  ctx: Contexto,
  aviso: Aviso,
  pedido: Pedido,
  rowid: string | number,
  agora: Date,
  motivo?: string | null,
): Promise<number> {
  const resultado = await enviarMensagem(ctx, montarTextoCartao(aviso, pedido, motivo), {
    disableNotification: ehSilencioso(agora),
    replyMarkup: montarTeclado(aviso, rowid),
  });
  return Number(resultado?.message_id);
}

export function montarTextoEnviado(
  textoOriginal: string,
  autor: string,
  data: Date,
): string {
  const original = textoOriginal
    .replace(/\n\nEnviado por [\s\S]*? às \d{2}:\d{2}\s*$/, "")
    .trimEnd();
  return `${original}\n\nEnviado por ${autor} às ${formatarHoraBrasilia(data)}`;
}
