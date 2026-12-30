import test from "node:test";
import assert from "node:assert/strict";
import { rodarCiclo } from "../src/ciclo.ts";
import { tratar } from "../src/index.ts";
import { caminho, limparParametro } from "../src/meta.ts";
import { configDeAmbiente } from "../src/config.ts";
import {
  ENV_PADRAO,
  assinaturaMeta,
  criarAmbiente,
  criarEnvio,
  criarPedido,
  definirEstado,
  requisicaoMeta,
  requisicaoMetaGet,
  requisicaoTelegram,
  servirNuvemshop,
  servirTelegram,
} from "./apoio.ts";

const ENV_META = {
  ENTREGA: "meta",
  META_TOKEN: "token-meta-teste",
  META_APP_SECRET: "segredo-app-teste",
  META_VERIFY_TOKEN: "verify-teste",
  META_PHONE_NUMBER_ID: "123456789",
  AVISOS_AUTOMATICOS: "rastreio,motoboy,retirada,pix",
};

async function prepararCiclo(amb: ReturnType<typeof criarAmbiente>) {
  await definirEstado(amb.banco, "cursor", "2026-12-20T11:50:00.000Z");
  await definirEstado(amb.banco, "inicio", "2026-12-19T12:00:00.000Z");
  await definirEstado(amb.banco, "ultimo_alerta", "2026-12-20T11:55:00.000Z");
}

function pedidoRastreio(extra: Record<string, unknown> = {}) {
  return criarPedido({
    updated_at: "2026-12-20T11:55:00+0000",
    fulfillment_orders: [criarEnvio()],
    ...extra,
  });
}

function servirMeta(
  amb: ReturnType<typeof criarAmbiente>,
  responder?: (
    url: URL,
    init: RequestInit,
    corpo: any,
  ) => any | Promise<any>,
) {
  const estado = {
    mensagens: [] as any[],
    wamid: "wamid-meta-1",
    waId: null as string | null,
    sequencia: 0,
  };
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    async (url, init, corpo) => {
      const metodo = (init.method ?? "GET").toUpperCase();
      const cabecalhos: Record<string, string> = {};
      if (init.headers) {
        new Headers(init.headers).forEach((valor, chave) => {
          cabecalhos[chave.toLowerCase()] = valor;
        });
      }
      estado.mensagens.push({ url: url.toString(), metodo, corpo, cabecalhos });
      if (responder) {
        const resposta = await responder(url, init, corpo);
        if (resposta !== undefined && resposta !== null) return resposta;
      }
      if (metodo === "GET" && /^\/v27\.0\/[^/]+$/.test(url.pathname)) {
        return {
          json: {
            url: "https://scontent.whatsapp.net/arquivo.jpg",
            mime_type: "image/jpeg",
            file_size: 4,
          },
        };
      }
      if (metodo === "POST" && /\/media$/.test(url.pathname)) {
        return { json: { id: `media-meta-${++estado.sequencia}` } };
      }
      if (metodo === "POST" && /\/messages$/.test(url.pathname)) {
        const id = estado.sequencia === 0 ? estado.wamid : `${estado.wamid}-${++estado.sequencia}`;
        estado.sequencia++;
        return {
          json: {
            messages: [{ id }],
            contacts: [{ wa_id: estado.waId ?? corpo?.to ?? "5521999998888" }],
          },
        };
      }
      return { status: 404, json: { error: { code: 404, title: "not found" } } };
    },
  );
  return estado;
}

function payloadMensagem(
  mensagens: any[],
  contatos: any[] = [{ profile: { name: "Maria" }, wa_id: "5521999998888" }],
  phoneNumberId = "123456789",
) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "15555555555",
                phone_number_id: phoneNumberId,
              },
              contacts: contatos,
              messages: mensagens,
            },
          },
        ],
      },
    ],
  };
}

function payloadStatus(status: any, phoneNumberId = "123456789") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "15555555555",
                phone_number_id: phoneNumberId,
              },
              statuses: [status],
            },
          },
        ],
      },
    ],
  };
}

function postarMeta(amb: ReturnType<typeof criarAmbiente>, payload: unknown) {
  return tratar(requisicaoMeta(payload, ENV_META.META_APP_SECRET), amb.ctx);
}

