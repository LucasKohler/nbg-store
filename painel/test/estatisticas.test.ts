// Estatísticas: a conta, o mínimo de casos e a tela no Chrome instalado. Tudo inventado.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { abrirPrevia } from "../previa.ts";
import type { Teste } from "./apoio.ts";
import { preparar } from "./apoio.ts";

let chrome: any;
before(async () => { chrome = await chromium.launch({ channel: "chrome" }); });
after(() => chrome?.close());

// O relógio dos testes está em 20/12/2026, 12h em São Paulo
const DEZEMBRO = "de=2026-12-01&ate=2026-12-20";
const ver = async (t: Teste, consulta = DEZEMBRO) => (await t.pedir(`/api/estatisticas?${consulta}`)).dados;
const pronto = (t: Teste) => t.banco.db.exec("insert into tarefas (fonte, cursor, proxima_em, ultima_ok) values ('nuvemshop-clientes', null, '9999', '2026-12-20')");
let id = 0;
function pedido(t: Teste, { canal = "site", situacao = "pago", pago = "2026-12-10T15:00:00.000Z" as string | null, criado = pago ?? "2026-12-10T15:00:00.000Z", enviado = null as string | null, receita = 10000, lucro = 3000 as number | null, pecas = [["a", 1]] as [string, number][] } = {}) {
  const chave = String(++id);
  t.banco.todos("insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, enviado_em, receita, frete_cliente, frete_loja, taxa_estimada, embalagem, imposto, lucro, atualizado_em) values (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, '2026-12-20') returning id",
    chave, canal, chave, situacao, criado, pago, enviado, receita, lucro);
  pecas.forEach(([peca, quantidade], linha) => {
    t.banco.todos("insert or ignore into pecas (id, nome, atualizado_em) values (?, ?, '2026-12-01') returning id", peca, `Peça ${peca}`);
    t.banco.todos("insert into itens (pedido_id, linha, peca_id, quantidade, valor, custo) values (?, ?, ?, ?, ?, 0) returning linha", chave, linha + 1, peca, quantidade, Math.round(receita / pecas.length));
  });
  return chave;
}
const compra = (t: Teste, cliente: string, dia: string, chave = `x${++id}`) => t.banco.todos("insert into compras (pedido_id, cliente, pago_em) values (?, ?, ?) returning cliente", chave, cliente, `${dia}T12:00:00.000Z`);
const vezes = (n: number, fazer: (i: number) => void) => { for (let i = 0; i < n; i++) fazer(i); };

test("quem fez a primeira compra há menos de 90 dias fica fora da taxa de volta em 90 dias", async () => {
  const t = preparar();
  pronto(t);
  vezes(20, (i) => compra(t, `antigo${i}`, "2026-01-10"));
  vezes(5, (i) => compra(t, `antigo${i}`, "2026-02-10"));
  compra(t, "antigo5", "2026-06-10"); // voltou, mas depois dos 90 dias
  compra(t, "novo", "2026-11-10"); // há 40 dias, sem voltar
  compra(t, "novo-que-voltou", "2026-11-10");
  compra(t, "novo-que-voltou", "2026-11-12");
  const { recompra: r } = await ver(t);
  assert.deepEqual(r.em90Dias, { casos: 20, parte: 5, taxa: 0.25 });
  assert.deepEqual(r.voltaram, { casos: 22, parte: 7, taxa: 7 / 22 });
  assert.deepEqual([r.clientes, r.vezes, r.diasAteVoltar, r.desde], [22, [15, 7, 0, 0], { casos: 7, mediana: null }, "2026-01-10"]);
});

test("a recompra vale o histórico todo do site, avisa enquanto ele é lido e não existe nos outros canais", async () => {
  const t = preparar();
  assert.deepEqual((await ver(t)).recompra, { estado: "preparando" });
  pronto(t);
  assert.deepEqual((await ver(t, `${DEZEMBRO}&canal=shopee`)).recompra, { estado: "so_site" });
  compra(t, "codigo-1", "2026-03-10", pedido(t, { pago: "2026-03-10T12:00:00.000Z" }));
  compra(t, "codigo-1", "2026-04-10", pedido(t, { pago: "2026-04-10T12:00:00.000Z", receita: 5000 }));
  compra(t, "codigo-2", "2026-04-11", pedido(t, { pago: "2026-04-11T12:00:00.000Z", receita: 5000 }));
  const { recompra, pedidos } = await ver(t);
  assert.equal(pedidos, 0);
  assert.deepEqual(recompra.valorPorCliente, { desde: "2026-03-10", clientes: 2, medio: 10000 });
  assert.doesNotMatch(JSON.stringify(recompra), /codigo-/);
});

