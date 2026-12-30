import type { Contexto } from "./tipos.ts";
import { chamar, lerJson } from "./http.ts";

type Chaves = { lidasEm: number; porId: Map<string, CryptoKey> };
// Uma lista de chaves por função de busca: na Cloudflare há uma só; nos testes, uma por teste.
const guardadas = new WeakMap<typeof fetch, Chaves>();
const VALIDADE_MS = 3600_000;
const ESPERA_MS = 60_000;

function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(texto.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
}

function lerParte(texto: string): any {
  return JSON.parse(new TextDecoder().decode(deBase64Url(texto)));
}

async function chaveDe(ctx: Contexto, id: string): Promise<CryptoKey | undefined> {
  const agora = ctx.agora().getTime();
  const atuais = guardadas.get(ctx.buscar);
  const idade = atuais ? agora - atuais.lidasEm : Infinity;
  if (atuais && idade < VALIDADE_MS && (atuais.porId.has(id) || idade < ESPERA_MS)) return atuais.porId.get(id);

  const resposta = await chamar(ctx, "access", `https://${ctx.config.accessTime}/cdn-cgi/access/certs`);
  if (!resposta.ok) return undefined;
  const porId = new Map<string, CryptoKey>();
  for (const jwk of (await lerJson("access", resposta)).keys ?? []) {
    porId.set(jwk.kid, await crypto.subtle.importKey(
      "jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"],
    ));
  }
  guardadas.set(ctx.buscar, { lidasEm: agora, porId });
  return porId.get(id);
}

/** E-mail de quem entrou no aplicativo `publico` do Cloudflare Access, ou null se a identidade não vale para ele. */
export async function identificar(req: Request, ctx: Contexto, publico: string): Promise<string | null> {
  const { accessTime } = ctx.config;
  const token = req.headers.get("cf-access-jwt-assertion");
  if (!accessTime || !publico || !token) return null;
  try {
    const partes = token.split(".");
    if (partes.length !== 3) return null;
    const cabecalho = lerParte(partes[0]);
    if (cabecalho.alg !== "RS256") return null;
    const chave = await chaveDe(ctx, String(cabecalho.kid));
    if (!chave) return null;
    const assinado = new TextEncoder().encode(`${partes[0]}.${partes[1]}`);
    if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", chave, deBase64Url(partes[2]), assinado))) return null;

    const dados = lerParte(partes[1]);
    const agora = ctx.agora().getTime() / 1000;
    if (dados.iss !== `https://${accessTime}`) return null;
    if (![dados.aud].flat().includes(publico)) return null;
    if (typeof dados.exp !== "number" || dados.exp <= agora) return null;
    if (typeof dados.nbf === "number" && dados.nbf > agora + 60) return null;
    return typeof dados.email === "string" && dados.email ? dados.email : null;
  } catch {
    return null;
  }
}
