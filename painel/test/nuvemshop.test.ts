import assert from "node:assert/strict";
import { test } from "node:test";
import { executarCiclo } from "../src/fila.ts";
import { centavos, pedidos, produtos, traduzirPedido } from "../src/fontes/nuvemshop.ts";
import type { Teste } from "./apoio.ts";
import { ateOFim, cadastrarCustos, envio, pedidoLoja, preparar, produtoPedido, redeDaLoja } from "./apoio.ts";

async function ler(t: Teste, ...lista: any[]) {
  t.rede = redeDaLoja(lista);
  await pedidos.executar(t.ctx, null);
}
const linha = (t: Teste, id = "9001") => t.banco.um("select * from pedidos where id = ?", id);
const cobranca = (value: string, status = "paid", mudar = {}) => ({ status, info: { merchant_charges: [{ type: "payment_processing_fee", amount: { value, currency: "BRL" } }] }, ...mudar });

// A versão sobe a cada leitura, de propósito
const semVersao = (texto: string) => texto.replace(/"versao":\d+/g, "");

test("a mesma página duas vezes não duplica nem muda o lucro", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja());
  const antes = semVersao(t.banco.despejo());
  await ler(t, pedidoLoja());
  assert.equal(semVersao(t.banco.despejo()), antes);
  assert.equal(linha(t).lucro, 4291);
});

test("pedido alterado na loja é atualizado, e item removido sai", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ total: "179.80", products: [produtoPedido(), produtoPedido({ id: 502 })] }));
  await ler(t, pedidoLoja({ fulfillment_orders: [envio(0, 18, { status: "DISPATCHED", fulfilled_at: "2026-12-11T12:00:00+0000" })] }));
  assert.deepEqual([linha(t).situacao, linha(t).enviado_em, linha(t).lucro], ["enviado", "2026-12-11T12:00:00.000Z", 2491]);
  assert.equal(t.banco.um("select count(*) as n from itens").n, 1);
  await ler(t, pedidoLoja({ status: "cancelled" }));
  assert.deepEqual([linha(t).situacao, linha(t).lucro], ["cancelado", 0]);
});

test("a leitura segue por páginas e recomeça cinco minutos antes de quando começou", async () => {
  const t = preparar();
  const muitos = Array.from({ length: 40 }, (_, i) => pedidoLoja({ id: i + 1 }));
  t.rede = ({ url }) => {
    if (url.searchParams.get("page") === "1") return { corpo: muitos };
    // A loja responde assim quando a página não existe
    return { status: 404, corpo: { code: 404, message: "Not Found", description: "Last page is 1" } };
  };
  const primeira = await pedidos.executar(t.ctx, null);
  assert.equal(primeira.terminou, false);
  t.avancar(15);
  const segunda = await pedidos.executar(t.ctx, primeira.cursor);
  assert.deepEqual([segunda.terminou, JSON.parse(segunda.cursor!)], [true, { desde: "2026-12-20T14:55:00.000Z", pagina: 1, inicio: null, entregas: true }]);
  const [a, b] = t.fora().map((c) => c.url.searchParams);
  assert.equal(a.get("updated_at_min"), "2026-09-21T15:00:00.000Z");
  assert.deepEqual([b.get("page"), b.get("updated_at_min")], ["2", a.get("updated_at_min")]);
  assert.equal(t.banco.um("select count(*) as n from pedidos").n, 40);
});

test("loja sem pedidos termina sem falha; outro 404 é falha", async () => {
  const t = preparar({ inicio: "2026-06-01" });
  t.rede = () => ({ status: 404, texto: '{"description":"Last page is 0"}' });
  assert.equal((await pedidos.executar(t.ctx, null)).terminou, true);
  assert.equal(t.fora()[0].url.searchParams.get("updated_at_min"), "2026-06-01T03:00:00.000Z");
  t.rede = () => ({ status: 404, texto: "Store not found" });
  await assert.rejects(pedidos.executar(t.ctx, null), /nuvemshop 404/);
});

test("não pede em fields o que só vale em aggregates, e lê os envios em fulfillments", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const { fulfillment_orders: fulfillments, ...pedido } = pedidoLoja({ fulfillment_orders: [envio(0, 18)] });
  t.rede = ({ url }) => {
    const recusado = url.searchParams.get("fields")!.split(",").find((c) => ["fulfillment_orders", "transactions"].includes(c));
    return recusado ? { status: 404, texto: `{"description":"${recusado}"}` } : { corpo: [{ ...pedido, fulfillments }] };
  };
  await pedidos.executar(t.ctx, null);
  assert.equal(t.fora()[0].url.searchParams.get("aggregates"), "fulfillment_orders,transactions");
  assert.deepEqual([linha(t).frete_loja, linha(t).lucro], [1800, 2491]);
});

