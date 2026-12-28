import type { Contexto, Rota } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import type { Pedido } from "../somas.ts";
import { DIA, diaDe, inicioDoDia, MINUTO, somarDias } from "../datas.ts";
import { chamar, json, lerJson, periodo } from "../http.ts";
import { ler, vendido } from "../somas.ts";
import { periodoAnterior } from "./resumo.ts";

const ENTRADA = "https://oauth2.googleapis.com/token";
const LINHAS = 15;
// O Google aceita até cinco relatórios por lote
const LOTE = 5;
// E até dez relatórios ao mesmo tempo na propriedade; acima disso responde 429
const LOTES_JUNTOS = 2;
// O ano inteiro leva perto de dez segundos
const ESPERA = 30_000;
const PAUSA = 2_000;
// O pedido nasce antes de a página de compra feita abrir; a folga depois cobre relógios diferentes
const ANTES = 60 * MINUTO;
const DEPOIS = 5 * MINUTO;
// O tema não envia o evento "viu a peça": a conta vai direto da visita para a sacola
const ETAPAS = { sacola: "add_to_cart", pagamento: "begin_checkout", compra: "purchase" };
const base64Url = (dados: string | ArrayBuffer) => {
  const bytes = typeof dados === "string" ? new TextEncoder().encode(dados) : new Uint8Array(dados);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

/** Troca a chave da conta de serviço por um acesso de uma hora, só de leitura. */
export async function entrar(ctx: Contexto, servico: string, escopo: string): Promise<string> {
  const agora = Math.floor(ctx.agora().getTime() / 1000);
  let pedido: string;
  try {
    const conta = JSON.parse(ctx.config.analyticsConta);
    const der = Uint8Array.from(atob(conta.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
    const chave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const partes = [
      { alg: "RS256", typ: "JWT" },
      { iss: conta.client_email, scope: `https://www.googleapis.com/auth/${escopo}`, aud: ENTRADA, iat: agora, exp: agora + 3600 },
    ].map((p) => base64Url(JSON.stringify(p))).join(".");
    pedido = `${partes}.${base64Url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(partes)))}`;
  } catch {
    // A mensagem original poderia trazer um pedaço da chave
    throw new ErroServico(servico, "chave");
  }
  const resposta = await chamar(ctx, servico, ENTRADA, {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: pedido }),
  });
  if (!resposta.ok) throw new ErroServico(servico, `entrada ${resposta.status}`);
  const { access_token } = await lerJson(servico, resposta) ?? {};
  if (!access_token) throw new ErroServico(servico, "formato");
  return access_token;
}

/** Linhas de um relatório: as dimensões, se houver, e os números na ordem pedida. */
type Linha = { nomes: string[]; valores: number[] };

async function consultar(ctx: Contexto, token: string, acao: string, corpo: object): Promise<any> {
  const resposta = await chamar(ctx, "analytics", `https://analyticsdata.googleapis.com/v1beta/properties/${ctx.config.analyticsPropriedade}:${acao}`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(ESPERA),
  });
  if (!resposta.ok) throw new ErroServico("analytics", resposta.status);
  return lerJson("analytics", resposta);
}

async function relatorios(ctx: Contexto, token: string, pedidos: object[]): Promise<Linha[][]> {
  const lotes = Array.from({ length: Math.ceil(pedidos.length / LOTE) }, (_, i) => pedidos.slice(i * LOTE, (i + 1) * LOTE));
  const pedir = async (requests: object[]) => {
    const dados = await consultar(ctx, token, "batchRunReports", { requests }).catch(async (erro) => {
      if (!(erro instanceof ErroServico) || erro.codigo !== 429) throw erro;
      await new Promise((ok) => setTimeout(ok, PAUSA));
      return consultar(ctx, token, "batchRunReports", { requests });
    });
    if (dados?.reports?.length !== requests.length) throw new ErroServico("analytics", "formato");
    // Sem visita no período, o relatório vem sem `rows`
    return dados.reports.map((r: any) => (r.rows ?? []).map((l: any) => ({
      nomes: (l.dimensionValues ?? []).map((d: any) => d.value ?? ""), valores: l.metricValues.map((m: any) => Number(m.value)),
    })));
  };
  const linhas: Linha[][] = [];
  for (let i = 0; i < lotes.length; i += LOTES_JUNTOS) linhas.push(...(await Promise.all(lotes.slice(i, i + LOTES_JUNTOS).map(pedir))).flat());
  return linhas;
}

