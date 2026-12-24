import assert from "node:assert/strict";
import { test } from "node:test";
import { cifrar, decifrar } from "../src/cifra.ts";
import { executarCiclo } from "../src/fila.ts";
import { TAREFAS } from "../src/tarefas.ts";
import { preparar } from "./apoio.ts";

const SENSIVEIS = /segredo-|Maria|21999998888|maria@exemplo\.com|111\.222\.333-44|Rua das Flores/;

test("erro de fora com token e dado de cliente deixa só a fonte e o código", async (contexto) => {
  const t = preparar();
  const registros: string[] = [];
  contexto.mock.method(console, "error", (...partes: unknown[]) => registros.push(partes.join(" ")));
  const conteudo = "segredo-loja Maria 21999998888 maria@exemplo.com 111.222.333-44";
  const respostas = [{ status: 500, texto: conteudo }, { status: 200, texto: conteudo }, new Error(conteudo)];
  let vez = 0;
  t.rede = () => respostas[vez++ % 3];
  for (let i = 0; i < 40; i++) { await executarCiclo(t.ctx, TAREFAS); t.avancar(15); }
  assert.ok(registros.length > 10 && t.avisos().length >= 4);
  const tela = JSON.stringify((await t.pedir("/api/resumo")).dados);
  const avisos = JSON.stringify(t.avisos().map((a) => a.corpo));
  for (const texto of [...registros, t.banco.despejo(), tela, avisos]) assert.doesNotMatch(texto, SENSIVEIS);
  assert.match(tela, /nuvemshop (500|formato|rede)/);
});

test("o texto cifrado muda a cada vez, volta igual e não abre com outra chave", async () => {
  const [a, b] = [await cifrar("chave", "token secreto"), await cifrar("chave", "token secreto")];
  assert.notEqual(a, b);
  assert.doesNotMatch(a, /token/);
  assert.equal(await decifrar("chave", a), "token secreto");
  await assert.rejects(decifrar("outra", a));
});
