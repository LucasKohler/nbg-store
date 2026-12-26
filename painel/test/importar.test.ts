import assert from "node:assert/strict";
import { test } from "node:test";
import { EMAIL, cadastrarCustos, pedidoLoja, preparar } from "./apoio.ts";
import { gravarPedidos, produtos, traduzirPedido } from "../src/fontes/nuvemshop.ts";
import { executarCiclo } from "../src/fila.ts";
import { TAREFAS } from "../src/tarefas.ts";

const linha = (mudar = {}) => ({
  pedido: "2412ABC", situacao: "pago", criado_em: "2026-12-10 09:00", pago_em: "10/12/2026 09:05", peca: "Camiseta Goku - Dragon Ball",
  variacao: "P / Preta", quantidade: "1", valor: "R$ 89,90", taxas: "20,00", frete_loja: "0", ...mudar,
});
function comCustos() {
  const t = preparar();
  cadastrarCustos(t.banco);
  return t;
}
type Teste = ReturnType<typeof preparar>;
const enviar = (t: Teste, linhas: unknown, tipo = "pedidos", canal = "shopee") => t.pedir("/api/importar", { corpo: { tipo, canal, linhas } });
const pedido = (t: Teste, id = "shopee:2412ABC") => t.banco.um("select * from pedidos where id = ?", id);

test("pedido da Shopee entra com canal, autor, data de São Paulo e lucro", async () => {
  const t = comCustos();
  const r = await enviar(t, [linha()]);
  assert.deepEqual([r.status, r.dados], [201, { gravados: 1, naoEncontrados: [] }]);
  const p = pedido(t);
  // 89,90 - 20,00 de taxas - 35,00 da peça - 7,50 da embalagem - 3,60 de imposto
  assert.deepEqual([p.canal, p.numero, p.receita, p.lucro, p.ajustado_por, p.pago_em], ["shopee", "2412ABC", 8990, 2380, EMAIL, "2026-12-10T12:05:00.000Z"]);
  const { dados } = await t.pedir("/api/pedidos/shopee%3A2412ABC");
  assert.deepEqual([dados.canal, dados.lucro], ["shopee", 2380]);
});

test("enviar de novo não duplica, e campo vazio não apaga o que já havia", async () => {
  const t = comCustos();
  await enviar(t, [linha({ estorno: "5,00" })]);
  await enviar(t, [linha({ situacao: "enviado", enviado_em: "2026-12-12", taxas: "", frete_loja: "" })]);
  await enviar(t, [linha({ situacao: "enviado", taxas: "" })]);
  const p = pedido(t);
  assert.deepEqual([p.situacao, p.taxa_confirmada, p.frete_loja, p.estornado, p.enviado_em], ["enviado", 2000, 0, 500, "2026-12-12T03:00:00.000Z"]);
  assert.equal(t.banco.um("select count(*) n from pedidos").n, 1);
  assert.equal(t.banco.um("select count(*) n from itens").n, 1);
});

test("itens em outra ordem mantêm a peça que voltou", async () => {
  const t = comCustos();
  const outra = linha({ peca: "Camiseta Vegeta - Dragon Ball" });
  await enviar(t, [linha(), outra]);
  t.banco.todos("update itens set voltou = 1 where peca_id like '%goku%' returning 1");
  await enviar(t, [outra, linha()]);
  assert.deepEqual(t.banco.todos("select peca_id, voltou from itens order by peca_id"), [
    { peca_id: "shopee:camiseta goku - dragon ball", voltou: 1 }, { peca_id: "shopee:camiseta vegeta - dragon ball", voltou: 0 }]);
});

