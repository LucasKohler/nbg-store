import type { Contexto, ResultadoBanco, Rota, Sentenca, Situacao } from "../tipos.ts";
import { serieDaPeca, tipoDaPeca } from "../classificar.ts";
import { diaDe, diaValido, inicioDoDia } from "../datas.ts";
import { gravarPedidos } from "../fontes/nuvemshop.ts";
import { ErroCampo, json, lerCorpo } from "../http.ts";
import { gravarLeituras } from "../medidas.ts";
import { CANAIS, CATALOGO, chaveDoNome, lerPecas, ligar } from "../pecas.ts";
import { recalcular } from "../recalculo.ts";
import { lerLink } from "./conteudo.ts";

/** Só estas colunas entram. Nome, endereço, telefone e documento do cliente não têm onde ser gravados. */
const COLUNAS: Record<string, string[]> = {
  pedidos: ["pedido", "situacao", "criado_em", "pago_em", "enviado_em", "peca", "variacao", "quantidade", "pecas_por_unidade", "valor", "taxas", "frete_loja", "estorno"],
  repasses: ["pedido", "taxas", "frete_loja", "estorno"],
  videos: ["link", "titulo", "publicado_em", "views", "curtidas", "comentarios", "compartilhamentos", "salvos"],
};
const MAXIMO_LINHAS = 200;
const SITUACOES = ["pendente", "pago", "enviado", "entregue", "cancelado", "devolvido"];
/** Telefone, documento, CEP ou e-mail colado em campo de texto. Nome de pessoa não dá para reconhecer. */
const PESSOAL = /(?:\d[\s().+/-]*){9}|\b\d{2}\.?\d{3}-?\d{3}\b|\S@\S+\.\S/;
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
  /** Texto que fica gravado como veio. O erro não repete o valor. */
  livre(coluna: string, maximo: number): string | null {
    const valor = this.texto(coluna, 500);
    if (valor && PESSOAL.test(valor)) throw this.erro(coluna, "parece ter telefone, documento, CEP ou e-mail. Dados de clientes não entram aqui.");
    if (valor && valor.length > maximo) throw this.erro(coluna, `use até ${maximo} letras.`);
    return valor;
  }
  obrigatorio(coluna: string, valor = this.texto(coluna)): string {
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
  momento(coluna: string, agora: Date): string | null {
    const valor = this.texto(coluna);
    if (valor === null) return null;
    const p = /^(?:(\d{4})-(\d{2})-(\d{2})|(\d{2})\/(\d{2})\/(\d{4}))(?:[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?)?$/.exec(valor);
    const dia = p && (p[1] ? `${p[1]}-${p[2]}-${p[3]}` : `${p[6]}-${p[5]}-${p[4]}`);
    if (!p || !diaValido(dia)) throw this.erro(coluna, "use a data como 2026-12-20 13:05 ou 20/12/2026.");
    const momento = new Date(Date.parse(inicioDoDia(dia)) + ((Number(p[7] ?? 0) * 60 + Number(p[8] ?? 0)) * 60 + Number(p[9] ?? 0)) * 1000);
    if (momento > agora) throw this.erro(coluna, "a data está no futuro.");
    return momento.toISOString();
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

interface Item { peca: string; variacao: string | null; quantidade: number; valor: number }
interface ItemGravado extends Item { linha: number; voltou: number }
interface Gravado {
  id: string; versao: number; situacao: Situacao; criado_em: string; pago_em: string | null; enviado_em: string | null;
  receita: number; estornado: number | null; taxa_confirmada: number | null; frete_loja: number | null;
}

function consultarGravados(ctx: Contexto, ids: string[]): Sentenca[] {
  const lista = JSON.stringify(ids);
  return [
    ctx.banco.prepare("select * from pedidos where id in (select value from json_each(?))").bind(lista),
    ctx.banco.prepare(`
      select pedido_id, linha, peca_id as peca, variacao, quantidade, valor, voltou from itens
      where pedido_id in (select value from json_each(?)) order by linha`).bind(lista),
  ];
}

function montarGravados([pedidos, itens]: ResultadoBanco[]) {
  const dosPedidos = (itens.results ?? []) as unknown as (ItemGravado & { pedido_id: string })[];
  return new Map(((pedidos.results ?? []) as unknown as Gravado[])
    .map((p) => [p.id, { ...p, itens: dosPedidos.filter((i) => i.pedido_id === p.id) }]));
}

/**
 * Número da linha de cada item. O item já gravado mantém o dele, onde quer que venha na tabela, e com ele a marca de "voltou".
 * Nulo = falta na tabela uma peça que o pedido já tinha.
 */
function numerar(novos: Item[], gravados: ItemGravado[], trocar: boolean): number[] | null {
  const mesma = (a: Item, b: Item) => a.peca === b.peca && a.variacao === b.variacao;
  const criterios = [
    (a: Item, b: Item) => mesma(a, b) && a.quantidade === b.quantidade && a.valor === b.valor,
    (a: Item, b: Item) => mesma(a, b) && a.quantidade === b.quantidade,
    ...(trocar ? [mesma] : []),
  ];
  const livres = [...gravados];
  const linhas = novos.map(() => -1);
  for (const igual of criterios) {
    novos.forEach((novo, i) => {
      const achado = linhas[i] < 0 ? livres.findIndex((g) => igual(novo, g)) : -1;
      if (achado >= 0) linhas[i] = livres.splice(achado, 1)[0].linha;
    });
  }
  if (livres.length && !trocar) return null;
  let proxima = Math.max(-1, ...gravados.map((g) => g.linha)) + 1;
  return linhas.map((linha) => (linha < 0 ? proxima++ : linha));
}

/**
 * Com linhas iguais em peça e variação, não dá para saber para qual delas vai a devolução já marcada.
 * Sem trocar a lista a quantidade não muda, e ela também distingue as linhas.
 */
function voltaIncerta(novos: Item[], gravados: ItemGravado[], trocar: boolean): boolean {
  return gravados.some((marcado) => {
    if (!marcado.voltou) return false;
    const [antes, depois] = [gravados, novos].map((lista) => (lista as Item[])
      .filter((i) => i.peca === marcado.peca && i.variacao === marcado.variacao && (trocar || i.quantidade === marcado.quantidade)).map((i) => `${i.quantidade} ${i.valor}`).sort());
    return depois.length > 0 && (antes.length > 1 || depois.length > 1) && antes.join() !== depois.join();
  });
}

async function importarPedidos(ctx: Contexto, canal: string, linhas: Linha[], email: string, trocar: boolean) {
  const grupos = agrupar(linhas, canal);
  const { catalogo, doSite, trocas, outras } = await lerPecas(ctx, consultarGravados(ctx, [...grupos.keys()]));
  const gravados = montarGravados(outras);
  const pedidos = [...grupos].map(([id, doGrupo]) => {
    const primeira = doGrupo[0];
    const antes = gravados.get(id);
    const informada = doPedido(doGrupo, "situacao", (l) => l.texto("situacao")?.toLowerCase() ?? null);
    if (!informada || !SITUACOES.includes(informada)) throw primeira.erro("situacao", `use ${SITUACOES.join(", ")}.`);
    const situacao = (informada === "entregue" ? "enviado" : informada) as Situacao;
    const data = (coluna: string) => doPedido(doGrupo, coluna, (l) => l.momento(coluna, ctx.agora()));
    const pagoEm = data("pago_em") ?? antes?.pago_em ?? null;
    const enviadoEm = data("enviado_em") ?? antes?.enviado_em ?? null;
    if (!pagoEm && situacao !== "pendente" && situacao !== "cancelado") throw primeira.erro("pago_em", "falta a data do pagamento.");
    if (situacao === "cancelado" && enviadoEm) throw primeira.erro("situacao", "pedido que já foi enviado entra como devolvido, e não cancelado.");
    const criadoEm = data("criado_em") ?? antes?.criado_em ?? pagoEm;
    if (!criadoEm) throw primeira.erro("criado_em", "falta a data do pedido.");

    const lidos = doGrupo.map((linha) => {
      const nome = linha.obrigatorio("peca", linha.livre("peca", 200));
      const unidades = linha.inteiro("quantidade", 1, 1000);
      if (unidades === null) throw linha.erro("quantidade", "falta preencher.");
      const porUnidade = linha.inteiro("pecas_por_unidade", 1, 20);
      if (porUnidade === null && /\bkit\b/i.test(nome)) throw linha.erro("pecas_por_unidade", "informe quantas peças vêm no kit.");
      const valor = linha.dinheiro("valor");
      if (valor === null) throw linha.erro("valor", "falta preencher.");
      return {
        pedido: id, peca: doSite.get(chaveDoNome(nome)) ?? `${canal}:${chaveDoNome(nome)}`, nome, tipo: tipoDaPeca(nome), serie: serieDaPeca(nome),
        variacao: linha.livre("variacao", 60), quantidade: unidades * (porUnidade ?? 1), valor,
      };
    });
    const jaTinha = (antes?.itens ?? []).map((i) => ({ ...i, peca: trocas.get(i.peca) ?? i.peca }));
    if (voltaIncerta(lidos, jaTinha, trocar)) {
      throw primeira.erro("peca", "há mais de uma linha desta peça e uma devolução marcada nela. Zere a devolução no pedido antes de mudar valores ou quantidades.");
    }
    const numeros = numerar(lidos, jaTinha, trocar);
    if (!numeros) {
      throw primeira.erro("peca", "o pedido já está no painel com outras peças, variações ou quantidades. Envie todas as linhas dele ou escolha trocar a lista de peças.");
    }
    const itens = lidos.map((item, i) => ({ ...item, linha: numeros[i] }));

    const receita = itens.reduce((total, i) => total + i.valor, 0);
    // Devolução sem o valor do estorno fica incompleta: nem zero nem o pedido inteiro são supostos
    const guardado = antes && (situacao !== "devolvido" || antes.situacao === "devolvido" || antes.estornado) ? antes.estornado : null;
    const estornado = dinheiroDoPedido(doGrupo, "estorno") ?? guardado ?? (situacao === "devolvido" ? null : 0);
    if (estornado !== null && estornado > receita) throw primeira.erro("estorno", "é maior que o valor do pedido.");
    return {
      id, numero: id.slice(canal.length + 1), situacao, criadoEm, pagoEm, enviadoEm, entregue: situacao === "enviado" ? informada === "entregue" : null, receita, estornado,
      freteCliente: 0, // não passa pela loja
      freteLoja: dinheiroDoPedido(doGrupo, "frete_loja") ?? antes?.frete_loja ?? null,
      forma: null, parcelas: null,
      taxaConfirmada: dinheiroDoPedido(doGrupo, "taxas") ?? antes?.taxa_confirmada ?? null,
      itens,
    };
  });
  await gravarPedidos(ctx, pedidos, canal, email, [travar(ctx, [...grupos.keys()], gravados, catalogo), ...ligar(ctx, trocas)]);
  return { gravados: pedidos.length, naoEncontrados: [] as string[] };
}

/** Primeira sentença do lote: se algum pedido ou o catálogo mudou desde a leitura, o canal vazio derruba tudo. */
function travar(ctx: Contexto, ids: string[], gravados: Map<string, Gravado>, catalogo: string | null = null): Sentenca {
  const versoes = JSON.stringify(ids.map((id) => ({ id, versao: gravados.get(id)?.versao ?? null })));
  return ctx.banco.prepare(`
    insert into pedidos (id) select 'conflito' from json_each(?1) n left join pedidos p on p.id = json_extract(n.value, '$.id')
    where p.versao is not json_extract(n.value, '$.versao') or ${CATALOGO} <> ?2`).bind(versoes, catalogo);
}

/** Lê e grava de novo quando a trava acusa mudança. Na terceira vez, desiste sem gravar nada. */
async function semConflito<T>(importar: () => Promise<T>): Promise<T> {
  for (let vez = 1; ; vez++) {
    try {
      return await importar();
    } catch (erro) {
      if (vez === 3 || !(erro instanceof Error && /constraint/i.test(erro.message))) throw erro;
    }
  }
}

async function importarRepasses(ctx: Contexto, canal: string, linhas: Linha[], email: string) {
  const grupos = agrupar(linhas, canal);
  const gravados = montarGravados(await ctx.banco.batch(consultarGravados(ctx, [...grupos.keys()])));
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
    await ctx.banco.batch([travar(ctx, [...grupos.keys()], gravados), ctx.banco.prepare(`
      update pedidos set taxa_confirmada = coalesce(json_extract(n.value, '$.taxas'), taxa_confirmada),
        frete_loja = coalesce(json_extract(n.value, '$.frete'), frete_loja), estornado = coalesce(json_extract(n.value, '$.estorno'), estornado),
        ajustado_por = ?, atualizado_em = ?, versao = versao + 1, lucro = null, pendencias = '[]'
      from json_each(?) n where pedidos.id = json_extract(n.value, '$.id')`,
    ).bind(email, ctx.agora().toISOString(), JSON.stringify(mudancas))]);
    await recalcular(ctx, mudancas.map((m) => m.id));
  }
  return { gravados: mudancas.length, naoEncontrados: [...grupos.keys()].filter((id) => !gravados.has(id)).map((id) => id.slice(canal.length + 1)) };
}

async function importarVideos(ctx: Contexto, linhas: Linha[], email: string) {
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
    const publicadoEm = linha.momento("publicado_em", ctx.agora());
    const views = linha.inteiro("views", 0, 1e12);
    if (views === null) throw linha.erro("views", "falta preencher.");
    const outras = ["curtidas", "comentarios", "compartilhamentos", "salvos"].map((m) => [m, linha.inteiro(m, 0, 1e12)]);
    return {
      id: `tiktok:${video.id}`, rede: "tiktok" as const, link: video.link, publicadoEm,
      titulo: linha.livre("titulo", 120), metricas: { views, ...Object.fromEntries(outras) },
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
    : tipo === "repasses" ? await semConflito(() => importarRepasses(ctx, canal, linhas, email))
    : await semConflito(() => importarPedidos(ctx, canal, linhas, email, corpo.trocar === true));
  // Mostra em Hoje de quando são os dados que ninguém lê sozinho
  await ctx.banco.prepare(`
    insert into tarefas (fonte, proxima_em, ultima_ok) values (?, ?, ?)
    on conflict (fonte) do update set ultima_ok = excluded.ultima_ok`,
  ).bind(`importar-${tipo === "videos" ? "tiktok" : canal}`, NUNCA, ctx.agora().toISOString()).run();
  return json(resultado, 201);
};
