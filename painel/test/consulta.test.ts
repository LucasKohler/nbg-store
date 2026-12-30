import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos } from "../src/fontes/nuvemshop.ts";
import type { Teste } from "./apoio.ts";
import { EMAIL, cadastrarCustos, envio, pedidoLoja, preparar, produtoPedido, redeDaLoja } from "./apoio.ts";

async function ler(t: Teste, ...lista: any[]) {
  t.rede = redeDaLoja(lista);
  await pedidos.executar(t.ctx, null);
}
const HOJE = "2026-12-20T13:00:00+0000";
const over = produtoPedido({ id: 502, product_id: 22, name_without_variants: "Oversized Scorpion - Mortal Kombat", price: "124.90" });
const soma = (valores: number[]) => valores.reduce((a, b) => a + b, 0);

test("o resumo separa o incompleto do lucro e da margem", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, paid_at: HOJE }), pedidoLoja({ id: 2, paid_at: HOJE }), pedidoLoja({ id: 3, paid_at: HOJE, fulfillment_orders: [envio(0, null)] }), pedidoLoja({ id: 4, paid_at: HOJE, status: "cancelled" }));
  const { atual, pendencias } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([atual.vendas, atual.pedidos, atual.medio, atual.lucro, atual.margem, atual.incompletos], [26970, 3, 8990, 8582, 8582 / 17980, { total: 1, motivos: { frete: 1 } }]);
  // A conta só tem os completos, e as linhas somam o lucro
  assert.equal(soma(Object.values(atual.conta)), 8582);
  assert.deepEqual([atual.conta.pecas, atual.conta.custo, atual.taxasEstimadas], [17980, -7000, 2]);
  assert.deepEqual(pendencias.motivos, [{ motivo: "frete", total: 1, desde: "2026-12-20" }]);
  assert.deepEqual(pendencias.enviar, { total: 3, desde: "2026-12-20" });
});

test("o período compara com os mesmos dias do mês anterior, ou com os dias logo antes", async () => {
  const { periodoAnterior } = await import("../src/rotas/resumo.ts");
  const casos = [
    ["2026-12-01", "2026-12-24", "2026-11-01", "2026-11-24"], ["2026-12-01", "2026-12-31", "2026-11-01", "2026-11-30"],
    ["2026-02-01", "2026-02-28", "2026-01-01", "2026-01-31"], ["2026-03-01", "2026-03-30", "2026-02-01", "2026-02-28"],
    ["2026-01-01", "2026-01-10", "2025-12-01", "2025-12-10"], ["2026-12-18", "2026-12-24", "2026-12-11", "2026-12-17"],
    ["2026-12-24", "2026-12-24", "2026-12-23", "2026-12-23"], ["2026-11-01", "2026-12-24", "2026-09-08", "2026-10-31"],
  ];
  for (const [de, ate, deAntes, ateAntes] of casos) assert.deepEqual(periodoAnterior(de, ate), { de: deAntes, ate: ateAntes }, `${de} a ${ate}`);

  const t = preparar({}, "2026-12-02T15:00:00.000Z");
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, paid_at: "2026-11-02T02:59:00Z" }), pedidoLoja({ id: 2, paid_at: "2026-11-03T03:00:00Z" }), pedidoLoja({ id: 3, paid_at: "2026-12-01T15:00:00Z", payment_details: { method: "credit_card", installments: 1 } }));
  const r = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([r.atual.pedidos, r.antes.pedidos, r.antes.de, r.antes.ate], [1, 1, "2026-11-01", "2026-11-02"]);
  assert.deepEqual(r.dias.map((d: any) => [d.dia, d.vendas]), [["2026-12-01", 8990], ["2026-12-02", 0]]);
  assert.deepEqual(r.meses.map((m: any) => [m.mes, m.pedidos]), [["2026-07", 0], ["2026-08", 0], ["2026-09", 0], ["2026-10", 0], ["2026-11", 2], ["2026-12", 1]]);
  assert.equal(r.meses[0].lucro, null);
  assert.deepEqual(r.formas, [{ regra: "cartao_1x", pedidos: 1, taxa: 367 / 8990, estimada: true }]);
  // Criado às 14h de São Paulo de 10/12 (14h em UTC são 11h aqui), uma quinta-feira
  assert.deepEqual([r.horarios[2][4], soma(r.horarios.flat())], [1, 1]);
});