test("envio sem os valores do frete na lista é completado na consulta do pedido", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const lista = [{ ...pedidoLoja(), fulfillment_orders: undefined, fulfillments: ["01FH"] },
    { ...pedidoLoja({ id: 9002, number: 1043 }), fulfillment_orders: undefined, fulfillments: [{ id: "01FJ", status: "UNPACKED" }] }];
  t.rede = ({ url }) => url.pathname.endsWith("/orders") ? { corpo: lista }
    : url.pathname.endsWith("/orders/9001/fulfillment-orders") ? { corpo: [envio(0, 18)] }
    : { status: 404, texto: "Not Found" };
  await pedidos.executar(t.ctx, null);
  assert.deepEqual([linha(t).frete_cliente, linha(t).frete_loja, linha(t).lucro], [0, 1800, 2491]);
  // Sem envios na loja, o frete segue desconhecido e o pedido incompleto
  assert.deepEqual([linha(t, "9002").frete_loja, linha(t, "9002").lucro], [null, null]);
  await ler(t, pedidoLoja());
  assert.equal(t.fora().filter((c) => c.url.pathname.includes("fulfillment-orders")).length, 2);
});

test("o frete da lista vale para o que a consulta do pedido não informar", async () => {
  const t = preparar();
  const detalhes: Record<string, any> = { 1: envio(20, 18), 2: envio(null, 18), 3: envio(null, 18) };
  const lista = [pedidoLoja({ id: 1, total: "109.90", fulfillment_orders: [envio(20, null)] }),
    pedidoLoja({ id: 2, total: "109.90", fulfillment_orders: [envio(20, null)] }),
    { ...pedidoLoja({ id: 3, total: "109.90" }), fulfillment_orders: [envio(null, null)], fulfillments: [envio(20, null, { status: "DISPATCHED", fulfilled_at: "2026-12-11T12:00:00+0000" })] }];
  t.rede = ({ url }) => ({ corpo: url.pathname.endsWith("/orders") ? lista : [detalhes[url.pathname.split("/").at(-2)!]] });
  await pedidos.executar(t.ctx, null);
  for (const id of ["1", "2", "3"]) {
    assert.deepEqual([linha(t, id).frete_cliente, linha(t, id).frete_loja, linha(t, id).receita], [2000, 1800, 8990]);
  }
  assert.deepEqual([linha(t, "2").situacao, linha(t, "3").situacao], ["pago", "enviado"]);
});

test("pedido sem nenhum envio na loja entra incompleto", async () => {
  const t = preparar();
  t.rede = redeDaLoja([{ ...pedidoLoja(), fulfillment_orders: undefined }]);
  await pedidos.executar(t.ctx, null);
  assert.deepEqual([linha(t).frete_loja, linha(t).lucro], [null, null]);
});

test("erro que insiste na consulta de um pedido não prende a página", async () => {
  for (const defeito of [{ status: 500 }, { corpo: [envio(0, "abc")] }]) {
    const t = preparar();
    const lista = [pedidoLoja({ id: 1, fulfillment_orders: [envio(0, null)] }), pedidoLoja({ id: 2 })];
    const lidos = () => t.banco.um("select count(*) as n from pedidos").n;
    const ciclo = async () => { await executarCiclo(t.ctx, [pedidos]); t.avancar(15); };
    // Falhas da lista não contam como insistência no pedido
    t.rede = () => ({ status: 500 });
    for (let vez = 0; vez < 3; vez++) await ciclo();
    t.rede = ({ url }) => (url.pathname.endsWith("/orders") ? { corpo: lista } : defeito);
    for (const vez of [1, 2, 3]) {
      await ciclo();
      assert.equal(lidos(), 0);
      assert.match(t.banco.um("select ultimo_erro from tarefas").ultimo_erro, new RegExp(`^nuvemshop (500|formato) frete ${vez}$`));
    }
    await ciclo();
    assert.deepEqual([lidos(), linha(t, "1").frete_loja, linha(t, "2").frete_loja], [2, null, 0]);
    assert.equal(t.banco.um("select falhas from tarefas").falhas, 0);
  }
});

