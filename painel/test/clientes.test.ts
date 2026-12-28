// Cupons, estados e clientes novos ou que voltaram. Nomes, documentos e valores inventados.
import assert from "node:assert/strict";
import { test } from "node:test";
import { executarCiclo } from "../src/fila.ts";
import { historico, pedidos } from "../src/fontes/nuvemshop.ts";
import { TAREFAS } from "../src/tarefas.ts";
import type { Teste } from "./apoio.ts";
import { ateOFim, cadastrarCustos, envio, pedidoLoja, preparar, redeDaLoja } from "./apoio.ts";

const MARIA = { contact_identification: "111.222.333-44", contact_email: "maria@exemplo.com" };
const para = (uf: string | null, mudar = {}) => envio(0, 0, { destination: { province: { code: uf, name: null } }, ...mudar });
let numero = 0;
const pedido = (dia: string, mudar = {}) => pedidoLoja({ id: ++numero, number: numero, paid_at: `${dia}T15:00:00Z`, created_at: `${dia}T14:00:00Z`, ...mudar });

/** A loja inteira. Os pedidos do painel são os escolhidos; o histórico lê todos. */
async function ler(t: Teste, doPainel: any[], antigos: any[] = []) {
  cadastrarCustos(t.banco);
  t.rede = redeDaLoja([...doPainel, ...antigos]);
  await executarCiclo(t.ctx, [historico]);
  t.rede = redeDaLoja(doPainel);
  await pedidos.executar(t.ctx, null);
}
const ver = async (t: Teste, consulta = "de=2026-12-01&ate=2026-12-20") => (await t.pedir(`/api/clientes?${consulta}`)).dados;
const linhas = (lista: any[], ...campos: string[]) => lista.map((l) => [l.chave, l.pedidos, ...campos.map((c) => l[c])]);

test("nome, documento, e-mail, telefone e endereço não ficam no banco, no log nem na resposta", async (t0) => {
  const t = preparar();
  const log: string[] = [];
  for (const nome of ["log", "error", "warn"] as const) t0.mock.method(console, nome, (...a: unknown[]) => log.push(a.join(" ")));
  const pessoa = { name: "Maria Silva", phone: "21999998888", identifier: "11122233344", street: "Rua das Flores", zipcode: "80010000", city: "Curitiba" };
  await ler(t, [pedido("2026-12-10", {
    ...MARIA, contact_name: "Maria Silva", contact_phone: "21999998888", customer: pessoa, shipping_address: pessoa, billing_address: "Rua das Flores", billing_province: "São Paulo",
    fulfillment_orders: [envio(0, 0, { recipient: pessoa, destination: { ...pessoa, province: { code: "PR", name: "Paraná" } } })],
  })]);
  const resposta = await ver(t);
  const { codigo } = t.banco.um("select cliente as codigo from compras");
  const achavel = /Maria|99998888|maria@|111\D?222\D?333|Flores|80010000|Curitiba/i;
  assert.doesNotMatch(t.banco.despejo(), achavel);
  assert.doesNotMatch(log.join("\n"), achavel);
  assert.doesNotMatch(JSON.stringify(resposta), achavel);
  for (const caminho of ["/api/clientes?de=2026-12-01&ate=2026-12-20", "/api/pedidos?de=2026-12-01&ate=2026-12-20", `/api/pedidos/${numero}`, "/api/resumo"]) {
    assert.doesNotMatch(JSON.stringify((await t.pedir(caminho)).dados), new RegExp(codigo.replace(/[+/=]/g, "\\$&")), caminho);
  }
  // Só o que serve para o código e para o estado
  for (const { url } of t.fora().filter((c) => c.url.pathname.endsWith("/orders"))) {
    assert.doesNotMatch(url.searchParams.get("fields")!, /contact_(name|phone)|customer|address|note|billing_(?!province)/);
  }
});

test("o código não é um resumo que se descobre testando documentos", async () => {
  const codigoCom = async (cifraChave: string) => {
    const t = preparar({ cifraChave });
    await ler(t, [pedido("2026-12-10", MARIA)]);
    return t.banco.um("select cliente from compras").cliente;
  };
  assert.notEqual(await codigoCom("uma"), await codigoCom("outra"));
});