test("sem vendas, zero, margem sem dado e nada para comparar", async () => {
  const { atual, antes, melhores } = (await preparar().pedir("/api/resumo")).dados;
  assert.deepEqual([atual.vendas, atual.lucro, atual.margem, atual.medio, antes, melhores], [0, 0, null, null, null, []]);
});

test("o resumo filtra por canal e recusa filtro inválido", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1 }), pedidoLoja({ id: 2 }));
  t.banco.db.exec("update pedidos set canal = 'shopee' where id = '2'");
  const { atual, canais, formas } = (await t.pedir("/api/resumo?canal=shopee")).dados;
  assert.deepEqual([atual.pedidos, canais.map((c: any) => c.canal), formas], [1, ["shopee"], []]);
  assert.equal((await t.pedir("/api/resumo?canal=x")).status, 400);
  assert.equal((await t.pedir("/api/resumo?de=2026-02-30")).status, 400);
});

test("a peça aberta mostra a conta por unidade, tamanhos, canais e dias", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1 }), pedidoLoja({ id: 2, total: "179.80", products: [produtoPedido({ quantity: 2, variant_values: ["GG", "Preto", "costas"] })] }),
    pedidoLoja({ id: 3, products: [over], total: "124.90" }), pedidoLoja({ id: 4, fulfillment_orders: [envio(0, null)] }));
  const p = (await t.pedir("/api/peca?id=11")).dados;
  assert.deepEqual([p.nome, p.vendas.unidades, p.vendas.incompletas], ["Camiseta Goku - Dragon Ball", 4, 1]);
  assert.deepEqual([p.tamanhos, p.canais, p.dias], [{ P: 2, GG: 2 }, { site: 4 }, { "2026-12-10": 4 }]);
  const { lucro, custo, preco, margem, proporcional } = p.unidade;
  const total = t.banco.um("select sum(lucro) as n from pedidos where id in ('1', '2')").n;
  assert.deepEqual([preco, custo, lucro, margem], [8990, 3500, Math.round(total / 3), total / 26970]);
  assert.ok(Math.abs(proporcional - 0.0499) < 0.0005);
  assert.deepEqual([(await t.pedir("/api/peca?id=22&de=2026-01-01&ate=2026-01-31")).dados.unidade, (await t.pedir("/api/peca?id=nada")).status], [null, 404]);
});

test("produtos separam o que rende pouco, o que vende bem e o que está parado", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, total: "269.70", products: [produtoPedido({ quantity: 3 })] }), pedidoLoja({ id: 2, products: [{ ...over, price: "70.00" }], total: "70.00" }),
    pedidoLoja({ id: 3, paid_at: "2026-10-01T12:00:00Z", products: [produtoPedido({ id: 9, product_id: 99, name_without_variants: "Camiseta Velha - Naruto" })] }));
  const { pecas, paradas } = (await t.pedir("/api/produtos")).dados;
  assert.deepEqual(pecas.map((p: any) => [p.id, p.grupo]), [["11", "campea"], ["22", "rende_pouco"]]);
  assert.deepEqual([paradas.total, paradas.pecas[0].id], [1, "99"]);
  assert.equal((await t.pedir("/api/produtos?tipo=oversized")).dados.paradas.total, 0);
});

test("leitura parada há mais de 24 horas aparece como atrasada", async () => {
  const t = preparar();
  const { executarCiclo } = await import("../src/fila.ts");
  t.rede = () => ({ corpo: [] });
  await executarCiclo(t.ctx, [pedidos]);
  const situacao = async () => (await t.pedir("/api/resumo")).dados.tarefas.find((x: any) => x.fonte === "nuvemshop-pedidos");
  assert.equal((await situacao()).situacao, "ok");
  t.avancar(24 * 60 + 1);
  assert.deepEqual([(await situacao()).situacao, (await situacao()).ultimaOk], ["atrasada", "2026-12-20T15:00:00.000Z"]);
});

