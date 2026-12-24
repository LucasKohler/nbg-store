import type { Contexto, Rota, Situacao } from "../tipos.ts";
import { serieDaPeca, tipoDaPeca } from "../classificar.ts";
import { diaDe, diaValido, inicioDoDia } from "../datas.ts";
import { gravarPedidos } from "../fontes/nuvemshop.ts";
import { ErroCampo, json, lerCorpo } from "../http.ts";
import { gravarLeituras } from "../medidas.ts";
import { recalcular } from "../recalculo.ts";
import { lerLink } from "./conteudo.ts";

export const CANAIS: Record<string, string> = { shopee: "Shopee", tiktok_shop: "TikTok Shop" };
/** Só estas colunas entram. Nome, endereço, telefone e documento do cliente não têm onde ser gravados. */
const COLUNAS: Record<string, string[]> = {
  pedidos: ["pedido", "situacao", "criado_em", "pago_em", "enviado_em", "peca", "variacao", "quantidade", "pecas_por_unidade", "valor", "taxas", "frete_loja", "estorno"],
  repasses: ["pedido", "taxas", "frete_loja", "estorno"],
  videos: ["link", "titulo", "publicado_em", "views", "curtidas", "comentarios", "compartilhamentos", "salvos"],
};
const MAXIMO_LINHAS = 200;
const SITUACOES = ["pendente", "pago", "enviado", "cancelado", "devolvido"];
const NUNCA = "9999-12-31T00:00:00.000Z";

/** Uma linha da tabela. Todo erro diz a linha e a coluna, para corrigir sem adivinhar. */
class Linha {
  numero: number;
  valores: Record<string, string>;
  constructor(numero: number, valores: Record<string, string>) {
    this.numero = numero;
    this.valores = valores;
  }
  erro(coluna: string, motivo: string): ErroCampo {
    return new ErroCampo("tabela", `Linha ${this.numero}, coluna ${coluna}: ${motivo}`);
  }
  texto(coluna: string, maximo = 200): string | null {
    return (this.valores[coluna] ?? "").trim().slice(0, maximo) || null;
  }
  obrigatorio(coluna: string): string {
    const valor = this.texto(coluna);
    if (!valor) throw this.erro(coluna, "falta preencher.");
    return valor;
  }
  /** "R$ 1.234,50" ou "1234.50" em centavos. Vazio é "não informado", nunca zero. */
  dinheiro(coluna: string): number | null {
    const valor = this.texto(coluna);
    if (valor === null) return null;
    const limpo = valor.replace(/^R\$\s*/, "");
    const partes = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo) ?? /^(\d+)\.(\d{1,2})$/.exec(limpo);
    const centavos = partes ? Number(partes[1].replaceAll(".", "")) * 100 + Number((partes[2] ?? "").padEnd(2, "0")) : NaN;
    if (!(centavos <= 100_000_000)) throw this.erro(coluna, "use um valor como 89,90, sem sinal de menos.");
    return centavos;
  }
  inteiro(coluna: string, minimo: number, maximo: number): number | null {
    const valor = this.texto(coluna);
    if (valor === null) return null;
    const lido = /^(\d+|\d{1,3}(\.\d{3})+)$/.test(valor) ? Number(valor.replaceAll(".", "")) : NaN;
    if (!(lido >= minimo && lido <= maximo)) throw this.erro(coluna, "use um número inteiro, sem abreviar.");
    return lido;
  }
  /** "2026-12-20 13:05" ou "20/12/2026", no horário de São Paulo. */
  momento(coluna: string): string | null {
    const valor = this.texto(coluna);
    if (valor === null) return null;
    const p = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{2})\/(\d{2})\/(\d{4}))(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?)?$/.exec(valor);
    const dia = p && (p[1] ? `${p[1]}-${p[2]}-${p[3]}` : `${p[6]}-${p[5]}-${p[4]}`);
    if (!p || !diaValido(dia)) throw this.erro(coluna, "use a data como 2026-12-20 13:05 ou 20/12/2026.");
    return new Date(Date.parse(inicioDoDia(dia)) + (Number(p[7] ?? 0) * 60 + Number(p[8] ?? 0)) * 60_000).toISOString();
  }
}

