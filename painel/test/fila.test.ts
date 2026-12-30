import assert from "node:assert/strict";
import { test } from "node:test";
import type { Tarefa } from "../src/tipos.ts";
import { ErroServico } from "../src/tipos.ts";
import { executarCiclo, executarFila } from "../src/fila.ts";
import { TAREFAS } from "../src/tarefas.ts";
import { preparar } from "./apoio.ts";

function tarefa(fonte: string, executar: Tarefa["executar"] = async () => ({ cursor: "feito", terminou: true })): Tarefa {
  return { fonte, intervaloMin: 60, configurada: () => true, executar };
}
const falhar = async () => { throw new ErroServico("loja", 500); };

test("a fonte que falha mantém o cursor, e as outras rodam", async () => {
  const t = preparar();
  let quebrada = false;
  const lista = [
    tarefa("a", async (_c, cursor) => { if (quebrada) throw new ErroServico("loja", 500); return { cursor: `${cursor ?? ""}x`, terminou: true }; }),
    tarefa("b"),
  ];
  await executarCiclo(t.ctx, lista);
  await executarCiclo(t.ctx, lista);
  quebrada = true;
  t.avancar(60);
  assert.equal(await executarCiclo(t.ctx, lista), "a");
  t.avancar(15);
  assert.equal(await executarCiclo(t.ctx, lista), "b");
  assert.deepEqual(t.banco.um("select cursor, falhas from tarefas where fonte = 'a'"), { cursor: "x", falhas: 1 });
});

test("dois ciclos juntos não rodam a mesma tarefa", async () => {
  const t = preparar();
  let vezes = 0;
  let soltar = () => {};
  const espera = new Promise<void>((ok) => { soltar = ok; });
  const lista = [tarefa("a", async () => { vezes++; await espera; return { cursor: null, terminou: true }; })];
  const primeiro = executarCiclo(t.ctx, lista);
  assert.equal(await executarCiclo(t.ctx, lista), null);
  soltar();
  assert.equal(await primeiro, "a");
  assert.equal(vezes, 1);
});

test("uma execução interrompida volta em 15 minutos e não grava por cima da nova", async () => {
  const t = preparar();
  let soltar = () => {};
  const espera = new Promise<void>((ok) => { soltar = ok; });
  const velha = executarCiclo(t.ctx, [tarefa("a", async () => { await espera; return { cursor: "velho", terminou: true }; })]);
  t.avancar(15);
  assert.equal(await executarCiclo(t.ctx, [tarefa("a", async () => ({ cursor: "novo", terminou: true }))]), "a");
  soltar();
  await velha;
  assert.equal(t.banco.um("select cursor from tarefas").cursor, "novo");
});

test("quem não terminou continua no ciclo seguinte; quem terminou espera o intervalo", async () => {
  const t = preparar();
  const cursores: (string | null)[] = [];
  const lista = [tarefa("a", async (_c, cursor) => { cursores.push(cursor); return { cursor: String(cursores.length), terminou: cursores.length === 2 }; })];
  await executarCiclo(t.ctx, lista);
  t.avancar(15);
  await executarCiclo(t.ctx, lista);
  t.avancar(15);
  assert.equal(await executarCiclo(t.ctx, lista), null);
  assert.deepEqual(cursores, [null, "1"]);
});

test("fonte sem segredo aparece como não configurada, sem chamada nem falha", async () => {
  const t = preparar({ nuvemshopToken: "", youtubeChave: "", instagramToken: "", metaAnunciosToken: "" });
  for (let i = 0; i < 6; i++) { await executarCiclo(t.ctx, TAREFAS); t.avancar(15); }
  assert.equal(t.fora().length, 0);
  assert.equal(t.banco.um("select coalesce(sum(falhas), 0) as n from tarefas").n, 0);
  const { tarefas } = (await t.pedir("/api/resumo")).dados;
  assert.deepEqual(tarefas.map((x: any) => x.situacao), Array(9).fill("nao_configurada"));
});

test("um aviso por parada, só na terceira falha seguida", async () => {
  const t = preparar();
  let quebrada = true;
  const lista = [tarefa("youtube", async () => { if (quebrada) await falhar(); return { cursor: null, terminou: true }; })];
  const rodar = async () => { t.avancar(60); await executarCiclo(t.ctx, lista); return t.avisos().length; };
  assert.deepEqual([await rodar(), await rodar(), await rodar(), await rodar()], [0, 0, 1, 1]);
  assert.match(t.avisos()[0].corpo.text, /YouTube/);
  quebrada = false;
  await rodar();
  quebrada = true;
  assert.deepEqual([await rodar(), await rodar(), await rodar()], [1, 1, 2]);
});

test("a execução alterna as fontes e vai até o fim do que está na hora", async () => {
  const t = preparar();
  const ordem: string[] = [];
  const emPartes = (fonte: string, partes: number) => tarefa(fonte, async (_c, cursor) => {
    t.avancar(1);
    ordem.push(fonte);
    const feitas = Number(cursor ?? 0) + 1;
    return { cursor: String(feitas), terminou: feitas === partes };
  });
  const lista = [emPartes("a", 3), emPartes("b", 2)];
  await executarFila(t.ctx, lista);
  // Na primeira vez as duas empatam no horário, e vale o nome; dali em diante alternam
  assert.deepEqual(ordem, ["a", "a", "b", "a", "b"]);
  await executarFila(t.ctx, lista);
  assert.equal(ordem.length, 5);
});

test("nenhuma leitura começa depois de cinco minutos, e a próxima execução continua do mesmo ponto", async () => {
  const t = preparar();
  const cursores: (string | null)[] = [];
  const lista = [tarefa("a", async (_c, cursor) => { t.avancar(2); cursores.push(cursor); return { cursor: String(cursores.length), terminou: false }; })];
  await executarFila(t.ctx, lista);
  assert.deepEqual(cursores, [null, "1", "2"]);
  t.avancar(9);
  await executarFila(t.ctx, lista);
  assert.equal(cursores[3], "3");
});

test("a fonte que falha não repete na mesma execução, e as outras seguem", async () => {
  const t = preparar();
  let tentativas = 0;
  let partes = 0;
  const lista = [
    tarefa("a", async () => { tentativas++; await falhar(); return { cursor: null, terminou: true }; }),
    tarefa("b", async () => { t.avancar(1); return { cursor: null, terminou: ++partes === 4 }; }),
  ];
  await executarFila(t.ctx, lista);
  assert.deepEqual([tentativas, partes], [1, 4]);
  assert.equal(t.banco.um("select falhas from tarefas where fonte = 'a'").falhas, 1);
});

test("uma leitura cortada no meio da execução volta já na seguinte", async () => {
  const t = preparar();
  let comecou = () => {};
  const rodando = new Promise<void>((ok) => { comecou = ok; });
  let soltar = () => {};
  const espera = new Promise<void>((ok) => { soltar = ok; });
  const cortada = executarFila(t.ctx, [
    tarefa("a", async () => { t.avancar(4); return { cursor: null, terminou: true }; }),
    tarefa("b", async () => { comecou(); await espera; return { cursor: "velho", terminou: true }; }),
  ]);
  await rodando;
  t.avancar(11); // 15 minutos desde o começo da execução
  assert.equal(await executarCiclo(t.ctx, [tarefa("b", async () => ({ cursor: "novo", terminou: true }))]), "b");
  soltar();
  await cortada;
  assert.equal(t.banco.um("select cursor from tarefas where fonte = 'b'").cursor, "novo");
});
