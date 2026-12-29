import type { Config } from "./tipos.ts";

type Ambiente = Record<string, unknown>;

function texto(env: Ambiente, nome: string, padrao = ""): string {
  const valor = env[nome];
  if (valor === undefined || valor === null) return padrao;
  return String(valor).trim();
}

function numero(env: Ambiente, nome: string, padrao: number): number {
  const valor = Number(texto(env, nome, String(padrao)));
  return Number.isFinite(valor) ? valor : padrao;
}

function lista(env: Ambiente, nome: string): string[] {
  return texto(env, nome)
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const ORIGENS_LOJA_PADRAO = [
  "https://www.nbgstore.com.br",
  "https://nbgstore.com.br",
];

export function configDeAmbiente(env: Ambiente | undefined): Config {
  const origem = env ?? {};
  const origensLoja = lista(origem, "ORIGENS_LOJA");
  return {
    entrega: (texto(origem, "ENTREGA", "cartao") || "cartao").toLowerCase(),
    avisosAutomaticos: lista(origem, "AVISOS_AUTOMATICOS"),
    testeTelefones: lista(origem, "TESTE_TELEFONES"),
    nuvemshopToken: texto(origem, "NUVEMSHOP_TOKEN"),
    nuvemshopLojaId: texto(origem, "NUVEMSHOP_LOJA_ID"),
    metaToken: texto(origem, "META_TOKEN"),
    metaAppSecret: texto(origem, "META_APP_SECRET"),
    metaVerifyToken: texto(origem, "META_VERIFY_TOKEN"),
    metaPhoneNumberId: texto(origem, "META_PHONE_NUMBER_ID"),
    telegramBotToken: texto(origem, "TELEGRAM_BOT_TOKEN"),
    telegramSegredo: texto(origem, "TELEGRAM_SEGREDO"),
    telegramChatId: texto(origem, "TELEGRAM_CHAT_ID"),
    telegramAtendentes: lista(origem, "TELEGRAM_ATENDENTES"),
    urlPublica: texto(origem, "URL_PUBLICA"),
    pixValidadeMin: numero(origem, "PIX_VALIDADE_MIN", 1440),
    fretesMotoboy: lista(origem, "FRETES_MOTOBOY"),
    instrucoesRetirada: texto(origem, "INSTRUCOES_RETIRADA"),
    tetoMarketingMes: numero(origem, "TETO_MARKETING_MES", 30),
    tarifaMarketing: numero(origem, "TARIFA_MARKETING", 0.3217),
    categoriaAvaliacao: texto(origem, "CATEGORIA_AVALIACAO", "utilidade"),
    modeloSemCupom: texto(origem, "MODELO_SEM_CUPOM"),
    sacolaTelefones: lista(origem, "SACOLA_TELEFONES"),
    origensLoja: origensLoja.length > 0 ? origensLoja : ORIGENS_LOJA_PADRAO,
  };
}

export function temConfigEssencial(config: Config): boolean {
  return Boolean(
    config.nuvemshopToken &&
      config.nuvemshopLojaId &&
      config.telegramBotToken &&
      config.telegramChatId,
  );
}

export function podeRegistrarWebhook(config: Config): boolean {
  return Boolean(config.telegramBotToken && config.telegramSegredo && config.urlPublica);
}
