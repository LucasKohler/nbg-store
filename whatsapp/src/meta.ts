import type { Aviso, Config, Contexto } from "./tipos.ts";
import { normalizarTelefone, telefoneCanonico } from "./telefone.ts";

export type CaminhoEntrega = "meta" | "cartao";

interface BotaoModelo {
  index: string;
  sub_type: "url" | "quick_reply";
  parameters: Record<string, string>[];
}

interface Modelo {
  name: string;
  parametros: string[];
  botoes?: BotaoModelo[];
}

export function ehEnvioMarketing(aviso: Aviso, config: Config): boolean {
  if (aviso.tipo === "carrinho") return true;
  if (aviso.tipo === "sacola") return true;
  if (aviso.tipo === "avaliacao") {
    return String(config.categoriaAvaliacao ?? "").trim().toLowerCase() === "marketing";
  }
  return false;
}

export function limparParametro(texto: string): string {
  const limpo = String(texto ?? "")
    .toWellFormed()
    .replace(/\s+/g, " ")
    .trim();
  return limpo || "-";
}

export function montarModelo(aviso: Aviso, config: Config): Modelo | null {
  const nome = aviso.nome ?? "Cliente";
  switch (aviso.tipo) {
    case "rastreio": {
      const link = String(aviso.link ?? "").trim() || "https://rastreamento.correios.com.br";
      return {
        name: "pedido_despachado_rastreio",
        parametros: [nome, aviso.pedido, aviso.codigo ?? "", link],
      };
    }
    case "motoboy":
      return {
        name: "pedido_saiu_entregador",
        parametros: [nome, aviso.pedido],
      };
    case "retirada": {
      const instrucoes = String(config.instrucoesRetirada ?? "").trim();
      if (!instrucoes) return null;
      return {
        name: "pedido_pronto_retirada",
        parametros: [nome, aviso.pedido, instrucoes],
      };
    }
    case "pix":
      return {
        name: "pix_pendente",
        parametros: [nome, aviso.pedido, aviso.valor ?? ""],
      };
    case "avaliacao":
      return {
        name: "avaliacao_pedido",
        parametros: [nome, aviso.pedido],
      };
    case "carrinho": {
      const pecas = aviso.pecas;
      if (typeof pecas !== "number" || !Number.isInteger(pecas) || pecas <= 0) {
        return null;
      }
      return {
        name:
          pecas === 1
            ? "carrinho_abandonado_1_peca"
            : "carrinho_abandonado_combo",
        parametros: [nome, aviso.produtos ?? ""],
        botoes: [
          {
            index: "0",
            sub_type: "url",
            parameters: [{ type: "text", text: aviso.linkCheckout ?? "" }],
          },
          {
            index: "1",
            sub_type: "quick_reply",
            parameters: [{ type: "payload", payload: "SAIR" }],
          },
        ],
      };
    }
    case "sacola": {
      const pecas = aviso.pecas;
      if (typeof pecas !== "number" || !Number.isInteger(pecas) || pecas <= 0) {
        return null;
      }
      let nomeModelo: string;
      if (pecas === 1 && aviso.origemSacola === "cadastro") {
        nomeModelo = String(config.modeloSemCupom ?? "").trim();
        if (!nomeModelo) return null;
      } else {
        nomeModelo =
          pecas === 1
            ? "carrinho_abandonado_1_peca"
            : "carrinho_abandonado_combo";
      }
      return {
        name: nomeModelo,
        parametros: [nome, aviso.produtos ?? ""],
        botoes: [
          {
            index: "0",
            sub_type: "url",
            parameters: [
              { type: "text", text: aviso.linkCheckout ?? "comprar/" },
            ],
          },
          {
            index: "1",
            sub_type: "quick_reply",
            parameters: [{ type: "payload", payload: "SAIR" }],
          },
        ],
      };
    }
    default:
      return null;
  }
}

/** Pura: decide se o aviso sai pela Meta ou vira cartão. */
export function caminho(aviso: Aviso, config: Config): CaminhoEntrega {
  if (aviso.tipo === "alerta48h") return "cartao";
  if (config.entrega === "cartao") return "cartao";
  if (!aviso.telefone) return "cartao";
  if (!config.metaToken || !config.metaPhoneNumberId) return "cartao";
  if (!montarModelo(aviso, config)) return "cartao";
  if (config.entrega === "teste") {
    const alvo = telefoneCanonico(aviso.telefone);
    if (!alvo) return "cartao";
    const testes = config.testeTelefones
      .map((telefone) => telefoneCanonico(telefone))
      .filter((telefone): telefone is string => Boolean(telefone));
    return testes.includes(alvo) ? "meta" : "cartao";
  }
  if (config.entrega === "meta") {
    const automaticos = config.avisosAutomaticos.map((tipo) =>
      tipo.trim().toLowerCase(),
    );
    return automaticos.includes(aviso.tipo.toLowerCase()) ? "meta" : "cartao";
  }
  return "cartao";
}

