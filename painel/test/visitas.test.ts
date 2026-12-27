import assert from "node:assert/strict";
import { test } from "node:test";
import type { Chamada } from "./apoio.ts";
import { preparar } from "./apoio.ts";

const par = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]) as CryptoKeyPair;
const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", par.privateKey)).toString("base64");
const CONTA = JSON.stringify({ client_email: "painel@exemplo.test", private_key: `-----BEGIN ${"PRIVATE"} KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END ${"PRIVATE"} KEY-----\n` });
const ligado = { analyticsConta: CONTA, analyticsPropriedade: "99" };
const linha = (nome: string | null, ...valores: string[]) => ({ ...(nome && { dimensionValues: [{ value: nome }] }), metricValues: valores.map((value) => ({ value })) });
const RELATORIOS = [
  { rows: [linha("Paid Social", "700", "1", "99.9"), linha("Organic Search", "300", "4", "419.65")] },
  { rows: [linha("ig", "600", "1", "99.9")] },
  { rows: [linha("purchase", "5"), linha("add_to_cart", "40")] },
  { rows: [linha("20261201", "400"), linha("20261202", "600")] },
  { rows: [linha(null, "800")] },
];
const rede = (reports: unknown = RELATORIOS) => ({ url }: Chamada) => (url.hostname === "oauth2.googleapis.com" ? { corpo: { access_token: "segredo-acesso" } } : { corpo: { reports } });

test("as visitas saem do Analytics com caminho, etapas, dias e o período anterior", async () => {
  const t = preparar(ligado);
  t.rede = rede();
  const { status, dados } = await t.pedir("/api/visitas?de=2026-12-01&ate=2026-12-31");
  assert.equal(status, 200);
  assert.deepEqual(dados, {
    estado: "ok", visitas: 1000, visitasAntes: 800, etapas: { sacola: 40, pagamento: 0, compra: 5 },
    canais: [{ nome: "Paid Social", visitas: 700, compras: 1, valor: 9990 }, { nome: "Organic Search", visitas: 300, compras: 4, valor: 41965 }],
    origens: [{ nome: "ig", visitas: 600, compras: 1, valor: 9990 }], dias: [{ dia: "2026-12-01", visitas: 400 }, { dia: "2026-12-02", visitas: 600 }],
  });
  const [entrada, consulta] = t.fora();
  const [cabecalho, corpo, assinatura] = entrada.corpo.assertion.split(".");
  assert.ok(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", par.publicKey, Buffer.from(assinatura, "base64url"), Buffer.from(`${cabecalho}.${corpo}`)));
  const pedido = JSON.parse(Buffer.from(corpo, "base64url").toString());
  assert.deepEqual([pedido.iss, pedido.scope, pedido.exp - pedido.iat], ["painel@exemplo.test", "https://www.googleapis.com/auth/analytics.readonly", 3600]);
  assert.equal(consulta.url.pathname, "/v1beta/properties/99:batchRunReports");
  assert.equal(consulta.cabecalhos.get("authorization"), "Bearer segredo-acesso");
  // Hoje é 20/12: o futuro não entra, e o anterior são os mesmos dias de novembro
  assert.deepEqual([consulta.corpo.requests[0].dateRanges[0], consulta.corpo.requests[4].dateRanges[0]],
    [{ startDate: "2026-12-01", endDate: "2026-12-20" }, { startDate: "2026-11-01", endDate: "2026-11-20" }]);
});

test("período sem visita e período no futuro dão zero", async () => {
  const t = preparar(ligado);
  t.rede = rede([{}, {}, {}, {}, {}]);
  assert.equal((await t.pedir("/api/visitas")).dados.visitas, 0);
  const chamadas = t.fora().length;
  assert.equal((await t.pedir("/api/visitas?de=2027-01-01&ate=2027-01-31")).dados.visitas, 0);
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