test("repasse completa só os valores informados e lista o que não achou", async () => {
  const t = comCustos();
  await enviar(t, [linha({ taxas: "", frete_loja: "" })]);
  assert.deepEqual([pedido(t).lucro, JSON.parse(pedido(t).pendencias).sort()], [null, ["frete", "taxa"]]);
  const r = await enviar(t, [{ pedido: "2412ABC", taxas: "20,00", frete_loja: "0" }, { pedido: "999", taxas: "1" }], "repasses");
  assert.deepEqual(r.dados, { gravados: 1, naoEncontrados: ["999"] });
  assert.equal(pedido(t).lucro, 2380);
  await enviar(t, [{ pedido: "2412ABC", taxas: "10" }], "repasses");
  assert.deepEqual([pedido(t).taxa_confirmada, pedido(t).frete_loja, pedido(t).lucro], [1000, 0, 3380]);
});

test("a taxa do Nuvem Pago não entra em pedido de marketplace", async () => {
  const t = comCustos();
  for (const regra of ["pix", "outro"]) t.banco.todos("insert into taxas (canal, regra, percentual, fixo, vale_desde, criado_por, criado_em) values ('site', ?, 99, 0, '2026-01-01', 'teste', '2026-01-01') returning id", regra);
  await enviar(t, [linha({ taxas: "" })]);
  assert.deepEqual([pedido(t).lucro, pedido(t).taxa_estimada, pedido(t).pendencias], [null, null, '["taxa"]']);
});

test("linha errada recusa o lote inteiro e diz onde está o erro", async () => {
  const casos: [object, RegExp][] = [
    [{ valor: "oitenta" }, /Linha 3, coluna valor/], [{ valor: "-10,00" }, /coluna valor/], [{ valor: "" }, /coluna valor/],
    [{ quantidade: "0" }, /coluna quantidade/], [{ quantidade: "1.5" }, /coluna quantidade/], [{ pago_em: "31/02/2026" }, /coluna pago_em/],
    [{ pago_em: "" }, /coluna pago_em/], [{ situacao: "ok" }, /coluna situacao/], [{ pedido: "Rua A, 10" }, /coluna pedido/], [{ peca: " " }, /coluna peca/],
    [{ estorno: "100,00" }, /coluna estorno/], [{ situacao: "cancelado", enviado_em: "2026-12-11" }, /devolvido/],
    [{ peca: "Kit 2 Camisetas" }, /coluna pecas_por_unidade/],
  ];
  for (const [mudar, mensagem] of casos) {
    const t = comCustos();
    const r = await enviar(t, [linha({ pedido: "BOM1" }), linha(mudar)]);
    assert.equal(r.status, 400, JSON.stringify(mudar));
    assert.match(r.dados.mensagem, mensagem);
    assert.equal(t.banco.um("select count(*) n from pedidos").n, 0);
  }
  const t = comCustos();
  assert.match((await enviar(t, [linha(), linha({ peca: "Outra", taxas: "21,00" })])).dados.mensagem, /dois valores diferentes/);
});

test("coluna com dado de cliente é recusada sem aparecer na resposta nem no banco", async () => {
  const t = comCustos();
  const r = await enviar(t, [linha({ "Maria da Silva": "Rua das Flores" })]);
  assert.equal(r.status, 400);
  assert.doesNotMatch(JSON.stringify(r.dados) + t.banco.despejo(), /Maria|Flores/);
});

test("envio malformado, canal desconhecido e origem errada são recusados", async () => {
  const t = comCustos();
  for (const linhas of [undefined, [], [null], [{ pedido: 5 }], Array(201).fill(linha())]) assert.equal((await enviar(t, linhas)).status, 400);
  assert.equal((await enviar(t, [linha()], "pedidos", "site")).status, 400);
  assert.equal((await enviar(t, [linha()], "toString")).status, 400);
  assert.equal((await t.pedir("/api/importar", { corpo: {}, origem: "https://outro.exemplo" })).status, 403);
  assert.equal((await t.pedir("/api/importar", { corpo: {}, token: null })).status, 403);
  assert.equal((await t.pedir("/api/pedidos?canal=x")).status, 400);
});

