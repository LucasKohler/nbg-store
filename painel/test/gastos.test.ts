import assert from "node:assert/strict";
import { test } from "node:test";
import { pedidos } from "../src/fontes/nuvemshop.ts";
import type { Teste } from "./apoio.ts";
import { EMAIL, cadastrarCustos, pedidoLoja, preparar, redeDaLoja } from "./apoio.ts";

const fixo = (t: Teste, nome: unknown, valor: unknown, mes: unknown) => t.pedir("/api/gastos/fixos", { corpo: { nome, valor, mes } });
const anuncio = (t: Teste, plataforma: unknown, de: unknown, ate: unknown, valor: unknown) => t.pedir("/api/gastos/anuncios", { corpo: { plataforma, de, ate, valor } });
const ver = async (t: Teste, mes: string) => (await t.pedir(`/api/gastos?mes=${mes}`)).dados;
const resumo = async (t: Teste, consulta = "") => (await t.pedir(`/api/resumo?${consulta}`)).dados;
const linhas = (t: Teste, tabela: string) => t.banco.um(`select count(*) n from ${tabela}`).n;

/** Um pedido completo por dia pedido, todos com o mesmo lucro. */
async function vender(t: Teste, ...dias: string[]) {
  cadastrarCustos(t.banco);
  t.rede = redeDaLoja(dias.map((dia, i) => pedidoLoja({ id: i + 1, paid_at: `${dia}T15:00:00Z` })));
  await pedidos.executar(t.ctx, null);
}

test("gasto fixo trocado vale do mês escolhido em diante, e o histórico guarda os dois", async () => {
  const t = preparar();
  assert.equal((await fixo(t, "Plano da loja", 16400, "2026-10")).status, 201);
  assert.equal((await fixo(t, "  plano  da LOJA ", 20000, "2026-12")).status, 201);
  const de = async (mes: string) => (await ver(t, mes)).fixos.map((f: any) => [f.nome, f.valor, f.valeDesde]);
  assert.deepEqual(await de("2026-09"), []);
  assert.deepEqual(await de("2026-11"), [["Plano da loja", 16400, "2026-10"]]);
  assert.deepEqual(await de("2026-12"), [["plano da LOJA", 20000, "2026-12"]]);
  const { historico } = await ver(t, "2026-12");
  assert.deepEqual(historico.map((h: any) => [h.valor, h.valeDesde, h.criadoPor, h.criadoEm.slice(0, 10)]), [[20000, "2026-12", EMAIL, "2026-12-20"], [16400, "2026-10", EMAIL, "2026-12-20"]]);
});

test("no mesmo mês vale o último valor gravado", async () => {
  const t = preparar();
  await fixo(t, "Contador", 35000, "2026-12");
  await fixo(t, "Contador", 30000, "2026-12");
  assert.deepEqual((await ver(t, "2026-12")).fixos.map((f: any) => f.valor), [30000]);
});

test("zero encerra o gasto sem mexer nos meses anteriores", async () => {
  const t = preparar();
  await fixo(t, "Contador", 35000, "2026-10");
  await fixo(t, "Contador", 0, "2026-12");
  assert.deepEqual((await ver(t, "2026-12")).fixos, []);
  assert.equal((await ver(t, "2026-11")).fixos[0].valor, 35000);
});

test("gasto fixo inválido não grava e aponta o campo", async () => {
  const t = preparar();
  const casos: [unknown[], string][] = [
    [["  ", 100, "2026-12"], "nome"], [["x".repeat(61), 100, "2026-12"], "nome"], [[7, 100, "2026-12"], "nome"],
    [["Plano", -1, "2026-12"], "valor"], [["Plano", "", "2026-12"], "valor"], [["Plano", 1.5, "2026-12"], "valor"],
    [["Plano", 100, "2026-13"], "mes"], [["Plano", 100, "2026-12-01"], "mes"], [["Plano", 100, null], "mes"],
  ];
  for (const [[nome, valor, mes], campo] of casos) {
    const r = await fixo(t, nome, valor, mes);
    assert.deepEqual([r.status, r.dados.campo], [400, campo], JSON.stringify([nome, valor, mes]));
  }
  assert.equal(linhas(t, "gastos_fixos"), 0);
  assert.equal((await t.pedir("/api/gastos?mes=2026-00")).status, 400);
});

test("anúncio lançado aparece no mês, com plataforma, datas e autor", async () => {
  const t = preparar({}, "2026-12-24T15:00:00.000Z");
  assert.equal((await anuncio(t, "meta", "2026-12-01", "2026-12-24", 50000)).status, 201);
  const { anuncios } = await ver(t, "2026-12");
  assert.deepEqual(anuncios.map(({ plataforma, de, ate, valor, criadoPor }: any) => [plataforma, de, ate, valor, criadoPor]), [["meta", "2026-12-01", "2026-12-24", 50000, EMAIL]]);
  assert.deepEqual((await ver(t, "2026-11")).anuncios, []);
});