test("o pedido aberto mostra a conta, e as linhas somam o lucro", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const estorno = { status: "partially_refunded", refunded_amount: { value: "30.00" }, info: { merchant_charges: [{ amount: { value: "2.50" } }] } };
  await ler(t,
    pedidoLoja({ id: 1, total: "109.90", fulfillment_orders: [envio(20, 18)] }),
    pedidoLoja({ id: 2, total: "214.80", products: [produtoPedido(), over], payment_status: "partially_refunded", transactions: [estorno], fulfillment_orders: [envio(0, 9, { status: "DELIVERED" })] }),
    pedidoLoja({ id: 3, status: "cancelled" }));
  const a = (await t.pedir("/api/pedidos/1")).dados;
  assert.deepEqual(a.conta.map((l: any) => [l.rotulo, l.valor]), [
    ["Peças vendidas", 8990], ["Frete pago pelo cliente", 2000], ["Taxa de pagamento", -109], ["Custo: 1x Camiseta Goku - Dragon Ball", -3500],
    ["Embalagem", -750], ["Custo do envio", -1800], ["Imposto", -360],
  ]);
  assert.equal(a.conta[2].origem, "estimada");
  assert.equal(a.lucro, 4471);
  for (const id of [1, 2]) {
    const { conta, lucro } = (await t.pedir(`/api/pedidos/${id}`)).dados;
    assert.equal(soma(conta.map((l: any) => l.valor)), lucro);
  }
  const b = (await t.pedir("/api/pedidos/2")).dados;
  assert.deepEqual([b.conta.find((l: any) => l.rotulo === "Taxa de pagamento").origem, b.taxaConfirmada, b.taxaEstimada], ["confirmada", 250, 213]);
  assert.equal((await t.pedir("/api/pedidos/3")).dados.lucro, 0);
  const cancelado = (await t.pedir("/api/pedidos?situacao=cancelado")).dados.pedidos[0];
  assert.deepEqual([cancelado.vendas, cancelado.lucro], [0, 0]);
  assert.equal((await t.pedir("/api/pedidos/404")).status, 404);
});

test("a lista de pedidos filtra por situação e pagina", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  for (let i = 0; i < 60; i += 30) await ler(t, ...Array.from({ length: 30 }, (_, n) => pedidoLoja({ id: i + n + 1, fulfillment_orders: [envio(0, i + n < 5 ? null : 0)] })));
  const ver = async (q: string) => (await t.pedir(`/api/pedidos?${q}`)).dados;
  const primeira = await ver("pagina=1");
  assert.deepEqual([primeira.pedidos.length, primeira.proxima], [50, 2]);
  const segunda = await ver("pagina=2");
  assert.deepEqual([segunda.pedidos.length, segunda.proxima], [10, null]);
  assert.equal((await ver("situacao=incompleto")).pedidos.length, 5);
  assert.equal((await ver("situacao=sem_frete")).pedidos.length, 5);
  assert.deepEqual(primeira.contagem, { todos: 60, pago: 60, sem_frete: 5, incompleto: 5, devolvido: 0, cancelado: 0 });
  assert.deepEqual([primeira.pedidos[0].itens, primeira.pedidos[0].forma], [[{ nome: "Camiseta Goku - Dragon Ball", variacao: "P / Preta", quantidade: 1 }], "pix"]);
  assert.equal((await ver("situacao=cancelado")).pedidos.length, 0);
  assert.equal((await t.pedir("/api/pedidos?de=2026-02-30")).status, 400);
});

test("o lucro das peças soma o lucro do pedido, e o filtro muda lista e total", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, total: "224.80", products: [produtoPedido(), over], fulfillment_orders: [envio(10, 17.33)] }));
  const lucro = t.banco.um("select lucro from pedidos").lucro;
  const tudo = (await t.pedir("/api/produtos")).dados;
  assert.equal(tudo.pecas.length, 2);
  assert.equal(soma(tudo.pecas.map((p: any) => p.lucro)), lucro);
  assert.deepEqual(tudo.pecas.map((p: any) => p.lucro), [5499, 4416]);
  assert.deepEqual([tudo.totais.lucro, tudo.totais.receita, tudo.totais.unidades], [lucro, 21480, 2]);
  assert.deepEqual(tudo.series, ["Dragon Ball", "Mortal Kombat"]);
  for (const filtro of ["tipo=oversized", "serie=Mortal%20Kombat"]) {
    const { pecas, totais } = (await t.pedir(`/api/produtos?${filtro}`)).dados;
    assert.deepEqual([pecas.length, pecas[0].id, totais.lucro, totais.receita], [1, "22", pecas[0].lucro, 12490]);
  }
});

