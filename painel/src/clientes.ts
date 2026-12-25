import type { Contexto, Sentenca } from "./tipos.ts";
import { codificador } from "./cifra.ts";

const ESTADOS: Record<string, string> = {
  AC: "acre", AL: "alagoas", AP: "amapa", AM: "amazonas", BA: "bahia", CE: "ceara", DF: "distrito federal", ES: "espirito santo", GO: "goias",
  MA: "maranhao", MT: "mato grosso", MS: "mato grosso do sul", MG: "minas gerais", PA: "para", PB: "paraiba", PR: "parana", PE: "pernambuco", PI: "piaui",
  RJ: "rio de janeiro", RN: "rio grande do norte", RS: "rio grande do sul", RO: "rondonia", RR: "roraima", SC: "santa catarina", SP: "sao paulo", SE: "sergipe", TO: "tocantins",
};

/** Sigla do estado pela sigla ou pelo nome. Qualquer outro texto é descartado, para nunca gravar um pedaço de endereço. */
export function siglaDoEstado(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const limpo = texto.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
  return Object.keys(ESTADOS).find((sigla) => sigla.toLowerCase() === limpo || ESTADOS[sigla] === limpo) ?? null;
}

/** Os cupons do pedido. A loja usa `EDIT-ORDER-` para o ajuste feito ao editar um pedido, que não é cupom. */
export function cuponsDe(lista: unknown): string | null {
  const codigos = (Array.isArray(lista) ? lista : [lista]).map((c) => c?.code)
    .filter((c): c is string => typeof c === "string" && Boolean(c.trim()) && !/^EDIT-ORDER-/i.test(c.trim()));
  return [...new Set(codigos.map((c) => c.trim().toUpperCase().slice(0, 60)))].sort().join(" + ") || null;
}

/** O que diz quem é o cliente: o documento ou, na falta, o e-mail. Null se só houver o preenchimento padrão da loja. */
function identidade(bruto: any): string | null {
  const documento = String(bruto.contact_identification ?? "").replace(/\D/g, "");
  if (/^(\d{11}|\d{14})$/.test(documento) && !/^(\d)\1+$/.test(documento)) return `documento:${documento}`;
  const email = String(bruto.contact_email ?? "").trim().toLowerCase();
  return /^\S+@\S+$/.test(email) && !/@n[ao]o?informado\./.test(email) ? `email:${email}` : null;
}

export interface Compra { pedido: string; cliente: string | null; pagoEm: string | null }

/** Troca a identidade de cada pedido pelo código. `pagoEm` nulo é pedido que não vale como compra. */
export async function lerCompras(ctx: Contexto, brutos: any[], pagoEm: (bruto: any) => string | null): Promise<Compra[]> {
  if (!ctx.config.cifraChave) return [];
  const codificar = await codificador(ctx.config.cifraChave, "cliente");
  return Promise.all(brutos.map(async (bruto) => {
    const quem = identidade(bruto);
    return { pedido: String(bruto.id), cliente: quem && await codificar(quem), pagoEm: pagoEm(bruto) };
  }));
}

/** Pedido que deixou de valer sai, e a compra seguinte do cliente passa a ser a primeira. */
export function gravarCompras(ctx: Contexto, compras: Compra[]): Sentenca[] {
  if (!compras.length) return [];
  const lista = JSON.stringify(compras);
  const [pedido, cliente, pagoEm] = ["pedido", "cliente", "pagoEm"].map((c) => `json_extract(value, '$.${c}')`);
  return [
    ctx.banco.prepare(`delete from compras where pedido_id in (select ${pedido} from json_each(?) where ${cliente} is null or ${pagoEm} is null)`).bind(lista),
    ctx.banco.prepare(`
      insert into compras (pedido_id, cliente, pago_em) select ${pedido}, ${cliente}, ${pagoEm} from json_each(?)
      where ${cliente} is not null and ${pagoEm} is not null
      on conflict (pedido_id) do update set cliente = excluded.cliente, pago_em = excluded.pago_em`).bind(lista),
  ];
}