test("o kit conta o custo de todas as peças", async () => {
  const t = comCustos();
  await enviar(t, [linha({ peca: "Kit 2 Camisetas - Naruto", quantidade: "2", pecas_por_unidade: "2", valor: "300" })]);
  assert.deepEqual([t.banco.um("select quantidade from itens").quantidade, pedido(t).pendencias], [4, '["tipo"]']);
  const id = t.banco.um("select id from pecas").id;
  assert.equal((await t.pedir(`/api/ajustes/pecas/${encodeURIComponent(id)}`, { corpo: { tipo: "tradicional" } })).status, 200);
  for (let i = 0; i < 5; i++) { await executarCiclo(t.ctx, TAREFAS.filter((x) => x.fonte === "recalculo")); t.avancar(15); }
  // 300 - 20 de taxas - 4 x 35 - 7,50 - 12 de imposto
  assert.equal(pedido(t).lucro, 12050);
});

test("peça de mesmo nome soma os canais, e os filtros separam", async () => {
  const t = comCustos();
  await gravarPedidos(t.ctx, [traduzirPedido(pedidoLoja())]);
  await enviar(t, [linha({ peca: "camiseta  GOKU - Dragon Ball" })]);
  await enviar(t, [linha({ pedido: "777" })], "pedidos", "tiktok_shop");
  assert.deepEqual(t.banco.todos("select distinct peca_id from itens"), [{ peca_id: "11" }]);
  const resumo = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual(resumo.canais.map((c: any) => [c.canal, c.pedidos]), [["site", 1], ["shopee", 1], ["tiktok_shop", 1]]);
  assert.ok(resumo.envios.find((e: any) => e.nome === "Shopee").ultimo);
  assert.equal(resumo.envios.find((e: any) => e.nome === "Vídeos do TikTok").ultimo, null);
  const lista = (await t.pedir("/api/pedidos?canal=shopee")).dados;
  assert.deepEqual(lista.pedidos.map((p: any) => p.id), ["shopee:2412ABC"]);
  const quantas = async (filtro: string) => JSON.stringify((await t.pedir(`/api/produtos?${filtro}`)).dados);
  assert.notEqual(await quantas("canal=shopee"), await quantas(""));
});

test("vários vídeos entram de uma vez, e repetido ou link curto é recusado", async () => {
  const t = preparar();
  const video = (n: number, mudar = {}) => ({ link: `https://www.tiktok.com/@nbgstore.br/video/745000000000000000${n}`, views: "1.234", curtidas: "", ...mudar });
  assert.equal((await enviar(t, [video(1), video(2, { curtidas: "0", salvos: "3" })], "videos", "tiktok")).dados.gravados, 2);
  assert.deepEqual(t.banco.todos("select views, curtidas, salvos, digitado_por, dia from medidas order by post_id"), [
    { views: 1234, curtidas: null, salvos: null, digitado_por: EMAIL, dia: "2026-12-20" },
    { views: 1234, curtidas: 0, salvos: 3, digitado_por: EMAIL, dia: "2026-12-20" }]);
  for (const linhas of [[video(1), video(1)], [video(1, { link: "https://vm.tiktok.com/ZM123/" })], [video(1, { views: "1,2 mil" })], [video(1, { publicado_em: "2026-12-25" })]]) {
    assert.equal((await enviar(t, linhas, "videos", "tiktok")).status, 400);
  }
});

test("pedido aguardando pagamento não aparece como conta em andamento", async () => {
  const t = comCustos();
  await enviar(t, [linha({ situacao: "pendente", pago_em: "" })]);
  assert.equal((await t.pedir("/api/pedidos/shopee:2412ABC")).dados.refazendo, false);
});

const itens = (t: Teste) => t.banco.todos("select peca_id, variacao, quantidade, valor, voltou from itens order by variacao, peca_id");
const trocar = (t: Teste, linhas: unknown) => t.pedir("/api/importar", { corpo: { tipo: "pedidos", canal: "shopee", linhas, trocar: true } });