test("14b. caminho decide entre Meta e cartão conforme modo, tipo, telefone e segredos", () => {
  const avisoBase = {
    chave: "x",
    tipo: "rastreio" as const,
    pedido: "1042",
    telefone: "5521999998888",
    texto: "Oi",
    origemId: "9001",
  };

  const meta = configDeAmbiente({ ...ENV_PADRAO, ...ENV_META });
  assert.equal(caminho(avisoBase, meta), "meta");
  assert.equal(caminho({ ...avisoBase, tipo: "alerta48h" }, meta), "cartao");
  assert.equal(caminho({ ...avisoBase, telefone: null }, meta), "cartao");
  assert.equal(
    caminho(avisoBase, configDeAmbiente({ ...ENV_PADRAO, ...ENV_META, META_TOKEN: "" })),
    "cartao",
  );
  assert.equal(
    caminho(
      avisoBase,
      configDeAmbiente({ ...ENV_PADRAO, ...ENV_META, META_PHONE_NUMBER_ID: "" }),
    ),
    "cartao",
  );
  assert.equal(
    caminho(avisoBase, configDeAmbiente({ ...ENV_PADRAO, ...ENV_META, ENTREGA: "cartao" })),
    "cartao",
  );
  assert.equal(
    caminho(
      { ...avisoBase, tipo: "motoboy" },
      configDeAmbiente({ ...ENV_PADRAO, ...ENV_META, AVISOS_AUTOMATICOS: "rastreio" }),
    ),
    "cartao",
  );

  const teste = configDeAmbiente({
    ...ENV_PADRAO,
    ...ENV_META,
    ENTREGA: "teste",
    TESTE_TELEFONES: "21 99999-8888",
  });
  assert.equal(caminho(avisoBase, teste), "meta");
  assert.equal(caminho({ ...avisoBase, telefone: "5521888887777" }, teste), "cartao");

  assert.equal(
    caminho(
      { ...avisoBase, tipo: "retirada" },
      configDeAmbiente({ ...ENV_PADRAO, ...ENV_META, INSTRUCOES_RETIRADA: "" }),
    ),
    "cartao",
  );
});

test("GET /meta confere o token em tempo constante e devolve o desafio em texto puro", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const ok = await tratar(
    requisicaoMetaGet({
      "hub.mode": "subscribe",
      "hub.verify_token": "verify-teste",
      "hub.challenge": "desafio-123",
    }),
    amb.ctx,
  );
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "desafio-123");

  const errado = await tratar(
    requisicaoMetaGet({
      "hub.mode": "subscribe",
      "hub.verify_token": "outro",
      "hub.challenge": "desafio-123",
    }),
    amb.ctx,
  );
  assert.equal(errado.status, 403);

  const semModo = await tratar(
    requisicaoMetaGet({ "hub.mode": "unsubscribe", "hub.verify_token": "verify-teste" }),
    amb.ctx,
  );
  assert.equal(semModo.status, 403);

  const semTokenConfig = criarAmbiente({
    env: { ...ENV_META, META_VERIFY_TOKEN: "" },
  });
  const vazio = await tratar(
    requisicaoMetaGet({
      "hub.mode": "subscribe",
      "hub.verify_token": "",
      "hub.challenge": "x",
    }),
    semTokenConfig.ctx,
  );
  assert.equal(vazio.status, 403);
});

test("12. quando a Meta não responde a tempo o aviso fica incerto e não é reenviado", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [pedidoRastreio()] });
  const telegram = servirTelegram(amb.rede);
  let chamadasMeta = 0;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    () => {
      chamadasMeta++;
      const erro = new Error("tempo esgotado");
      erro.name = "TimeoutError";
      throw erro;
    },
  );

  await rodarCiclo(amb.ctx);

  let aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "incerto");
  assert.equal(aviso.mensagem_id, null);
  assert.equal(telegram.enviados.length, 1);
  assert.equal(telegram.enviados[0].reply_markup, undefined);
  assert.match(telegram.enviados[0].text, /incerto/i);
  assert.doesNotMatch(JSON.stringify(telegram.enviados[0]), /wa\.me/);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);

  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "incerto");
  assert.equal(chamadasMeta, 1);
  assert.equal(telegram.enviados.length, 1);
});