function lerLinhas(corpo: Record<string, unknown>, colunas: string[]): Linha[] {
  const { linhas } = corpo;
  if (!Array.isArray(linhas) || !linhas.length) throw new ErroCampo("tabela", "A tabela está vazia.");
  if (linhas.length > MAXIMO_LINHAS) throw new ErroCampo("tabela", `Envie no máximo ${MAXIMO_LINHAS} linhas por vez.`);
  return linhas.map((bruta, i) => {
    const { numero = i + 2, ...valores } = Object(bruta) as Record<string, unknown>;
    for (const [coluna, valor] of Object.entries(valores)) {
      // O nome da coluna pode ser um dado colado no lugar errado: não repete na resposta
      if (!colunas.includes(coluna)) throw new ErroCampo("tabela", `Há coluna que o painel não usa. Deixe só: ${colunas.join(", ")}.`);
      if (typeof valor !== "string") throw new ErroCampo("tabela", "Envio inválido.");
    }
    return new Linha(Number.isSafeInteger(numero) ? numero as number : i + 2, valores as Record<string, string>);
  });
}

function agrupar(linhas: Linha[], canal: string): Map<string, Linha[]> {
  const pedidos = new Map<string, Linha[]>();
  for (const linha of linhas) {
    const numero = linha.obrigatorio("pedido");
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(numero)) throw linha.erro("pedido", "use só o número do pedido.");
    const id = `${canal}:${numero}`;
    pedidos.set(id, [...(pedidos.get(id) ?? []), linha]);
  }
  return pedidos;
}

/** Valor do pedido inteiro: pode vir em uma linha ou repetido em todas, mas não pode divergir. */
function doPedido<T>(linhas: Linha[], coluna: string, ler: (linha: Linha) => T | null): T | null {
  let achado: T | null = null;
  for (const linha of linhas) {
    const valor = ler(linha);
    if (valor === null) continue;
    if (achado !== null && valor !== achado) throw linha.erro(coluna, "o mesmo pedido tem dois valores diferentes. O valor é do pedido inteiro.");
    achado = valor;
  }
  return achado;
}
const dinheiroDoPedido = (linhas: Linha[], coluna: string) => doPedido(linhas, coluna, (l) => l.dinheiro(coluna));

async function lerGravados(ctx: Contexto, ids: string[]) {
  const { results = [] } = await ctx.banco.prepare(
    "select id, receita, estornado, taxa_confirmada, frete_loja, enviado_em from pedidos where id in (select value from json_each(?))",
  ).bind(JSON.stringify(ids)).all<{ id: string; receita: number; estornado: number | null; taxa_confirmada: number | null; frete_loja: number | null; enviado_em: string | null }>();
  return new Map(results.map((p) => [p.id, p]));
}

const igual = (nome: string) => nome.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Peças do site pelo nome. Nome repetido no site fica de fora, porque não dá para saber qual é. */
async function pecasDoSite(ctx: Contexto): Promise<Map<string, string | null>> {
  const { results = [] } = await ctx.banco.prepare("select id, nome from pecas where instr(id, ':') = 0").all<{ id: string; nome: string }>();
  const porNome = new Map<string, string | null>();
  for (const { id, nome } of results) porNome.set(igual(nome), porNome.has(igual(nome)) ? null : id);
  return porNome;
}