test("sem permissão para ler os envios, os pedidos entram e a loja é consultada uma vez só", async () => {
  const t = preparar();
  const lista = [1, 2].map((id) => ({ ...pedidoLoja({ id }), fulfillment_orders: undefined, fulfillments: [{}] }));
  t.rede = ({ url }) => (url.pathname.endsWith("/orders") ? { corpo: lista } : { status: 403 });
  await pedidos.executar(t.ctx, null);
  assert.deepEqual([t.banco.um("select count(*) as n from pedidos").n, t.fora().length], [2, 2]);
  assert.equal(linha(t, "1").frete_loja, null);
});

test("uma página cheia sem frete cabe nas 50 chamadas do plano grátis", async () => {
  const t = preparar();
  const lista = Array.from({ length: 40 }, (_, i) => ({ ...pedidoLoja({ id: i + 1 }), fulfillment_orders: undefined, fulfillments: [] }));
  t.rede = ({ url }) => ({ corpo: url.pathname.endsWith("/orders") ? lista : [envio()] });
  await pedidos.executar(t.ctx, null);
  assert.equal(t.fora().length, 41);
});

test("a recusa da loja diz só o campo pedido, sem o resto do texto", async () => {
  const t = preparar();
  t.rede = () => ({ status: 404, texto: "Invalid field paid_at for fulano@exemplo.com" });
  await assert.rejects(pedidos.executar(t.ctx, null), (erro: Error) => erro.message === "nuvemshop 404 paid_at");
});

test("com 429 a leitura volta depois, na mesma página", async () => {
  const t = preparar();
  t.rede = () => ({ corpo: Array.from({ length: 40 }, (_, i) => pedidoLoja({ id: i + 1 })) });
  await executarCiclo(t.ctx, [pedidos]);
  const { cursor } = t.banco.um("select cursor from tarefas");
  t.avancar(15);
  t.rede = () => ({ status: 429 });
  await executarCiclo(t.ctx, [pedidos]);
  assert.deepEqual(t.banco.um("select cursor, falhas from tarefas"), { cursor, falhas: 1 });
  t.avancar(15);
  await executarCiclo(t.ctx, [pedidos]);
  assert.equal(t.fora().at(-1)!.url.searchParams.get("page"), "2");
});

test("texto e número viram centavos exatos", () => {
  const casos: [unknown, number][] = [["109.90", 10990], [20, 2000], [123.14, 12314], ["0.29", 29], [1.1, 110], ["1.005", 101], ["-5.00", -500], [0, 0]];
  for (const [valor, esperado] of casos) assert.equal(centavos(valor), esperado);
  for (const ruim of ["", null, undefined, "abc", "1,50", NaN, "1e5", {}]) assert.throws(() => centavos(ruim));
});

test("a receita é o total menos o frete do cliente", () => {
  const p = traduzirPedido(pedidoLoja({ total: "109.90", fulfillment_orders: [envio(20, "18.00")] }));
  assert.deepEqual([p.receita, p.freteCliente, p.freteLoja], [8990, 2000, 1800]);
});

test("o desconto se divide entre os itens sem sobrar centavo", () => {
  const products = [1, 2, 3].map((id) => produtoPedido({ id, price: "33.33" }));
  assert.deepEqual(traduzirPedido(pedidoLoja({ total: "80.00", products })).itens.map((i) => i.valor), [2667, 2667, 2666]);
});

test("frete não informado fica desconhecido; zero informado e retirada valem zero", () => {
  const frete = (...envios: any[]) => traduzirPedido(pedidoLoja({ fulfillment_orders: envios })).freteLoja;
  assert.deepEqual([frete(envio(0, null)), frete(), frete(envio(), envio(0, null))], [null, null, null]);
  const semCliente = traduzirPedido(pedidoLoja({ total: "109.90", fulfillment_orders: [envio(null, 18)] }));
  assert.deepEqual([semCliente.freteCliente, semCliente.freteLoja], [null, 1800]);
  assert.equal(frete(envio(0, 0)), 0);
  assert.equal(frete(envio(null, null, { shipping: { type: "pickup" } })), 0);
  assert.equal(frete(envio(0, 10), envio(0, 5.5)), 1550);
});

