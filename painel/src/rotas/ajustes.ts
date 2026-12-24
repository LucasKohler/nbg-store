import type { Contexto, Rota, Sentenca } from "../tipos.ts";
import { TIPOS } from "../classificar.ts";
import { diaDe, diaValido } from "../datas.ts";
import { executarCiclo } from "../fila.ts";
import { ErroCampo, inteiro, json, lerCorpo } from "../http.ts";
import { enfileirar, enfileirarRecalculo, recalcular, recalculo } from "../recalculo.ts";

const MAXIMO = 1_000_000; // R$ 10.000,00
const PECAS_POR_VEZ = 30;

function vigencia(corpo: Record<string, unknown>): string {
  if (!diaValido(corpo.valeDesde)) throw new ErroCampo("valeDesde", "Data inválida.");
  return corpo.valeDesde;
}

/** Grava e enfileira juntos, e faz já a primeira página da conta; o que sobrar segue nos próximos ciclos. */
async function gravarERefazer(ctx: Contexto, gravar: Sentenca, refazer: Sentenca): Promise<void> {
  await ctx.banco.batch([gravar, refazer]);
  await executarCiclo(ctx, [recalculo]);
}

async function mostrar(ctx: Contexto, busca: string) {
  const ler = async (sql: string, ...valores: unknown[]) => (await ctx.banco.prepare(sql).bind(...valores).all()).results ?? [];
  const autoria = "vale_desde as valeDesde, criado_por as criadoPor, criado_em as criadoEm";
  const nomePeca = "(select nome from pecas where 'peca:' || pecas.id = custos.alvo) as nome";
  return {
    hoje: diaDe(ctx.agora()),
    custos: await ler(`select alvo, ${nomePeca}, valor, ${autoria} from custos order by alvo, vale_desde desc, id desc`),
    taxas: await ler(`select regra, percentual, fixo, ${autoria} from taxas where canal = 'site' order by regra, vale_desde desc, id desc`),
    // Sem busca, só as que precisam de atenção
    pecas: await ler(`select id, nome, tipo from pecas
      where case when ?1 = '' then tipo is null else instr(lower(nome), lower(?1)) > 0 end order by nome limit ?2`, busca, PECAS_POR_VEZ),
  };
}

async function gravarCusto(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const alvo = String(corpo.alvo ?? "");
  const peca = alvo.startsWith("peca:") ? alvo.slice(5) : null;
  const conhecido = peca !== null
    ? await ctx.banco.prepare("select 1 as ok from pecas where id = ?").bind(peca).first()
    : alvo === "embalagem" || alvo === "imposto" || TIPOS.some((tipo) => alvo === `tipo:${tipo}`);
  if (!conhecido) throw new ErroCampo("alvo", "Escolha o que tem esse custo.");
  // Imposto vem em centésimos de 1%: 10.000 = 100%
  const valor = inteiro(corpo, "valor", alvo === "imposto" ? 10_000 : MAXIMO);
  const dia = vigencia(corpo);
  const gravar = ctx.banco.prepare("insert into custos (alvo, valor, vale_desde, criado_por, criado_em) values (?, ?, ?, ?, ?)")
    .bind(alvo, valor, dia, email, ctx.agora().toISOString());
  await gravarERefazer(ctx, gravar, enfileirarRecalculo(ctx, dia));
}

async function gravarTaxa(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const regra = String(corpo.regra ?? "");
  if (!/^(pix|boleto|debito|outro|cartao_([1-9]|1\d|2[0-4])x)$/.test(regra)) throw new ErroCampo("regra", "Escolha a forma de pagamento.");
  const percentual = inteiro(corpo, "percentual", 10_000);
  const fixo = inteiro(corpo, "fixo", MAXIMO);
  const dia = vigencia(corpo);
  const gravar = ctx.banco.prepare("insert into taxas (canal, regra, percentual, fixo, vale_desde, criado_por, criado_em) values ('site', ?, ?, ?, ?, ?, ?)")
    .bind(regra, percentual, fixo, dia, email, ctx.agora().toISOString());
  await gravarERefazer(ctx, gravar, enfileirarRecalculo(ctx, dia));
}

