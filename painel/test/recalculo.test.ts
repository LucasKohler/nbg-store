import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos } from "../src/fontes/nuvemshop.ts";
import { executarCiclo } from "../src/fila.ts";
import { enfileirarRecalculo, recalcular, recalculo, regraDaTaxa } from "../src/recalculo.ts";
import type { Teste } from "./apoio.ts";
import { cadastrarCustos, pedidoLoja, preparar } from "./apoio.ts";

async function ler(t: Teste, ...lista: any[]) {
  t.rede = () => ({ corpo: lista });
  await pedidos.executar(t.ctx, null);
}
const lucro = (t: Teste, id = "9001") => t.banco.um("select lucro from pedidos where id = ?", id).lucro;
const custo = (alvo: string, valor: number, valeDesde: string) => ({ corpo: { alvo, valor, valeDesde } });

test("custo novo não muda pedido pago antes", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja(), pedidoLoja({ id: 9002, paid_at: "2026-12-20T12:00:00+0000" }));
  await t.pedir("/api/ajustes/custos", custo("tipo:tradicional", 4000, "2026-12-20"));
  assert.deepEqual([lucro(t), lucro(t, "9002")], [4291, 3791]);
  // A loja relê pedidos antigos quando algo muda neles, e a conta continua com o custo da época
  await ler(t, pedidoLoja());
  assert.equal(lucro(t), 4291);
});

test("custo com data passada completa os pedidos sem ler a loja de novo", async () => {
  const t = preparar();
  await ler(t, pedidoLoja());
  assert.equal(lucro(t), null);
  const lidas = t.fora().length;
  await t.pedir("/api/ajustes/custos", custo("tipo:tradicional", 3500, "2026-12-01"));
  await t.pedir("/api/ajustes/custos", custo("embalagem", 750, "2026-12-01"));
  await t.pedir("/api/ajustes/custos", custo("imposto", 400, "2026-12-01"));
  assert.equal(lucro(t), 4291);
  assert.equal(t.fora().length, lidas);
});

test("às 23h30 de São Paulo ainda é o mesmo dia e o mesmo mês", async () => {
  const t = preparar({}, "2026-02-01T12:00:00.000Z");
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja({ paid_at: "2026-02-01T02:30:00+0000" }));
  await t.pedir("/api/ajustes/custos", custo("tipo:tradicional", 4000, "2026-02-01"));
  assert.equal(lucro(t), 4291);
  const { mes, hoje, seteDias } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual([mes.pedidos, hoje.pedidos, seteDias.pedidos], [0, 0, 1]);
  assert.equal((await t.pedir("/api/pedidos?de=2026-01-31&ate=2026-01-31")).dados.pedidos.length, 1);
  assert.equal((await t.pedir("/api/pedidos?de=2026-02-01&ate=2026-02-01")).dados.pedidos.length, 0);
});

test("o custo da peça vence o do tipo; no mesmo dia, vale o último gravado", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja());
  await t.pedir("/api/ajustes/custos", custo("peca:11", 9000, "2026-12-01"));
  await t.pedir("/api/ajustes/custos", custo("peca:11", 3000, "2026-12-01"));
  assert.equal(lucro(t), 4791);
});

test("mais de cem pedidos são recalculados em páginas, sem pular quem pagou no mesmo segundo", async () => {
  const t = preparar();
  const todos = Array.from({ length: 230 }, (_, i) => pedidoLoja({ id: i + 1 }));
  for (let i = 0; i < 230; i += 49) await ler(t, ...todos.slice(i, i + 49));
  cadastrarCustos(t.banco);
  await enfileirarRecalculo(t.ctx, "2026-12-01").run();
  await executarCiclo(t.ctx, [recalculo]);
  assert.equal(t.banco.um("select count(lucro) as n from pedidos").n, 100);
  // Um ajuste mais recente no meio do caminho não perde o que faltava
  await enfileirarRecalculo(t.ctx, "2026-12-19").run();
  for (let i = 0; i < 3; i++) await executarCiclo(t.ctx, [recalculo]);
  assert.equal(t.banco.um("select count(lucro) as n from pedidos where lucro = 4291").n, 230);
  assert.equal(await executarCiclo(t.ctx, [recalculo]), null);
});

test("uma conta velha não sobrescreve o pedido que a loja acabou de cancelar", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja());
  // Entre a leitura e a gravação do recálculo, chega o cancelamento
  const original = t.banco.batch.bind(t.banco);
  let intrometeu = false;
  t.banco.batch = async (sentencas) => {
    if (!intrometeu) {
      intrometeu = true;
      await ler(t, pedidoLoja({ status: "cancelled" })); // no mesmo milissegundo
    }
    return original(sentencas);
  };
  await recalcular(t.ctx, ["9001"]);
  assert.deepEqual([lucro(t), t.banco.um("select custo from itens").custo], [0, 0]);
});

test("custo e tipo gravados no meio da conta entram nela", async () => {
  for (const mudar of ["insert into custos (alvo, valor, vale_desde, criado_por, criado_em) values ('tipo:tradicional', 5500, '2026-01-02', 'x', 'x')", "update pecas set tipo = 'oversized'"]) {
    const t = preparar();
    cadastrarCustos(t.banco);
    await ler(t, pedidoLoja());
    const original = t.banco.batch.bind(t.banco);
    let vezes = 0;
    t.banco.batch = async (sentencas) => {
      if (!vezes++) t.banco.db.exec(mudar);
      return original(sentencas);
    };
    await recalcular(t.ctx, ["9001"]);
    assert.deepEqual([lucro(t), vezes], [2291, 2]);
  }
});

test("se a execução cai no meio, a conta velha não entra por cima da nova", async () => {
  const t = preparar();
  cadastrarCustos(t.banco);
  await ler(t, pedidoLoja());
  const original = t.banco.batch.bind(t.banco);
  let vezes = 0;
  t.banco.batch = async (sentencas) => {
    if (vezes++) return original(sentencas);
    // Outra execução grava o custo novo e termina a conta dela
    t.banco.db.exec("insert into custos (alvo, valor, vale_desde, criado_por, criado_em) values ('tipo:tradicional', 5500, '2026-01-02', 'x', 'x')");
    await recalcular(t.ctx, ["9001"]);
    await original(sentencas);
    throw new Error("caiu");
  };
  await assert.rejects(recalcular(t.ctx, ["9001"]), /caiu/);
  assert.equal(lucro(t), 2291);
});

test("cada forma de pagamento aponta para a sua taxa", () => {
  assert.deepEqual(
    [["credit_card", 1], ["credit_card", 3], ["credit_card", null], ["debit_card", 1], ["pix", 1], ["boleto", null], ["custom", 1], [null, null]]
      .map(([forma, parcelas]) => regraDaTaxa(forma as any, parcelas as any)),
    ["cartao_1x", "cartao_3x", null, "debito", "pix", "boleto", "outro", null],
  );
});