async function importarPedidos(ctx: Contexto, canal: string, linhas: Linha[], email: string) {
  const grupos = agrupar(linhas, canal);
  const gravados = await lerGravados(ctx, [...grupos.keys()]);
  const doSite = await pecasDoSite(ctx);
  const pedidos = [...grupos].map(([id, doGrupo]) => {
    const primeira = doGrupo[0];
    const antes = gravados.get(id);
    const situacao = doPedido(doGrupo, "situacao", (l) => l.texto("situacao")?.toLowerCase() ?? null) as Situacao | null;
    if (!situacao || !SITUACOES.includes(situacao)) throw primeira.erro("situacao", `use ${SITUACOES.join(", ")}.`);
    const criado = doPedido(doGrupo, "criado_em", (l) => l.momento("criado_em"));
    const pagoEm = doPedido(doGrupo, "pago_em", (l) => l.momento("pago_em"));
    const enviadoEm = doPedido(doGrupo, "enviado_em", (l) => l.momento("enviado_em")) ?? antes?.enviado_em ?? null;
    if (!pagoEm && situacao !== "pendente" && situacao !== "cancelado") throw primeira.erro("pago_em", "falta a data do pagamento.");
    if (situacao === "cancelado" && enviadoEm) throw primeira.erro("situacao", "pedido que já foi enviado entra como devolvido, e não cancelado.");
    const criadoEm = criado ?? pagoEm;
    if (!criadoEm) throw primeira.erro("criado_em", "falta a data do pedido.");

    const itens = doGrupo.map((linha) => {
      const nome = linha.obrigatorio("peca");
      const unidades = linha.inteiro("quantidade", 1, 1000);
      if (unidades === null) throw linha.erro("quantidade", "falta preencher.");
      const porUnidade = linha.inteiro("pecas_por_unidade", 1, 20);
      if (porUnidade === null && /\bkit\b/i.test(nome)) throw linha.erro("pecas_por_unidade", "informe quantas peças vêm no kit.");
      const valor = linha.dinheiro("valor");
      if (valor === null) throw linha.erro("valor", "falta preencher.");
      return {
        pedido: id, peca: doSite.get(igual(nome)) ?? `${canal}:${igual(nome)}`, nome, tipo: tipoDaPeca(nome), serie: serieDaPeca(nome),
        variacao: linha.texto("variacao"), quantidade: unidades * (porUnidade ?? 1), valor,
      };
    // Ordem fixa: outro relatório pode trazer os itens trocados, e a marca de "voltou" é por linha
    }).sort((a, b) => a.peca.localeCompare(b.peca) || (a.variacao ?? "").localeCompare(b.variacao ?? "") || a.valor - b.valor)
      .map((item, linha) => ({ ...item, linha }));

    const receita = itens.reduce((total, i) => total + i.valor, 0);
    const estornado = dinheiroDoPedido(doGrupo, "estorno") ?? (antes?.estornado || (situacao === "devolvido" ? receita : 0));
    if (estornado > receita) throw primeira.erro("estorno", "é maior que o valor do pedido.");
    return {
      id, numero: id.slice(canal.length + 1), situacao, criadoEm, pagoEm, enviadoEm, receita, estornado,
      freteCliente: 0, // não passa pela loja
      freteLoja: dinheiroDoPedido(doGrupo, "frete_loja") ?? antes?.frete_loja ?? null,
      forma: null, parcelas: null,
      taxaConfirmada: dinheiroDoPedido(doGrupo, "taxas") ?? antes?.taxa_confirmada ?? null,
      itens,
    };
  });
  await gravarPedidos(ctx, pedidos, canal, email);
  return { gravados: pedidos.length, naoEncontrados: [] as string[] };
}