test("a taxa confirmada soma as cobranças pagas e ignora tentativas recusadas", () => {
  const taxa = (...transactions: any[]) => traduzirPedido(pedidoLoja({ transactions })).taxaConfirmada;
  assert.equal(taxa(cobranca("9.99", "failed"), { status: "paid", info: { merchant_charges: [{ amount: { value: "4.61" } }, { amount: { value: "0.35" } }] } }), 496);
  assert.equal(taxa(cobranca("9.99", "failed")), null);
  assert.equal(taxa({ status: "paid", info: { merchant_charges: [] } }), null);
  assert.equal(taxa(cobranca("1.00"), { status: "paid", info: {} }), null);
});

test("estornos: valor informado, total sem valor e parcial sem valor", () => {
  const ler = (payment_status: string, transactions: any[], enviado = true) => {
    const p = traduzirPedido(pedidoLoja({ payment_status, transactions, fulfillment_orders: [envio(0, 0, enviado ? { status: "DELIVERED" } : {})] }));
    return [p.situacao, p.estornado];
  };
  const estorno = { refunded_amount: { value: "30.00", currency: "BRL" } };
  assert.deepEqual(ler("partially_refunded", [cobranca("1.00", "partially_refunded", estorno)]), ["enviado", 3000]);
  assert.deepEqual(ler("partially_refunded", []), ["enviado", null]);
  const semValor = { status: "partially_refunded", info: {} };
  assert.deepEqual(ler("partially_refunded", [cobranca("1.00", "partially_refunded", estorno), semValor]), ["enviado", null]);
  assert.deepEqual(ler("refunded", [cobranca("1.00", "refunded", estorno), { ...semValor, status: "refunded" }]), ["devolvido", 8990]);
  assert.deepEqual(ler("refunded", []), ["devolvido", 8990]);
  assert.deepEqual(ler("refunded", [], false), ["cancelado", 8990]);
});

test("pedido não pago fica fora de vendas e lucro", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ payment_status: "pending", paid_at: null, created_at: "2026-12-20T12:00:00+0000" }));
  const { atual: mes } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([mes.pedidos, mes.vendas, mes.lucro], [0, 0, 0]);
});

test("um pedido em formato inesperado falha a página inteira, sem gravar nada", async () => {
  const t = preparar();
  for (const defeito of [{ total: "abc" }, { total: undefined }, { products: null }, { paid_at: "ontem" }, { products: [produtoPedido({ quantity: "x" })] }, { products: [produtoPedido({ quantity: false })] }, { products: [produtoPedido({ quantity: 0 })] }, { products: [produtoPedido({ id: undefined })] }]) {
    await assert.rejects(ler(t, pedidoLoja({ id: 1 }), pedidoLoja({ id: 2, number: 77, ...defeito })), /formato pedido 77/);
  }
  assert.equal(t.banco.um("select count(*) as n from pedidos").n, 0);
  assert.equal(t.banco.um("select count(*) as n from pecas").n, 0);
});

test("os dados do cliente não são gravados, e só o necessário é pedido", async () => {
  const t = preparar();
  const cliente = { name: "Maria Silva", phone: "21999998888", email: "maria@exemplo.com", identification: "111.222.333-44", address: "Rua das Flores" };
  await ler(t, pedidoLoja({
    customer: cliente, contact_name: cliente.name, contact_email: cliente.email, shipping_address: cliente, note: "Rua das Flores",
    fulfillment_orders: [envio(0, 0, { recipient: cliente, destination: cliente })], transactions: [cobranca("1.00", "paid", { payer: cliente })],
  }));
  assert.equal(t.banco.um("select count(*) as n from pedidos").n, 1);
  assert.doesNotMatch(t.banco.despejo(), /Maria|99998888|maria@|111\.222|Flores/);
  assert.doesNotMatch(t.fora()[0].url.searchParams.get("fields")!, /contact_(name|phone)|customer|address|note/);
  assert.equal(t.fora()[0].url.searchParams.get("aggregates"), "fulfillment_orders,transactions");
  assert.equal(t.fora()[0].cabecalhos.get("authorization"), "Bearer segredo-loja");
  assert.doesNotMatch(t.fora()[0].url.href, /segredo/);
});