/** Quem está no site nos últimos 30 minutos. É um extra: sem ele, o resto da tela continua. */
async function agoraNoSite(ctx: Contexto, token: string): Promise<number | null> {
  try {
    const dados = await consultar(ctx, token, "runRealtimeReport", { metrics: [{ name: "activeUsers" }] });
    return Number(dados?.rows?.[0]?.metricValues?.[0]?.value ?? 0);
  } catch (erro) {
    if (!(erro instanceof ErroServico)) throw erro;
    return null;
  }
}

/**
 * Pedido de cada compra do Analytics, na mesma ordem. O valor que ele guarda não serve: compras antigas vieram
 * multiplicadas por 100 e a maioria chega com zero. Sem o código, vale o pedido feito no horário mais próximo.
 */
export function ligarPedidos<P extends { id: string; numero: string; criado_em: string }>(compras: { codigo: string; minuto: string }[], pedidos: P[]): (P | undefined)[] {
  const livres = new Set(pedidos);
  const achados = compras.map(({ codigo }) => {
    const pedido = codigo ? pedidos.find((p) => p.id === codigo || p.numero === codigo) : undefined;
    if (!pedido || !livres.delete(pedido)) return undefined;
    return pedido;
  });
  const soltos = [...livres].map((pedido) => ({ pedido, criado: Date.parse(pedido.criado_em) }));
  const pares = compras.flatMap(({ codigo, minuto }, i) => {
    // "202612011530", no horário de São Paulo
    const partes = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(minuto);
    if (/^\d+$/.test(codigo) || !partes) return [];
    const [, ano, mes, dia, hora, min] = partes;
    const momento = Date.parse(inicioDoDia(`${ano}-${mes}-${dia}`)) + (Number(hora) * 60 + Number(min)) * MINUTO;
    return soltos.filter(({ criado }) => criado <= momento + DEPOIS && criado >= momento - ANTES).map(({ pedido, criado }) => ({ i, pedido, atraso: momento - criado }));
  }).sort((a, b) => Math.abs(a.atraso) - Math.abs(b.atraso));
  for (const { i, pedido } of pares) if (!achados[i] && livres.delete(pedido)) achados[i] = pedido;
  return achados;
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const hoje = diaDe(ctx.agora());
  const fim = ate > hoje ? hoje : ate;
  // Período todo no futuro: não há o que perguntar
  if (de > fim) return { estado: "ok", geral: { visitas: 0 } };
  const anterior = periodoAnterior(de, fim);
  const relatorio = (dimensoes: string[], metricas: string[], mais = {}, [a, b] = [de, fim]) => ({
    dateRanges: [{ startDate: a, endDate: b }], dimensions: dimensoes.map((name) => ({ name })), metrics: metricas.map((name) => ({ name })), ...mais,
  });
  const maiores = (metrica: string, limit = LINHAS) => ({ orderBys: [{ metric: { metricName: metrica }, desc: true }], limit });
  const evento = (...values: string[]) => ({ dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values } } } });
  const GERAL = ["sessions", "totalUsers", "ecommercePurchases", "screenPageViews", "userEngagementDuration"];
  const VISITA = ["sessions", "ecommercePurchases"];
  const token = await entrar(ctx, "analytics", "analytics.readonly");
  const [agora, pedidos, [geral, antes, dias, eventos, compras, canais, origens, campanhas, paginas, entradas, buscas, aparelhos, estados, cidades, horas, retorno]] = await Promise.all([
    agoraNoSite(ctx, token),
    // Folga nas pontas: a compra perto da meia-noite pode ter o pedido no dia vizinho
    ler<Pedido>(ctx, "select * from pedidos where canal = 'site' and criado_em >= ? and criado_em < ?", new Date(Date.parse(inicioDoDia(de)) - DIA).toISOString(), new Date(Date.parse(inicioDoDia(somarDias(fim, 1))) + DEPOIS).toISOString()),
    relatorios(ctx, token, [
      relatorio([], GERAL),
      relatorio([], GERAL, {}, [anterior.de, anterior.ate]),
      relatorio(["date"], ["sessions"], { orderBys: [{ dimension: { dimensionName: "date" } }], limit: 1000 }),
      relatorio(["eventName"], ["sessions"], evento(...Object.values(ETAPAS))),
      relatorio(["transactionId", "dateHourMinute", "sessionDefaultChannelGroup", "sessionSource", "sessionCampaignName"], ["ecommercePurchases"], { ...evento(ETAPAS.compra), limit: 10_000 }),
      relatorio(["sessionDefaultChannelGroup"], VISITA, maiores("sessions", 50)),
      relatorio(["sessionSource"], VISITA, maiores("sessions")),
      relatorio(["sessionCampaignName"], VISITA, maiores("sessions", 30)),
      relatorio(["pagePath"], ["screenPageViews", "totalUsers"], maiores("screenPageViews")),
      relatorio(["landingPage"], VISITA, maiores("sessions")),
      relatorio(["searchTerm"], ["eventCount"], { ...evento("view_search_results", "search"), ...maiores("eventCount", 30) }),
      relatorio(["deviceCategory"], VISITA, maiores("sessions")),
      relatorio(["region"], VISITA, maiores("sessions")),
      relatorio(["city"], VISITA, maiores("sessions")),
      relatorio(["hour"], VISITA, { limit: 24 }),
      relatorio(["newVsReturning"], VISITA, maiores("sessions")),
    ]),
  ]);

  // Uma linha com duas compras no mesmo minuto vale por duas
  const lista = compras.flatMap(({ nomes: [codigo, minuto, canal, origem, campanha], valores: [vezes] }) => Array.from({ length: vezes }, () => ({ codigo: /^\d+$/.test(codigo) ? codigo : "", minuto, canal, origem, campanha })));
  const achados = ligarPedidos(lista, pedidos);
  const somar = (campo: "canal" | "origem" | "campanha", nome: string) => lista.reduce((s, c, i) => {
    const pedido = achados[i];
    return c[campo] === nome && pedido?.pago_em && pedido.situacao !== "pendente" ? s + (vendido(pedido) ?? 0) : s;
  }, 0);
  const visitas = (linhas: Linha[]) => linhas.map(({ nomes: [nome], valores: [n, comprasDaLinha] }) => ({ nome, visitas: n, compras: comprasDaLinha }));
  const comValor = (linhas: Linha[], campo: "canal" | "origem" | "campanha") => visitas(linhas).map((l) => ({ ...l, valor: somar(campo, l.nome) }));
  const numeros = ([linha]: Linha[]) => {
    const [total = 0, visitantes = 0, compradas = 0, vistas = 0, segundos = 0] = linha?.valores ?? [];
    return { visitas: total, visitantes, compras: compradas, vistas, segundos: total ? segundos / total : 0 };
  };
  return {
    estado: "ok", agora, anterior, geral: numeros(geral), antes: numeros(antes), semPedido: achados.filter((p) => !p).length,
    etapas: Object.fromEntries(Object.entries(ETAPAS).map(([etapa, nome]) => [etapa, eventos.find((e) => e.nomes[0] === nome)?.valores[0] ?? 0])),
    dias: dias.map(({ nomes: [dia], valores }) => ({ dia: dia.replace(/^(\d{4})(\d\d)/, "$1-$2-"), visitas: valores[0] })),
    canais: comValor(canais, "canal"), origens: comValor(origens, "origem"),
    // "(direct)", "(organic)" e parecidos querem dizer que não houve campanha
    campanhas: comValor(campanhas, "campanha").filter((c) => c.nome && !c.nome.startsWith("(")).slice(0, LINHAS),
    paginas: paginas.map(({ nomes: [nome], valores: [vezes, visitantes] }) => ({ nome, vezes, visitantes })), entradas: visitas(entradas),
    buscas: buscas.map(({ nomes: [nome], valores: [vezes] }) => ({ nome, vezes })).filter((b) => b.nome && b.nome !== "(not set)").slice(0, LINHAS),
    aparelhos: visitas(aparelhos), estados: visitas(estados), cidades: visitas(cidades), retorno: visitas(retorno),
    horas: Array.from({ length: 24 }, (_, h) => horas.find((l) => Number(l.nomes[0]) === h)?.valores[0] ?? 0),
  };
}

/** Lê o Analytics na hora, sem guardar nada. Se ele falhar, só a tela Analytics fica sem dado. */
export const visitas: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  if (req.method !== "GET" || url.pathname !== "/api/visitas") return null;
  if (!ctx.config.analyticsConta || !ctx.config.analyticsPropriedade) return json({ estado: "desligado" });
  try {
    return json(await resultado(ctx, url));
  } catch (erro) {
    if (!(erro instanceof ErroServico)) throw erro;
    console.error(JSON.stringify({ rota: url.pathname, erro: erro.message }));
    return json({ estado: "falhou", erro: erro.message });
  }
};
