import type { Contexto, Rota } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { diaDe } from "../datas.ts";
import { chamar, json, lerJson, periodo } from "../http.ts";
import { periodoAnterior } from "./resumo.ts";

const ENTRADA = "https://oauth2.googleapis.com/token";
const ORIGENS = 15;
// O tema não envia o evento "viu a peça": a conta vai direto da visita para a sacola
const ETAPAS = { sacola: "add_to_cart", pagamento: "begin_checkout", compra: "purchase" };
const base64Url = (dados: string | ArrayBuffer) => {
  const bytes = typeof dados === "string" ? new TextEncoder().encode(dados) : new Uint8Array(dados);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
};

/** Troca a chave da conta de serviço por um acesso de uma hora, só de leitura. */
async function entrar(ctx: Contexto): Promise<string> {
  const agora = Math.floor(ctx.agora().getTime() / 1000);
  let pedido: string;
  try {
    const conta = JSON.parse(ctx.config.analyticsConta);
    const der = Uint8Array.from(atob(conta.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
    const chave = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    const partes = [
      { alg: "RS256", typ: "JWT" },
      { iss: conta.client_email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: ENTRADA, iat: agora, exp: agora + 3600 },
    ].map((p) => base64Url(JSON.stringify(p))).join(".");
    pedido = `${partes}.${base64Url(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", chave, new TextEncoder().encode(partes)))}`;
  } catch {
    // A mensagem original poderia trazer um pedaço da chave
    throw new ErroServico("analytics", "chave");
  }
  const resposta = await chamar(ctx, "analytics", ENTRADA, {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: pedido }),
  });
  if (!resposta.ok) throw new ErroServico("analytics", `entrada ${resposta.status}`);
  const { access_token } = await lerJson("analytics", resposta) ?? {};
  if (!access_token) throw new ErroServico("analytics", "formato");
  return access_token;
}

/** Linhas de um relatório: a dimensão, ou vazio, e os números na ordem pedida. */
type Linha = { nome: string; valores: number[] };

async function consultar(ctx: Contexto, relatorios: object[]): Promise<Linha[][]> {
  const token = await entrar(ctx);
  const resposta = await chamar(ctx, "analytics", `https://analyticsdata.googleapis.com/v1beta/properties/${ctx.config.analyticsPropriedade}:batchRunReports`, {
    method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ requests: relatorios }),
  });
  if (!resposta.ok) throw new ErroServico("analytics", resposta.status);
  const dados = await lerJson("analytics", resposta);
  if (dados?.reports?.length !== relatorios.length) throw new ErroServico("analytics", "formato");
  // Sem visita no período, o relatório vem sem `rows`
  return dados.reports.map((r: any) => (r.rows ?? []).map((l: any) => ({
    nome: l.dimensionValues?.[0]?.value ?? "", valores: l.metricValues.map((m: any) => Number(m.value)),
  })));
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const hoje = diaDe(ctx.agora());
  const fim = ate > hoje ? hoje : ate;
  if (de > fim) return { estado: "ok", visitas: 0, visitasAntes: 0, etapas: { sacola: 0, pagamento: 0, compra: 0 }, canais: [], origens: [], dias: [] };
  const anterior = periodoAnterior(de, fim);
  const relatorio = (dimensao: string | null, metricas: string[], mais = {}, [a, b] = [de, fim]) => ({
    dateRanges: [{ startDate: a, endDate: b }], dimensions: dimensao ? [{ name: dimensao }] : [], metrics: metricas.map((name) => ({ name })), ...mais,
  });
  const VENDA = ["sessions", "ecommercePurchases", "purchaseRevenue"];
  const maisVisitas = { orderBys: [{ metric: { metricName: "sessions" }, desc: true }] };
  const [canais, origens, eventos, dias, antes] = await consultar(ctx, [
    relatorio("sessionDefaultChannelGroup", VENDA, maisVisitas),
    relatorio("sessionSource", VENDA, { ...maisVisitas, limit: ORIGENS }),
    relatorio("eventName", ["sessions"], { dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: Object.values(ETAPAS) } } } }),
    relatorio("date", ["sessions"], { orderBys: [{ dimension: { dimensionName: "date" } }] }),
    relatorio(null, ["sessions"], {}, [anterior.de, anterior.ate]),
  ]);
  const comVenda = (linhas: Linha[]) => linhas.map(({ nome, valores: [visitas, compras, valor] }) => ({ nome, visitas, compras, valor: Math.round(valor * 100) }));
  return {
    estado: "ok",
    visitas: canais.reduce((s, c) => s + c.valores[0], 0), visitasAntes: antes[0]?.valores[0] ?? 0,
    etapas: Object.fromEntries(Object.entries(ETAPAS).map(([etapa, evento]) => [etapa, eventos.find((e) => e.nome === evento)?.valores[0] ?? 0])),
    canais: comVenda(canais), origens: comVenda(origens),
    dias: dias.map((d) => ({ dia: d.nome.replace(/^(\d{4})(\d\d)/, "$1-$2-"), visitas: d.valores[0] })),
  };
}

/** Lê o Analytics na hora, sem guardar nada. Se ele falhar, só este quadro fica sem dado. */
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