export function motivoErroMeta(
  dados: unknown,
  fallback: string,
  proibidos: string[] = [],
): string {
  let erro: any = dados;
  if (erro && typeof erro === "object") {
    if (Array.isArray(erro.errors) && erro.errors.length > 0) {
      erro = erro.errors[0];
    } else if (erro.error && typeof erro.error === "object") {
      erro = erro.error;
    }
  }
  let codigo = "";
  let titulo = "";
  if (erro && typeof erro === "object") {
    const valorCodigo = erro.code ?? erro.error_subcode;
    if (valorCodigo !== undefined && valorCodigo !== null && valorCodigo !== "") {
      codigo = String(valorCodigo);
    }
    const valorTitulo =
      erro.title ??
      erro.error_user_title ??
      erro.message ??
      erro.error_data?.details ??
      erro.error_user_msg;
    if (valorTitulo !== undefined && valorTitulo !== null && valorTitulo !== "") {
      titulo = String(valorTitulo);
    }
  }
  let texto =
    codigo && titulo
      ? `${codigo} ${titulo}`
      : codigo
        ? codigo
        : titulo || fallback;
  texto = texto.toWellFormed().replace(/\s+/g, " ").trim();
  for (const proibido of proibidos) {
    if (!proibido) continue;
    const limpo = String(proibido).trim();
    if (!limpo) continue;
    texto = texto.split(limpo).join("");
    const digitos = limpo.replace(/\D/g, "");
    if (digitos.length >= 8) texto = texto.split(digitos).join("");
  }
  texto = texto.replace(/\d{10,}/g, "").replace(/\s+/g, " ").trim();
  return texto || fallback;
}

export type RespostaGraph =
  | { tipo: "resposta"; status: number; dados: any }
  | { tipo: "sem_resposta"; motivo: "timeout" | "rede" };

export async function chamarGraph(
  ctx: Contexto,
  url: string,
  init: RequestInit,
): Promise<RespostaGraph> {
  try {
    const resposta = await ctx.buscar(url, {
      ...init,
      signal: AbortSignal.timeout(15000),
    });
    let dados: any = null;
    try {
      dados = await resposta.json();
    } catch {
      dados = null;
    }
    return { tipo: "resposta", status: resposta.status, dados };
  } catch (erro) {
    const motivo =
      erro instanceof Error &&
      (erro.name === "TimeoutError" || erro.name === "AbortError")
        ? "timeout"
        : "rede";
    return { tipo: "sem_resposta", motivo };
  }
}

export type ResultadoEnvioMeta =
  | { tipo: "enviado"; wamid: string; waId: string | null }
  | { tipo: "recusa"; motivo: string }
  | { tipo: "tentar"; motivo: string }
  | { tipo: "incerto"; motivo: string };

export async function enviarModeloMeta(
  ctx: Contexto,
  aviso: Aviso,
): Promise<ResultadoEnvioMeta> {
  const config = ctx.config;
  const modelo = montarModelo(aviso, config);
  if (!modelo) return { tipo: "recusa", motivo: "modelo indisponível" };
  const to =
    normalizarTelefone(aviso.telefone) ??
    String(aviso.telefone ?? "").replace(/\D/g, "");
  const componentes: unknown[] = [
    {
      type: "body",
      parameters: modelo.parametros.map((texto) => ({
        type: "text",
        text: limparParametro(texto),
      })),
    },
  ];
  for (const botao of modelo.botoes ?? []) {
    componentes.push({
      type: "button",
      sub_type: botao.sub_type,
      index: botao.index,
      parameters: botao.parameters,
    });
  }
  const corpo = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: modelo.name,
      language: { code: "pt_BR" },
      components: componentes,
    },
    biz_opaque_callback_data: aviso.chave,
  };
  const rota = ehEnvioMarketing(aviso, config) ? "marketing_messages" : "messages";
  const url = `https://graph.facebook.com/v27.0/${encodeURIComponent(config.metaPhoneNumberId)}/${rota}`;
  const resposta = await chamarGraph(ctx, url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.metaToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(corpo),
  });
  if (resposta.tipo === "sem_resposta") {
    return { tipo: "incerto", motivo: resposta.motivo };
  }
  if (resposta.status >= 200 && resposta.status < 300) {
    const id = resposta.dados?.messages?.[0]?.id;
    if (typeof id !== "string" || !id.trim()) {
      return { tipo: "incerto", motivo: "resposta sem id" };
    }
    const waBruto = resposta.dados?.contacts?.[0]?.wa_id;
    const waId =
      waBruto !== undefined && waBruto !== null && String(waBruto).trim()
        ? String(waBruto).trim()
        : null;
    return { tipo: "enviado", wamid: id.trim(), waId };
  }
  const proibidos = [config.metaToken, to, aviso.telefone ?? ""];
  const motivo = motivoErroMeta(
    resposta.dados,
    `HTTP ${resposta.status}`,
    proibidos,
  );
  if (resposta.status === 429 || resposta.status >= 500) {
    return { tipo: "tentar", motivo };
  }
  return { tipo: "recusa", motivo };
}