test("peça só com pedido incompleto não mostra lucro zero", async () => {
  const t = preparar();
  await ler(t, pedidoLoja());
  const { pecas, totais } = (await t.pedir("/api/produtos")).dados;
  assert.deepEqual([pecas[0].lucro, pecas[0].margem, pecas[0].incompletas, totais.lucro], [null, null, 1, null]);
});

test("ajuste inválido não grava e diz qual campo", async () => {
  const t = preparar();
  const bom = { alvo: "embalagem", valor: 750, valeDesde: "2026-01-01" };
  const casos: [string, any, string][] = [
    ["custos", { ...bom, valor: -1 }, "valor"], ["custos", { ...bom, valor: "" }, "valor"], ["custos", { ...bom, valor: "7,50" }, "valor"],
    ["custos", { ...bom, valor: null }, "valor"], ["custos", { ...bom, valeDesde: "2026-02-30" }, "valeDesde"], ["custos", { ...bom, valeDesde: "" }, "valeDesde"],
    ["custos", { ...bom, alvo: "peca:naoexiste" }, "alvo"], ["custos", { ...bom, alvo: "tipo:x" }, "alvo"], ["custos", { ...bom, alvo: "imposto", valor: 10001 }, "valor"],
    ["taxas", { regra: "cartao_25x", percentual: 1, fixo: 0, valeDesde: "2026-01-01" }, "regra"], ["taxas", { regra: "pix", percentual: 1.5, fixo: 0, valeDesde: "2026-01-01" }, "percentual"],
  ];
  const antes = t.banco.despejo();
  for (const [recurso, corpo, campo] of casos) {
    const r = await t.pedir(`/api/ajustes/${recurso}`, { corpo });
    assert.deepEqual([r.status, r.dados.campo], [400, campo], JSON.stringify(corpo));
  }
  assert.equal(t.banco.despejo(), antes);
});

test("o histórico guarda valor, data e autor", async () => {
  const t = preparar();
  for (const [valor, valeDesde] of [[750, "2026-01-01"], [800, "2026-06-01"]]) await t.pedir("/api/ajustes/custos", { corpo: { alvo: "embalagem", valor, valeDesde } });
  const { custos } = (await t.pedir("/api/ajustes")).dados;
  assert.deepEqual(custos.map((c: any) => [c.valor, c.valeDesde, c.criadoPor]), [[800, "2026-06-01", EMAIL], [750, "2026-01-01", EMAIL]]);
});

test("taxa cadastrada completa o parcelado", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ payment_details: { method: "credit_card", installments: 3 } }));
  assert.equal(t.banco.um("select pendencias from pedidos").pendencias, '["taxa"]');
  assert.equal((await t.pedir("/api/ajustes/taxas", { corpo: { regra: "cartao_3x", percentual: 500, fixo: 35, valeDesde: "2026-01-01" } })).status, 201);
  assert.equal(t.banco.um("select lucro from pedidos").lucro, 8990 - 485 - 3500 - 750 - 360);
});

test("frete digitado completa o pedido, fica após nova leitura e cede ao da loja", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const semFrete = pedidoLoja({ fulfillment_orders: [envio(0, null)] });
  await ler(t, semFrete);
  assert.equal((await t.pedir("/api/ajustes/pedidos/9001", { corpo: { freteLoja: 1800 } })).status, 200);
  await ler(t, semFrete);
  assert.deepEqual(t.banco.um("select lucro, ajustado_por from pedidos"), { lucro: 2491, ajustado_por: EMAIL });
  await ler(t, pedidoLoja({ fulfillment_orders: [envio(0, 10)] }));
  assert.equal(t.banco.um("select lucro from pedidos").lucro, 3291);
});

