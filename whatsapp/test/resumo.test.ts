import test from "node:test";
import assert from "node:assert/strict";
import { mandarResumo } from "../src/resumo.ts";
import { criarAmbiente, definirEstado, servirTelegram } from "./apoio.ts";

function inserirAviso(
  amb: ReturnType<typeof criarAmbiente>,
  dados: {
    chave: string;
    tipo?: string;
    pedido?: string;
    origem_id?: string;
    criado_em?: string;
    mudou_em?: string;
    mensagem_id?: number | null;
    situacao?: string;
    enviado_em?: string | null;
  },
) {
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id, situacao, tentativas, custo, enviado_em)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
    dados.chave,
    dados.tipo ?? "rastreio",
    dados.pedido ?? "1042",
    dados.origem_id ?? "9001",
    dados.criado_em ?? "2026-12-20T11:00:00.000Z",
    dados.mudou_em ?? dados.criado_em ?? "2026-12-20T11:00:00.000Z",
    dados.mensagem_id === undefined ? 500 : dados.mensagem_id,
    dados.situacao ?? "novo",
    dados.enviado_em ?? null,
  );
}

test("resumo das 9h lista até 20 cartões mais antigos, enviados ontem e último ciclo bom", async () => {
  const amb = criarAmbiente();
  await definirEstado(amb.banco, "ultimo_ciclo", "2026-12-20T11:55:00.000Z");

  for (let i = 1; i <= 21; i++) {
    const criado = new Date(Date.UTC(2026, 11, 20, 9, 0) + i * 60_000).toISOString();
    inserirAviso(amb, {
      chave: `espera:${i}`,
      tipo: i % 2 === 0 ? "pix" : "rastreio",
      pedido: String(2000 + i),
      criado_em: criado,
      mudou_em: criado,
      mensagem_id: 500 + i,
      situacao: "novo",
    });
  }
  inserirAviso(amb, {
    chave: "ainda-nao-enviado",
    pedido: "9999",
    criado_em: "2026-12-20T08:00:00.000Z",
    mensagem_id: null,
    situacao: "novo",
  });
  inserirAviso(amb, {
    chave: "ja-enviado",
    pedido: "8888",
    criado_em: "2026-12-20T08:00:00.000Z",
    mensagem_id: 600,
    situacao: "enviado",
    enviado_em: "2026-12-20T11:00:00.000Z",
  });

  inserirAviso(amb, {
    chave: "ontem-antes",
    mensagem_id: 701,
    situacao: "enviado",
    enviado_em: "2026-12-19T02:59:59.000Z",
  });
  inserirAviso(amb, {
    chave: "ontem-1",
    mensagem_id: 702,
    situacao: "enviado",
    enviado_em: "2026-12-19T03:00:00.000Z",
  });
  inserirAviso(amb, {
    chave: "ontem-2",
    mensagem_id: 703,
    situacao: "enviado",
    enviado_em: "2026-12-20T02:59:59.000Z",
  });
  inserirAviso(amb, {
    chave: "hoje",
    mensagem_id: 704,
    situacao: "enviado",
    enviado_em: "2026-12-20T03:00:00.000Z",
  });

  const telegram = servirTelegram(amb.rede);
  await mandarResumo(amb.ctx);

  assert.equal(telegram.enviados.length, 1);
  const texto: string = telegram.enviados[0].text;
  assert.match(texto, /Resumo das 9h/);
  assert.match(texto, /pedido #2001/);
  assert.match(texto, /pedido #2020/);
  assert.doesNotMatch(texto, /pedido #2021/);
  assert.doesNotMatch(texto, /pedido #9999/);
  assert.doesNotMatch(texto, /pedido #8888/);
  assert.match(texto, /2 h/);
  assert.match(texto, /Enviados ontem: 2/);
  assert.match(texto, /08:55/);
  assert.equal(String(telegram.enviados[0].chat_id), "-1001234567890");
});

test("resumo sai mesmo vazio", async () => {
  const amb = criarAmbiente();
  const telegram = servirTelegram(amb.rede);

  await mandarResumo(amb.ctx);

  assert.equal(telegram.enviados.length, 1);
  const texto: string = telegram.enviados[0].text;
  assert.match(texto, /Resumo das 9h/);
  assert.match(texto, /Nenhum cartão esperando envio/);
  assert.match(texto, /Enviados ontem: 0/);
});

test("limpeza diária apaga recebidas antigas, avisos e conversas após 90 dias e preserva preferências", async () => {
  const amb = criarAmbiente();
  servirTelegram(amb.rede);
  amb.banco.executar(
    "INSERT INTO recebidas (wamid, recebida_em) VALUES ('velha', ?), ('recente', ?)",
    "2026-12-11T11:00:00.000Z",
    "2026-12-19T11:00:00.000Z",
  );
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES ('velha', 1, ?), ('recente', 2, ?)",
    "2026-09-01T11:00:00.000Z",
    "2026-12-10T11:00:00.000Z",
  );
  inserirAviso(amb, {
    chave: "aviso-velho",
    criado_em: "2026-09-01T11:00:00.000Z",
    mudou_em: "2026-09-01T11:00:00.000Z",
    mensagem_id: 1,
    situacao: "enviado",
    enviado_em: "2026-09-01T12:00:00.000Z",
  });
  inserirAviso(amb, {
    chave: "aviso-recente",
    criado_em: "2026-12-10T11:00:00.000Z",
    mudou_em: "2026-12-10T11:00:00.000Z",
    mensagem_id: 2,
    situacao: "enviado",
    enviado_em: "2026-12-10T12:00:00.000Z",
  });
  amb.banco.executar(
    "INSERT INTO preferencias (telefone, saiu_em) VALUES ('5521999998888', ?)",
    "2026-01-01T00:00:00.000Z",
  );

  await mandarResumo(amb.ctx);

  assert.equal(
    amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'velha'"),
    null,
  );
  assert.ok(amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'recente'"));
  assert.equal(
    amb.banco.um<any>("SELECT * FROM conversas WHERE wa_id = 'velha'"),
    null,
  );
  assert.ok(amb.banco.um<any>("SELECT * FROM conversas WHERE wa_id = 'recente'"));
  assert.equal(
    amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'aviso-velho'"),
    null,
  );
  assert.ok(amb.banco.um<any>("SELECT * FROM avisos WHERE chave = 'aviso-recente'"));
  assert.ok(
    amb.banco.um<any>("SELECT * FROM preferencias WHERE telefone = '5521999998888'"),
  );
});