test("anúncio inválido não grava e aponta o campo", async () => {
  const t = preparar();
  const casos: [unknown[], string][] = [
    [["orkut", "2026-12-01", "2026-12-02", 100], "plataforma"], [["constructor", "2026-12-01", "2026-12-02", 100], "plataforma"],
    [["meta", "2026-02-30", "2026-12-02", 100], "de"], [["meta", "2026-12-03", "2026-12-02", 100], "ate"],
    [["meta", "2026-11-30", "2026-12-02", 100], "ate"], [["meta", "2026-12-01", "2026-12-21", 100], "ate"],
    [["meta", "2026-12-01", "2026-12-02", 0], "valor"], [["meta", "2026-12-01", "2026-12-02", "x"], "valor"],
  ];
  for (const [[plataforma, de, ate, valor], campo] of casos) {
    const r = await anuncio(t, plataforma, de, ate, valor);
    assert.deepEqual([r.status, r.dados.campo], [400, campo], JSON.stringify([plataforma, de, ate, valor]));
  }
  assert.equal(linhas(t, "anuncios"), 0);
});

test("datas repetidas na mesma plataforma são recusadas, e a mensagem diz qual lançamento já existe", async () => {
  const t = preparar();
  await anuncio(t, "meta", "2026-12-05", "2026-12-10", 10000);
  for (const [de, ate] of [["2026-12-10", "2026-12-12"], ["2026-12-01", "2026-12-05"], ["2026-12-06", "2026-12-07"], ["2026-12-01", "2026-12-20"]]) {
    const r = await anuncio(t, "meta", de, ate, 100);
    assert.deepEqual([r.status, r.dados.campo], [400, "de"], `${de} a ${ate}`);
    assert.match(r.dados.mensagem, /Meta.*05\/12 a 10\/12/);
  }
  assert.equal(linhas(t, "anuncios"), 1);
  assert.equal((await anuncio(t, "google", "2026-12-05", "2026-12-10", 100)).status, 201);
  assert.equal((await anuncio(t, "meta", "2026-12-11", "2026-12-12", 100)).status, 201);
});

test("lançamento apagado sai da conta, guarda quem apagou e pode voltar se os dias continuarem livres", async () => {
  const t = preparar();
  const { id } = (await anuncio(t, "meta", "2026-12-05", "2026-12-10", 10000)).dados;
  const marcar = (apagado: unknown, qual = id) => t.pedir(`/api/gastos/anuncios/${qual}`, { corpo: { apagado } });
  assert.equal((await marcar(true)).status, 200);
  assert.deepEqual((await ver(t, "2026-12")).anuncios, []);
  assert.deepEqual(t.banco.um("select apagado_por, apagado_em from anuncios"), { apagado_por: EMAIL, apagado_em: "2026-12-20T15:00:00.000Z" });
  assert.equal((await marcar(false)).status, 200);
  assert.equal((await ver(t, "2026-12")).anuncios.length, 1);
  await marcar(true);
  await anuncio(t, "meta", "2026-12-10", "2026-12-10", 100);
  assert.equal((await marcar(false)).status, 400);
  assert.equal((await ver(t, "2026-12")).anuncios.length, 1);
  assert.equal((await marcar("sim")).status, 400);
  assert.equal((await marcar(true, 999)).status, 404);
});

test("o gasto entra na proporção dos dias do período", async () => {
  const t = preparar({}, "2026-12-24T15:00:00.000Z");
  await fixo(t, "Plano da loja", 31000, "2026-12");
  const { atual } = await resumo(t);
  assert.equal(atual.gastos.totalFixos, 24000);
  assert.deepEqual([atual.gastos.dias, atual.gastos.diasDosMeses], [24, 31]);
});

test("as partes de um gasto somam o valor cheio", async () => {
  const t = preparar({}, "2026-12-31T15:00:00.000Z");
  await fixo(t, "Plano da loja", 10000, "2026-12");
  await anuncio(t, "meta", "2026-12-04", "2026-12-26", 9999);
  const partes = await Promise.all(["de=2026-12-01&ate=2026-12-07", "de=2026-12-08&ate=2026-12-19", "de=2026-12-20&ate=2026-12-31"].map((p) => resumo(t, p)));
  const total = (campo: string) => partes.reduce((s, p) => s + p.atual.gastos[campo], 0);
  assert.deepEqual([total("totalFixos"), total("totalAnuncios")], [10000, 9999]);
  assert.ok(partes.every((p) => p.atual.gastos.totalFixos > 0));
});

