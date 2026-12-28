import type { Contexto, Rota } from "../tipos.ts";
import { ErroServico } from "../tipos.ts";
import { diaDe } from "../datas.ts";
import { chamar, json, lerJson, periodo } from "../http.ts";
import { entrar } from "./visitas.ts";

const BASE = "https://www.googleapis.com/webmasters/v3/sites";
const LINHAS = 30;
const LOJA = "nbgstore.com.br";
const DOMINIO = `sc-domain:${LOJA}`;
/** A conta pode ver outros sites: só valem os endereços da loja. */
const daLoja = (site: string) => site === DOMINIO || (URL.canParse(site) && [LOJA, `www.${LOJA}`].includes(new URL(site).hostname));

async function consultar(ctx: Contexto, token: string, caminho: string, corpo?: object): Promise<any> {
  const resposta = await chamar(ctx, "buscas", `${BASE}${caminho}`, {
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, ...(corpo && { method: "POST", body: JSON.stringify(corpo) }),
  });
  if (resposta.ok) return lerJson("buscas", resposta);
  // O limite de uso também chega como 403, e não é falta de acesso
  const motivo = resposta.status === 403 ? (await lerJson("buscas", resposta))?.error?.errors?.[0]?.reason : null;
  throw new ErroServico("buscas", /limit|quota/i.test(String(motivo)) ? "limite" : resposta.status);
}

async function resultado(ctx: Contexto, url: URL) {
  const { de, ate } = periodo(ctx, url);
  const hoje = diaDe(ctx.agora());
  const token = await entrar(ctx, "buscas", "webmasters.readonly");
  // A propriedade de domínio junta www, sem www e http: é a preferida quando há mais de uma
  const sites: string[] = ((await consultar(ctx, token, ""))?.siteEntry ?? []).filter((s: any) => s.permissionLevel !== "siteUnverifiedUser").map((s: any) => String(s.siteUrl)).filter(daLoja);
  const site = sites.find((s) => s === DOMINIO) ?? sites[0];
  if (!site) return { estado: "sem_acesso" };
  if (de > hoje) return { estado: "ok", total: null, ate: null, buscas: [], paginas: [] };
  const relatorio = async (dimensions: string[], rowLimit: number) => {
    const { rows } = await consultar(ctx, token, `/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: de, endDate: ate > hoje ? hoje : ate, dimensions, rowLimit }) ?? {};
    return ((rows ?? []) as any[]).map((l) => ({ nome: String(l.keys?.[0] ?? ""), cliques: l.clicks as number, vezes: l.impressions as number, posicao: l.position as number }));
  };
  const [[total], dias, buscas, paginas] = await Promise.all([relatorio([], 1), relatorio(["date"], 1000), relatorio(["query"], LINHAS), relatorio(["page"], LINHAS)]);
  return {
    estado: "ok", total: total ? { cliques: total.cliques, vezes: total.vezes, posicao: total.posicao } : null,
    /** Último dia com dado: o Google leva de 2 a 3 dias para fechar um dia. */
    ate: dias.at(-1)?.nome ?? null, buscas, paginas,
  };
}

/** O que as pessoas buscaram no Google antes de ver ou abrir o site. Lido na hora, sem guardar nada. */
export const buscas: Rota = async (req, ctx) => {
  const url = new URL(req.url);
  if (req.method !== "GET" || url.pathname !== "/api/buscas") return null;
  if (!ctx.config.analyticsConta) return json({ estado: "sem_acesso" });
  try {
    return json(await resultado(ctx, url));
  } catch (erro) {
    if (!(erro instanceof ErroServico)) throw erro;
    // 403: o serviço ainda não foi ligado no projeto do Google, ou a conta não é usuária do site
    if (erro.codigo === 403) return json({ estado: "sem_acesso" });
    console.error(JSON.stringify({ rota: url.pathname, erro: erro.message }));
    return json({ estado: "falhou", erro: erro.message });
  }
};
