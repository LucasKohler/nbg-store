import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { rodarCiclo } from "../src/ciclo.ts";
import { mandarResumo } from "../src/resumo.ts";
import { tratar } from "../src/index.ts";
import {
  criarAmbiente,
  lerEstadoBanco,
  requisicaoTelegram,
  servirTelegram,
} from "./apoio.ts";

test("b. clique em Enviei grava no banco e falha de edição ou resposta não vira 500", async () => {
  const amb = criarAmbiente();
  const telegram = servirTelegram(amb.rede, {
    responderMetodo(metodo) {
      if (metodo === "editMessageText") {
        return {
          status: 400,
          json: {
            ok: false,
            error_code: 400,
            description: "Bad Request: message is not modified",
          },
        };
      }
      if (metodo === "answerCallbackQuery") {
        return {
          status: 400,
          json: { ok: false, error_code: 400, description: "query is too old" },
        };
      }
      return null;
    },
  });
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:X', 'rastreio', '1042', '9001', ?, ?, 500, 'novo', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );
  const update = {
    update_id: 301,
    callback_query: {
      id: "cb-antigo",
      from: { id: 42, first_name: "Fulano" },
      data: "enviei:1",
      message: { message_id: 500, chat: { id: -1001234567890 }, text: "cartão" },
    },
  };
  const registrado: string[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => {
    registrado.push(args.map((a) => String(a)).join(" "));
  };
  let resposta: Response;
  try {
    resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  } finally {
    console.error = original;
  }

  assert.equal(resposta.status, 200);
  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.enviado_por, "Fulano");
  assert.equal(telegram.callbacks.length, 0);
  assert.equal(telegram.editados.length, 0);
  const texto = registrado.join("\n");
  assert.doesNotMatch(texto, /segredo-teste|5521999998888|token/i);
});

test("c. registra o webhook de novo quando o segredo muda e guarda só o resumo SHA-256", async () => {
  const amb = criarAmbiente({
    env: {
      NUVEMSHOP_TOKEN: "",
      NUVEMSHOP_LOJA_ID: "",
      TELEGRAM_CHAT_ID: "",
      URL_PUBLICA: "https://meu-worker.exemplo/",
    },
  });
  const telegram = servirTelegram(amb.rede);

  await rodarCiclo(amb.ctx);
  assert.equal(telegram.webhooks.length, 1);
  const hashAntigo = await lerEstadoBanco(amb.banco, "webhook_segredo");
  assert.equal(
    hashAntigo,
    createHash("sha256").update("segredo-teste").digest("hex"),
  );
  assert.notEqual(hashAntigo, "segredo-teste");

  await rodarCiclo(amb.ctx);
  assert.equal(telegram.webhooks.length, 1);

  amb.ctx.config.telegramSegredo = "segredo-novo";
  await rodarCiclo(amb.ctx);

  assert.equal(telegram.webhooks.length, 2);
  assert.equal(telegram.webhooks[1].secret_token, "segredo-novo");
  const hashNovo = await lerEstadoBanco(amb.banco, "webhook_segredo");
  assert.equal(
    hashNovo,
    createHash("sha256").update("segredo-novo").digest("hex"),
  );
  const valores = amb.banco
    .todos<{ valor: string }>("SELECT valor FROM estado")
    .map((linha) => linha.valor);
  assert.equal(valores.some((valor) => valor.includes("segredo-novo")), false);
  assert.equal(valores.some((valor) => valor.includes("segredo-teste")), false);

  await rodarCiclo(amb.ctx);
  assert.equal(telegram.webhooks.length, 2);
});

test("d. resumo das 9h não lista Pix cujo prazo já venceu", async () => {
  const amb = criarAmbiente();
  const telegram = servirTelegram(amb.rede);
  function inserir(
    chave: string,
    tipo: string,
    pedido: string,
    criadoEm: string,
  ) {
    amb.banco.executar(
      `INSERT INTO avisos
         (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id, situacao, tentativas, custo)
       VALUES (?, ?, ?, '9001', ?, ?, 500, 'novo', 0, 0)`,
      chave,
      tipo,
      pedido,
      criadoEm,
      criadoEm,
    );
  }
  inserir("pix-vencido", "pix", "7771", "2026-12-19T11:00:00.000Z");
  inserir("pix-recente", "pix", "7772", "2026-12-20T11:00:00.000Z");
  inserir("rastreio-antigo", "rastreio", "7773", "2026-12-19T11:00:00.000Z");

  await mandarResumo(amb.ctx);

  assert.equal(telegram.enviados.length, 1);
  const texto: string = telegram.enviados[0].text;
  assert.doesNotMatch(texto, /#7771/);
  assert.match(texto, /#7772/);
  assert.match(texto, /#7773/);
});

test("a. POST /telegram com segredo certo sempre 200: outro grupo e atualização inválida não têm efeito", async () => {
  const amb = criarAmbiente({ env: { TELEGRAM_ATENDENTES: "42" } });
  const telegram = servirTelegram(amb.rede);
  const update = {
    update_id: 401,
    callback_query: {
      id: "cb-outro",
      from: { id: 42, first_name: "Fulano" },
      data: "enviei:1",
      message: { message_id: 500, chat: { id: -100999 }, text: "cartão" },
    },
  };

  const outroGrupo = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(outroGrupo.status, 200);
  assert.equal(telegram.enviados.length, 0);
  assert.equal(telegram.editados.length, 0);
  assert.equal(telegram.callbacks.length, 0);

  const desconhecido = await tratar(
    requisicaoTelegram({ update_id: 402, edited_message: { text: "oi" } }, "segredo-teste"),
    amb.ctx,
  );
  assert.equal(desconhecido.status, 200);
  assert.equal(telegram.enviados.length, 0);
});