test("12b. aviso preso em enviando há mais de 10 min vira incerto com um único recado sem botão", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [] });
  const telegram = servirTelegram(amb.rede);
  amb.banco.executar(
    `INSERT INTO avisos (chave, tipo, pedido, origem_id, criado_em, mudou_em, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:BR123', 'rastreio', '1042', '9001', ?, ?, 'enviando', 0, 0)`,
    "2026-12-20T11:30:00.000Z",
    "2026-12-20T11:30:00.000Z",
  );

  await rodarCiclo(amb.ctx);
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "incerto");
  assert.equal(telegram.enviados.length, 1);
  assert.equal(telegram.enviados[0].reply_markup, undefined);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.length, 1);
});

test("13. quando a Meta recusa o envio sai um cartão com o motivo na mesma linha", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [pedidoRastreio()] });
  const telegram = servirTelegram(amb.rede);
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init) => {
      if ((init.method ?? "GET") === "POST" && url.pathname.endsWith("/messages")) {
        return {
          status: 400,
          json: {
            error: {
              code: 132001,
              title: "Template não existe",
              message: `telefone 5521999998888 token ${ENV_META.META_TOKEN}`,
            },
          },
        };
      }
      return null as any;
    },
  );

  await rodarCiclo(amb.ctx);

  const aviso = amb.banco.um<any>("SELECT rowid, * FROM avisos");
  assert.equal(aviso.situacao, "novo");
  assert.ok(aviso.mensagem_id);
  const cartao = telegram.enviados.find((m) => m.reply_markup);
  assert.ok(cartao);
  assert.match(cartao.text, /A Meta recusou: 132001 Template não existe/);
  assert.doesNotMatch(cartao.text, /5521999998888/);
  assert.doesNotMatch(cartao.text, new RegExp(ENV_META.META_TOKEN));
  const botao = cartao.reply_markup.inline_keyboard
    .flat()
    .find((b: any) => b.callback_data);
  assert.equal(botao.callback_data, `enviei:${aviso.rowid}`);

  const clique = {
    update_id: 90,
    callback_query: {
      id: "cb-recusa",
      from: { id: 42, first_name: "Fulano" },
      data: botao.callback_data,
      message: {
        message_id: aviso.mensagem_id,
        chat: { id: -1001234567890 },
        text: cartao.text,
      },
    },
  };
  const resposta = await tratar(requisicaoTelegram(clique, "segredo-teste"), amb.ctx);
  assert.equal(resposta.status, 200);
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "enviado");
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").enviado_por, "Fulano");
});

test("15. assinatura inválida ou ausente no POST /meta responde 401 e nada chega ao Telegram", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.assinatura",
      timestamp: "1766232000",
      type: "text",
      text: { body: "oi" },
    },
  ]);

  const invalida = await tratar(
    requisicaoMeta(payload, ENV_META.META_APP_SECRET, {
      assinatura: `sha256=${"0".repeat(64)}`,
    }),
    amb.ctx,
  );
  assert.equal(invalida.status, 401);
  const ausente = await tratar(
    requisicaoMeta(payload, ENV_META.META_APP_SECRET, { assinatura: null }),
    amb.ctx,
  );
  assert.equal(ausente.status, 401);

  const semSegredo = criarAmbiente({
    env: { ...ENV_META, META_APP_SECRET: "" },
  });
  const segredoVazio = await tratar(
    requisicaoMeta(payload, ENV_META.META_APP_SECRET),
    semSegredo.ctx,
  );
  assert.equal(segredoVazio.status, 401);

  assert.equal(amb.banco.um<any>("SELECT COUNT(*) AS n FROM recebidas").n, 0);
  assert.equal(amb.banco.um<any>("SELECT COUNT(*) AS n FROM conversas").n, 0);
  assert.equal(telegram.topicos.length, 0);
  assert.equal(telegram.enviados.length, 0);
});

test("JSON inválido no POST /meta com assinatura válida responde 400", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const corpo = "{quebrado";
  const req = new Request("https://worker.exemplo/meta", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Hub-Signature-256": assinaturaMeta(corpo, ENV_META.META_APP_SECRET),
    },
    body: corpo,
  });
  const resposta = await tratar(req, amb.ctx);
  assert.equal(resposta.status, 400);
});