test("peça que voltou deixa de custar, e a marca fica após nova leitura", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const devolvido = pedidoLoja({ payment_status: "refunded", fulfillment_orders: [envio(0, 18, { status: "DELIVERED" })] });
  await ler(t, devolvido);
  assert.equal(t.banco.um("select lucro from pedidos").lucro, -6139);
  assert.equal((await t.pedir("/api/ajustes/pedidos/9001", { corpo: { voltou: { linha: 501, peca: "11", unidades: 1 } } })).status, 200);
  await ler(t, devolvido);
  assert.equal(t.banco.um("select lucro from pedidos").lucro, -2639);
  assert.equal((await t.pedir("/api/ajustes/pedidos/9001", { corpo: { freteLoja: 1, voltou: { linha: 999, unidades: 1 } } })).status, 404);
  assert.equal(t.banco.um("select frete_digitado from pedidos").frete_digitado, null);
  assert.equal((await t.pedir("/api/ajustes/pedidos/9001", { corpo: { voltou: { linha: 501, peca: "11", unidades: 2 } } })).status, 400);
  // A loja trocou a peça da linha: a marca era da peça antiga
  await ler(t, { ...devolvido, products: [produtoPedido({ product_id: 12 })] });
  // Tela aberta antes da troca: a marca não vai para a peça nova
  const velha = await t.pedir("/api/ajustes/pedidos/9001", { corpo: { voltou: { linha: 501, peca: "11", unidades: 1 } } });
  assert.deepEqual([velha.status, t.banco.um("select voltou from itens").voltou], [400, 0]);
  assert.equal(t.banco.um("select lucro from pedidos").lucro, -6139);
  assert.equal((await t.pedir("/api/ajustes/pedidos/1", { corpo: { freteLoja: 1 } })).status, 404);
});

test("ajustes mostram as peças sem tipo, e a busca acha qualquer uma", async () => {
  const t = preparar();
  await ler(t, pedidoLoja({ products: [produtoPedido(), produtoPedido({ id: 503, product_id: 33, name_without_variants: "Caneca Goku" })] }));
  assert.deepEqual((await t.pedir("/api/ajustes")).dados.pecas.map((p: any) => p.id), ["33"]);
  assert.deepEqual((await t.pedir("/api/ajustes?busca=GOKU")).dados.pecas.map((p: any) => p.id), ["11", "33"]);
  assert.equal((await t.pedir("/api/ajustes/pecas/33", { corpo: { tipo: "nada" } })).status, 400);
  assert.equal((await t.pedir("/api/ajustes/pecas/44", { corpo: { tipo: "outro" } })).status, 404);
});

test("o custo por tipo vale para todo moletom, sem cadastrar peça por peça", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ products: [produtoPedido({ product_id: 77, name_without_variants: "MOLETOM CANGURU - GAMBIT - XMEN" })] }));
  assert.equal(t.banco.um("select lucro from pedidos").lucro, null);
  assert.equal((await t.pedir("/api/ajustes/custos", { corpo: { alvo: "tipo:moletom", valor: 6000, valeDesde: "2026-01-01" } })).status, 201);
  assert.equal(t.banco.um("select custo from itens").custo, 6000);
  assert.notEqual(t.banco.um("select lucro from pedidos").lucro, null);
});

test("frete do cliente ou estorno sem valor não vira venda inventada", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, total: "109.90", fulfillment_orders: [envio(null, 18)] }));
  await ler(t, pedidoLoja({ id: 2, payment_status: "partially_refunded", transactions: [] }));
  await ler(t, pedidoLoja({ id: 3 }));
  const { atual: mes } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([mes.vendas, mes.pedidos, mes.incompletos.total], [8990, 3, 2]);
  const { pedidos } = (await t.pedir("/api/pedidos")).dados;
  assert.deepEqual(Object.fromEntries(pedidos.map((p: any) => [p.id, p.vendas])), { 1: null, 2: null, 3: 8990 });
  assert.equal((await t.pedir("/api/pedidos/1")).dados.conta[0].valor, null);
  const { totais, pecas } = (await t.pedir("/api/produtos")).dados;
  assert.deepEqual([totais.receita, totais.unidades, totais.semVendas], [8990, 3, 2]);
  assert.equal(pecas.length, 1);
  t.banco.db.exec("update pedidos set estornado = null where id = '3'");
  assert.equal((await t.pedir("/api/produtos")).dados.totais.receita, null);
});

