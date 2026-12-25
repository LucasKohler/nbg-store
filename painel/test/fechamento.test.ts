import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos } from "../src/fontes/nuvemshop.ts";
import type { Teste } from "./apoio.ts";
import { EMAIL, cadastrarCustos, envio, pedidoLoja, preparar, redeDaLoja } from "./apoio.ts";

const NOVEMBRO = "de=2026-11-01&ate=2026-11-30";
const ver = async (t: Teste, mes = "2026-11") => (await t.pedir(`/api/fechamento?mes=${mes}`)).dados;
const fechar = (t: Teste, lucroFinal: unknown, mes: unknown = "2026-11") => t.pedir("/api/fechamento", { corpo: { mes, lucroFinal } });
const reabrir = (t: Teste, mes = "2026-11") => t.pedir("/api/fechamento/reabrir", { corpo: { mes } });
const resumo = async (t: Teste, consulta = "") => (await t.pedir(`/api/resumo?${consulta}`)).dados;
const linhas = (t: Teste) => t.banco.um("select count(*) n from fechamentos").n;
const gasto = (t: Teste, valor = 3000, mes = "2026-10") => t.pedir("/api/gastos/fixos", { corpo: { nome: "Plano da loja", valor, mes } });

/** Novembro vendido, lido até 02/12 e com gasto cadastrado. */
async function novembro(...mudar: Record<string, any>[]) {
  const t = preparar({}, "2026-12-02T15:00:00.000Z");
  cadastrarCustos(t.banco);
  const lista = mudar.length ? mudar : [{}, {}];
  t.rede = redeDaLoja(lista.map((m, i) => pedidoLoja({ id: i + 1, number: 1000 + i, paid_at: `2026-11-1${i}T15:00:00Z`, ...m })));
  const { cursor } = await pedidos.executar(t.ctx, null);
  t.banco.todos("insert into tarefas (fonte, cursor, proxima_em, ultima_ok) values ('nuvemshop-pedidos', ?, '2026-12-02T16:00:00Z', '2026-12-02T15:00:00Z') returning fonte", cursor);
  await gasto(t);
  return t;
}
const item = (dados: any, chave: string) => dados.itens.find((i: any) => i.chave === chave);

test("a conferência lista o que falta e deixa fechar mesmo assim", async () => {
  const semFrete = { fulfillment_orders: [envio(0, null)] };
  const t = await novembro({}, semFrete, semFrete, semFrete, semFrete, semFrete);
  t.banco.db.exec("insert into tarefas (fonte, proxima_em, ultima_ok) values ('importar-shopee', '9999', '2026-11-20T12:00:00Z')");
  const dados = await ver(t);
  assert.deepEqual([dados.bloqueio, dados.atual.incompletos.total, dados.atual.incompletos.motivos], [null, 5, { frete: 5 }]);
  assert.deepEqual([item(dados, "pedidos").ok, item(dados, "gastos").ok, item(dados, "anuncios").ok], [false, true, false]);
  assert.deepEqual([item(dados, "shopee").ok, item(dados, "tiktok_shop")], [false, undefined]);
  assert.equal((await fechar(t, dados.atual.lucroFinal)).status, 201);
});

test("com tudo em ordem, nada pede atenção", async () => {
  const t = await novembro();
  await t.pedir("/api/gastos/anuncios", { corpo: { plataforma: "meta", de: "2026-11-01", ate: "2026-11-30", valor: 1000 } });
  t.banco.db.exec("insert into tarefas (fonte, proxima_em, ultima_ok) values ('importar-shopee', '9999', '2026-12-01T12:00:00Z')");
  const dados = await ver(t);
  assert.ok(dados.itens.length >= 4 && dados.itens.every((i: any) => i.ok), JSON.stringify(dados.itens));
});

