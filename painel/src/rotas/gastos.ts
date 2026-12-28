import type { Contexto, Rota } from "../tipos.ts";
import { diaDe, diaValido } from "../datas.ts";
import { anunciosMeta } from "../fontes/anuncios.ts";
import { PLATAFORMAS, chaveDoNome, fixosDoMes, lerLancados } from "../gastos.ts";
import { ErroCampo, inteiro, json, lerCorpo, lerMes } from "../http.ts";
import { ler } from "../somas.ts";

const MAXIMO = 10_000_000; // R$ 100.000,00
const diaCurto = (dia: string) => `${dia.slice(8)}/${dia.slice(5, 7)}`;

async function mostrar(ctx: Contexto, url: URL) {
  const hoje = diaDe(ctx.agora());
  const mes = lerMes(url.searchParams.get("mes") || hoje.slice(0, 7));
  const { fixos, anuncios, digitados } = await lerLancados(ctx);
  // Com `max(dia)`, o SQLite tira o nome da linha mais nova: a campanha pode ter mudado de nome
  const lidos = await ler<{ campanha: string; nome: string; valor: number }>(ctx,
    "select campanha, nome, valor from (select campanha, nome, sum(valor) as valor, max(dia) from gasto_meta where dia between ? and ? group by campanha having sum(valor) > 0) order by valor desc, campanha", `${mes}-01`, `${mes}-31`);
  const doMes = fixosDoMes(fixos, mes);
  const naTela = (f: (typeof fixos)[number]) => ({ nome: f.nome, valor: f.valor, valeDesde: f.vale_desde, criadoPor: f.criado_por, criadoEm: f.criado_em });
  return {
    hoje, mes, cadastrado: doMes.size > 0,
    fixos: [...doMes.values()].filter((f) => f.valor).map(naTela),
    historico: fixos.toReversed().sort((a, b) => chaveDoNome(a.nome).localeCompare(chaveDoNome(b.nome), "pt-BR")).map(naTela),
    meta: { conectada: anunciosMeta.configurada(ctx), campanhas: lidos },
    // `conta` falso: o gasto lido da Meta entrou no lugar deste
    anuncios: digitados.filter((a) => a.de.startsWith(mes)).map((a) => ({ id: a.id, plataforma: a.plataforma, de: a.de, ate: a.ate, valor: a.valor, criadoPor: a.criado_por, criadoEm: a.criado_em, conta: anuncios.includes(a) })),
  };
}

async function gravarFixo(ctx: Contexto, corpo: Record<string, unknown>, email: string) {
  const nome = typeof corpo.nome === "string" ? corpo.nome.trim().replace(/\s+/g, " ") : "";
  if (!nome || nome.length > 60) throw new ErroCampo("nome", "Dê um nome de até 60 letras.");
  const valor = inteiro(corpo, "valor", MAXIMO);
  const mes = lerMes(corpo.mes);
  await ctx.banco.prepare("insert into gastos_fixos (nome, valor, vale_desde, criado_por, criado_em) values (?, ?, ?, ?, ?)")
    .bind(nome, valor, mes, email, ctx.agora().toISOString()).run();
}

async function repetido(ctx: Contexto, plataforma: string, de: string, ate: string): Promise<ErroCampo> {
  const outro = await ctx.banco.prepare("select de, ate from anuncios where apagado_em is null and plataforma = ? and de <= ? and ate >= ? order by de limit 1")
    .bind(plataforma, ate, de).first<{ de: string; ate: string }>();
  const qual = outro ? ` de ${diaCurto(outro.de)} a ${diaCurto(outro.ate)}` : "";
  return new ErroCampo("de", `Já existe um lançamento de ${PLATAFORMAS[plataforma]}${qual}. Escolha outros dias ou apague o anterior.`);
}

async function gravarAnuncio(ctx: Contexto, corpo: Record<string, unknown>, email: string): Promise<number> {
  const { plataforma, de, ate } = corpo;
  if (typeof plataforma !== "string" || !Object.hasOwn(PLATAFORMAS, plataforma)) throw new ErroCampo("plataforma", "Escolha a plataforma.");
  if (!diaValido(de)) throw new ErroCampo("de", "Data inválida.");
  if (!diaValido(ate) || ate < de) throw new ErroCampo("ate", "Data inválida.");
  if (ate.slice(0, 7) !== de.slice(0, 7)) throw new ErroCampo("ate", "As duas datas precisam ser do mesmo mês. Lance um mês de cada vez.");
  if (ate > diaDe(ctx.agora())) throw new ErroCampo("ate", "Lance só o que já foi gasto, até hoje.");
  const valor = inteiro(corpo, "valor", MAXIMO);
  if (!valor) throw new ErroCampo("valor", "Informe um valor maior que zero.");
  // A conferência e a gravação são uma coisa só: dois envios juntos não entram em dobro
  const novo = await ctx.banco.prepare(`
    insert into anuncios (plataforma, de, ate, valor, criado_por, criado_em) select ?1, ?2, ?3, ?4, ?5, ?6
    where not exists (select 1 from anuncios where apagado_em is null and plataforma = ?1 and de <= ?3 and ate >= ?2) returning id`)
    .bind(plataforma, de, ate, valor, email, ctx.agora().toISOString()).first<{ id: number }>();
  if (!novo) throw await repetido(ctx, plataforma, de, ate);
  return novo.id;
}

async function apagarOuVoltar(ctx: Contexto, id: number, corpo: Record<string, unknown>, email: string): Promise<boolean> {
  if (typeof corpo.apagado !== "boolean") throw new ErroCampo("", "Envio inválido.");
  const atual = await ctx.banco.prepare("select plataforma, de, ate, apagado_em from anuncios where id = ?").bind(id)
    .first<{ plataforma: string; de: string; ate: string; apagado_em: string | null }>();
  if (!atual) return false;
  if (corpo.apagado) {
    await ctx.banco.prepare("update anuncios set apagado_por = ?, apagado_em = ? where id = ? and apagado_em is null").bind(email, ctx.agora().toISOString(), id).run();
    return true;
  }
  if (atual.apagado_em === null) return true;
  const voltou = await ctx.banco.prepare(`
    update anuncios set apagado_por = null, apagado_em = null where id = ?1
    and not exists (select 1 from anuncios o where o.id <> ?1 and o.apagado_em is null and o.plataforma = ?2 and o.de <= ?4 and o.ate >= ?3)`)
    .bind(id, atual.plataforma, atual.de, atual.ate).run();
  if (!voltou.meta?.changes) throw await repetido(ctx, atual.plataforma, atual.de, atual.ate);
  return true;
}

export const gastos: Rota = async (req, ctx, email) => {
  const url = new URL(req.url);
  if (url.pathname === "/api/gastos" && req.method === "GET") return json(await mostrar(ctx, url));
  if (req.method !== "POST") return null;
  if (url.pathname === "/api/gastos/fixos") {
    await gravarFixo(ctx, await lerCorpo(req), email);
    return json({ ok: true }, 201);
  }
  if (url.pathname === "/api/gastos/anuncios") return json({ id: await gravarAnuncio(ctx, await lerCorpo(req), email) }, 201);
  const id = /^\/api\/gastos\/anuncios\/(\d{1,15})$/.exec(url.pathname)?.[1];
  return id && await apagarOuVoltar(ctx, Number(id), await lerCorpo(req), email) ? json({ ok: true }) : null;
};
