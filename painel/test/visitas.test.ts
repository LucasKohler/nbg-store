import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chamada } from "./apoio.ts";
import { preparar } from "./apoio.ts";

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]) as CryptoKeyPair;
const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
const CONTA = JSON.stringify({ client_email: "painel@exemplo.test", private_key: `-----BEGIN ${"PRIVATE"} KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END ${"PRIVATE"} KEY-----\n` });
const ligado = { analyticsConta: CONTA, analyticsPropriedade: "99" };
const linha = (nomes: string[], ...valores: number[]) => ({ ...(nomes.length && { dimensionValues: nomes.map((value) => ({ value })) }), metricValues: valores.map((value) => ({ value: String(value) })) });
/** Responde cada relatório pelo nome das dimensões, na ordem em que o painel pediu. */
const rede = (linhas: Record<string, object[]> = {}, agora: object = { corpo: { rows: [linha([], 3)] } }) => ({ url, corpo }: Chamada) => {
  if (url.hostname === "oauth2.googleapis.com") return { corpo: { access_token: "segredo-acesso" } };
  if (url.pathname.endsWith(":runRealtimeReport")) return agora;
  assert.ok(corpo.requests.length <= 5, "o Google recusa mais de cinco relatórios por lote");
  return { corpo: { reports: corpo.requests.map((r: any) => ({ rows: linhas[r.dimensions.map((d: any) => d.name).join() || r.dateRanges[0].startDate] })) } };
};
const COMPRAS = "transactionId,dateHourMinute,sessionDefaultChannelGroup,sessionSource,sessionCampaignName";
const pedido = (t: any, id: string, numero: string, criado: string, receita: number, situacao = "pago", canal = "site") => t.banco.db.prepare(
  "insert into pedidos (id, canal, numero, situacao, criado_em, pago_em, receita, frete_cliente, atualizado_em) values (?, ?, ?, ?, ?, ?, ?, 0, '2026-12-20')",
).run(id, canal, numero, situacao, criado, situacao === "pendente" ? null : criado, receita);

test("as visitas saem do Analytics com números, etapas, listas e o período anterior", async () => {
  const t = preparar(ligado);
  t.rede = rede({
    "2026-12-01": [linha([], 1000, 800, 5, 2500, 16000)], "2026-11-01": [linha([], 800, 700, 2, 1600, 8000)],
    date: [linha(["20261201"], 400), linha(["20261202"], 600)], eventName: [linha(["purchase"], 5), linha(["add_to_cart"], 40)],
    sessionDefaultChannelGroup: [linha(["Paid Social"], 700, 1)], sessionCampaignName: [linha(["(direct)"], 300, 0), linha(["natal"], 90, 1)],
    pagePath: [linha(["/"], 900, 700)], searchTerm: [linha(["(not set)"], 9), linha(["goku"], 4)], hour: [linha(["09"], 30)], newVsReturning: [linha(["new"], 600, 1)],
  });
  const { status, dados } = await t.pedir("/api/visitas?de=2026-12-01&ate=2026-12-31");
  assert.equal(status, 200);
  assert.deepEqual([dados.estado, dados.agora, dados.geral, dados.antes.visitas], ["ok", 3, { visitas: 1000, visitantes: 800, compras: 5, vistas: 2500, segundos: 16 }, 800]);
  assert.deepEqual([dados.etapas, dados.dias], [{ sacola: 40, pagamento: 0, compra: 5 }, [{ dia: "2026-12-01", visitas: 400 }, { dia: "2026-12-02", visitas: 600 }]]);
  assert.deepEqual([dados.campanhas, dados.buscas], [[{ nome: "natal", visitas: 90, compras: 1, valor: 0 }], [{ nome: "goku", vezes: 4 }]]);
  assert.deepEqual([dados.paginas, dados.horas[9], dados.horas.length, dados.retorno[0].nome], [[{ nome: "/", vezes: 900, visitantes: 700 }], 30, 24, "new"]);
  const chamadas = t.fora();
  const [cabecalho, corpo, assinatura] = chamadas.find((c: Chamada) => c.url.hostname === "oauth2.googleapis.com")!.corpo.assertion.split(".");
  assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", par.publicKey, Buffer.from(assinatura, "base64url"), Buffer.from(`${cabecalho}.${corpo}`)));
  const emissao = JSON.parse(Buffer.from(corpo, "base64url").toString());
  assert.deepEqual([emissao.iss, emissao.scope, emissao.exp - emissao.iat], ["painel@exemplo.test", "https://www.googleapis.com/auth/analytics.readonly", 3600]);
  const lotes = chamadas.filter((c: Chamada) => c.url.pathname === "/v1beta/properties/99:batchRunReports");
  assert.ok(lotes.every((c: Chamada) => c.cabecalhos.get("authorization") === "Bearer segredo-acesso"));
  // Hoje é 20/12: o futuro não entra, e o anterior são os mesmos dias de novembro
  assert.deepEqual(new Set(lotes.flatMap((c: Chamada) => c.corpo.requests.map((r: any) => `${r.dateRanges[0].startDate} ${r.dateRanges[0].endDate}`))), new Set(["2026-12-01 2026-12-20", "2026-11-01 2026-11-20"]));
});