test("o mesmo documento com e sem pontos é o mesmo cliente, e o e-mail vale quando não há documento", async () => {
  const t = preparar();
  await ler(t, [
    pedido("2026-12-02", { contact_identification: "111.222.333-44" }), pedido("2026-12-03", { contact_identification: "11122233344", contact_email: "outro@exemplo.com" }),
    pedido("2026-12-04", { contact_email: "Ana@Exemplo.com " }), pedido("2026-12-05", { contact_identification: "", contact_email: "ana@exemplo.com" }),
  ]);
  assert.deepEqual(linhas((await ver(t)).clientes), [["novo", 2], ["voltou", 2]]);
});

test("sem documento e sem e-mail, ou com o preenchimento padrão da loja, é sem dado", async () => {
  const t = preparar();
  await ler(t, [pedido("2026-12-02"), pedido("2026-12-03", { contact_identification: "000.000.000-00", contact_email: "email@naoinformado.com" }), pedido("2026-12-04", MARIA)]);
  assert.deepEqual(linhas((await ver(t)).clientes), [["novo", 1], ["sem_dado", 2]]);
});

test("sem a senha interna nada é reconhecido, e a leitura dos pedidos continua", async () => {
  const t = preparar({ cifraChave: "" });
  await ler(t, [pedido("2026-12-02", MARIA)]);
  assert.equal(t.banco.um("select count(*) n from compras").n, 0);
  const r = await ver(t);
  assert.deepEqual([r.preparando, linhas(r.clientes)], [false, [["sem_dado", 1]]]);
});

test("compra antiga, fora do painel, faz o cliente contar como quem voltou, sem entrar nas vendas", async () => {
  const t = preparar();
  await ler(t, [pedido("2026-12-10", MARIA)], [pedido("2025-03-10", MARIA)]);
  assert.deepEqual(linhas((await ver(t)).clientes, "vendas"), [["voltou", 1, 8990]]);
  assert.equal(t.banco.um("select count(*) n from pedidos").n, 1);
  assert.equal((await t.pedir("/api/resumo?de=2025-03-01&ate=2025-03-31")).dados.atual.pedidos, 0);
});

test("pedido não pago não conta como primeira compra", async () => {
  const t = preparar();
  await ler(t, [pedido("2026-12-10", MARIA)], [pedido("2026-12-01", { ...MARIA, payment_status: "pending", paid_at: null })]);
  assert.deepEqual(linhas((await ver(t)).clientes), [["novo", 1]]);
});

test("primeira compra cancelada depois deixa de contar", async () => {
  const t = preparar();
  const [primeira, segunda] = [pedido("2026-12-05", MARIA), pedido("2026-12-10", MARIA)];
  await ler(t, [primeira, segunda]);
  assert.deepEqual(linhas((await ver(t)).clientes), [["novo", 1], ["voltou", 1]]);
  t.rede = redeDaLoja([{ ...primeira, status: "cancelled" }]);
  await pedidos.executar(t.ctx, null);
  assert.deepEqual(linhas((await ver(t)).clientes), [["novo", 1]]);
});

test("enquanto o histórico não termina, a tela avisa em vez de mostrar conta incompleta", async () => {
  const t = preparar();
  const antigos = Array.from({ length: 100 }, () => pedido("2025-01-10", { contact_email: `c${numero}@exemplo.com` }));
  const paginas = [antigos, [pedido("2024-05-01", MARIA)]];
  t.rede = ({ url }) => ({ corpo: paginas[Number(url.searchParams.get("page")) - 1] });
  assert.ok(TAREFAS.includes(historico));
  assert.equal((await ver(t)).preparando, true);
  await executarCiclo(t.ctx, [historico]);
  const meio = await ver(t);
  assert.deepEqual([meio.preparando, meio.clientes], [true, []]);
  await executarCiclo(t.ctx, [historico]);
  assert.equal((await ver(t)).preparando, false);
  assert.equal(t.banco.um("select count(*) n from compras").n, 101);
  // Terminada, não roda de novo sozinha
  t.avancar(60 * 24 * 30);
  assert.equal(await executarCiclo(t.ctx, [historico]), null);
});