test("reenvio sem todas as peças é recusado, e trocar a lista é uma escolha", async () => {
  const t = comCustos();
  const outra = linha({ peca: "Camiseta Vegeta - Dragon Ball", valor: "60" });
  await enviar(t, [linha(), outra]);
  t.banco.todos("update itens set voltou = 1 where peca_id like '%vegeta%' returning 1");
  const antes = t.banco.despejo();
  for (const linhas of [[linha()], [linha({ variacao: "" }), outra], [linha({ quantidade: "2" }), outra]]) {
    const r = await enviar(t, linhas);
    assert.deepEqual([r.status, /Envie todas as linhas/.test(r.dados.mensagem)], [400, true]);
    assert.equal(t.banco.despejo(), antes);
  }
  assert.equal((await trocar(t, [outra])).status, 201);
  assert.equal(pedido(t).receita, 6000);
  assert.deepEqual(itens(t).map((i) => [i.peca_id, i.voltou]), [["shopee:camiseta vegeta - dragon ball", 1]]);
});

test("a marca de volta segue a variação, mesmo com outra ordem e peça nova", async () => {
  const t = comCustos();
  const [m, p] = [linha({ variacao: "M" }), linha({ variacao: "P" })];
  await enviar(t, [m, p]);
  t.banco.todos("update itens set voltou = 1 where variacao = 'P' returning 1");
  assert.equal((await enviar(t, [linha({ variacao: "G" }), p, m])).status, 201);
  assert.deepEqual(itens(t).map((i) => [i.variacao, i.voltou]), [["G", 0], ["M", 0], ["P", 1]]);
});

test("estorno corrigido para zero continua zero no reenvio", async () => {
  const t = comCustos();
  const devolvido = linha({ situacao: "devolvido", enviado_em: "2026-12-11" });
  await enviar(t, [linha()]);
  await enviar(t, [devolvido]);
  assert.deepEqual([pedido(t).estornado, pedido(t).lucro, pedido(t).pendencias], [null, null, '["estorno"]']);
  await enviar(t, [{ pedido: "2412ABC", estorno: "0" }], "repasses");
  await enviar(t, [devolvido]);
  assert.equal(pedido(t).estornado, 0);
});

test("data em branco no reenvio mantém a que estava gravada", async () => {
  const t = comCustos();
  await enviar(t, [linha({ criado_em: "2026-12-10", pago_em: "2026-12-11" })]);
  await enviar(t, [linha({ criado_em: "", pago_em: "2026-12-11" })]);
  assert.equal(pedido(t).criado_em, "2026-12-10T03:00:00.000Z");
  await enviar(t, [linha({ situacao: "cancelado", criado_em: "", pago_em: "" })]);
  assert.deepEqual([pedido(t).situacao, pedido(t).criado_em, pedido(t).pago_em], ["cancelado", "2026-12-10T03:00:00.000Z", "2026-12-11T03:00:00.000Z"]);
});

test("vídeo reenviado no mesmo dia mantém as métricas que vieram vazias", async () => {
  const t = preparar();
  const video = (mudar: object) => [{ link: "https://www.tiktok.com/@nbgstore.br/video/7450000000000000001", ...mudar }];
  await enviar(t, video({ views: "100", curtidas: "20" }), "videos", "tiktok");
  await enviar(t, video({ views: "150" }), "videos", "tiktok");
  assert.deepEqual(t.banco.todos("select views, curtidas from medidas"), [{ views: 150, curtidas: 20 }]);
});