test("16. quando a Meta repete uma mensagem ela aparece uma vez no tópico", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.repetida",
      timestamp: String(Math.floor(new Date("2026-12-20T12:00:00Z").getTime() / 1000)),
      type: "text",
      text: { body: "Oi, preciso de ajuda" },
    },
  ]);

  const primeira = await postarMeta(amb, payload);
  const segunda = await postarMeta(amb, payload);

  assert.equal(primeira.status, 200);
  assert.equal(segunda.status, 200);
  assert.equal(telegram.topicos.length, 1);
  assert.equal(telegram.topicos[0].name, "Maria · 8888");
  const copias = telegram.enviados.filter((m) => m.text === "Oi, preciso de ajuda");
  assert.equal(copias.length, 1);
  assert.equal(copias[0].message_thread_id, 900);
  const conversas = amb.banco.todos<any>("SELECT * FROM conversas");
  assert.equal(conversas.length, 1);
  assert.equal(conversas[0].wa_id, "5521999998888");
  assert.equal(conversas[0].topico_id, 900);
  assert.equal(
    amb.banco.um<any>("SELECT COUNT(*) AS n FROM recebidas WHERE wamid = 'wamid.repetida'").n,
    1,
  );
});

test("primeira mensagem do tópico traz telefone, link wa.me e os últimos 5 avisos comparando o nono dígito", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  for (let i = 1; i <= 6; i++) {
    amb.banco.executar(
      `INSERT INTO avisos
         (chave, tipo, pedido, origem_id, criado_em, mudou_em, telefone, situacao, enviado_em, enviado_por, tentativas, custo)
       VALUES (?, ?, ?, '9001', ?, ?, ?, 'enviado', ?, 'automatico', 0, 0)`,
      `aviso:${i}`,
      i % 2 === 0 ? "pix" : "rastreio",
      String(1000 + i),
      `2026-12-20T1${i}:00:00.000Z`,
      `2026-12-20T1${i}:00:00.000Z`,
      "552199998888",
      `2026-12-20T1${i}:00:00.000Z`,
    );
  }
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.historico",
      timestamp: String(Math.floor(new Date("2026-12-20T12:00:00Z").getTime() / 1000)),
      type: "text",
      text: { body: "Bom dia" },
    },
  ]);

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);

  const intro = telegram.enviados[0];
  assert.equal(intro.message_thread_id, 900);
  assert.match(intro.text, /5521999998888/);
  assert.match(intro.text, /https:\/\/wa\.me\/5521999998888/);
  assert.match(intro.text, /pedido #1006/);
  assert.match(intro.text, /pedido #1002/);
  assert.doesNotMatch(intro.text, /pedido #1001/);
});

test("mensagem recusada pelo Telegram volta no reenvio sem repetir a já copiada", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  let recusarSegunda = true;
  const telegram = servirTelegram(amb.rede, {
    responderMetodo(metodo, corpo) {
      if (
        metodo === "sendMessage" &&
        corpo?.text === "segunda mensagem" &&
        recusarSegunda
      ) {
        recusarSegunda = false;
        return { status: 500, json: { ok: false } };
      }
      return null;
    },
  });
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.primeira",
      timestamp: "1766232000",
      type: "text",
      text: { body: "primeira mensagem" },
    },
    {
      from: "5521999998888",
      id: "wamid.segunda",
      timestamp: "1766232001",
      type: "text",
      text: { body: "segunda mensagem" },
    },
  ]);

  const primeira = await postarMeta(amb, payload);
  assert.equal(primeira.status, 500);
  assert.equal(
    telegram.enviados.filter((m) => m.text === "primeira mensagem").length,
    1,
  );
  assert.equal(
    telegram.enviados.filter((m) => m.text === "segunda mensagem").length,
    0,
  );
  assert.ok(amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'wamid.primeira'"));
  assert.equal(
    amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'wamid.segunda'"),
    null,
  );

  const segunda = await postarMeta(amb, payload);
  assert.equal(segunda.status, 200);
  assert.equal(
    telegram.enviados.filter((m) => m.text === "primeira mensagem").length,
    1,
  );
  assert.equal(
    telegram.enviados.filter((m) => m.text === "segunda mensagem").length,
    1,
  );
  assert.ok(amb.banco.um<any>("SELECT * FROM recebidas WHERE wamid = 'wamid.segunda'"));
});