async function importarRepasses(ctx: Contexto, canal: string, linhas: Linha[], email: string) {
  const grupos = agrupar(linhas, canal);
  const gravados = await lerGravados(ctx, [...grupos.keys()]);
  const mudancas = [];
  for (const [id, doGrupo] of grupos) {
    const [taxas, frete, estorno] = ["taxas", "frete_loja", "estorno"].map((coluna) => dinheiroDoPedido(doGrupo, coluna));
    if (taxas === null && frete === null && estorno === null) throw doGrupo[0].erro("taxas", "preencha ao menos taxas, frete_loja ou estorno.");
    const pedido = gravados.get(id);
    if (!pedido) continue;
    if (estorno !== null && estorno > pedido.receita) throw doGrupo[0].erro("estorno", "é maior que o valor do pedido.");
    mudancas.push({ id, taxas, frete, estorno });
  }
  if (mudancas.length) {
    await ctx.banco.prepare(`
      update pedidos set taxa_confirmada = coalesce(json_extract(n.value, '$.taxas'), taxa_confirmada),
        frete_loja = coalesce(json_extract(n.value, '$.frete'), frete_loja), estornado = coalesce(json_extract(n.value, '$.estorno'), estornado),
        ajustado_por = ?, atualizado_em = ?, versao = versao + 1, lucro = null, pendencias = '[]'
      from json_each(?) n where pedidos.id = json_extract(n.value, '$.id')`,
    ).bind(email, ctx.agora().toISOString(), JSON.stringify(mudancas)).run();
    await recalcular(ctx, mudancas.map((m) => m.id));
  }
  return { gravados: mudancas.length, naoEncontrados: [...grupos.keys()].filter((id) => !gravados.has(id)).map((id) => id.slice(canal.length + 1)) };
}

async function importarVideos(ctx: Contexto, linhas: Linha[], email: string) {
  const hoje = diaDe(ctx.agora());
  const vistos = new Set<string>();
  const leituras = linhas.map((linha) => {
    let video;
    try {
      video = lerLink(linha.texto("link", 500));
    } catch {
      throw linha.erro("link", "use o endereço completo do vídeo, como https://www.tiktok.com/@perfil/video/7450000000000000001.");
    }
    if (vistos.has(video.id)) throw linha.erro("link", "este vídeo está repetido na tabela.");
    vistos.add(video.id);
    const publicadoEm = linha.momento("publicado_em");
    if (publicadoEm && diaDe(publicadoEm) > hoje) throw linha.erro("publicado_em", "a data está no futuro.");
    const views = linha.inteiro("views", 0, 1e12);
    if (views === null) throw linha.erro("views", "falta preencher.");
    const outras = ["curtidas", "comentarios", "compartilhamentos", "salvos"].map((m) => [m, linha.inteiro(m, 0, 1e12)]);
    return {
      id: `tiktok:${video.id}`, rede: "tiktok" as const, link: video.link, publicadoEm,
      titulo: linha.texto("titulo", 120), metricas: { views, ...Object.fromEntries(outras) },
    };
  });
  await gravarLeituras(ctx, leituras, email);
  return { gravados: leituras.length, naoEncontrados: [] as string[] };
}

export const importar: Rota = async (req, ctx, email) => {
  if (req.method !== "POST" || new URL(req.url).pathname !== "/api/importar") return null;
  const corpo = await lerCorpo(req);
  const tipo = String(corpo.tipo);
  if (!Object.hasOwn(COLUNAS, tipo)) throw new ErroCampo("tipo", "Escolha o que vai enviar.");
  const canal = String(corpo.canal);
  if (tipo !== "videos" && !Object.hasOwn(CANAIS, canal)) throw new ErroCampo("canal", "Escolha de onde vêm os dados.");
  const linhas = lerLinhas(corpo, COLUNAS[tipo]);
  const resultado = tipo === "videos" ? await importarVideos(ctx, linhas, email)
    : tipo === "repasses" ? await importarRepasses(ctx, canal, linhas, email)
    : await importarPedidos(ctx, canal, linhas, email);
  // Mostra em Hoje de quando são os dados que ninguém lê sozinho
  await ctx.banco.prepare(`
    insert into tarefas (fonte, proxima_em, ultima_ok) values (?, ?, ?)
    on conflict (fonte) do update set ultima_ok = excluded.ultima_ok`,
  ).bind(`importar-${tipo === "videos" ? "tiktok" : canal}`, NUNCA, ctx.agora().toISOString()).run();
  return json(resultado, 201);
};