test("telefone, documento, CEP e e-mail em campo de texto são recusados", async () => {
  for (const dado of ["(11) 98765-4321", "11987654321", "123.456.789-09", "01310-100", "01310100", "01.310-100", "maria@exemplo.com"]) {
    for (const coluna of ["variacao", "peca"]) {
      const t = comCustos();
      const r = await enviar(t, [linha({ [coluna]: `P ${dado}` })]);
      assert.equal(r.status, 400, dado);
      assert.ok(!(JSON.stringify(r.dados) + t.banco.despejo()).includes(dado));
    }
  }
  const t = comCustos();
  assert.equal((await enviar(t, [linha({ peca: "Camiseta 100% Algodão 2026 - Street Fighter 6" })])).status, 201);
});

test("repasse gravado no meio da importação não é desfeito", async () => {
  const t = comCustos();
  await enviar(t, [linha()]);
  const { banco } = t;
  const original = banco.batch.bind(banco);
  let mudou = false;
  banco.batch = async (sentencas) => {
    // Entre a leitura do pedido e a gravação dele
    if (!mudou && sentencas.some((s: any) => /insert into pedidos/.test(s.sql))) {
      mudou = true;
      assert.equal((await enviar(t, [{ pedido: "2412ABC", taxas: "30,00" }], "repasses")).status, 201);
    }
    return original(sentencas);
  };
  assert.equal((await enviar(t, [linha({ taxas: "" })])).status, 201);
  assert.deepEqual([mudou, pedido(t).taxa_confirmada, pedido(t).lucro], [true, 3000, 1380]);
});

test("peça importada antes do catálogo passa a ser a do site, com o tipo e o custo dela", async () => {
  const t = comCustos();
  const kit = linha({ peca: "Kit 2 Camisetas - Naruto", pecas_por_unidade: "2" });
  await enviar(t, [kit]);
  const id = "shopee:kit 2 camisetas - naruto";
  await t.pedir(`/api/ajustes/pecas/${encodeURIComponent(id)}`, { corpo: { tipo: "tradicional" } });
  assert.equal((await t.pedir("/api/ajustes/custos", { corpo: { alvo: `peca:${id}`, valor: 1000, valeDesde: "2026-01-01" } })).status, 201);
  t.banco.todos("update itens set voltou = 1 returning 1");
  t.rede = () => ({ corpo: [{ id: 77, name: { pt: "Kit 2 Camisetas - Naruto" }, handle: { pt: "kit-naruto" } }] });
  await produtos.executar(t.ctx, null);
  assert.deepEqual(t.banco.todos("select id, tipo from pecas"), [{ id: "77", tipo: "tradicional" }]);
  assert.equal(pedido(t).lucro, null);
  await executarCiclo(t.ctx, TAREFAS.filter((x) => x.fonte === "recalculo"));
  // 89,90 - 20 - 10 (uma das duas voltou) - 7,50 - 3,60
  assert.equal(pedido(t).lucro, 4880);
  assert.equal((await enviar(t, [kit])).status, 201);
  assert.deepEqual(itens(t).map((i) => [i.peca_id, i.voltou]), [["77", 1]]);
});

test("data no futuro é recusada", async () => {
  const t = comCustos();
  for (const coluna of ["criado_em", "pago_em", "enviado_em"]) {
    assert.match((await enviar(t, [linha({ [coluna]: "2026-12-21" })])).dados.mensagem, /futuro/);
  }
  assert.equal(pedido(t), undefined);
});

/** Roda `mexer` uma vez, entre a leitura e a gravação que tem `trecho`. */
function noMeio(t: Teste, trecho: RegExp, mexer: () => Promise<unknown>) {
  const original = t.banco.batch.bind(t.banco);
  let feito = false;
  t.banco.batch = async (sentencas) => {
    if (!feito && sentencas.some((s: any) => trecho.test(s.sql))) {
      feito = true;
      await mexer();
    }
    return original(sentencas);
  };
  return () => feito;
}
const catalogo = (t: Teste, nome: string) => {
  t.rede = () => ({ corpo: [{ id: 77, name: { pt: nome }, handle: { pt: "peca" } }] });
  return produtos.executar(t.ctx, null);
};