test("mês fechado guarda os números, a data e o autor, e as telas mostram o que foi guardado", async () => {
  const t = await novembro();
  const antes = (await resumo(t, NOVEMBRO)).atual;
  assert.equal((await fechar(t, antes.lucroFinal)).status, 201);
  // Uma mudança depois não chega ao número guardado
  t.banco.db.exec("update pedidos set lucro = 1, estornado = 1000 where id = '1'");
  const r = await resumo(t, NOVEMBRO);
  for (const campo of ["vendas", "pedidos", "lucro", "margem", "conta", "gastos", "lucroFinal", "margemFinal"]) assert.deepEqual(r.atual[campo], antes[campo], campo);
  assert.deepEqual([r.atual.fechamento.em, r.atual.fechamento.por], ["2026-12-02T15:00:00.000Z", EMAIL]);
  assert.equal(r.meses.find((m: any) => m.mes === "2026-11").lucroFinal, antes.lucroFinal);
  // Como período anterior, o mês inteiro também vem do que foi guardado
  t.agora = new Date("2027-01-05T15:00:00.000Z");
  assert.equal((await resumo(t, "de=2026-12-01&ate=2026-12-31")).antes.lucroFinal, antes.lucroFinal);
  // Parte do mês e um canal só continuam com a conta atual
  assert.equal((await resumo(t, "de=2026-11-01&ate=2026-11-29")).atual.fechamento, null);
  const site = (await resumo(t, `${NOVEMBRO}&canal=site`)).atual;
  assert.deepEqual([site.fechamento, site.lucro !== antes.lucro], [null, true]);
});

test("mês em andamento não fecha, e a resposta diz a partir de quando", async () => {
  const t = await novembro();
  const dados = await ver(t, "2026-12");
  assert.deepEqual([dados.bloqueio, dados.liberadoEm], ["andamento", "2027-01-01"]);
  const r = await fechar(t, dados.atual.lucroFinal, "2026-12");
  assert.equal(r.status, 400);
  assert.match(r.dados.mensagem, /01\/01\/2027/);
  assert.equal(linhas(t), 0);
  // O último dia do mês, em São Paulo, ainda é o mês em andamento
  t.agora = new Date("2026-12-01T02:59:00.000Z");
  assert.equal((await ver(t)).bloqueio, "andamento");
});

test("sem a leitura completa até o fim do mês, não fecha", async () => {
  const t = await novembro();
  const { lucroFinal } = (await ver(t)).atual;
  const cursores = [
    JSON.stringify({ desde: "2026-12-01T02:59:00.000Z", pagina: 1, inicio: null }),
    // Primeira carga ainda no meio: leu agora há pouco, mas faltam páginas
    JSON.stringify({ desde: "2026-09-01T03:00:00.000Z", pagina: 4, inicio: "2026-12-02T14:00:00.000Z" }), null,
  ];
  for (const cursor of cursores) {
    t.banco.todos("update tarefas set cursor = ? where fonte = 'nuvemshop-pedidos' returning fonte", cursor);
    assert.equal((await ver(t)).bloqueio, "leitura", String(cursor));
    assert.equal((await fechar(t, lucroFinal)).status, 400);
  }
  assert.equal(linhas(t), 0);
});

test("sem gasto fixo cadastrado, ou sem nenhum pedido com a conta completa, não fecha", async () => {
  const t = await novembro();
  t.banco.db.exec("delete from gastos_fixos");
  assert.equal((await ver(t)).bloqueio, "gastos");
  assert.equal((await fechar(t, 0)).status, 400);
  await gasto(t);
  t.banco.db.exec(`update pedidos set lucro = null, pendencias = '["frete"]'`);
  assert.equal((await ver(t)).bloqueio, "sem_lucro");
  assert.equal((await fechar(t, null)).status, 400);
  assert.equal(linhas(t), 0);
});

test("número que mudou durante a conferência não é gravado", async () => {
  const t = await novembro();
  const { lucroFinal } = (await ver(t)).atual;
  t.banco.db.exec("update pedidos set lucro = lucro - 100 where id = '1'");
  const r = await fechar(t, lucroFinal);
  assert.equal(r.status, 400);
  assert.match(r.dados.mensagem, /mudaram/);
  for (const torto of [undefined, "100", null, 1.5]) assert.equal((await fechar(t, torto)).status, 400);
  assert.equal(linhas(t), 0);
  assert.equal((await fechar(t, lucroFinal - 100)).status, 201);
});