test("outro phone_number_id na change é ignorado sem efeitos", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  const payload = payloadMensagem(
    [
      {
        from: "5521999998888",
        id: "wamid.outro",
        timestamp: "1766232000",
        type: "text",
        text: { body: "não pode aparecer" },
      },
    ],
    [{ profile: { name: "Maria" }, wa_id: "5521999998888" }],
    "999999",
  );

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  assert.equal(telegram.topicos.length, 0);
  assert.equal(telegram.enviados.length, 0);
  assert.equal(amb.banco.um<any>("SELECT COUNT(*) AS n FROM recebidas").n, 0);
  assert.equal(amb.banco.um<any>("SELECT COUNT(*) AS n FROM conversas").n, 0);
});

test("status fora de ordem nunca volta e status desconhecido é ignorado com 200", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, telefone, wamid, situacao, tentativas, custo)
     VALUES ('pedido:9001:pix', 'pix', '1042', '9001', ?, ?, '5521999998888', 'wamid.status', 'enviado', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );

  assert.equal(
    (await postarMeta(amb, payloadStatus({ id: "wamid.status", status: "delivered" }))).status,
    200,
  );
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "entregue");

  assert.equal(
    (await postarMeta(amb, payloadStatus({ id: "wamid.status", status: "sent" }))).status,
    200,
  );
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "entregue");

  assert.equal(
    (await postarMeta(amb, payloadStatus({ id: "wamid.status", status: "read" }))).status,
    200,
  );
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "lido");

  assert.equal(
    (await postarMeta(amb, payloadStatus({ id: "wamid.status", status: "delivered" }))).status,
    200,
  );
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "lido");

  assert.equal(
    (await postarMeta(amb, payloadStatus({ id: "wamid.status", status: "qualquer" }))).status,
    200,
  );
  assert.equal(amb.banco.um<any>("SELECT * FROM avisos").situacao, "lido");
});

test("failed repetido gera um único cartão com o motivo", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [pedidoRastreio()] });
  const telegram = servirTelegram(amb.rede);
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, telefone, wamid, situacao, enviado_por, tentativas, custo)
     VALUES ('fo:701:rastreio:BR123456789', 'rastreio', '1042', '9001', ?, ?, '5521999998888', 'wamid.falha', 'enviado', 'automatico', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );
  const falha = {
    id: "wamid.falha",
    status: "failed",
    timestamp: "1766232000",
    recipient_id: "5521999998888",
    errors: [{ code: 131047, title: "Re-engagement message" }],
  };

  assert.equal((await postarMeta(amb, payloadStatus(falha))).status, 200);
  assert.equal((await postarMeta(amb, payloadStatus(falha))).status, 200);
  let aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "falhou");
  assert.match(aviso.motivo, /131047 Re-engagement message/);
  assert.equal(telegram.enviados.length, 0);

  await rodarCiclo(amb.ctx);
  const cartoes = telegram.enviados.filter((m) => m.reply_markup);
  assert.equal(cartoes.length, 1);
  assert.match(cartoes[0].text, /A Meta recusou: 131047 Re-engagement message/);
  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "novo");
  assert.ok(aviso.mensagem_id);

  await postarMeta(amb, payloadStatus(falha));
  await rodarCiclo(amb.ctx);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 1);
  assert.equal(
    amb.rede.chamadas.filter(
      (c) => c.host === "graph.facebook.com" && c.caminho.endsWith("/messages"),
    ).length,
    0,
  );
});

test("status que chega antes do wamid é achado pela chave e resolve o incerto", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  amb.banco.executar(
    `INSERT INTO avisos
       (chave, tipo, pedido, origem_id, criado_em, mudou_em, telefone, wamid, situacao, tentativas, custo)
     VALUES ('fo:701:rastreio:BR123456789', 'rastreio', '1042', '9001', ?, ?, '5521999998888', NULL, 'incerto', 0, 0)`,
    "2026-12-20T11:00:00.000Z",
    "2026-12-20T11:00:00.000Z",
  );
  const status = {
    id: "wamid.antecipado",
    status: "sent",
    timestamp: "1766232000",
    recipient_id: "5521999998888",
    biz_opaque_callback_data: "fo:701:rastreio:BR123456789",
  };

  const resposta = await postarMeta(amb, payloadStatus(status));
  assert.equal(resposta.status, 200);
  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.wamid, "wamid.antecipado");
});

