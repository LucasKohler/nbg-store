import assert from "node:assert/strict";
import { test } from "node:test";
import { EMAIL, cadastrarCustos, pedidoLoja, preparar } from "./apoio.ts";
import { gravarPedidos, traduzirPedido } from "../src/fontes/nuvemshop.ts";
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