test("dois fechamentos do mesmo mês deixam um só", async () => {
  const t = await novembro();
  const { lucroFinal } = (await ver(t)).atual;
  const respostas = await Promise.all([fechar(t, lucroFinal), fechar(t, lucroFinal)]);
  assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 400]);
  assert.equal(linhas(t), 1);
  assert.throws(() => t.banco.db.exec("insert into fechamentos (mes, dados, fechado_por, fechado_em) values ('2026-11', '{}', 'x', 'x')"), /UNIQUE/);
});

test("estorno depois do fechamento não muda o guardado e aparece como diferença", async () => {
  const t = await novembro();
  const { lucroFinal } = (await ver(t)).atual;
  await fechar(t, lucroFinal);
  assert.equal((await ver(t)).fechado.diferenca, null);
  t.banco.db.exec("update pedidos set situacao = 'devolvido', estornado = receita, lucro = lucro - 8000 where id = '1'");
  const { fechado } = await ver(t);
  assert.deepEqual([fechado.lucroFinal, fechado.diferenca], [lucroFinal, { lucroFinal: lucroFinal - 8000 }]);
  assert.deepEqual((await resumo(t, NOVEMBRO)).atual.fechamento.diferenca, { lucroFinal: lucroFinal - 8000 });
  // Gasto lançado depois também conta como mudança
  t.banco.db.exec("update pedidos set situacao = 'pago', estornado = 0, lucro = lucro + 8000 where id = '1'");
  assert.equal((await ver(t)).fechado.diferenca, null);
  await gasto(t, 4000, "2026-11");
  assert.deepEqual((await ver(t)).fechado.diferenca, { lucroFinal: lucroFinal - 1000 });
});

test("mês sem pedidos, fechado só com gastos, aparece igual no demonstrativo e no gráfico", async () => {
  const t = await novembro({ paid_at: "2026-10-11T15:00:00Z" });
  const { atual, itens } = await ver(t);
  assert.deepEqual([atual.lucroFinal, itens[0].ok], [-3000, false]);
  const doGrafico = async () => (await resumo(t, NOVEMBRO)).meses.find((m: any) => m.mes === "2026-11").lucroFinal;
  // Aberto, um mês vazio pode ser só falta de leitura
  assert.equal(await doGrafico(), null);
  assert.equal((await fechar(t, -3000)).status, 201);
  assert.deepEqual([(await resumo(t, NOVEMBRO)).atual.lucroFinal, await doGrafico()], [-3000, -3000]);
});

test("reaberto, o mês volta à conta atual, guarda quem reabriu e pode fechar de novo", async () => {
  const t = await novembro();
  const { lucroFinal } = (await ver(t)).atual;
  assert.equal((await reabrir(t)).status, 400);
  await fechar(t, lucroFinal);
  t.banco.db.exec("update pedidos set lucro = lucro - 500 where id = '1'");
  assert.equal((await reabrir(t)).status, 200);
  const { atual } = await resumo(t, NOVEMBRO);
  assert.deepEqual([atual.fechamento, atual.lucroFinal], [null, lucroFinal - 500]);
  assert.deepEqual(t.banco.um("select reaberto_por, reaberto_em, json_extract(dados, '$.lucroFinal') guardado from fechamentos"), { reaberto_por: EMAIL, reaberto_em: "2026-12-02T15:00:00.000Z", guardado: lucroFinal });
  assert.equal((await fechar(t, lucroFinal - 500)).status, 201);
  assert.equal(linhas(t), 2);
});

test("a conferência compara com o mês anterior, e mês inválido é recusado", async () => {
  const t = await novembro({}, { paid_at: "2026-10-11T15:00:00Z" });
  const dados = await ver(t);
  assert.deepEqual([dados.antes.mes, typeof dados.antes.lucroFinal], ["2026-10", "number"]);
  assert.equal((await ver(t, "2026-10")).antes, null);
  for (const mes of ["2026-13", "x"]) assert.equal((await t.pedir(`/api/fechamento?mes=${mes}`)).status, 400);
  assert.equal((await fechar(t, 0, "2026-13")).dados.campo, "mes");
  // Sem mês no endereço, o último que já acabou
  assert.equal((await t.pedir("/api/fechamento")).dados.mes, "2026-11");
});