test("20. pedido despachado às 2h com ENTREGA=meta só sai às 8h de Brasília", async () => {
  const amb = criarAmbiente({ env: ENV_META, agora: "2026-12-20T05:00:00Z" });
  await definirEstado(amb.banco, "cursor", "2026-12-20T04:50:00.000Z");
  await definirEstado(amb.banco, "inicio", "2026-12-19T12:00:00.000Z");
  await definirEstado(amb.banco, "ultimo_alerta", "2026-12-20T04:55:00.000Z");
  const pedido = criarPedido({
    updated_at: "2026-12-20T05:00:00+0000",
    fulfillment_orders: [
      criarEnvio({
        updated_at: "2026-12-20T05:00:00+0000",
        fulfilled_at: "2026-12-20T05:00:00+0000",
        status_history: [
          { to_status: "DISPATCHED", happened_at: "2026-12-20T05:00:00+0000" },
        ],
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  serveTelegramFake(amb);
  const meta = servirMeta(amb);

  await rodarCiclo(amb.ctx);
  assert.equal(
    meta.mensagens.filter((m) => m.metodo === "POST" && /\/messages$/.test(m.url)).length,
    0,
  );
  let aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "novo");
  assert.equal(aviso.tentativas, 0);

  amb.definirAgora("2026-12-20T11:00:00Z");
  await rodarCiclo(amb.ctx);

  const envios = meta.mensagens.filter(
    (m) => m.metodo === "POST" && /\/messages$/.test(m.url),
  );
  assert.equal(envios.length, 1);
  assert.equal(envios[0].corpo.type, "template");
  assert.equal(envios[0].corpo.template.name, "pedido_despachado_rastreio");
  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.enviado_por, "automatico");
  assert.equal(aviso.telefone, "5521999998888");
});

function serveTelegramFake(amb: ReturnType<typeof criarAmbiente>) {
  return servirTelegram(amb.rede);
}

test("29. dois ciclos ao mesmo tempo fazem a Meta receber o aviso uma vez só", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [pedidoRastreio()] });
  servirTelegram(amb.rede);
  let envios = 0;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    async (url, init, corpo) => {
      if ((init.method ?? "GET") === "POST" && url.pathname.endsWith("/messages")) {
        envios++;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return {
          json: { messages: [{ id: "wamid.unico" }], contacts: [{ wa_id: corpo.to }] },
        };
      }
      return null as any;
    },
  );

  await Promise.all([rodarCiclo(amb.ctx), rodarCiclo(amb.ctx)]);

  assert.equal(envios, 1);
  const aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "enviado");
  assert.equal(aviso.wamid, "wamid.unico");
});

test("template usa modelo pt_BR, parâmetros limpos e fallback do link de rastreio", async () => {
  const amb = criarAmbiente({
    env: {
      ...ENV_META,
      TESTE_TELEFONES: "21 99999-8888",
      ENTREGA: "teste",
    },
  });
  await prepararCiclo(amb);
  const pedido = pedidoRastreio({
    contact_name: "Maria\n\tSilva     & Cia",
    fulfillment_orders: [
      criarEnvio({
        tracking_info: { code: "BR 123", url: "" },
      }),
    ],
  });
  servirNuvemshop(amb.rede, { pedidos: [pedido] });
  servirTelegram(amb.rede);
  const meta = servirMeta(amb);

  await rodarCiclo(amb.ctx);

  const envio = meta.mensagens.find(
    (m) => m.metodo === "POST" && /\/messages$/.test(m.url),
  );
  assert.ok(envio);
  assert.equal(envio.corpo.messaging_product, "whatsapp");
  assert.equal(envio.corpo.recipient_type, "individual");
  assert.equal(envio.corpo.to, "5521999998888");
  assert.equal(envio.corpo.type, "template");
  assert.equal(envio.corpo.template.name, "pedido_despachado_rastreio");
  assert.deepEqual(envio.corpo.template.language, { code: "pt_BR" });
  assert.equal(envio.corpo.biz_opaque_callback_data, "fo:701:rastreio:BR 123");
  const parametros = envio.corpo.template.components[0].parameters.map(
    (p: any) => p.text,
  );
  assert.equal(parametros[0], "Maria");
  assert.equal(parametros[1], "1042");
  assert.equal(parametros[2], "BR 123");
  assert.equal(parametros[3], "https://rastreamento.correios.com.br");
  assert.equal(envio.cabecalhos.authorization, `Bearer ${ENV_META.META_TOKEN}`);
  assert.equal(limparParametro("  Ana\n\tSilva      & Cia "), "Ana Silva & Cia");
  assert.equal(limparParametro(" \n\t "), "-");
});

