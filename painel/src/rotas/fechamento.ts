import type { Contexto, Rota } from "../tipos.ts";
import { diaDe, inicioDoDia, somarDias, somarMeses } from "../datas.ts";
import type { Total } from "../fechamento.ts";
import { diferenca, lerFechamentos } from "../fechamento.ts";
import { comGastos, fimDoMes, lerLancados } from "../gastos.ts";
import { ErroCampo, json, lerCorpo, lerMes } from "../http.ts";
import { CANAIS } from "../pecas.ts";
import { ler, lerVendas, somarPedidos } from "../somas.ts";

type Bloqueio = "andamento" | "leitura" | "gastos" | "sem_lucro";
const emBarras = (dia: string) => dia.split("-").reverse().join("/");

/** A conta de hoje do mês e do anterior, da mesma leitura. */
async function contas(ctx: Contexto, mes: string): Promise<{ atual: Total; antes: Total }> {
  const mesAntes = somarMeses(`${mes}-01`, -1);
  const [{ pedidos, itens }, lancados] = await Promise.all([
    lerVendas(ctx, inicioDoDia(`${mesAntes}-01`), inicioDoDia(somarDias(fimDoMes(mes), 1)), ""), lerLancados(ctx),
  ]);
  const doMes = (m: string) => comGastos(somarPedidos(pedidos.filter((p) => diaDe(p.pago_em!).startsWith(m)), itens), lancados, `${m}-01`, fimDoMes(m), "");
  return { atual: doMes(mes), antes: doMes(mesAntes) };
}

/** Até quando os pedidos da loja foram lidos por completo. Leitura no meio só garante até onde ela começou. */
function lidoAte(cursor: string | null | undefined): string {
  return cursor ? (JSON.parse(cursor) as { desde: string }).desde : "";
}

async function conferir(ctx: Contexto, mes: string) {
  const hoje = diaDe(ctx.agora());
  const liberadoEm = somarDias(fimDoMes(mes), 1);
  const [{ atual, antes }, estados] = await Promise.all([
    contas(ctx, mes),
    ler<{ fonte: string; cursor: string | null; ultima_ok: string | null }>(ctx, "select fonte, cursor, ultima_ok from tarefas"),
  ]);
  const fim = inicioDoDia(liberadoEm);
  const bloqueio: Bloqueio | null = hoje < liberadoEm ? "andamento"
    : lidoAte(estados.find((e) => e.fonte === "nuvemshop-pedidos")?.cursor) < fim ? "leitura"
    : !atual.gastos ? "gastos"
    : atual.lucroFinal === null ? "sem_lucro" : null;
  const envios = Object.entries(CANAIS).flatMap(([canal, nome]) => {
    const ultimo = estados.find((e) => e.fonte === `importar-${canal}`)?.ultima_ok;
    // Canal que nunca enviou nada não é pendência
    return ultimo ? [{ chave: canal, nome, ultimo, ok: ultimo >= fim }] : [];
  });
  return {
    hoje, mes, liberadoEm, bloqueio, atual, antes,
    itens: [
      { chave: "pedidos", ok: atual.pedidos > 0 && !atual.incompletos.total }, { chave: "gastos", ok: Boolean(atual.gastos) },
      { chave: "anuncios", ok: Boolean(atual.gastos?.anuncios.length) }, ...envios,
    ],
  };
}

async function mostrar(ctx: Contexto, url: URL) {
  // Sem mês no endereço, o último que já acabou
  const mes = lerMes(url.searchParams.get("mes") || somarMeses(diaDe(ctx.agora()), -1));
  const mesAntes = somarMeses(`${mes}-01`, -1);
  const [conferencia, fechamentos] = await Promise.all([conferir(ctx, mes), lerFechamentos(ctx)]);
  const fechado = fechamentos.get(mes);
  const antes = fechamentos.get(mesAntes)?.dados ?? (conferencia.antes.pedidos ? conferencia.antes : null);
  return {
    ...conferencia,
    antes: antes && antes.lucroFinal !== null ? { mes: mesAntes, lucroFinal: antes.lucroFinal } : null,
    fechado: fechado ? { em: fechado.em, por: fechado.por, lucroFinal: fechado.dados.lucroFinal, diferenca: diferenca(fechado.dados, conferencia.atual) } : null,
  };
}

async function fechar(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const mes = lerMes(corpo.mes);
  const { bloqueio, atual, liberadoEm } = await conferir(ctx, mes);
  if (bloqueio) {
    throw new ErroCampo("mes", {
      andamento: `Este mês ainda não acabou. Dá para fechar a partir de ${emBarras(liberadoEm)}.`,
      leitura: "Os pedidos da loja ainda não foram lidos até o fim deste mês. Tente de novo depois da próxima leitura.",
      gastos: "Cadastre os gastos fixos deste mês antes de fechar.",
      sem_lucro: "Nenhum pedido deste mês tem a conta completa.",
    }[bloqueio]);
  }
  if (corpo.lucroFinal !== atual.lucroFinal) throw new ErroCampo("lucroFinal", "Os números mudaram enquanto você conferia. Confira de novo antes de fechar.");
  // O índice único decide quando dois envios chegam juntos
  const gravou = await ctx.banco.prepare("insert or ignore into fechamentos (mes, dados, fechado_por, fechado_em) values (?, ?, ?, ?)")
    .bind(mes, JSON.stringify({ versao: 1, ...atual }), email, ctx.agora().toISOString()).run();
  if (!gravou.meta?.changes) throw new ErroCampo("mes", "Este mês já está fechado.");
}

async function reabrir(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const r = await ctx.banco.prepare("update fechamentos set reaberto_por = ?, reaberto_em = ? where mes = ? and reaberto_em is null")
    .bind(email, ctx.agora().toISOString(), lerMes(corpo.mes)).run();
  if (!r.meta?.changes) throw new ErroCampo("mes", "Este mês não está fechado.");
}

export const fechamento: Rota = async (req, ctx, email) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/fechamento" && req.method === "GET") return json(await mostrar(ctx, url));
  if (req.method !== "POST") return null;
  if (url.pathname === "/api/fechamento") {
    await fechar(ctx, await lerCorpo(req), email);
    return json({ ok: true }, 201);
  }
  if (url.pathname !== "/api/fechamento/reabrir") return null;
  await reabrir(ctx, await lerCorpo(req), email);
  return json({ ok: true });
};
