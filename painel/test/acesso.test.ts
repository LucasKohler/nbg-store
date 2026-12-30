import assert from "node:assert/strict";
import { test } from "node:test";
import { EMAIL, assinar, preparar } from "./apoio.ts";

const CAMINHOS = ["/", "/app.js", "/api/resumo"];

test("sem identidade, nem as telas nem os dados saem", async () => {
  const t = preparar();
  for (const caminho of CAMINHOS) {
    const r = await t.pedir(caminho, { token: null });
    assert.equal(r.status, 403);
    assert.equal(r.dados, "Acesso negado.");
  }
});

test("identidade falsa, vencida ou de outro aplicativo é recusada", async () => {
  const t = preparar();
  const agora = t.agora.getTime() / 1000;
  const [, corpo] = (await assinar(t.agora)).split(".");
  const semAssinatura = `${Buffer.from('{"alg":"none","kid":"chave-1"}').toString("base64url")}.${corpo}.`;
  const casos: Record<string, string> = {
    "outra chave": await assinar(t.agora, {}, true),
    vencida: await assinar(t.agora, { exp: agora - 1 }),
    "sem validade": await assinar(t.agora, { exp: undefined }),
    "ainda não vale": await assinar(t.agora, { nbf: agora + 600 }),
    "outro emissor": await assinar(t.agora, { iss: "https://outro.cloudflareaccess.com" }),
    "outro público": await assinar(t.agora, { aud: ["publico-2"] }),
    "sem e-mail": await assinar(t.agora, { email: undefined }),
    "chave desconhecida": await assinar(t.agora, {}, false, { kid: "chave-2" }),
    "sem assinatura": semAssinatura,
    "texto qualquer": "a.b.c",
  };
  for (const [nome, token] of Object.entries(casos)) assert.equal((await t.pedir("/api/resumo", { token })).status, 403, nome);
});

test("sem o Access configurado, tudo é recusado", async () => {
  for (const falta of [{ accessTime: "" }, { accessAud: "" }]) {
    const t = preparar(falta);
    for (const caminho of CAMINHOS) assert.equal((await t.pedir(caminho)).status, 403);
  }
});

test("pessoa autorizada recebe a tela e os dados, sem ficar em cache", async () => {
  const t = preparar();
  const tela = await t.pedir("/");
  assert.deepEqual([tela.status, tela.dados], [200, "arquivo da tela"]);
  assert.match(tela.cabecalhos.get("content-security-policy")!, /script-src 'self';/);
  const dados = await t.pedir("/api/resumo");
  assert.equal(dados.status, 200);
  assert.equal(dados.cabecalhos.get("cache-control"), "private, no-store");
  // As chaves do Access são lidas uma vez e reaproveitadas
  assert.equal(t.chamadas.length, 1);
});

test("gravação de outra origem, ou sem origem, não grava", async () => {
  const t = preparar();
  const corpo = { alvo: "embalagem", valor: 750, valeDesde: "2026-01-01" };
  for (const origem of ["https://outro.exemplo", "null", null]) {
    assert.equal((await t.pedir("/api/ajustes/custos", { corpo, origem })).status, 403);
  }
  assert.equal(t.banco.um("select count(*) as n from custos").n, 0);
});

test("o autor vem da identidade, e não do corpo", async () => {
  const t = preparar();
  const corpo = { alvo: "embalagem", valor: 750, valeDesde: "2026-01-01", email: "outro@exemplo.com", criadoPor: "outro@exemplo.com" };
  assert.equal((await t.pedir("/api/ajustes/custos", { corpo })).status, 201);
  assert.equal(t.banco.um("select criado_por from custos").criado_por, EMAIL);
});