test("4xx recusa o envio e o 5xx tenta no próximo ciclo até a terceira virar cartão", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  await prepararCiclo(amb);
  servirNuvemshop(amb.rede, { pedidos: [pedidoRastreio()] });
  const telegram = servirTelegram(amb.rede);
  let falhas = 0;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init) => {
      if ((init.method ?? "GET") === "POST" && url.pathname.endsWith("/messages")) {
        falhas++;
        return { status: 503, json: { error: { code: 503, title: "Instável" } } };
      }
      return null as any;
    },
  );

  await rodarCiclo(amb.ctx);
  let aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "novo");
  assert.equal(aviso.tentativas, 1);
  assert.equal(aviso.motivo, null);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(aviso.situacao, "novo");
  assert.equal(aviso.tentativas, 2);
  assert.equal(telegram.enviados.filter((m) => m.reply_markup).length, 0);

  amb.avancar(5 * 60_000);
  await rodarCiclo(amb.ctx);
  aviso = amb.banco.um<any>("SELECT * FROM avisos");
  assert.equal(falhas, 3);
  assert.equal(aviso.situacao, "novo");
  assert.ok(aviso.mensagem_id);
  assert.match(aviso.motivo, /503/);
  const cartoes = telegram.enviados.filter((m) => m.reply_markup);
  assert.equal(cartoes.length, 1);
  assert.match(cartoes[0].text, /A Meta recusou: 503 Instável/);
});

test("mídia recebida baixa sem mandar o token para host estranho", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  let download: any = null;
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init, corpo) => {
      if ((init.method ?? "GET") === "GET" && url.pathname.endsWith("/media-abc")) {
        return {
          json: {
            url: "https://evil.example/arquivo.jpg",
            mime_type: "image/jpeg",
            file_size: 4,
          },
        };
      }
      if ((init.method ?? "GET") === "POST" && url.pathname.endsWith("/messages")) {
        return { json: { messages: [{ id: "wamid.ok" }] } };
      }
      return null as any;
    },
  );
  amb.rede.quando(
    (url) => url.hostname === "evil.example",
    (_url, init, _corpo, chamada) => {
      download = chamada;
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "content-type": "image/jpeg" },
      });
    },
  );
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.midia",
      timestamp: "1766232000",
      type: "image",
      image: { id: "media-abc", mime_type: "image/jpeg", caption: "Olha a foto" },
    },
  ]);

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  assert.ok(download);
  assert.equal(download.cabecalhos.authorization, undefined);
  assert.doesNotMatch(JSON.stringify(download.cabecalhos), /token-meta-teste/);
  assert.equal(telegram.midias.length, 1);
  assert.equal(telegram.midias[0].metodo, "sendPhoto");
  const chamadaUpload = amb.rede.chamadasTelegram("sendPhoto")[0];
  assert.equal(chamadaUpload.formulario.message_thread_id, "900");
  assert.equal(chamadaUpload.formulario.caption, "Olha a foto");
  assert.ok(chamadaUpload.formulario.photo);
});