test("um par de peças aparece com 3 pedidos, e dois tamanhos da mesma peça não formam par", async () => {
  const t = preparar();
  vezes(3, (i) => pedido(t, { pecas: i ? [["a", 1], ["b", 2]] : [["b", 1], ["a", 1], ["a", 1]] }));
  vezes(2, () => pedido(t, { pecas: [["a", 1], ["c", 1]] }));
  assert.deepEqual((await ver(t)).juntas, [{ pecas: [{ id: "a", nome: "Peça a" }, { id: "b", nome: "Peça b" }], pedidos: 3 }]);
  // Todo par que atinge o mínimo aparece, por mais que sejam
  vezes(3, () => pedido(t, { pecas: ["p", "q", "r", "s", "u", "v"].map((p) => [p, 1]) }));
  assert.equal((await ver(t)).juntas.length, 16);
});

test("com menos de 20 casos vem a quantidade sem a taxa nem a mediana, e com 20 elas aparecem", async () => {
  const t = preparar();
  vezes(18, (i) => pedido(t, { receita: 5000 + i * 100 }));
  pedido(t, { situacao: "cancelado", lucro: 0 });
  let e = await ver(t);
  assert.deepEqual([e.valor.casos, e.valor.mediano, e.problemas.cancelados], [18, null, { casos: 19, parte: 1, taxa: null }]);
  vezes(2, () => pedido(t, { receita: 20000, situacao: "devolvido" }));
  pedido(t, { situacao: "pendente", pago: null, criado: "2026-12-12T12:00:00.000Z", lucro: null });
  e = await ver(t);
  assert.deepEqual([e.pedidos, e.valor.mediano], [20, 5950]);
  assert.deepEqual(e.problemas, { naoPagos: { casos: 22, parte: 1, taxa: 1 / 22 }, cancelados: { casos: 21, parte: 1, taxa: 1 / 21 }, devolvidos: { casos: 21, parte: 2, taxa: 2 / 21 } });
});

test("cancelado e devolvido contam pelo dia do pagamento, como as vendas, e não pago pelo dia do pedido", async () => {
  const t = preparar();
  pedido(t, { situacao: "devolvido", criado: "2026-11-30T12:00:00.000Z", pago: "2026-12-01T12:00:00.000Z" });
  const { problemas, pedidos } = await ver(t);
  assert.deepEqual([pedidos, problemas.devolvidos.parte, problemas.devolvidos.casos, problemas.naoPagos.casos], [1, 1, 1, 0]);
});

test("pedidos por quantidade de peças juntam 5 ou mais, e o que não tem lucro calculado fica dito", async () => {
  const t = preparar();
  pedido(t, { pecas: [["a", 1]] });
  pedido(t, { pecas: [["a", 3], ["b", 2]], receita: 40000, lucro: 8000 });
  pedido(t, { pecas: [["a", 7]], receita: 60000, lucro: null });
  const e = await ver(t);
  assert.deepEqual(e.porQuantidade, [
    { pecas: 1, pedidos: 1, vendas: 10000, medio: 10000, lucro: 3000, margem: 0.3, incompletos: 0 },
    { pecas: 5, pedidos: 2, vendas: 100000, medio: 50000, lucro: 8000, margem: 0.2, incompletos: 1 },
  ]);
  assert.equal(e.pecasPorPedido, 13 / 3);
});

