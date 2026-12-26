import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { tratar } from "../src/index.ts";
import {
  criarAmbiente,
  criarEnvio,
  criarPedido,
  definirEstado,
  lerEstadoBanco,
  requisicaoTelegram,
  servirNuvemshop,
  servirTelegram,
} from "./apoio.ts";

test("registra o webhook do Telegram uma vez por URL mesmo sem a config essencial", async () => {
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
  assert.equal(telegram.webhooks[0].url, "https://meu-worker.exemplo/telegram");
  assert.equal(telegram.webhooks[0].secret_token, "segredo-teste");
  assert.deepEqual(telegram.webhooks[0].allowed_updates, ["message", "callback_query"]);
  assert.equal(
    await lerEstadoBanco(amb.banco, "webhook_url"),
    "https://meu-worker.exemplo/telegram",
  );
  assert.equal(await lerEstadoBanco(amb.banco, "cursor"), null);
  assert.equal(await lerEstadoBanco(amb.banco, "erros_seguidos"), null);
  assert.equal(amb.rede.chamadasEm("api.nuvemshop.com.br").length, 0);

  await rodarCiclo(amb.ctx);
  assert.equal(telegram.webhooks.length, 1);
});

test("/id responde com o id do grupo e o de quem escreveu quando o chat ainda não foi configurado", async () => {
  const amb = criarAmbiente({
    env: { TELEGRAM_CHAT_ID: "" },
  });
  const telegram = servirTelegram(amb.rede);
  const update = {
    update_id: 1,
    message: {
      message_id: 10,
      text: "/id",
      chat: { id: -100777, type: "supergroup" },
      from: { id: 42, first_name: "Lucas" },
    },
  };

  const resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(telegram.enviados.length, 1);
  assert.equal(String(telegram.enviados[0].chat_id), "-100777");
  assert.match(telegram.enviados[0].text, /-100777/);
  assert.match(telegram.enviados[0].text, /42/);

  const semSegredo = await tratar(requisicaoTelegram(update, null), amb.ctx);
  assert.equal(semSegredo.status, 401);
  assert.equal(telegram.enviados.length, 1);
});

test("corpo que não é JSON em POST /telegram responde 400", async () => {
  const amb = criarAmbiente();
  servirTelegram(amb.rede);

  const resposta = await tratar(requisicaoTelegram("{quebrado", "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 400);
  assert.equal(amb.rede.chamadasTelegram().length, 0);
});

test("clique de quem não está em TELEGRAM_ATENDENTES é recusado", async () => {
  const amb = criarAmbiente({ env: { TELEGRAM_ATENDENTES: "42, 99" } });
  servirTelegram(amb.rede);
  amb.banco.executar(
    `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, mensagem_id, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:X', 'rastreio', '1042', '9001', ?, ?, 500, 'novo', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );
  const update = {
    update_id: 1,
    callback_query: {
      id: "cb-1",
      from: { id: 43, first_name: "Intruso" },
      data: "enviei:1",
      message: { message_id: 500, chat: { id: -1001234567890 }, text: "cartão" },
    },
  };

  const resposta = await tratar(requisicaoTelegram(update, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "novo");
  assert.equal(amb.rede.chamadasTelegram("editMessageText").length, 0);
  assert.equal(amb.rede.chamadasTelegram("sendMessage").length, 0);
  const respostas = amb.rede.chamadasTelegram("answerCallbackQuery").map((c) => c.corpo);
  assert.equal(respostas.length, 1);
  assert.equal(respostas[0].text, "Só a equipe pode marcar.");
});

test("cartão sai sem som entre 22h e 8h de Brasília e com som fora disso", async () => {
  const noturno = criarAmbiente({ agora: "2026-12-21T02:00:00Z" });
  await definirEstado(noturno.banco, "cursor", "2026-12-21T01:50:00.000Z");
  await definirEstado(noturno.banco, "inicio", "2026-12-20T00:00:00.000Z");
  await definirEstado(noturno.banco, "ultimo_alerta", "2026-12-21T01:55:00.000Z");
  const pedidoNoturno = criarPedido({
    created_at: "2026-12-21T01:00:00+0000",
    paid_at: "2026-12-21T01:00:00+0000",
    updated_at: "2026-12-21T01:55:00+0000",
    fulfillment_orders: [
      criarEnvio({
        updated_at: "2026-12-21T01:55:00+0000",
        fulfilled_at: "2026-12-21T01:55:00+0000",
        status_history: [{ to_status: "DISPATCHED", happened_at: "2026-12-21T01:55:00+0000" }],
      }),
    ],
  });
  servirNuvemshop(noturno.rede, { pedidos: [pedidoNoturno] });
  const telegramNoturno = servirTelegram(noturno.rede);

  await rodarCiclo(noturno.ctx);
  assert.equal(telegramNoturno.enviados.length, 1);
  assert.equal(telegramNoturno.enviados[0].disable_notification, true);

  const diurno = criarAmbiente();
  await definirEstado(diurno.banco, "cursor", "2026-12-20T11:50:00.000Z");
  await definirEstado(diurno.banco, "inicio", "2026-12-19T12:00:00.000Z");
  await definirEstado(diurno.banco, "ultimo_alerta", "2026-12-20T11:55:00.000Z");
  const pedidoDiurno = criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
  });
  servirNuvemshop(diurno.rede, { pedidos: [pedidoDiurno] });
  const telegramDiurno = servirTelegram(diurno.rede);

  await rodarCiclo(diurno.ctx);
  assert.equal(telegramDiurno.enviados.length, 1);
  assert.equal(telegramDiurno.enviados[0].disable_notification, false);
});