async function gravarPeca(ctx: Contexto, id: string, corpo: Record<string, unknown>, email: string): Promise<boolean> {
  if (!TIPOS.some((tipo) => tipo === corpo.tipo)) throw new ErroCampo("tipo", "Escolha o tipo da peça.");
  if (!await ctx.banco.prepare("select 1 as ok from pecas where id = ?").bind(id).first()) return false;
  await gravarERefazer(ctx,
    ctx.banco.prepare("update pecas set tipo = ?, tipo_manual = 1, ajustado_por = ? where id = ?").bind(corpo.tipo, email, id),
    enfileirar(ctx, "select min(o.pago_em) as desde from itens i join pedidos o on o.id = i.pedido_id where i.peca_id = ?", id));
  return true;
}

async function gravarPedido(ctx: Contexto, id: string, corpo: Record<string, unknown>, email: string): Promise<boolean> {
  const temFrete = "freteLoja" in corpo;
  const temVolta = "voltou" in corpo;
  if (!temFrete && !temVolta) throw new ErroCampo("", "Nada para gravar.");
  const frete = !temFrete || corpo.freteLoja === null ? null : inteiro(corpo, "freteLoja", MAXIMO);
  const { linha = null, peca = null, unidades = null } = Object(corpo.voltou) as { linha?: unknown; peca?: unknown; unidades?: unknown };
  if (temVolta) {
    const item = Number.isSafeInteger(linha)
      ? await ctx.banco.prepare("select quantidade, peca_id from itens where pedido_id = ? and linha = ?").bind(id, linha).first<{ quantidade: number; peca_id: string }>()
      : null;
    if (!item) return false;
    // A tela pode estar aberta desde antes de a loja trocar a peça desta linha
    if (item.peca_id !== peca) throw new ErroCampo("unidades", "O pedido mudou. Abra de novo antes de gravar.");
    if (!Number.isSafeInteger(unidades) || (unidades as number) < 0 || (unidades as number) > item.quantidade) {
      throw new ErroCampo("unidades", "Informe quantas unidades voltaram.");
    }
  }
  // Tudo ou nada: se a loja mudar o item depois da conferência acima, nada entra, nem o frete nem a fila
  const vale = `id = ? and (? = 0 or exists (
    select 1 from itens where pedido_id = pedidos.id and linha = ? and peca_id = ? and quantidade >= ?))`;
  const alvo = [id, Number(temVolta), ...(temVolta ? [linha, peca, unidades] : [null, null, null])];
  // O lucro fica vazio até a conta nova, que vai para a fila caso esta execução pare no meio
  const [, pedido] = await ctx.banco.batch([
    enfileirar(ctx, `select pago_em as desde from pedidos where ${vale}`, ...alvo),
    ctx.banco.prepare(`
      update pedidos set frete_digitado = ${temFrete ? "?" : "coalesce(?, frete_digitado)"},
        ajustado_por = ?, atualizado_em = ?, versao = versao + 1, lucro = null, pendencias = '[]'
      where ${vale}`).bind(frete, email, ctx.agora().toISOString(), ...alvo),
    ...(temVolta ? [ctx.banco.prepare("update itens set voltou = ? where pedido_id = ? and linha = ? and peca_id = ? and quantidade >= ?")
      .bind(unidades, id, linha, peca, unidades)] : []),
  ]);
  if (!pedido.meta?.changes) return false;
  await recalcular(ctx, [id]);
  return true;
}

export const ajustes: Rota = async (req, ctx, email) => {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/ajustes")) return null;
  if (req.method === "GET") return url.pathname === "/api/ajustes" ? json(await mostrar(ctx, (url.searchParams.get("busca") ?? "").trim())) : null;
  if (req.method !== "POST") return null;

  const [recurso, id] = url.pathname.slice("/api/ajustes/".length).split("/").map(decodeURIComponent);
  const corpo = await lerCorpo(req);
  if (recurso === "custos" && !id) await gravarCusto(ctx, corpo, email);
  else if (recurso === "taxas" && !id) await gravarTaxa(ctx, corpo, email);
  else {
    const gravou = recurso === "pecas" && id ? await gravarPeca(ctx, id, corpo, email)
      : recurso === "pedidos" && id ? await gravarPedido(ctx, id, corpo, email)
      : false;
    return gravou ? json({ ok: true }) : null;
  }
  return json({ ok: true }, 201);
};