test("o peso no lucro soma 100% nas peças que deram lucro, e o prejuízo aparece à parte", async () => {
  const t = preparar();
  pedido(t, { pecas: [["a", 1]], lucro: 8000 });
  pedido(t, { pecas: [["b", 1]], lucro: 2000 });
  pedido(t, { pecas: [["c", 1]], lucro: -1500 });
  pedido(t, { pecas: [["d", 2]], lucro: null });
  const { pecas } = await ver(t);
  assert.deepEqual(pecas.lista.map((p: any) => [p.id, p.parte, p.acumulado]), [["a", 0.8, 0.8], ["b", 0.2, 1]]);
  assert.deepEqual([pecas.fazem80, pecas.comLucro, pecas.prejuizo, pecas.unidadesForaDaConta], [1, 2, { pecas: 1, valor: -1500 }, 2]);
});

test("o prazo de envio do site só conta o que o painel viu sair, e a Shopee conta sempre", async () => {
  const t = preparar({}, "2027-02-01T15:00:00.000Z");
  pedido(t, { pago: "2026-12-10T12:00:00.000Z", enviado: "2027-01-20T12:00:00.000Z", situacao: "enviado" });
  vezes(10, () => pedido(t, { pago: "2026-12-27T12:00:00.000Z", enviado: "2026-12-29T12:00:00.000Z", situacao: "enviado" }));
  vezes(10, () => pedido(t, { canal: "shopee", pago: "2026-12-10T12:00:00.000Z", enviado: "2026-12-16T12:00:00.000Z", situacao: "enviado" }));
  pedido(t, { pago: "2027-01-22T12:00:00.000Z" });
  const { envio } = await ver(t, "de=2026-12-01&ate=2027-01-31");
  assert.deepEqual(envio, { casos: 20, mediana: 4, siteDesde: "2026-12-26", foraDaConta: 1, faixas: { ate3: 10, ate7: 10, ate15: 0, mais15: 0 }, esperando: { pedidos: 1, desde: "2027-01-22", maisAntigoEmDias: 10 } });
});

test("o canal filtra tudo, e filtro inválido é recusado", async () => {
  const t = preparar();
  pedido(t);
  pedido(t, { canal: "shopee", receita: 7000 });
  assert.deepEqual([(await ver(t)).pedidos, (await ver(t, `${DEZEMBRO}&canal=shopee`)).valor.medio], [2, 7000]);
  for (const errado of ["canal=outro", "de=2026-13-01"]) assert.equal((await t.pedir(`/api/estatisticas?${errado}`)).status, 400);
});

for (const largura of [360, 1280]) test(`a tela diz "poucos dados" com a quantidade, sem deslizar de lado, em ${largura} pixels`, async (t) => {
  const previa = await abrirPrevia(0);
  t.after(() => previa.fechar());
  const contexto = await chrome.newContext({ viewport: { width: largura, height: 740 } });
  await contexto.route((u: URL) => u.hostname !== "localhost", (r: any) => r.abort());
  const p = await contexto.newPage();
  p.setDefaultTimeout(5000);
  const erros: string[] = [];
  p.on("pageerror", (e: Error) => erros.push(String(e)));
  p.on("dialog", (d: any) => { erros.push("abriu um alerta"); d.dismiss(); });
  t.after(async () => { await contexto.close(); assert.deepEqual(erros, []); });
  await p.goto(`${previa.endereco}/#estatisticas?${DEZEMBRO}`);
  await p.locator("main h1").first().waitFor();
  const cartao = async (nome: string) => (await p.locator(".cartao", { has: p.getByRole("heading", { name: nome, exact: true }) }).innerText()).replace(/\s+/g, " ");
  assert.match(await cartao("Pedido do meio"), /poucos dados \d+ pedidos/);
  assert.match(await cartao("Cancelados depois de pagos"), /poucos dados \d+ de \d+ pedidos pagos/);
  assert.match(await cartao("Voltaram em 90 dias"), /poucos dados 0 de 0 clientes/);
  assert.match(await cartao("Quem dá o lucro"), /80% do lucro/);
  assert.match(await cartao("Compradas juntas"), /Nenhum par/);
  const link = p.getByRole("link", { name: "Ver esses pedidos" });
  assert.match(await link.getAttribute("href"), /^#pedidos\?.*de=2026-1[12]-\d\d.*situacao=pago/);
  assert.equal(await p.locator("nav [aria-current]", { hasText: "Estatísticas" }).count(), 2);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "desliza de lado");
});