test("o histórico pede poucos campos e nenhuma consulta por pedido", async () => {
  const t = preparar();
  t.rede = redeDaLoja([pedido("2025-01-10", MARIA)]);
  await ateOFim(t, historico);
  assert.equal(t.fora().length, 1);
  assert.doesNotMatch(t.fora()[0].url.searchParams.get("fields")!, /products|total|province|name|phone/);
});

test("cupom soma pedidos, vendas e desconto, sem descontar duas vezes", async () => {
  const t = preparar();
  const com = (code: string, discount_coupon: string, mudar = {}) => ({ coupon: [{ id: 1, code, type: "percentage" }], discount_coupon, total: "79.90", ...mudar });
  await ler(t, [pedido("2026-12-02", com("geek10", "10.00")), pedido("2026-12-03", com("GEEK10 ", "12.00")), pedido("2026-12-04")]);
  const { cupons } = await ver(t);
  assert.deepEqual(linhas(cupons, "desconto", "vendas"), [["GEEK10", 2, 2200, 15980], [null, 1, 0, 8990]]);
  const { atual } = (await t.pedir("/api/resumo?de=2026-12-01&ate=2026-12-20")).dados;
  assert.equal(cupons.reduce((s: number, c: any) => s + c.vendas, 0), atual.vendas);
  assert.equal(cupons.reduce((s: number, c: any) => s + c.lucro, 0), atual.lucro);
});

test("ajuste interno da loja não aparece como cupom", async () => {
  const t = preparar();
  await ler(t, [pedido("2026-12-02", { coupon: [{ id: 1, code: "EDIT-ORDER-6864aebe.7408" }], discount_coupon: "10.00" })]);
  assert.deepEqual(linhas((await ver(t)).cupons, "desconto"), [[null, 1, 0]]);
});

test("pedido com cupom e sem lucro conta nos pedidos e fica fora do lucro", async () => {
  const t = preparar();
  const cupom = { coupon: [{ code: "GEEK10" }], discount_coupon: "5.00" };
  await ler(t, [pedido("2026-12-02", cupom), pedido("2026-12-03", { ...cupom, fulfillment_orders: [envio(0, null)] })]);
  const [linha] = (await ver(t)).cupons;
  assert.deepEqual([linha.pedidos, linha.incompletos.total, linha.lucro], [2, 1, 4291]);
});

test("o estado é o da entrega; sem ele, o da cobrança; sem nenhum, sem estado", async () => {
  const t = preparar();
  await ler(t, [
    pedido("2026-12-02", { fulfillment_orders: [para("PR")], billing_province: "São Paulo" }),
    pedido("2026-12-03", { fulfillment_orders: [envio(0, 0, { destination: { province: { code: null, name: "Paraná" } } })] }),
    pedido("2026-12-04", { billing_province: "Sao Paulo" }),
    pedido("2026-12-05", { billing_province: "Não informado" }),
  ]);
  assert.deepEqual(linhas((await ver(t)).estados), [["PR", 2], ["SP", 1], [null, 1]]);
});

test("só entram pedidos do site, e as três somas batem com o total dele", async () => {
  const t = preparar();
  await ler(t, [pedido("2026-12-02", { ...MARIA, fulfillment_orders: [para("PR")] }), pedido("2026-12-03", { coupon: [{ code: "GEEK10" }], discount_coupon: "5.00" }), pedido("2026-12-04", { status: "cancelled" })]);
  t.banco.db.exec("insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, receita, atualizado_em) values ('shopee:1', 'shopee', '1', 'pago', '2026-12-05T12:00:00Z', '2026-12-05T12:00:00Z', 5000, '2026-12-05')");
  const r = await ver(t);
  for (const lista of [r.cupons, r.estados, r.clientes]) {
    assert.deepEqual([lista.reduce((s: number, l: any) => s + l.pedidos, 0), lista.reduce((s: number, l: any) => s + l.vendas, 0)], [2, 17980]);
  }
});