test("custo, taxa e tipo só ficam gravados junto com o pedido de nova conta", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja());
  const antes = () => t.banco.um("select (select count(*) from custos) as c, (select count(*) from taxas) as t, (select tipo from pecas) as p");
  const inicial = antes();
  t.banco.db.exec("create trigger cai before insert on tarefas when new.fonte = 'recalculo' begin select raise(abort, 'caiu'); end");
  for (const [caminho, corpo] of [
    ["custos", { alvo: "tipo:tradicional", valor: 5500, valeDesde: "2026-01-02" }],
    ["taxas", { regra: "pix", percentual: 200, fixo: 0, valeDesde: "2026-01-02" }],
    ["pecas/11", { tipo: "oversized" }],
  ] as const) await t.pedir(`/api/ajustes/${caminho}`, { corpo }).catch(() => null);
  assert.deepEqual(antes(), inicial);
});

test("ajuste recusado porque o item mudou no meio não grava nada, nem na fila", async () => {
  for (const [antes, depois] of [[1, { product_id: 12 }], [2, { quantity: 1 }]] as const) {
    const t = preparar();
    cadastrarCustos(t.banco);
    await ler(t, pedidoLoja({ products: [produtoPedido({ quantity: antes })] }));
    const original = t.banco.batch.bind(t.banco);
    t.banco.batch = async (sentencas) => {
      t.banco.batch = original;
      await ler(t, pedidoLoja({ products: [produtoPedido(depois)] }));
      return original(sentencas);
    };
    const r = await t.pedir("/api/ajustes/pedidos/9001", { corpo: { freteLoja: 1800, voltou: { linha: 501, peca: "11", unidades: antes } } });
    const { frete_digitado, ajustado_por, lucro } = t.banco.um("select * from pedidos");
    assert.deepEqual([r.status, frete_digitado, ajustado_por, lucro, t.banco.um("select voltou from itens").voltou], [404, null, null, 4291, 0]);
    assert.equal(t.banco.um("select count(*) as n from tarefas where fonte = 'recalculo'").n, 0);
  }
});

test("pedidos sem nenhum valor conhecido não viram venda zero", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1, paid_at: HOJE, total: "109.90", fulfillment_orders: [envio(null, 18)] }));
  const { atual, dias } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([atual.vendas, atual.medio, atual.pedidos, dias.at(-1).vendas, dias.at(-2).vendas], [null, null, 1, null, 0]);
  for (const id of [2, 3]) await ler(t, pedidoLoja({ id, paid_at: HOJE }));
  const depois = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([depois.atual.vendas, depois.dias.at(-1).vendas, depois.dias.at(-1).pedidos], [17980, 17980, 3]);
});

test("tamanhos por tipo juntam o jeito do site e o da Shopee, e seguem os filtros", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const peca = (id: number, tamanho: string, quantity = "1", mudar = {}) => produtoPedido({ id, variant_values: [tamanho, "Preto", "costas"], quantity, ...mudar });
  await ler(t,
    pedidoLoja({ id: 1, products: [peca(1, "G", "2"), peca(2, "GG", "1", { product_id: 22, name_without_variants: "Oversized Scorpion - Mortal Kombat" })] }),
    pedidoLoja({ id: 2, products: [peca(3, "M"), peca(4, "G", "1", { variant_values: [] })] }), pedidoLoja({ id: 3, status: "cancelled", products: [peca(5, "P")] }));
  t.banco.db.exec(`insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, receita, frete_cliente, atualizado_em) values ('shopee:1', 'shopee', '1', 'pago', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, 0, '2026-12-05');
    insert into itens (pedido_id, linha, peca_id, variacao, quantidade, valor) values ('shopee:1', 1, '11', '2,g', 1, 2500), ('shopee:1', 2, '11', 'G1,Costas', 1, 2500)`);
  const ver = async (filtro = "") => (await t.pedir(`/api/produtos?${filtro}`)).dados.tamanhos;
  assert.deepEqual(await ver(), { tradicional: { G: 3, M: 1, "Sem tamanho": 1, G1: 1 }, oversized: { GG: 1 } });
  assert.deepEqual(await ver("canal=shopee"), { tradicional: { G: 1, G1: 1 } });
  assert.deepEqual(await ver("tipo=oversized"), { oversized: { GG: 1 } });
  assert.deepEqual((await t.pedir("/api/peca?id=11&canal=shopee")).dados.tamanhos, { G: 1, G1: 1 });
});