test("período de vários meses soma cada mês com o valor que valia nele", async () => {
  const t = preparar();
  await fixo(t, "Plano da loja", 3000, "2026-10");
  await fixo(t, "Plano da loja", 6000, "2026-11");
  await fixo(t, "Contador", 1000, "2026-11");
  const { atual } = await resumo(t, "de=2026-10-16&ate=2026-11-30");
  // Outubro tem 31 dias: 3000 − arredonda(3000 × 15 ÷ 31) = 1548
  assert.deepEqual(atual.gastos.fixos, [{ nome: "Plano da loja", valor: 7548 }, { nome: "Contador", valor: 1000 }]);
  assert.equal(atual.gastos.totalFixos, 8548);
});

test("lucro final é o lucro dos pedidos menos anúncios e gastos fixos", async () => {
  const t = preparar({}, "2026-12-31T15:00:00.000Z");
  await vender(t, "2026-12-10", "2026-12-11");
  t.banco.db.exec("update pedidos set lucro = 50000");
  await fixo(t, "Plano da loja", 30000, "2026-12");
  await anuncio(t, "meta", "2026-12-01", "2026-12-31", 20000);
  const { atual } = await resumo(t);
  assert.deepEqual([atual.lucro, atual.lucroFinal, atual.faltaGasto], [100000, 50000, null]);
  assert.equal(atual.margemFinal, 50000 / 17980);
  assert.deepEqual(atual.gastos.anuncios, [{ plataforma: "meta", valor: 20000 }]);
});

test("estorno maior que as peças não encolhe a base da margem final", async () => {
  const t = preparar({}, "2026-12-31T15:00:00.000Z");
  await vender(t, "2026-12-10", "2026-12-11");
  // As peças custaram 89,90, e o estorno levou também 20,00 de frete
  t.banco.db.exec("update pedidos set estornado = 10990 where id = '1'");
  await fixo(t, "Plano da loja", 1000, "2026-12");
  const { atual } = await resumo(t);
  assert.equal(atual.margemFinal, atual.lucroFinal / 8990);
});

test("mês sem gasto fixo cadastrado não ganha lucro final", async () => {
  const t = preparar();
  await vender(t, "2026-11-10", "2026-12-10");
  await fixo(t, "Plano da loja", 1000, "2026-12");
  const mes = await resumo(t);
  assert.equal(typeof mes.atual.lucroFinal, "number");
  assert.deepEqual([mes.antes.lucroFinal, mes.antes.gastos, mes.antes.faltaGasto], [null, null, "2026-11"]);
  // Um mês sem cadastro basta para o período inteiro ficar sem lucro final
  const dois = await resumo(t, "de=2026-11-15&ate=2026-12-20");
  assert.deepEqual([dois.atual.lucroFinal, dois.atual.faltaGasto], [null, "2026-11"]);
});

test("sem anúncio lançado o lucro final aparece, com a linha zerada", async () => {
  const t = preparar({}, "2026-12-31T15:00:00.000Z");
  await vender(t, "2026-12-10");
  await fixo(t, "Plano da loja", 1000, "2026-12");
  const { atual } = await resumo(t);
  assert.equal(atual.lucroFinal, atual.lucro - 1000);
  assert.deepEqual([atual.gastos.anuncios, atual.gastos.totalAnuncios], [[], 0]);
});

test("com todos os pedidos incompletos não há lucro final, e o filtro de canal também não mostra", async () => {
  const t = preparar();
  await vender(t, "2026-12-10");
  await fixo(t, "Plano da loja", 1000, "2026-12");
  const site = await resumo(t, "canal=site");
  assert.deepEqual([site.atual.lucroFinal, site.atual.gastos, site.atual.faltaGasto], [null, null, null]);
  assert.ok(site.meses.every((m: any) => m.lucroFinal === null));
  t.banco.db.exec(`update pedidos set lucro = null, pendencias = '["frete"]'`);
  assert.equal((await resumo(t)).atual.lucroFinal, null);
});

test("cada mês do gráfico diz o lucro final ou que falta o gasto", async () => {
  const t = preparar();
  await vender(t, "2026-11-10", "2026-12-10");
  await fixo(t, "Plano da loja", 3100, "2026-12");
  const { meses } = await resumo(t);
  const [novembro, dezembro] = meses.slice(-2);
  assert.deepEqual([novembro.lucroFinal, novembro.faltaGasto], [null, "2026-11"]);
  // O mês em andamento conta até hoje: 20 de 31 dias
  assert.deepEqual([dezembro.lucroFinal, dezembro.faltaGasto], [dezembro.lucro - 2000, null]);
  // Mês sem pedido não vira prejuízo no gráfico
  assert.equal(meses[0].lucroFinal, null);
});