test("trocar a lista não passa a devolução para outra linha da mesma peça", async () => {
  const t = comCustos();
  await enviar(t, [linha({ valor: "100" }), linha({ quantidade: "2", valor: "180" })]);
  t.banco.todos("update itens set voltou = 1 where quantidade = 1 returning 1");
  const r = await trocar(t, [linha({ quantidade: "2", valor: "100" })]);
  assert.deepEqual([r.status, /Zere a devolução/.test(r.dados.mensagem)], [400, true]);
  assert.deepEqual(itens(t).map((i) => [i.quantidade, i.voltou]).sort(), [[1, 1], [2, 0]]);
  assert.equal((await trocar(t, [linha({ valor: "100" }), linha({ quantidade: "2", valor: "180" }), linha({ variacao: "M" })])).status, 201);
  assert.equal(itens(t).find((i) => i.quantidade === 1 && i.variacao !== "M")!.voltou, 1);
});

test("lote recusado não junta peças nem mexe em nada", async () => {
  const t = comCustos();
  await enviar(t, [linha()]);
  await gravarPedidos(t.ctx, [traduzirPedido(pedidoLoja())]);
  const antes = t.banco.despejo();
  assert.equal((await enviar(t, [linha({ pedido: "OUTRO", valor: "x" })])).status, 400);
  assert.equal(t.banco.despejo(), antes);
  // O reenvio reconhece a peça antiga como a do site e só então junta
  t.banco.todos("update itens set voltou = 1 where pedido_id like 'shopee%' returning 1");
  assert.equal((await enviar(t, [linha()])).status, 201);
  assert.deepEqual(t.banco.todos("select peca_id, voltou from itens where pedido_id like 'shopee%'"), [{ peca_id: "11", voltou: 1 }]);
});

test("ajustes diferentes em dois canais: vale o último custo, e o tipo fica o do site", async () => {
  const t = comCustos();
  for (const [canal, tipo, valor] of [["tiktok_shop", "oversized", 3500], ["shopee", "samurai", 2000]] as const) {
    await enviar(t, [linha()], "pedidos", canal);
    const id = `${canal}:camiseta goku - dragon ball`;
    await t.pedir(`/api/ajustes/pecas/${encodeURIComponent(id)}`, { corpo: { tipo } });
    await t.pedir("/api/ajustes/custos", { corpo: { alvo: `peca:${id}`, valor, valeDesde: "2026-01-01" } });
  }
  await catalogo(t, "Camiseta Goku - Dragon Ball");
  assert.deepEqual(t.banco.todos("select id, tipo, tipo_manual from pecas"), [{ id: "77", tipo: "tradicional", tipo_manual: 0 }]);
  await executarCiclo(t.ctx, TAREFAS.filter((x) => x.fonte === "recalculo"));
  // 89,90 - 20 - 20 da peça - 7,50 - 3,60
  assert.deepEqual(t.banco.todos("select lucro from pedidos"), [{ lucro: 3880 }, { lucro: 3880 }]);
});

test("catálogo que chega no meio da importação não deixa a peça separada", async () => {
  const t = comCustos();
  const mexeu = noMeio(t, /insert into pedidos/, () => catalogo(t, "Camiseta Goku - Dragon Ball"));
  assert.equal((await enviar(t, [linha()])).status, 201);
  assert.deepEqual([mexeu(), itens(t).map((i) => i.peca_id)], [true, ["77"]]);
});

test("estorno do repasse é conferido com o valor atual do pedido", async () => {
  const t = comCustos();
  await enviar(t, [linha({ valor: "100" })]);
  const mexeu = noMeio(t, /set taxa_confirmada = coalesce/, () => enviar(t, [linha({ valor: "60" })]));
  const r = await enviar(t, [{ pedido: "2412ABC", estorno: "80" }], "repasses");
  assert.deepEqual([mexeu(), r.status, pedido(t).receita, pedido(t).estornado], [true, 400, 6000, 0]);
});