test("mídia com 4xx vira nota no tópico e tipos não suportados também", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init) => {
      if ((init.method ?? "GET") === "GET") {
        return { status: 404, json: { error: { code: 404, title: "sumiu" } } };
      }
      return null as any;
    },
  );
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.midia404",
      timestamp: "1766232000",
      type: "image",
      image: { id: "media-sumiu", mime_type: "image/jpeg" },
    },
    {
      from: "5521999998888",
      id: "wamid.loc",
      timestamp: "1766232001",
      type: "location",
      location: { latitude: -22, longitude: -43 },
    },
    {
      from: "5521999998888",
      id: "wamid.sticker",
      timestamp: "1766232002",
      type: "sticker",
      sticker: { id: "stk", mime_type: "image/webp" },
    },
  ]);

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  const textos = telegram.enviados.map((m) => m.text);
  assert.equal(textos.some((t) => /mídia indisponível/i.test(t ?? "")), true);
  assert.equal(textos.includes("[localização]"), true);
  assert.equal(textos.includes("[figurinha]"), true);
});

test("reação e áudio recebidos viram nota e sendVoice", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  amb.rede.quando(
    (url) => url.hostname === "graph.facebook.com",
    (url, init) => {
      if ((init.method ?? "GET") === "GET") {
        return {
          json: {
            url: "https://scontent.whatsapp.net/audio.ogg",
            mime_type: "audio/ogg; codecs=opus",
            file_size: 4,
          },
        };
      }
      return null as any;
    },
  );
  amb.rede.quando(
    (url) => url.hostname === "scontent.whatsapp.net",
    (_url, init, _corpo, chamada) => {
      assert.equal(chamada.cabecalhos.authorization, `Bearer ${ENV_META.META_TOKEN}`);
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
    },
  );
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.audio",
      timestamp: "1766232000",
      type: "audio",
      audio: { id: "audio-1", mime_type: "audio/ogg; codecs=opus" },
    },
    {
      from: "5521999998888",
      id: "wamid.reacao",
      timestamp: "1766232001",
      type: "reaction",
      reaction: { message_id: "x", emoji: "👍" },
    },
    {
      from: "5521999998888",
      id: "wamid.reacao2",
      timestamp: "1766232002",
      type: "reaction",
      reaction: { message_id: "x" },
    },
  ]);

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  assert.equal(telegram.midias.length, 1);
  assert.equal(telegram.midias[0].metodo, "sendVoice");
  assert.equal(telegram.enviados.some((m) => m.text === "Reagiu com 👍 a uma mensagem"), true);
  assert.equal(telegram.enviados.some((m) => m.text === "Retirou a reação"), true);
});

test("mensagem sem from usa o identificador de usuário e escreve sem telefone no título", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  const telegram = servirTelegram(amb.rede);
  const payload = payloadMensagem(
    [
      {
        from_user_id: "user-123456",
        id: "wamid.semtelefone",
        timestamp: "1766232000",
        type: "text",
        text: { body: "Oi" },
      },
    ],
    [{ profile: { name: "Maria" }, user_id: "user-123456" }],
  );

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  assert.match(telegram.topicos[0].name, /sem telefone/);
  const conversa = amb.banco.um<any>("SELECT * FROM conversas");
  assert.equal(conversa.wa_id, "user-123456");
});

test("tópico apagado no Telegram é recriado e atualizado em conversas", async () => {
  const amb = criarAmbiente({ env: ENV_META });
  amb.banco.executar(
    "INSERT INTO conversas (wa_id, topico_id, ultima_recebida) VALUES (?, ?, ?)",
    "5521999998888",
    900,
    "2026-12-20T11:00:00.000Z",
  );
  let apagou = false;
  const telegram = servirTelegram(amb.rede, {
    proximoTopicoId: 950,
    responderMetodo(metodo, corpo) {
      if (
        metodo === "sendMessage" &&
        corpo?.message_thread_id === 900 &&
        !apagou
      ) {
        apagou = true;
        return {
          status: 400,
          json: { ok: false, error_code: 400, description: "Bad Request: message thread not found" },
        };
      }
      return null;
    },
  });
  const payload = payloadMensagem([
    {
      from: "5521999998888",
      id: "wamid.topicoapagado",
      timestamp: "1766232000",
      type: "text",
      text: { body: "mensagem nova" },
    },
  ]);

  const resposta = await postarMeta(amb, payload);
  assert.equal(resposta.status, 200);
  assert.equal(telegram.topicos.length, 1);
  assert.equal(amb.banco.um<any>("SELECT * FROM conversas").topico_id, 950);
  const copia = telegram.enviados.find((m) => m.text === "mensagem nova");
  assert.ok(copia);
  assert.equal(copia.message_thread_id, 950);
});
