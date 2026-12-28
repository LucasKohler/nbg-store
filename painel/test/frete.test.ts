// Frete total, a parte da loja e os estados. Valores inventados.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos } from "../src/fontes/nuvemshop.ts";
import type { Teste } from "./apoio.ts";
import { cadastrarCustos, envio, pedidoLoja, preparar, redeDaLoja } from "./apoio.ts";

let numero = 0;
const pedido = (dia: string, cliente: number | null, custo: number | null, uf: string | null = "SP", mudar = {}) => pedidoLoja({
  id: ++numero, number: numero, paid_at: `${dia}T15:00:00Z`, created_at: `${dia}T14:00:00Z`, total: (89.9 + (cliente ?? 0)).toFixed(2),
  fulfillment_orders: [envio(cliente, custo, { destination: { province: { code: uf, name: null } } })], ...mudar,
});
async function ler(t: Teste, ...lista: any[]) {
  cadastrarCustos(t.banco);
  t.rede = redeDaLoja(lista);
  await pedidos.executar(t.ctx, null);
}
const ver = async (t: Teste, consulta = "de=2026-12-01&ate=2026-12-20") => (await t.pedir(`/api/frete?${consulta}`)).dados;
const DA_SHOPEE = `insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, receita, frete_cliente, frete_loja, atualizado_em) values
  ('shopee:1', 'shopee', '1', 'enviado', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, 0, 333, '2026-12-05'),
  ('shopee:2', 'shopee', '2', 'enviado', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, 0, 0, '2026-12-05'),
  ('tiktok_shop:1', 'tiktok_shop', '1', 'enviado', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, 0, null, '2026-12-05')`;

test("separa o frete total do que o cliente pagou e do que a loja pagou", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 20, 20), pedido("2026-12-03", 0, 30), pedido("2026-12-04", 5, 15), pedido("2026-12-05", 0, 99, "SP", { status: "cancelled" }));
  const { atual } = await ver(t);
  assert.deepEqual(atual.frete, { total: 6500, cliente: 2500, loja: 4000, medio: 2167, comLoja: 2, semDado: 0 });
  assert.equal(atual.pedidos, 3);
});

test("o lucro é o mesmo da Visão geral, e o frete bate com a conta dela", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 20, 20), pedido("2026-12-03", 0, 30));
  const [{ atual }, geral] = [await ver(t), (await t.pedir("/api/resumo?de=2026-12-01&ate=2026-12-20")).dados.atual];
  assert.deepEqual([atual.lucro, atual.vendas], [geral.lucro, geral.vendas]);
  assert.equal(atual.frete.loja, -geral.conta.freteLoja - geral.conta.freteCliente);
});

test("cada estado fica na sua região, e as somas batem com o total", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 20, 20, "SP"), pedido("2026-12-03", 0, 30, "RJ"), pedido("2026-12-04", 0, 40, "PR"), pedido("2026-12-05", 9, 9, "AC"), pedido("2026-12-06", 8, 8, "BA"), pedido("2026-12-07", 7, 7, "DF"), pedido("2026-12-08", 90, 90, null));
  const { atual, regioes } = await ver(t);
  assert.deepEqual(regioes.map((r: any) => [r.chave, r.frete.total, r.frete.loja, r.estados.map((e: any) => e.chave)]), [
    ["Sudeste", 5000, 3000, ["RJ", "SP"]], ["Sul", 4000, 4000, ["PR"]], ["Norte", 900, 0, ["AC"]], ["Nordeste", 800, 0, ["BA"]], ["Centro-Oeste", 700, 0, ["DF"]], [null, 9000, 0, [null]],
  ]);
  const estados = regioes.flatMap((r: any) => r.estados);
  for (const lista of [regioes, estados]) {
    for (const campo of ["total", "cliente", "loja"]) assert.equal(lista.reduce((s: number, l: any) => s + l.frete[campo], 0), atual.frete[campo], campo);
    for (const campo of ["pedidos", "vendas", "lucro"]) assert.equal(lista.reduce((s: number, l: any) => s + l[campo], 0), atual[campo], campo);
  }
});

test("os 27 estados têm região", async () => {
  const t = preparar();
  const siglas = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
  await ler(t, ...siglas.map((uf) => pedido("2026-12-02", 10, 10, uf)));
  const { regioes } = await ver(t);
  assert.deepEqual(Object.fromEntries(regioes.map((r: any) => [r.chave, r.estados.length])), { Nordeste: 9, Norte: 7, "Centro-Oeste": 4, Sudeste: 4, Sul: 3 });
});

test("envio sem custo informado não vira zero, e o valor digitado vale", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 0, null));
  assert.deepEqual((await ver(t)).atual.frete, { total: null, cliente: null, loja: null, medio: null, comLoja: 0, semDado: 1 });
  await t.pedir(`/api/ajustes/pedidos/${numero}`, { corpo: { freteLoja: 1800 } });
  assert.deepEqual((await ver(t)).atual.frete, { total: 1800, cliente: 0, loja: 1800, medio: 1800, comLoja: 1, semDado: 0 });
});

test("cliente que pagou mais que o custo aparece como sobra", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 20, 18));
  const { atual, maiores, comparar } = await ver(t);
  assert.deepEqual([atual.frete.loja, atual.frete.comLoja, maiores, comparar.cliente.pedidos], [-200, 0, [], 1]);
});

test("os outros canais ficam à parte, só com o que descontaram da loja", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 20, 20));
  t.banco.db.exec(DA_SHOPEE);
  const { atual, outros } = await ver(t);
  assert.deepEqual([atual.pedidos, atual.frete.total], [1, 2000]);
  assert.deepEqual(outros, [{ canal: "shopee", pedidos: 2, loja: 333, comLoja: 1, semDado: 0 }, { canal: "tiktok_shop", pedidos: 1, loja: null, comLoja: 0, semDado: 1 }]);
});

test("compara com o período anterior e mostra os últimos 12 meses", async () => {
  const t = preparar();
  await ler(t, pedido("2026-12-02", 0, 30), pedido("2026-11-05", 20, 20), pedido("2026-01-05", 0, 12), pedido("2025-12-28", 0, 50));
  const { antes, meses } = await ver(t);
  assert.deepEqual([antes.de, antes.ate, antes.frete.total, antes.frete.loja], ["2026-11-01", "2026-11-20", 2000, 0]);
  assert.deepEqual([meses.length, meses[0].mes, meses[0].frete.loja, meses[10].frete.total, meses[11].frete.loja], [12, "2026-01", 1200, 2000, 3000]);
  assert.equal((await ver(t, "de=2026-02-01&ate=2026-02-10")).atual.pedidos, 0);
});

test("compara pedidos com e sem frete pago pela loja, sem contar retirada", async () => {
  const t = preparar();
  const retirada = pedido("2026-12-04", 0, 0, "SP", { fulfillment_orders: [envio(null, null, { shipping: { type: "pickup" } })] });
  await ler(t, pedido("2026-12-02", 20, 20), pedido("2026-12-03", 0, 30, "PR"), pedido("2026-12-03", 0, 10, "RJ"), retirada);
  const { comparar, maiores } = await ver(t);
  assert.deepEqual([comparar.loja.pedidos, comparar.cliente.pedidos], [2, 1]);
  assert.deepEqual(maiores.map((m: any) => [m.uf, m.dia, m.loja]), [["PR", "2026-12-03", 3000], ["RJ", "2026-12-03", 1000]]);
});

test("período inválido é recusado", async () => {
  assert.equal((await preparar().pedir("/api/frete?de=2026-13-01")).status, 400);
});