test("hora que ainda não chegou hoje é recusada", async () => {
  const t = comCustos(); // meio-dia em São Paulo
  assert.match((await enviar(t, [linha({ pago_em: "2026-12-20 12:01" })])).dados.mensagem, /futuro/);
  assert.match((await enviar(t, [linha({ pago_em: "2026-12-20 12:00:45" })])).dados.mensagem, /futuro/);
  assert.equal((await enviar(t, [linha({ pago_em: "2026-12-20 12:00" })])).status, 201);
});

test("peça ligada ao site entre as leituras não recusa um reenvio completo", async () => {
  const t = comCustos();
  await enviar(t, [linha()]);
  const mexeu = noMeio(t, /select \* from pedidos/, () => catalogo(t, "Camiseta Goku - Dragon Ball"));
  assert.deepEqual([(await enviar(t, [linha()])).status, mexeu(), itens(t).map((i) => i.peca_id)], [201, true, ["77"]]);
});

test("peça do site que muda de nome no mesmo instante também é percebida", async () => {
  const t = comCustos();
  await catalogo(t, "Camiseta Vegeta - Dragon Ball");
  noMeio(t, /insert into pedidos/, () => catalogo(t, "Camiseta Goku - Dragon Ball"));
  await enviar(t, [linha()]);
  assert.deepEqual(itens(t).map((i) => i.peca_id), ["77"]);
});

test("pedido que entra no meio do repasse também recebe os valores", async () => {
  const t = comCustos();
  await enviar(t, [linha({ taxas: "" })]);
  const mexeu = noMeio(t, /set taxa_confirmada = coalesce/, () => enviar(t, [linha({ pedido: "NOVO", taxas: "" })]));
  const r = await enviar(t, [{ pedido: "2412ABC", taxas: "10" }, { pedido: "NOVO", taxas: "12" }], "repasses");
  assert.deepEqual([mexeu(), r.dados], [true, { gravados: 2, naoEncontrados: [] }]);
  assert.equal(pedido(t, "shopee:NOVO").taxa_confirmada, 1200);
});

test("corrigir valores de linhas iguais com devolução marcada é recusado", async () => {
  const t = comCustos();
  await enviar(t, [linha({ valor: "100" }), linha({ valor: "180" })]);
  t.banco.todos("update itens set voltou = 1 where valor = 10000 returning 1");
  assert.match((await enviar(t, [linha({ valor: "180" }), linha({ valor: "200" })])).dados.mensagem, /Zere a devolução/);
  assert.equal((await enviar(t, [linha({ valor: "180" }), linha({ valor: "100" })])).status, 201);
  assert.deepEqual(itens(t).map((i) => [i.valor, i.voltou]).sort(), [[10000, 1], [18000, 0]]);
});

test("linhas da mesma peça com quantidades diferentes aceitam a correção de valor", async () => {
  const t = comCustos();
  await enviar(t, [linha({ valor: "100" }), linha({ quantidade: "2", valor: "180" })]);
  t.banco.todos("update itens set voltou = 1 where quantidade = 1 returning 1");
  assert.equal((await enviar(t, [linha({ quantidade: "2", valor: "190" }), linha({ valor: "100" })])).status, 201);
  assert.deepEqual(itens(t).map((i) => [i.quantidade, i.valor, i.voltou]).sort(), [[1, 10000, 1], [2, 19000, 0]]);
});

test("entregue na tabela vira enviado que já chegou", async () => {
  const t = comCustos();
  const ver = () => [pedido(t).situacao, pedido(t).entregue];
  await enviar(t, [linha()]);
  assert.deepEqual(ver(), ["pago", null]);
  await enviar(t, [linha({ situacao: "enviado", enviado_em: "2026-12-12" })]);
  assert.deepEqual(ver(), ["enviado", 0]);
  await enviar(t, [linha({ situacao: "entregue" })]);
  assert.deepEqual(ver(), ["enviado", 1]);
});