test("produtos: tipo pelo endereço, correção à mão mantida e pedido antigo refeito", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  // No pedido só vem o nome, com o erro de digitação da loja
  const nome = "Camiseta Scorpion";
  await ler(t, pedidoLoja({ products: [produtoPedido({ name: nome, name_without_variants: nome })] }));
  assert.equal(linha(t).lucro, 4291);
  t.rede = () => ({ corpo: [
    { id: 11, name: { pt: nome }, handle: { pt: "camisa-oversized-scorpion" } },
    { id: 12, name: { pt: "Caneca Goku" }, handle: { pt: "caneca-goku" } },
  ] });
  await executarCiclo(t.ctx, [produtos]);
  assert.deepEqual(t.banco.todos("select id, tipo from pecas order by id"), [{ id: "11", tipo: "oversized" }, { id: "12", tipo: null }]);
  const { recalculo } = await import("../src/recalculo.ts");
  await executarCiclo(t.ctx, [recalculo]);
  assert.equal(linha(t).lucro, 2291);

  await t.pedir("/api/ajustes/pecas/11", { corpo: { tipo: "samurai" } });
  assert.equal(linha(t).lucro, 3791);
  await produtos.executar(t.ctx, null);
  assert.equal(t.banco.um("select tipo from pecas where id = '11'").tipo, "samurai");
});

test("venda lida enquanto o catálogo troca o tipo da peça também é refeita", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  const nome = "Camiseta Scorpion";
  const catalogo = [{ id: 11, name: { pt: nome }, handle: { pt: "camisa-oversized-scorpion" } }];
  const original = t.banco.batch.bind(t.banco);
  let chegou = false;
  t.banco.batch = async (sentencas) => {
    if (!chegou) {
      chegou = true;
      await ler(t, pedidoLoja({ products: [produtoPedido({ name: nome, name_without_variants: nome })] }));
    }
    return original(sentencas);
  };
  t.rede = () => ({ corpo: catalogo });
  await produtos.executar(t.ctx, null);
  const { recalculo } = await import("../src/recalculo.ts");
  await executarCiclo(t.ctx, [recalculo]);
  assert.equal(linha(t).lucro, 2291);
});

test("produto apagado da loja usa o nome que está no pedido", async () => {
  const t = preparar();
  await ler(t, pedidoLoja({ products: [produtoPedido({ product_id: 99, name: "Camiseta Samurai Shishio - Samurai X", name_without_variants: null })] }));
  assert.deepEqual(t.banco.um("select id, nome, tipo, serie from pecas"), { id: "99", nome: "Camiseta Samurai Shishio - Samurai X", tipo: "samurai", serie: "Samurai X" });
});

test("a lista de produtos é lida até a última página", async () => {
  const t = preparar();
  t.rede = ({ url }) => ({ corpo: Array.from({ length: url.searchParams.get("page") === "3" ? 5 : 100 }, (_, i) => ({ id: Number(url.searchParams.get("page")) * 1000 + i, name: { pt: "Camiseta" }, handle: { pt: "c" } })) });
  assert.equal(await ateOFim(t, produtos), null);
  assert.equal(t.banco.um("select count(*) as n from pecas").n, 205);
});

test("cursor de antes da entrega volta 45 dias uma vez só", async () => {
  const t = preparar();
  const pedidosDaLoja = redeDaLoja([pedidoLoja({ fulfillment_orders: [envio(0, 18, { status: "DELIVERED" })] })]);
  t.rede = pedidosDaLoja;
  // Vale também para uma leitura do código antigo que parou no meio
  const antigo = JSON.stringify({ desde: "2026-12-20T14:00:00.000Z", pagina: 3, inicio: "2026-12-20T14:30:00.000Z" });
  const { cursor } = await pedidos.executar(t.ctx, antigo);
  await pedidos.executar(t.ctx, cursor);
  const listas = t.fora().filter((c) => c.url.pathname.endsWith("/orders")).map((c) => [c.url.searchParams.get("updated_at_min"), c.url.searchParams.get("page")]);
  assert.deepEqual(listas, [["2026-11-05T15:00:00.000Z", "1"], ["2026-12-20T14:55:00.000Z", "1"]]);
  assert.equal(linha(t).entregue, 1);
});

test("sem a data do envio, editar o pedido não o deixa mais novo", async () => {
  const t = preparar();
  const semData = (updated_at: string) => pedidoLoja({ updated_at, fulfillment_orders: [envio(0, 18, { status: "DISPATCHED" })] });
  await ler(t, semData("2026-12-11T12:00:00Z"));
  await ler(t, semData("2026-12-19T12:00:00Z"));
  assert.equal(linha(t).enviado_em, "2026-12-11T12:00:00.000Z");
  await ler(t, pedidoLoja());
  assert.equal(linha(t).enviado_em, null);
});