test("o valor da compra vem do pedido do painel, nunca do Analytics", async () => {
  const t = preparar(ligado);
  // 12h no horário universal são 9h em São Paulo
  pedido(t, "1938328907", "1457", "2026-12-02T12:00:00.000Z", 28050);
  pedido(t, "2000000001", "1607", "2026-12-03T12:00:00.000Z", 39960);
  pedido(t, "2000000002", "1608", "2026-12-04T12:00:00.000Z", 9990);
  pedido(t, "2000000003", "1609", "2026-12-04T12:10:00.000Z", 5000);
  pedido(t, "2000000004", "1610", "2026-12-05T12:00:00.000Z", 7000, "pendente");
  pedido(t, "shopee:1", "9", "2026-12-06T12:00:00.000Z", 100000, "pago", "shopee");
  pedido(t, "2000000005", "1611", "2026-12-21T03:02:00.000Z", 1000); // 00h02 do dia seguinte ao período
  const compra = (codigo: string, minuto: string, canal: string, vezes = 1) => linha([codigo, minuto, canal, "google", "natal"], vezes);
  t.rede = rede({
    "2026-12-01": [linha([], 100, 90, 9, 1, 1)],
    sessionDefaultChannelGroup: [linha(["Organic Search"], 60, 4), linha(["Direct"], 40, 5)], sessionSource: [linha(["google"], 100, 9)],
    [COMPRAS]: [
      compra("1938328907", "202612020901", "Organic Search"), // código antigo: o id
      compra("1607", "202612030901", "Organic Search"), // código novo: o número
      compra("1607", "202612030902", "Direct"), // a mesma compra contada de novo
      compra("(not set)", "202612040902", "Organic Search"), compra("", "202612040911", "Direct"), // sem código: cada uma fica com o pedido mais próximo
      compra("(not set)", "202612050901", "Direct"), // pedido que não foi pago
      compra("(not set)", "202612060901", "Direct"), // só há pedido da Shopee nessa hora
      compra("(not set)", "202612041130", "Direct"), // longe demais de qualquer pedido
      compra("", "202612202359", "Direct"),
    ],
  });
  const { dados } = await t.pedir("/api/visitas?de=2026-12-01&ate=2026-12-20");
  assert.deepEqual(dados.canais.map((c: any) => [c.nome, c.valor]), [["Organic Search", 28050 + 39960 + 9990], ["Direct", 6000]]);
  assert.equal(dados.origens[0].valor, 84000);
  assert.equal(dados.semPedido, 3);
});

test("sem o número de agora, o resto da tela continua", async () => {
  const t = preparar(ligado);
  t.rede = rede({ "2026-12-01": [linha([], 10, 9, 0, 1, 1)] }, { status: 429 });
  const { dados } = await t.pedir("/api/visitas?de=2026-12-01&ate=2026-12-20");
  assert.deepEqual([dados.estado, dados.agora, dados.geral.visitas], ["ok", null, 10]);
});

test("o Google recebe até dez relatórios por vez, e um pedido de calma é repetido uma vez", async () => {
  const t = preparar(ligado);
  let [recusas, abertos, maior] = [1, 0, 0];
  const normal = rede({ "2026-12-01": [linha([], 10, 9, 0, 1, 1)] });
  t.rede = (c: Chamada) => (c.url.pathname.endsWith(":batchRunReports") && recusas-- > 0 ? { status: 429 } : normal(c));
  const { buscar } = t.ctx;
  t.ctx.buscar = async (url: any, opcoes: any) => {
    const n = String(url).endsWith(":batchRunReports") ? JSON.parse(opcoes.body).requests.length : 0;
    maior = Math.max(maior, abertos += n);
    await new Promise((ok) => setTimeout(ok, 5));
    try { return await buscar(url, opcoes); } finally { abertos -= n; }
  };
  const { dados } = await t.pedir("/api/visitas?de=2026-12-01&ate=2026-12-20");
  assert.deepEqual([dados.estado, dados.geral.visitas, maior], ["ok", 10, 10]);
});

test("período sem visita e período no futuro dão zero", async () => {
  const t = preparar(ligado);
  t.rede = rede();
  assert.equal((await t.pedir("/api/visitas")).dados.geral.visitas, 0);
  const chamadas = t.fora().length;
  assert.equal((await t.pedir("/api/visitas?de=2027-01-01&ate=2027-01-31")).dados.geral.visitas, 0);
  assert.equal(t.fora().length, chamadas);
  assert.equal((await t.pedir("/api/visitas?de=ontem")).status, 400);
});

test("sem a chave fica desligado, e a falha do Google mostra só o código", async (contexto) => {
  assert.deepEqual((await preparar().pedir("/api/visitas")).dados, { estado: "desligado" });
  const registros: string[] = [];
  contexto.mock.method(console, "error", (...partes: unknown[]) => registros.push(partes.join(" ")));
  const falhar = async (config: object, resposta: any) => {
    const t = preparar({ ...ligado, ...config });
    t.rede = resposta;
    return (await t.pedir("/api/visitas")).dados;
  };
  const entrou = (resposta: object) => (c: Chamada) => (c.url.hostname === "oauth2.googleapis.com" ? { corpo: { access_token: "segredo-acesso" } } : resposta);
  assert.deepEqual(await falhar({ analyticsConta: "segredo-chave quebrada" }, rede()), { estado: "falhou", erro: "analytics chave" });
  assert.deepEqual(await falhar({}, () => ({ status: 401, texto: "segredo-google" })), { estado: "falhou", erro: "analytics entrada 401" });
  assert.deepEqual(await falhar({}, entrou({ status: 403, texto: "segredo-google" })), { estado: "falhou", erro: "analytics 403" });
  assert.deepEqual(await falhar({}, entrou({ corpo: { reports: [] } })), { estado: "falhou", erro: "analytics formato" });
  assert.equal(registros.length, 4);
  assert.doesNotMatch(registros.join(), /segredo-/);
});
