import type { Config } from "./tipos.ts";

export function configDeAmbiente(env: Record<string, unknown>): Config {
  const ler = (nome: string) => String(env[nome] ?? "").trim();
  return {
    accessTime: ler("ACCESS_TIME").replace(/^https?:\/\//, "").replace(/\/+$/, ""),
    accessAud: ler("ACCESS_AUD"),
    accessAudMcp: ler("ACCESS_AUD_MCP"),
    nuvemshopToken: ler("NUVEMSHOP_TOKEN"),
    nuvemshopLojaId: ler("NUVEMSHOP_LOJA_ID"),
    inicio: ler("INICIO"),
    youtubeChave: ler("YOUTUBE_CHAVE"),
    youtubeCanal: ler("YOUTUBE_CANAL"),
    instagramToken: ler("INSTAGRAM_TOKEN"),
    metaAnunciosToken: ler("META_ANUNCIOS_TOKEN"),
    metaAnunciosConta: ler("META_ANUNCIOS_CONTA"),
    analyticsConta: ler("ANALYTICS_CONTA"),
    analyticsPropriedade: ler("ANALYTICS_PROPRIEDADE"),
    cifraChave: ler("CIFRA_CHAVE"),
    telegramBotToken: ler("TELEGRAM_BOT_TOKEN"),
    telegramChatId: ler("TELEGRAM_CHAT_ID"),
  };
}