test("este ano compara com o ano passado só quando o painel tem os pedidos dele", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ id: 1 }), pedidoLoja({ id: 2, paid_at: "2025-12-05T13:00:00Z" }));
  const ver = async (consulta: string) => (await t.pedir(`/api/resumo?${consulta}`)).dados.antes;
  assert.equal(await ver("de=2026-01-01&ate=2026-12-20"), null);
  t.banco.db.exec("update pedidos set pago_em = '2025-01-10T13:00:00Z' where id = '2'");
  const antes = await ver("de=2026-01-01&ate=2026-12-20");
  assert.deepEqual([antes.de, antes.ate, antes.pedidos], ["2025-01-01", "2025-12-20", 1]);
});

test("a previsão soma o que falta enviar e o que está a caminho, de qualquer data", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const enviado = (id: number, status: string, quando = "2026-12-15T12:00:00Z", mais = {}) => pedidoLoja({ id, fulfillment_orders: [envio(0, 18, { status, fulfilled_at: quando })], ...mais });
  await ler(t,
    pedidoLoja({ id: 1, paid_at: "2026-10-01T12:00:00Z" }), pedidoLoja({ id: 2, fulfillment_orders: [envio(0, null)] }),
    enviado(3, "DISPATCHED"), enviado(4, "DELIVERED"), enviado(5, "DISPATCHED", "2026-12-15T12:00:00Z", { shipping_status: "delivered" }),
    enviado(6, "DISPATCHED", "2026-11-19T12:00:00Z"), enviado(7, "DISPATCHED", "2026-12-15T12:00:00Z", { payment_status: "refunded" }),
    pedidoLoja({ id: 8, status: "cancelled" }), pedidoLoja({ id: 9, payment_status: "pending", paid_at: null }),
    // Pedido dividido: um pacote chegou e o outro não
    pedidoLoja({ id: 10, fulfillment_orders: [envio(0, 9, { status: "DELIVERED", fulfilled_at: "2026-12-12T12:00:00Z" }), envio(0, 9, { status: "DISPATCHED" })] }),
    enviado(11, "DISPATCHED"),
    // Cancelado depois do envio, sem estorno
    enviado(12, "DISPATCHED", "2026-12-15T12:00:00Z", { status: "cancelled" }),
    pedidoLoja({ id: 13, fulfillment_orders: [envio(null, 18)] }));
  t.banco.db.exec("update pedidos set entregue = null, canal = 'shopee', enviado_em = null where id = '11'");
  const { previsao } = (await t.pedir("/api/resumo?de=2026-12-20&ate=2026-12-20")).dados;
  const lucro = (id: string) => t.banco.um("select lucro from pedidos where id = ?", id).lucro;
  assert.deepEqual(previsao, {
    enviar: { pedidos: 3, vendas: 17980, lucro: lucro("1"), incompletos: 2, semVendas: 1 },
    caminho: { pedidos: 2, vendas: 17980, lucro: lucro("3") + lucro("10"), incompletos: 0, semVendas: 0 },
    total: { pedidos: 5, vendas: 35960, lucro: lucro("1") + lucro("3") + lucro("10"), incompletos: 2, semVendas: 1 }, semInformacao: 2,
  });
  const daShopee = (await t.pedir("/api/resumo?canal=shopee")).dados.previsao;
  assert.deepEqual([daShopee.total.pedidos, daShopee.semInformacao], [0, 1]);
});
