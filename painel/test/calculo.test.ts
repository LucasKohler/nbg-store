import assert from "node:assert/strict";
import { test } from "node:test";
import type { PedidoCalculo, Vigentes } from "../src/tipos.ts";
import { calcularPedido, ratear } from "../src/calculo.ts";

const PIX = { percentual: 99, fixo: 0 };
const CARTAO = { percentual: 369, fixo: 35 };
const v = (mudar: Partial<Vigentes> = {}): Vigentes => ({ embalagem: 750, imposto: 400, taxa: PIX, ...mudar });
const peca = (custoUnitario: number | null = 3500, mudar = {}) => ({ quantidade: 1, custoUnitario, temTipo: true, voltou: 0, ...mudar });
const pedido = (mudar: Partial<PedidoCalculo> = {}): PedidoCalculo => ({
  situacao: "pago", enviado: false, receita: 8990, estornado: 0, freteCliente: 0, freteLoja: 0, taxaConfirmada: null, itens: [peca()], ...mudar,
});
const oversized = (mudar: Partial<PedidoCalculo> = {}) => pedido({ receita: 12490, itens: [peca(5500)], ...mudar });
const conta = (p: PedidoCalculo, vig = v()) => { const r = calcularPedido(p, vig); return [r.taxaEstimada, r.imposto, r.lucro]; };

test("oversized no cartão", () => assert.deepEqual(conta(oversized(), v({ taxa: CARTAO })), [496, 500, 5244]));
test("tradicional no Pix", () => assert.deepEqual(conta(pedido()), [89, 360, 4291]));
test("a taxa incide também sobre o frete do cliente", () => assert.deepEqual(conta(pedido({ freteCliente: 2000, freteLoja: 1800 })), [109, 360, 4471]));
test("duas peças têm uma embalagem só", () => {
  assert.deepEqual(conta(pedido({ receita: 16182, itens: [peca(3500, { quantidade: 2 })] })), [160, 647, 7625]);
  assert.deepEqual(conta(pedido({ receita: 16182, itens: [peca(), peca()] })), [160, 647, 7625]);
});

test("a taxa confirmada vale no lucro, e a estimada continua à vista", () => {
  const r = calcularPedido(oversized({ taxaConfirmada: 510 }), v({ taxa: CARTAO }));
  assert.deepEqual([r.taxaEstimada, r.lucro], [496, 5244 - 14]);
  assert.equal(calcularPedido(oversized({ taxaConfirmada: 510 }), v({ taxa: null })).lucro, 5230);
});

test("cada dado que falta deixa o pedido incompleto pelo seu motivo", () => {
  const casos: [string, PedidoCalculo, Vigentes][] = [
    ["custo", pedido({ itens: [peca(null)] }), v()],
    ["tipo", pedido({ itens: [peca(null, { temTipo: false })] }), v()],
    ["embalagem", pedido(), v({ embalagem: null })],
    ["imposto", pedido(), v({ imposto: null })],
    ["taxa", pedido(), v({ taxa: null })],
    ["frete", pedido({ freteLoja: null }), v()],
    ["frete_cliente", pedido({ freteCliente: null }), v()],
    ["estorno", pedido({ estornado: null }), v()],
  ];
  for (const [motivo, p, vig] of casos) {
    const r = calcularPedido(p, vig);
    assert.deepEqual([r.lucro, r.pendencias], [null, [motivo]]);
  }
  assert.deepEqual(calcularPedido(pedido(), v({ embalagem: 0, imposto: 0 })).pendencias, []);
});

test("pedido pendente não tem lucro nem cobra ajuste", () => {
  const r = calcularPedido(pedido({ situacao: "pendente", freteLoja: null }), v({ taxa: null }));
  assert.deepEqual([r.lucro, r.pendencias], [null, []]);
});

test("cancelado antes do envio é zero, mesmo sem custos cadastrados", () => {
  const r = calcularPedido(pedido({ situacao: "cancelado", freteLoja: null, itens: [peca(null)] }), v({ embalagem: null, taxa: null }));
  assert.deepEqual(r, { taxaEstimada: 0, embalagem: 0, imposto: 0, custos: [0], lucro: 0, pendencias: [] });
});

test("estorno total após o envio mantém os custos", () => {
  const p = pedido({ situacao: "devolvido", enviado: true, estornado: 8990, freteLoja: 1800 });
  assert.deepEqual(conta(p), [89, 0, -6139]);
  assert.deepEqual(conta({ ...p, itens: [peca(3500, { voltou: 1 })] }), [89, 0, -2639]);
  const duas = { ...p, receita: 17980, estornado: 17980 };
  assert.equal(calcularPedido({ ...duas, itens: [peca(3500, { quantidade: 2 })] }, v()).lucro! + 3500, calcularPedido({ ...duas, itens: [peca(3500, { quantidade: 2, voltou: 1 })] }, v()).lucro);
  // Com frete do cliente devolvido junto, o imposto não fica negativo
  assert.equal(calcularPedido({ ...p, freteCliente: 2000, estornado: 10990 }, v()).imposto, 0);
});

test("estorno parcial reduz a receita e o imposto", () => {
  assert.deepEqual(conta(oversized({ situacao: "enviado", enviado: true, estornado: 3000 }), v({ taxa: CARTAO })), [496, 380, 2364]);
});

test("o rateio fecha no centavo, inclusive negativo e sem pesos", () => {
  for (const [total, pesos] of [[10000, [1, 1, 1]], [-1001, [8990, 12490]], [7, [0, 0]], [1, [5, 5, 5]], [0, [1, 2]]] as [number, number[]][]) {
    const partes = ratear(total, pesos);
    assert.equal(partes.reduce((a, b) => a + b, 0), total);
    assert.ok(partes.every(Number.isInteger));
  }
  assert.deepEqual(ratear(10000, [1, 1, 1]), [3334, 3333, 3333]);
  assert.deepEqual(ratear(300, [2, 1]), [200, 100]);
});
